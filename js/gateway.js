/* Agent Gateway — Adapter 선택, 연결 상태 판정, 연결 테스트, 성과 지표 */
import { state, write, agentById } from './store.js';
import { getAdapter, connLabel, connTone, ADAPTERS } from './adapters/index.js';
import { nowISO } from './util.js';

export function connState(agent) {
  if (!agent) return 'unlinked';
  if (!agent.enabled) return 'disabled';
  if (agent.lastTest && agent.lastTest.ok === false) return 'error';
  return getAdapter(agent.adapter).evaluate(agent);
}

export function connInfo(agent) {
  const st = connState(agent);
  if (st === 'disabled') return { id: st, label: '비활성', tone: 'gray' };
  return { id: st, label: connLabel(st), tone: connTone(st) };
}

export function isAuto(agent) {
  const m = getAdapter(agent.adapter).mode;
  return m === 'auto';
}

export async function testConnection(agent) {
  const ad = getAdapter(agent.adapter);
  const t0 = performance.now();
  let r;
  try {
    r = await ad.test(agent);
  } catch (e) {
    r = { ok: false, ms: Math.round(performance.now() - t0), message: String(e?.message || e) };
  }
  agent.lastTest = { ok: !!r.ok, at: nowISO(), ms: r.ms ?? Math.round(performance.now() - t0), message: r.message || '' };
  if (r.ok) {
    agent.lastConnectedAt = nowISO();
    agent.lastError = '';
  } else {
    agent.lastError = r.message || '연결 테스트 실패';
  }
  write('agents');
  return { ...r, agent };
}

export function recordOutcome(agent, ok, ms = 0, error = '') {
  if (!agent) return;
  if (ok) { agent.successCount = (agent.successCount || 0) + 1; agent.totalMs = (agent.totalMs || 0) + Math.max(0, ms); agent.lastConnectedAt = nowISO(); }
  else { agent.failCount = (agent.failCount || 0) + 1; agent.lastError = error || '실행 실패'; }
  write('agents');
}

export function metrics(agent) {
  const total = (agent.successCount || 0) + (agent.failCount || 0);
  const rate = total ? Math.round((agent.successCount / total) * 100) : null;
  const avg = agent.successCount ? Math.round(agent.totalMs / agent.successCount) : null;
  return { total, rate, avg };
}

export function gatewaySummary() {
  const counts = {};
  for (const a of state.agents) {
    const st = connState(a);
    counts[st] = (counts[st] || 0) + 1;
  }
  return counts;
}

export function adapterOptions() {
  return Object.values(ADAPTERS).map(a => ({ id: a.id, label: a.label, mode: a.mode, summary: a.summary }));
}

export function connectionList() {
  return state.agents.map(a => ({ agent: a, state: connState(a), info: connInfo(a), auto: isAuto(a), metric: metrics(a) }));
}

export function agentName(id) {
  return agentById(id)?.name || '알 수 없음';
}
