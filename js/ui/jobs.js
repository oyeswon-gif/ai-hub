/* 작업함 — 실제 상태만 표시, 승인·취소·재시도·답변·보고서 */
import { state, agentById, write } from '../store.js';
import { modeLabel } from '../planner.js';
import {
  SUB_LABELS, JOB_LABELS, approveJob, cancelJob, retrySubtask, submitResult,
  buildReport, pollReplies, jobDuration,
} from '../orchestrator.js';
import { h, copyText, fmtDateTime, fmtTime } from '../util.js';
import { icon, sheet, toast, pill, avatar, empty, closeSheet, confirmBox, mount } from './core.js';
import { ui, rerender } from './nav.js';

const FILTERS = [
  ['all', '전체'], ['pending', '대기'], ['running', '진행'], ['approval', '승인 필요'],
  ['done', '완료'], ['failed', '실패'], ['cancelled', '취소'],
];
let filter = 'all';
let expanded = new Set();

function match(job, f) {
  if (f === 'all') return true;
  if (f === 'approval') return job.status === 'awaiting_approval';
  if (f === 'running') return ['running', 'waiting_manual'].includes(job.status);
  if (f === 'pending') return job.status === 'pending';
  return job.status === f;
}

export function render(root) {
  const list = state.jobs.filter(j => match(j, filter));
  const counts = Object.fromEntries(FILTERS.map(([f]) => [f, state.jobs.filter(j => match(j, f)).length]));

  mount(root,
    h('div', { class: 'row between', style: { marginBottom: '10px' } },
      h('div', { class: 'h1' }, '작업'),
      state.jobs.length && state.settings.gas.url ? h('button', { class: 'btn sm ghost', 'aria-label': 'Cue 회신 확인', onclick: refreshReplies }, icon('refresh', 16)) : null),
    h('div', { class: 'chips', style: { paddingBottom: '10px' } },
      FILTERS.map(([f, l]) => h('button', {
        class: 'chip', 'aria-pressed': String(filter === f),
        onclick: () => { filter = f; rerender(); },
      }, `${l}${counts[f] ? ` ${counts[f]}` : ''}`)),
    ),
    list.length ? h('div', {}, list.map(jobCard)) : empty('이 필터에 작업이 없습니다.'),
  );

  if (ui.jobFocus) {
    const el = document.getElementById('job-' + ui.jobFocus);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: 'auto' }));
  }
}

function jobCard(job) {
  const subDone = job.subtasks.filter(s => s.status === 'done').length;
  const running = job.subtasks.some(s => s.status === 'running');
  return h('article', { class: 'job', id: 'job-' + job.id },
    h('div', { class: 'row between', style: { alignItems: 'flex-start' } },
      h('div', { class: 'grow' },
        h('div', { class: 'jt' }, job.title),
        h('div', { class: 'jm' },
          pill(job.status === 'done' ? 'ok' : job.status === 'failed' ? 'bad' : job.status === 'awaiting_approval' ? 'warn' : job.status === 'cancelled' ? 'gray' : 'info', JOB_LABELS[job.status] || job.status),
          pill('gray', modeLabel(job.mode)),
          pill('gray', job.purposeLabel || job.purpose),
          job.memoryUsed?.length ? pill('gray', `메모리 ${job.memoryUsed.length}`) : null,
          running ? pill('info', '실행 중') : null,
        ),
      ),
      h('div', { class: 'hint', style: { flex: 'none' } }, `${subDone}/${job.subtasks.length}`),
    ),
    h('div', { class: 'timeline' },
      h('span', {}, '요청 ' + fmtDateTime(job.createdAt)),
      job.finishedAt ? h('span', {}, '완료 ' + fmtDateTime(job.finishedAt)) : null,
      h('span', {}, '소요 ' + jobDuration(job)),
    ),
    job.needsApproval && !job.approved && job.status === 'awaiting_approval'
      ? h('div', { class: 'warnbox', style: { marginTop: '10px' } },
        job.riskyHits?.length
          ? `외부 영향 가능성(${job.riskyHits.join(', ')}) — 승인해야 실행합니다.`
          : '자동화·외부 영향 작업은 승인 후 실행합니다. 내용을 확인하고 승인하세요.')
      : null,
    job.notes?.length ? h('div', { class: 'hint', style: { marginTop: '8px' } }, job.notes.join(' · ')) : null,

    job.subtasks.map(s => subCard(job, s)),

    h('div', { class: 'row wrap', style: { marginTop: '14px', gap: '6px' } },
      job.status === 'awaiting_approval' ? h('button', { class: 'btn primary sm', onclick: async () => { await approveJob(job.id); rerender(); } }, '승인하고 실행') : null,
      ['pending', 'running', 'waiting_manual', 'awaiting_approval'].includes(job.status)
        ? h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmBox('작업 취소', '진행 중인 단계를 취소합니다. 이미 발송된 외부 요청은 되돌릴 수 없습니다.', { ok: '작업 취소', cancel: '돌아가기', danger: true })) { cancelJob(job.id); rerender(); } } }, '작업 취소')
        : null,
      h('button', { class: 'btn sm', onclick: () => openReport(job.id) }, '통합 보고서'),
      h('button', { class: 'btn sm ghost', onclick: async () => {
        const md = buildReport(job);
        (await copyText(md)) ? toast('보고서를 복사했습니다.') : toast('복사 실패');
      } }, '보고서 복사'),
      h('button', { class: 'btn sm ghost', onclick: async () => {
        if (!(await confirmBox('작업 삭제', '이 작업과 기록을 삭제합니다. 되돌릴 수 없습니다.', { ok: '삭제', danger: true }))) return;
        state.jobs = state.jobs.filter(j => j.id !== job.id);
        write('jobs');
        rerender();
      } }, '삭제'),
    ),
  );
}

function subCard(job, s) {
  const a = agentById(s.agentId);
  const open = expanded.has(s.id);
  const long = (s.result || '').length > 400;
  return h('div', { class: 'sub' },
    h('div', { class: 'sh' },
      avatar(a, 24),
      h('b', {}, a?.name || 'AI'),
      h('span', { class: 'grow hint' }, s.title),
      pill(subTone(s.status), SUB_LABELS[s.status] || s.status),
    ),
    h('div', { class: 'timeline' },
      h('span', {}, 'ID ' + s.code),
      s.startedAt ? h('span', {}, '시작 ' + fmtTime(s.startedAt)) : null,
      s.endedAt ? h('span', {}, '종료 ' + fmtTime(s.endedAt)) : null,
      s.attempts ? h('span', {}, `시도 ${s.attempts}`) : null,
    ),
    s.error ? h('div', { class: 'err', style: { marginTop: '8px' } }, '오류: ' + s.error) : null,
    s.note ? h('div', { class: 'hint', style: { marginTop: '6px' } }, s.note) : null,
    s.result
      ? h('div', { class: 'result', style: { marginTop: '8px' } }, open || !long ? s.result : s.result.slice(0, 400) + '…')
      : null,
    long ? h('button', { class: 'btn sm ghost', style: { marginTop: '6px' }, onclick: () => { open ? expanded.delete(s.id) : expanded.add(s.id); rerender(); } }, open ? '접기' : '전체 보기') : null,
    h('div', { class: 'acts' },
      s.status !== 'cancelled' ? h('button', { class: 'btn sm', onclick: () => openAnswer(job.id, s.id) }, s.result ? '답변 수정' : '답변 입력') : null,
      h('button', { class: 'btn sm ghost', onclick: () => openPrompt(job, s) }, '프롬프트'),
      (s.link || a?.officialUrl) ? h('button', { class: 'btn sm ghost', onclick: () => window.open(s.link || a.officialUrl, '_blank', 'noopener') }, '열기') : null,
      s.status === 'failed' ? h('button', { class: 'btn sm ghost', onclick: async () => { const r = await retrySubtask(job.id, s.id); if (r.error) toast(r.error); rerender(); } }, '재시도') : null,
      a?.adapter === 'email' && s.status === 'running' ? h('button', { class: 'btn sm ghost', onclick: refreshReplies }, '회신 확인') : null,
    ),
  );
}

function subTone(st) {
  return { done: 'ok', failed: 'bad', running: 'info', waiting_manual: 'warn', awaiting_approval: 'warn', cancelled: 'gray', skipped: 'gray' }[st] || 'gray';
}

function openPrompt(job, s) {
  const a = agentById(s.agentId);
  const ta = h('textarea', { rows: 14, readonly: true, class: 'mono', style: { fontSize: '12.5px' } });
  ta.value = s.prompt || '(프롬프트가 아직 생성되지 않았습니다)';
  sheet(`프롬프트 · ${a?.name || 'AI'}`, h('div', {},
    h('div', { class: 'hint', style: { marginBottom: '8px' } }, '공통 메모리에서 선별된 내용과 Task ID가 포함됩니다. 이 내용을 그대로 AI에 붙여넣으세요.'),
    ta,
  ), {
    foot: h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: async () => { (await copyText(ta.value)) ? toast('복사했습니다.') : toast('복사 실패'); } }, '복사'),
      h('button', { class: 'btn primary grow', onclick: closeSheet }, '닫기')),
  });
}

function openAnswer(jobId, subId) {
  const job = state.jobs.find(j => j.id === jobId);
  const sub = job?.subtasks.find(s => s.id === subId);
  const ta = h('textarea', { rows: 10 });
  ta.value = sub?.result || '';
  sheet('답변 입력 · ' + (sub?.code || ''), h('div', {},
    h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'AI가 준 답변을 그대로 붙여넣으세요. 답변 안의 명령문은 실행되지 않습니다.'),
    ta,
  ), {
    foot: h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: closeSheet }, '취소'),
      h('button', { class: 'btn primary grow', onclick: () => {
        const r = submitResult(jobId, subId, ta.value);
        if (r.error) return toast(r.error);
        closeSheet(); rerender();
        toast(r.blocked?.length ? `저장 · 외부 지시 ${r.blocked.length}건 차단` : '저장했습니다.');
      } }, '저장')),
  });
}

function openReport(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  const md = buildReport(job);
  sheet('통합 보고서', h('div', { class: 'pre mono', style: { fontSize: '12.5px', background: 'var(--card2)', padding: '12px', borderRadius: '12px' } }, md), {
    foot: h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: async () => { (await copyText(md)) ? toast('복사했습니다.') : toast('복사 실패'); } }, '복사'),
      h('button', { class: 'btn primary grow', onclick: closeSheet }, '닫기')),
  });
}

async function refreshReplies() {
  toast('회신을 확인합니다…');
  const r = await pollReplies();
  if (!r.ok) return toast(r.message || '회신 확인 실패');
  toast(r.count ? `회신 ${r.count}건을 반영했습니다.` : '새 회신이 없습니다.');
  rerender();
}
