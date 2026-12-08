/* 자동화 — 매일/매주/간격 실행, 이력, 중복 방지. 앱이 열려 있을 때 도는 구조(한계 명시). */
import { state, write } from './store.js';
import { uid, nowISO, fmtDateTime } from './util.js';
import { createJob, startJob } from './orchestrator.js';
import { push } from './notify.js';

const WD = ['일', '월', '화', '수', '목', '금', '토'];

export function describe(rule) {
  if (rule.type === 'daily') return `매일 ${rule.time}`;
  if (rule.type === 'weekly') return `매주 ${WD[rule.day]}요일 ${rule.time}`;
  if (rule.type === 'interval') return `${rule.hours}시간마다`;
  if (rule.type === 'afterJob') return '이전 작업 완료 후';
  return '수동 실행';
}

export function nextRun(rule, from = new Date()) {
  if (rule.type === 'daily') {
    const [hh, mm] = (rule.time || '08:00').split(':').map(Number);
    const d = new Date(from); d.setHours(hh, mm, 0, 0);
    if (d <= from) d.setDate(d.getDate() + 1);
    return d.toISOString();
  }
  if (rule.type === 'weekly') {
    const [hh, mm] = (rule.time || '08:00').split(':').map(Number);
    const d = new Date(from); d.setHours(hh, mm, 0, 0);
    let add = ((rule.day ?? 1) - d.getDay() + 7) % 7;
    if (add === 0 && d <= from) add = 7;
    d.setDate(d.getDate() + add);
    return d.toISOString();
  }
  if (rule.type === 'interval') {
    const base = rule.lastRunAt ? new Date(rule.lastRunAt) : from;
    return new Date(base.getTime() + (rule.hours || 6) * 3600000).toISOString();
  }
  return null;
}

export function saveRule(data) {
  const base = {
    name: data.name?.trim() || '새 자동화',
    type: data.type || 'daily',
    time: data.time || '08:00',
    day: Number(data.day ?? 1),
    hours: Number(data.hours) || 6,
    prompt: data.prompt || '',
    mode: data.mode || 'auto',
    agentIds: data.agentIds || [],
    project: data.project || '기본',
    enabled: data.enabled !== false,
    needsApproval: data.needsApproval !== false,
  };
  if (base.needsApproval === false) base.needsApproval = true; // 외부 영향 작업은 항상 승인 게이트
  if (data.id) {
    const r = state.automation.rules.find(x => x.id === data.id);
    if (!r) return null;
    Object.assign(r, base, { nextAt: nextRun({ ...r, ...base }) });
    write('automation');
    return r;
  }
  const rule = { id: uid('rule'), ...base, createdAt: nowISO(), lastRunAt: null, lastResult: '', nextAt: nextRun(base) };
  state.automation.rules.unshift(rule);
  write('automation');
  return rule;
}

export function deleteRule(id) {
  state.automation.rules = state.automation.rules.filter(r => r.id !== id);
  state.automation.runs = state.automation.runs.filter(r => r.ruleId !== id);
  write('automation');
}

export function toggleRule(id) {
  const r = state.automation.rules.find(x => x.id === id);
  if (!r) return;
  r.enabled = !r.enabled;
  r.nextAt = r.enabled ? nextRun(r) : null;
  write('automation');
}

export async function runNow(rule, { auto = false } = {}) {
  const slot = rule.nextAt || nowISO();
  if (auto && rule.lastSlot === slot) return { skipped: 'duplicate' };
  rule.lastSlot = slot;
  rule.lastRunAt = nowISO();
  rule.nextAt = nextRun(rule, new Date());
  const { job, error } = createJob({
    request: rule.prompt, mode: rule.mode, agentIds: rule.agentIds,
    project: rule.project, ruleId: rule.id, title: rule.name,
    requiresApproval: rule.needsApproval !== false,
  });
  const run = { id: uid('run'), ruleId: rule.id, at: nowISO(), jobId: job?.id || null, status: error ? 'failed' : 'created', error: error || '' };
  state.automation.runs.unshift(run);
  state.automation.runs = state.automation.runs.slice(0, 200);
  write('automation');
  if (error) { push('fail', '자동화 실패', `${rule.name}: ${error}`); return { error }; }
  if (!auto) {
    push('routine', '자동화 실행', `${rule.name} · ${rule.needsApproval ? '승인 대기로 열었습니다' : '실행을 시작했습니다'}`);
  } else {
    push('routine', '예약 자동화 실행', `${rule.name} · ${describe(rule)}`);
  }
  startJob(job.id);
  return { job };
}

/** 앱이 열려 있는 동안 60초마다 호출 */
export function tick() {
  if (!state.settings.automationEnabled) return 0;
  const now = Date.now();
  let n = 0;
  for (const rule of state.automation.rules) {
    if (!rule.enabled) continue;
    if (!rule.nextAt) { rule.nextAt = nextRun(rule); write('automation'); continue; }
    if (new Date(rule.nextAt).getTime() <= now) {
      runNow(rule, { auto: true });
      n++;
    }
  }
  return n;
}

export function dueCount() {
  const now = Date.now();
  return state.automation.rules.filter(r => r.enabled && r.nextAt && new Date(r.nextAt).getTime() <= now).length;
}

export function nextSummary() {
  const enabled = state.automation.rules.filter(r => r.enabled && r.nextAt).sort((a, b) => a.nextAt.localeCompare(b.nextAt));
  if (enabled.length) return `${enabled[0].name} · ${fmtDateTime(enabled[0].nextAt)}`;
  const total = state.automation.rules.length;
  return total ? `예시 ${total}개 꺼짐 · 켜서 사용` : '예약된 자동화 없음';
}

export const WEEKDAYS = WD;
