/* 무료 사용량·비용 보호: 일/월 호출 한도, 에이전트별 한도, 중복·재시도 제한 */
import { state, usageToday, usageMonth, recentDedupe, recordUsage } from './store.js';
import { agentById } from './store.js';

export function limitsOf(agent) {
  const c = state.settings.caps;
  return {
    daily: Math.min(agent?.limitDaily || c.dailyCalls, c.dailyCalls),
    monthly: Math.min(agent?.limitMonthly || c.monthlyCalls, c.monthlyCalls),
    perJob: c.perJobSteps,
    retries: c.maxRetries,
  };
}

export function check(agentId, { prompt = '', count = true } = {}) {
  const c = state.settings.caps;
  const gDay = usageToday();
  const gMonth = usageMonth();
  if (gDay >= c.dailyCalls) return { ok: false, reason: `오늘 자동 호출 한도(${c.dailyCalls}건)에 도달했습니다. 내일 다시 시도하세요.`, level: 'hard' };
  if (gMonth >= c.monthlyCalls) return { ok: false, reason: `이번 달 자동 호출 한도(${c.monthlyCalls}건)에 도달했습니다.`, level: 'hard' };
  if (agentId) {
    const a = agentById(agentId);
    const L = limitsOf(a);
    if (usageToday(agentId) >= L.daily) return { ok: false, reason: `${a?.name || 'AI'} 일일 한도(${L.daily}건)에 도달했습니다.`, level: 'hard' };
    if (usageMonth(agentId) >= L.monthly) return { ok: false, reason: `${a?.name || 'AI'} 월 한도(${L.monthly}건)에 도달했습니다.`, level: 'hard' };
  }
  if (count && prompt) {
    const dup = recentDedupe(agentId || 'global', prompt);
    if (dup) return { ok: false, reason: `같은 요청을 ${c.dedupeSeconds}초 안에 이미 보냈습니다(중복 방지).`, level: 'dup' };
  }
  const ratio = Math.max(gDay / c.dailyCalls, gMonth / c.monthlyCalls);
  return { ok: true, warn: ratio >= (c.warnRatio || 0.8), level: ratio >= (c.warnRatio || 0.8) ? 'warn' : 'ok' };
}

export function spend(agentId, meta = {}) {
  recordUsage(agentId, 'network', meta);
}

export function summary() {
  const c = state.settings.caps;
  const d = usageToday(); const m = usageMonth();
  return {
    dailyUsed: d, dailyCap: c.dailyCalls,
    monthlyUsed: m, monthlyCap: c.monthlyCalls,
    dailyPct: Math.min(100, Math.round((d / c.dailyCalls) * 100)),
    monthlyPct: Math.min(100, Math.round((m / c.monthlyCalls) * 100)),
    stopped: d >= c.dailyCalls || m >= c.monthlyCalls,
  };
}
