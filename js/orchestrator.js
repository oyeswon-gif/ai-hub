/* 멀티 AI 오케스트레이션 엔진 — 7개 모드, 의존 관계, 타임아웃·재시도·한도·승인·취소·보고서 */
import { state, write, agentById } from './store.js';
import { plan, buildPrompt, modeLabel, compareSubResults, analyze } from './planner.js';
import { getAdapter } from './adapters/index.js';
import { connState, recordOutcome, isAuto } from './gateway.js';
import { connLabel } from './adapters/index.js';
import { check as limitCheck, spend } from './limits.js';
import { selectForPrompt, logJob, ingestExternal } from './memory.js';
import { uid, nowISO, sanitizeExternal, fmtDuration, fmtDateTime, hash } from './util.js';
import { push } from './notify.js';
import * as emailAdapter from './adapters/email.js';

export const SUB_LABELS = {
  pending: '대기', awaiting_approval: '승인 필요', running: '진행 중', waiting_manual: '수동 작업 대기',
  done: '완료', failed: '실패', cancelled: '취소', skipped: '건너뜀',
};
export const JOB_LABELS = {
  pending: '대기 중', awaiting_approval: '사용자 승인 필요', running: '진행 중', waiting_manual: '수동 작업 대기',
  done: '완료', failed: '실패', cancelled: '취소', partial: '일부 완료',
};

export function computeStatus(job) {
  if (job.cancelled) return 'cancelled';
  const st = job.subtasks.map(s => s.status);
  if (st.every(x => x === 'done' || x === 'skipped')) return 'done';
  if (st.some(x => x === 'awaiting_approval')) return 'awaiting_approval';
  if (st.some(x => x === 'running')) return 'running';
  if (st.some(x => x === 'waiting_manual')) return 'waiting_manual';
  if (st.some(x => x === 'failed')) return 'failed';
  return 'pending';
}

export function createJob({ request, mode = 'auto', agentIds = [], project = '기본', ruleId = null, title = '', requiresApproval = false }) {
  const text = (request || '').trim();
  if (!text) return { error: '요청 내용을 입력하세요.' };
  const p = plan(text, { mode, agentIds });
  if (p.error) return { error: p.error };
  const now = nowISO();
  const job = {
    id: uid('job'), title: title || text.slice(0, 120), request: text, mode,
    purpose: p.purpose.purpose, purposeLabel: p.purpose.label,
    project, createdAt: now, startedAt: null, finishedAt: null,
    status: 'pending', subtasks: p.subtasks, approved: !(p.needsApproval || requiresApproval),
    needsApproval: p.needsApproval || requiresApproval, riskyHits: p.purpose.riskyHits,
    cancelled: false, notes: p.notes || [], ruleId, report: '',
    ruleBased: true, memoryUsed: [],
  };
  state.jobs.unshift(job);
  state.jobs = state.jobs.slice(0, 200);
  write('jobs');
  return { job };
}

/** 외부 영향 작업은 승인 전 실행하지 않는다 */
export async function startJob(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return { error: '작업을 찾을 수 없습니다.' };
  if (job.cancelled) return { error: '취소된 작업입니다.' };
  const affectsOutside = job.needsApproval || job.subtasks.some(s => {
    const a = agentById(s.agentId);
    return a && ['email', 'messaging', 'webhook'].includes(a.adapter) && isAuto(a);
  });
  if (affectsOutside && !job.approved) {
    job.status = 'awaiting_approval';
    job.subtasks.forEach(s => { if (s.status === 'pending') s.status = 'awaiting_approval'; });
    write('jobs');
    push('approval', '승인 대기', `${job.title.slice(0, 40)} · 외부 발송/예약 가능성이 있어 승인 후 실행합니다.`, { jobId: job.id });
    return { job, needsApproval: true };
  }
  return runQueue(job);
}

export async function approveJob(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return { error: '작업을 찾을 수 없습니다.' };
  job.approved = true;
  job.subtasks.forEach(s => { if (s.status === 'awaiting_approval') s.status = 'pending'; });
  write('jobs');
  return runQueue(job);
}

export function cancelJob(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  job.cancelled = true;
  job.subtasks.forEach(s => {
    if (['pending', 'awaiting_approval', 'running', 'waiting_manual'].includes(s.status)) {
      s.status = 'cancelled'; s.endedAt = nowISO();
    }
  });
  job.status = 'cancelled';
  job.finishedAt = nowISO();
  write('jobs');
}

let runningJobs = new Set();

async function runQueue(job) {
  if (runningJobs.has(job.id)) return { job, busy: true };
  runningJobs.add(job.id);
  job.startedAt = job.startedAt || nowISO();
  job.status = 'running';
  write('jobs');
  window.dispatchEvent(new CustomEvent('aihub:job', { detail: { jobId: job.id } }));
  try {
    const isParallel = ['parallel', 'verify'].includes(job.mode);
    const chained = ['sequential', 'collab'].includes(job.mode);
    if (isParallel) {
      await Promise.all(job.subtasks.map(s => runSubtask(job, s)));
    } else {
      for (const s of job.subtasks) {
        if (job.cancelled) break;
        await runSubtask(job, s);
        // 순차/협업은 앞 단계가 끝나야 다음 프롬프트에 결과를 넣을 수 있다
        if (chained && ['waiting_manual', 'running', 'failed', 'cancelled'].includes(s.status)) break;
      }
    }
  } finally {
    runningJobs.delete(job.id);
    finalize(job);
  }
  return { job };
}

function previousResult(job, sub) {
  const idx = job.subtasks.indexOf(sub);
  if (idx <= 0) return '';
  for (let i = idx - 1; i >= 0; i--) {
    const s = job.subtasks[i];
    if (s.result) return `${agentById(s.agentId)?.name || 'AI'}: ${s.result}`;
  }
  return '';
}

async function runSubtask(job, sub) {
  if (job.cancelled || ['done', 'cancelled'].includes(sub.status)) return;
  const agent = agentById(sub.agentId);
  if (!agent) { sub.status = 'failed'; sub.error = '담당 AI가 없습니다.'; write('jobs'); return; }

  const ad = getAdapter(agent.adapter);
  sub.auto = isAuto(agent);
  sub.startedAt = sub.startedAt || nowISO();
  sub.attempts = (sub.attempts || 0) + 1;

  // 연결 상태 확인
  const cs = connState(agent);
  if (['needs_setup', 'needs_auth', 'error', 'unlinked', 'disabled'].includes(cs) && sub.auto) {
    const errMsg = `연결 상태: ${connLabel(cs)} — AI 관리에서 연결 설정을 확인하세요.`;
    recordOutcome(agent, false, 0, errMsg);
    // 장애 대응: 연결되지 않은 AI 대신 다음 AI로 재배정
    if (job.mode === 'failover' && (sub.fallbackIds || []).length) {
      const next = sub.fallbackIds.shift();
      const fb = agentById(next);
      if (fb && fb.enabled) {
        sub.agentId = fb.id;
        sub.status = 'pending';
        sub.note = `장애 대응: ${agent.name}(${connLabel(cs)}) → ${fb.name}로 재배정`;
        write('jobs');
        return runSubtask(job, sub);
      }
    }
    sub.status = 'failed';
    sub.error = errMsg;
    sub.endedAt = nowISO();
    write('jobs');
    return;
  }

  let memoryBlock = '';
  if (sub.auto || sub.result === '') {
    const m = selectForPrompt(`${job.title} ${sub.instruction}`, agent.id);
    memoryBlock = m.block;
    if (m.used.length) job.memoryUsed = [...new Set([...(job.memoryUsed || []), ...m.used.map(u => u.id)])];
  }
  const prev = previousResult(job, sub);
  sub.prompt = buildPrompt(job, sub, agent, { memoryBlock, previous: prev });
  write('jobs');

  if (!sub.auto) {
    sub.status = 'waiting_manual';
    sub.note = ad === getAdapter('deeplink')
      ? '공식 화면을 열고 프롬프트를 붙여넣은 뒤 답변을 입력하세요.'
      : `${agent.name}에서 실행한 뒤 답변을 입력하세요.`;
    write('jobs');
    window.dispatchEvent(new CustomEvent('aihub:job', { detail: { jobId: job.id } }));
    return;
  }

  // 무료 한도·중복 확인 (Task ID가 매번 달라지므로 요청 내용 기준으로 판단)
  const dedupeKey = `${job.title} ${sub.title} ${sub.instruction || ''}`;
  const lim = limitCheck(agent.id, { prompt: dedupeKey });
  if (!lim.ok) {
    sub.status = 'failed';
    sub.error = lim.reason;
    sub.endedAt = nowISO();
    write('jobs');
    if (lim.level === 'hard') push('limit', '호출 한도 도달', lim.reason);
    return;
  }

  sub.status = 'running';
  sub.error = '';
  write('jobs');
  window.dispatchEvent(new CustomEvent('aihub:job', { detail: { jobId: job.id } }));

  const timeout = state.settings.timeouts.dispatchMs || 25000;
  let out;
  const t0 = performance.now();
  try {
    out = await withTimeout(ad.dispatch(agent, {
      id: sub.id, code: sub.code, title: sub.title, prompt: sub.prompt,
      jobId: job.id, project: job.project,
    }), timeout + 3000);
  } catch (e) {
    out = { ok: false, status: 'failed', error: e?.message === 'timeout' ? `응답 시간 초과(${Math.round(timeout / 1000)}초)` : String(e?.message || e), retryable: true };
  }
  const ms = Math.round(performance.now() - t0);

  if (out.ok && out.status !== 'failed') {
    spend(agent.id, { jobId: job.id, subId: sub.id, hash: hash(`${agent.id}|${dedupeKey}`) });
    recordOutcome(agent, true, ms);
    sub.status = out.status === 'done' ? 'done' : out.status === 'running' ? 'running' : 'waiting_manual';
    if (out.result) {
      const s = sanitizeExternal(out.result);
      sub.result = s.text;
      if (s.blocked.length) sub.note = `외부 지시 차단 ${s.blocked.length}건`;
    }
    if (out.note) sub.note = out.note;
    if (out.link) sub.link = out.link;
    if (sub.status === 'done') sub.endedAt = nowISO();
  } else {
    recordOutcome(agent, false, ms, out.error || '실행 실패');
    // 재시도
    const canRetry = out.retryable && sub.attempts <= (state.settings.caps.maxRetries || 2);
    if (canRetry) {
      write('jobs');
      await new Promise(r => setTimeout(r, Math.min(4000, 600 * sub.attempts)));
      return runSubtask(job, sub);
    }
    // 장애 대응: 다른 AI로 재배정
    if (job.mode === 'failover' && (sub.fallbackIds || []).length) {
      const next = sub.fallbackIds.shift();
      const fb = agentById(next);
      if (fb && fb.enabled) {
        sub.agentId = fb.id;
        sub.status = 'pending';
        sub.note = `장애 대응: ${agent.name} 실패 → ${fb.name}로 재배정`;
        write('jobs');
        return runSubtask(job, sub);
      }
    }
    sub.status = 'failed';
    sub.error = out.error || '실행 실패';
    sub.endedAt = nowISO();
  }
  write('jobs');
  window.dispatchEvent(new CustomEvent('aihub:job', { detail: { jobId: job.id } }));
}

function withTimeout(p, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(p).then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

function finalize(job) {
  job.status = computeStatus(job);
  if (['done', 'failed', 'cancelled'].includes(job.status) && !job.finishedAt) {
    job.finishedAt = nowISO();
    logJob(job, { project: job.project });
    if (job.status === 'done') push('done', '작업 완료', job.title.slice(0, 60), { jobId: job.id });
    else if (job.status === 'failed') push('fail', '작업 실패', job.title.slice(0, 60), { jobId: job.id });
  }
  write('jobs');
  window.dispatchEvent(new CustomEvent('aihub:job', { detail: { jobId: job.id } }));
}

/** 수동 AI 답변 입력 */
export function submitResult(jobId, subId, text) {
  const job = state.jobs.find(j => j.id === jobId);
  const sub = job?.subtasks.find(s => s.id === subId);
  if (!job || !sub) return { error: '작업을 찾을 수 없습니다.' };
  const s = sanitizeExternal(text);
  sub.result = s.text;
  sub.status = 'done';
  sub.endedAt = nowISO();
  sub.note = s.blocked.length ? `외부 지시 차단 ${s.blocked.length}건` : '';
  write('jobs');
  finalize(job);
  // 순차·협업: 앞 단계 결과를 다음 프롬프트에 넣기 위해 이어서 실행
  if (['sequential', 'collab'].includes(job.mode) && !job.cancelled && job.subtasks.some(x => x.status === 'pending')) {
    setTimeout(() => runQueue(job), 0);
  }
  return { job, blocked: s.blocked };
}

export async function retrySubtask(jobId, subId) {
  const job = state.jobs.find(j => j.id === jobId);
  const sub = job?.subtasks.find(s => s.id === subId);
  if (!job || !sub) return { error: '작업을 찾을 수 없습니다.' };
  if (sub.attempts >= (state.settings.caps.maxRetries || 2) + 1) return { error: '재시도 한도를 넘었습니다. 잠시 후 직접 다시 실행하세요.' };
  sub.status = 'pending'; sub.error = ''; sub.endedAt = null;
  job.finishedAt = null;
  write('jobs');
  return runQueue(job);
}

/** Cue 회신 수집 → 작업함 반영 */
export async function pollReplies() {
  const cue = state.agents.find(a => a.adapter === 'email' && a.enabled);
  if (!cue) return { ok: false, message: '이메일(Cue) AI가 없습니다.' };
  if (!state.settings.gas.url || !state.settings.gas.token) return { ok: false, message: 'GAS 설정이 필요합니다.' };
  const before = JSON.stringify(state.bridge.tasks);
  const r = await emailAdapter.default.collectAll();
  let applied = 0;
  for (const box of Object.values(state.bridge.tasks)) {
    if (box.status !== 'replied') continue;
    const job = state.jobs.find(j => j.id === box.jobId);
    if (!job) continue;
    const sub = job.subtasks.find(s => s.code === box.taskId);
    if (!sub) continue;
    const reply = box.replies[box.replies.length - 1];
    if (sub.replyMessageId === reply.messageId) continue;
    const s = sanitizeExternal(reply.text || '');
    sub.result = s.text;
    sub.status = 'done';
    sub.endedAt = reply.at || nowISO();
    sub.replyMessageId = reply.messageId;
    sub.note = `Cue 회신 수집 ${fmtDateTime(reply.at)} · ${reply.from}`;
    cue.verifiedReply = true;
    applied++;
  }
  if (applied) {
    state.jobs.filter(j => j.subtasks.some(s => s.replyMessageId)).forEach(finalize);
    write('bridge'); write('agents');
    push('done', 'Cue 회신 도착', `${applied}건의 회신을 작업함에 반영했습니다.`);
  }
  if (before !== JSON.stringify(state.bridge.tasks)) write('bridge');
  return { ok: true, count: applied, polled: r.ok };
}

export function buildReport(job) {
  const L = [];
  L.push(`# ${job.title}`);
  L.push(`- 모드: ${modeLabel(job.mode)} · 목적: ${job.purposeLabel}`);
  L.push(`- 생성: ${fmtDateTime(job.createdAt)} · 종료: ${job.finishedAt ? fmtDateTime(job.finishedAt) : '진행 중'}`);
  L.push(`- 상태: ${JOB_LABELS[job.status] || job.status}`);
  L.push('');
  for (const s of job.subtasks) {
    const a = agentById(s.agentId);
    L.push(`## ${s.title} — ${a?.name || 'AI'} (${SUB_LABELS[s.status] || s.status})`);
    L.push(`- Task ID: ${s.code}`);
    if (s.startedAt) L.push(`- 시작: ${fmtDateTime(s.startedAt)}${s.endedAt ? ` · 종료: ${fmtDateTime(s.endedAt)}` : ''}`);
    if (s.error) L.push(`- 오류: ${s.error}`);
    if (s.note) L.push(`- 비고: ${s.note}`);
    L.push('');
    L.push(s.result ? s.result : '(결과 없음)');
    L.push('');
  }
  if (job.mode === 'verify') {
    const c = compareSubResults(job.subtasks);
    if (c.comparable) {
      L.push('## 교차 검증 (규칙 기반)');
      L.push(`- 단어 겹침 평균: ${c.agreement}%`);
      c.rows.forEach(r => L.push(`- ${agentById(r.agentId)?.name || 'AI'}: ${r.length}자 · ${r.lines}줄 · 겹침 ${r.overlap}%`));
      L.push('- 판정은 AI가 아니라 단어 겹침·길이 비교입니다. 최종 판단은 직접 확인하세요.');
    }
  }
  job.report = L.join('\n');
  write('jobs');
  return job.report;
}

export function activeJobs() {
  return state.jobs.filter(j => ['pending', 'running', 'awaiting_approval', 'waiting_manual'].includes(j.status));
}

export function jobDuration(job) {
  if (!job.startedAt) return '—';
  if (!job.finishedAt && ['pending', 'waiting_manual', 'awaiting_approval'].includes(job.status)) return '—';
  const end = job.finishedAt ? new Date(job.finishedAt) : new Date();
  return fmtDuration(end - new Date(job.startedAt));
}

export { analyze };
