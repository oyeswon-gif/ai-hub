/* 저장소: localStorage + v0.2/v0.3.1 → v0.9 마이그레이션 */
import { uid, nowISO, dayKey, monthKey, hash } from './util.js';
import { DEFAULT_AGENTS, DEFAULT_RULES } from './seed.js';

const P = 'aihub:';
export const SCHEMA = 3;
export const VERSION = '0.9.0';

export const CATEGORIES = [
  { id: 'profile', label: '사용자 기본 정보', auto: false },
  { id: 'preference', label: '사용자 선호도', auto: false },
  { id: 'schedule', label: '개인 일정', auto: false },
  { id: 'travel', label: '여행 계획', auto: false },
  { id: 'project', label: '프로젝트 정보', auto: false },
  { id: 'rules', label: '업무 지시 규칙', auto: false },
  { id: 'agentLog', label: 'AI별 작업 이력', auto: true },
  { id: 'result', label: '이전 업무 결과', auto: true },
  { id: 'routine', label: '반복 작업 정보', auto: true },
  { id: 'setting', label: '사용자 설정', auto: true },
];
export const catLabel = id => CATEGORIES.find(c => c.id === id)?.label || id;

export const DEFAULT_SETTINGS = {
  caps: { dailyCalls: 40, monthlyCalls: 600, perJobSteps: 8, maxRetries: 2, dedupeSeconds: 90, warnRatio: 0.8 },
  timeouts: { dispatchMs: 25000, testMs: 12000 },
  gas: { url: '', token: '' },
  notify: { browser: false, onDone: true, onFail: true, onApproval: true },
  includeSensitive: false,
  automationEnabled: true,
  theme: 'auto',
  reduceMotion: false,
};

export const state = {
  meta: null,
  agents: [],
  jobs: [],
  memory: { items: [], projects: [], shares: {} },
  automation: { rules: [], runs: [] },
  usage: { days: {}, months: {}, ledger: [] },
  notices: [],
  bridge: { tasks: {}, lastPoll: null },
  settings: structuredClone(DEFAULT_SETTINGS),
};

const readRaw = k => {
  try { return JSON.parse(localStorage.getItem(P + k)); } catch { return null; }
};
const readLegacy = k => {
  try { return JSON.parse(localStorage.getItem('hub2:' + k)); } catch { return null; }
};
export function write(part) {
  try {
    localStorage.setItem(P + part, JSON.stringify(state[part]));
    return true;
  } catch (e) {
    window.dispatchEvent(new CustomEvent('aihub:storage-error', { detail: String(e) }));
    return false;
  }
}
export function writeAll() {
  ['meta', 'agents', 'jobs', 'memory', 'automation', 'usage', 'notices', 'bridge', 'settings'].forEach(write);
}

function deepMerge(base, patch) {
  if (Array.isArray(base) || Array.isArray(patch) || typeof base !== 'object' || base === null) return patch ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) out[k] = deepMerge(base[k], v);
  return out;
}

function normalizeAgent(a) {
  return {
    id: a.id || uid('ag'),
    name: a.name || 'AI',
    service: a.service || a.name || 'AI',
    vendor: a.vendor || '',
    role: a.role || '개인 AI',
    keywords: a.keywords || '',
    officialUrl: a.officialUrl || a.url || '',
    icon: a.icon || '',
    color: a.color || '#4e5968',
    adapter: a.adapter || 'manual',
    config: a.config || {},
    capabilities: Array.isArray(a.capabilities) ? a.capabilities : [],
    auth: a.auth || 'none',
    autoCall: !!a.autoCall,
    autoCollect: !!a.autoCollect,
    enabled: a.enabled !== false,
    lastTest: a.lastTest || null,
    lastError: a.lastError || '',
    lastConnectedAt: a.lastConnectedAt || null,
    successCount: a.successCount || 0,
    failCount: a.failCount || 0,
    totalMs: a.totalMs || 0,
    verifiedReply: !!a.verifiedReply,
    limitDaily: Number(a.limitDaily) || 20,
    limitMonthly: Number(a.limitMonthly) || 300,
    usageNote: a.usageNote || '',
    research: a.research || null,
  };
}

/* v0.2 / v0.3.1 데이터 이전 */
function migrateLegacy() {
  const legacyAgents = readLegacy('agents');
  const legacyJobs = readLegacy('jobs');
  const legacyMemo = readLegacy('memo');
  const legacyCue = readLegacy('cueEmail');
  if (!legacyAgents && !legacyJobs && legacyMemo === null) return null;

  const migrated = structuredClone(DEFAULT_AGENTS);
  const byName = new Map(migrated.map(a => [a.name.toLowerCase(), a]));
  const idMap = new Map();

  (Array.isArray(legacyAgents) ? legacyAgents : []).forEach(la => {
    const key = String(la?.name || '').toLowerCase();
    const base = byName.get(key);
    if (base) {
      base.role = la.role || base.role;
      base.keywords = la.keys || base.keywords;
      base.officialUrl = la.url || base.officialUrl;
      base.lastConnectedAt = la.url ? nowISO() : base.lastConnectedAt;
      idMap.set(la.name, base.id);
    } else if (la?.name) {
      const na = normalizeAgent({
        name: la.name, service: la.name, role: la.role || '개인 AI', keywords: la.keys || '',
        officialUrl: la.url || '', color: la.color || '#4e5968', adapter: 'manual',
      });
      migrated.push(na);
      idMap.set(la.name, na.id);
    }
  });

  const cue = migrated.find(a => a.id === 'cue');
  if (cue && /^[a-z0-9._%+-]+@bot\.cue\.im$/i.test(legacyCue || '')) cue.config.address = legacyCue;

  const jobs = (Array.isArray(legacyJobs) ? legacyJobs : []).map(j => {
    const subs = (Array.isArray(j.items) ? j.items : []).map(it => {
      const agentId = idMap.get(it.name) || migrated.find(a => a.name === it.name)?.id || null;
      const answered = !!(it.result && String(it.result).trim());
      return {
        id: uid('st'),
        title: it.name + ' 전달',
        agentId,
        prompt: it.text || '',
        status: answered ? 'done' : 'waiting_manual',
        attempts: 0,
        startedAt: j.at || nowISO(),
        endedAt: answered ? (j.at || nowISO()) : null,
        error: '',
        result: it.result || '',
        auto: false,
        deps: [],
      };
    });
    const allDone = subs.length > 0 && subs.every(s => s.status === 'done');
    return {
      id: j.id || uid('job'),
      title: j.q || '(제목 없음)',
      mode: 'manual',
      purpose: 'legacy',
      createdAt: j.at || nowISO(),
      finishedAt: allDone ? (j.at || nowISO()) : null,
      status: allDone ? 'done' : 'waiting_manual',
      subtasks: subs,
      approved: true,
      needsApproval: false,
      cancelled: false,
      legacy: true,
      report: '',
    };
  });

  const memory = { items: [], projects: [], shares: {} };
  if (legacyMemo && String(legacyMemo).trim()) {
    memory.items.push({
      id: uid('mem'), category: 'profile', project: '기본', title: '이전 공통 메모리 (v0.3.1)',
      body: String(legacyMemo), tags: ['마이그레이션'], sensitivity: 'low',
      scope: 'all', source: 'user', createdAt: nowISO(), updatedAt: nowISO(),
    });
  }
  for (const a of migrated) memory.shares[a.id] = 'read';

  return { agents: migrated, jobs, memory, from: legacyJobs || legacyAgents ? 'v0.3.1' : 'v0.2' };
}

function ensureRules() {
  if (state.automation.rules && state.automation.rules.length) return;
  state.automation.rules = DEFAULT_RULES.map(r => ({
    id: uid('rule'), ...r, enabled: false, createdAt: nowISO(),
    lastRunAt: null, lastResult: '', nextAt: null, needsApproval: true,
  }));
  write('automation');
}

export function load() {
  const meta = readRaw('meta');
  if (meta && meta.schema === SCHEMA) {
    state.meta = meta;
    state.agents = (readRaw('agents') || []).map(normalizeAgent);
    state.jobs = readRaw('jobs') || [];
    state.memory = readRaw('memory') || { items: [], projects: [], shares: {} };
    state.automation = readRaw('automation') || { rules: [], runs: [] };
    state.usage = readRaw('usage') || { days: {}, months: {}, ledger: [] };
    state.notices = readRaw('notices') || [];
    state.bridge = readRaw('bridge') || { tasks: {}, lastPoll: null };
    state.settings = deepMerge(DEFAULT_SETTINGS, readRaw('settings') || {});
    ensureRules();
    return { migrated: false };
  }

  const legacy = migrateLegacy();
  if (legacy) {
    state.agents = legacy.agents.map(normalizeAgent);
    state.jobs = legacy.jobs;
    state.memory = legacy.memory;
    state.meta = { schema: SCHEMA, version: VERSION, createdAt: nowISO(), migratedFrom: legacy.from, migratedAt: nowISO(), legacyKept: true };
    ensureRules();
    writeAll();
    return { migrated: true, from: legacy.from };
  }

  state.meta = { schema: SCHEMA, version: VERSION, createdAt: nowISO(), migratedFrom: null };
  state.agents = structuredClone(DEFAULT_AGENTS).map(normalizeAgent);
  state.memory.shares = Object.fromEntries(state.agents.map(a => [a.id, 'read']));
  state.memory.projects = ['기본'];
  ensureRules();
  writeAll();
  return { migrated: false, fresh: true };
}

export const agentById = id => state.agents.find(a => a.id === id) || null;
export const enabledAgents = () => state.agents.filter(a => a.enabled);

export function usageToday(agentId = null) {
  const bucket = state.usage.days[dayKey()] || {};
  return agentId ? (bucket[agentId] || 0) : Object.values(bucket).reduce((a, b) => a + b, 0);
}
export function usageMonth(agentId = null) {
  const bucket = state.usage.months[monthKey()] || {};
  return agentId ? (bucket[agentId] || 0) : Object.values(bucket).reduce((a, b) => a + b, 0);
}

export function recordUsage(agentId, kind, meta = {}) {
  const d = dayKey(); const m = monthKey();
  state.usage.days[d] = state.usage.days[d] || {};
  state.usage.months[m] = state.usage.months[m] || {};
  if (kind === 'network') {
    state.usage.days[d][agentId] = (state.usage.days[d][agentId] || 0) + 1;
    state.usage.months[m][agentId] = (state.usage.months[m][agentId] || 0) + 1;
  }
  state.usage.ledger.unshift({ id: uid('u'), at: nowISO(), agentId, kind, ...meta });
  state.usage.ledger = state.usage.ledger.slice(0, 400);
  // 60일 이전 일별 기록 정리
  const cutoff = dayKey(new Date(Date.now() - 60 * 86400000));
  for (const k of Object.keys(state.usage.days)) if (k < cutoff) delete state.usage.days[k];
  write('usage');
}

export function recentDedupe(agentId, prompt) {
  const h = hash(`${agentId}|${prompt}`);
  const win = (state.settings.caps.dedupeSeconds || 90) * 1000;
  const hit = state.usage.ledger.find(e => e.hash === h && Date.now() - new Date(e.at).getTime() < win);
  return hit || null;
}

export function addNotice(type, title, body = '', extra = {}) {
  const n = { id: uid('n'), at: nowISO(), type, title, body, read: false, ...extra };
  state.notices.unshift(n);
  state.notices = state.notices.slice(0, 120);
  write('notices');
  return n;
}

export function markNoticesRead() {
  state.notices.forEach(n => { n.read = true; });
  write('notices');
}

export function exportBundle({ includeSecrets = false } = {}) {
  const settings = structuredClone(state.settings);
  if (!includeSecrets) settings.gas = { url: settings.gas?.url || '', token: '' };
  return {
    app: 'ai-hub', version: VERSION, schema: SCHEMA, exportedAt: nowISO(),
    agents: state.agents, jobs: state.jobs, memory: state.memory,
    automation: state.automation, settings, notices: state.notices,
    usage: { days: state.usage.days, months: state.usage.months },
  };
}

export function validateBundle(x) {
  if (!x || x.app !== 'ai-hub') return 'AI Hub 백업 파일이 아닙니다.';
  if (x.schema !== SCHEMA) return `스키마 버전이 다릅니다 (파일 ${x.schema ?? '?'} / 현재 ${SCHEMA}).`;
  if (!Array.isArray(x.agents) || !Array.isArray(x.jobs)) return '에이전트/작업 목록이 없습니다.';
  if (!x.memory || !Array.isArray(x.memory.items)) return '메모리 데이터가 없습니다.';
  if (!x.agents.every(a => typeof a.name === 'string' && typeof a.adapter === 'string')) return '에이전트 형식이 올바르지 않습니다.';
  return '';
}

export function importBundle(x, { keepSecret = true } = {}) {
  const err = validateBundle(x);
  if (err) throw new Error(err);
  const oldToken = state.settings.gas?.token || '';
  state.agents = x.agents.map(normalizeAgent);
  state.jobs = x.jobs;
  state.memory = x.memory;
  state.automation = x.automation || { rules: [], runs: [] };
  state.settings = deepMerge(DEFAULT_SETTINGS, x.settings || {});
  if (keepSecret && oldToken && !state.settings.gas.token) state.settings.gas.token = oldToken;
  state.notices = Array.isArray(x.notices) ? x.notices : [];
  if (x.usage) state.usage = { ...state.usage, days: x.usage.days || {}, months: x.usage.months || {} };
  state.meta.version = VERSION;
  writeAll();
}

export function deleteEverything() {
  ['meta', 'agents', 'jobs', 'memory', 'automation', 'usage', 'notices', 'bridge', 'settings'].forEach(k => localStorage.removeItem(P + k));
  // 이전 버전(v0.2/v0.3.1) 데이터도 함께 삭제해야 다시 이전되지 않는다
  ['agents', 'jobs', 'memo', 'cueEmail'].forEach(k => { try { localStorage.removeItem('hub2:' + k); } catch { /* noop */ } });
}

export function resetAgentsToDefaults() {
  const keep = new Map(state.agents.map(a => [a.id, a]));
  state.agents = structuredClone(DEFAULT_AGENTS).map(normalizeAgent).map(a => {
    const old = keep.get(a.id);
    if (!old) return a;
    return { ...a, enabled: old.enabled, config: { ...a.config, ...old.config }, lastTest: old.lastTest, lastError: old.lastError, verifiedReply: old.verifiedReply };
  });
  write('agents');
}
