/* 공통 메모리 — 프로젝트 분리, AI별 공유 승인, 키워드 선별, 프롬프트 인젝션 방어 */
import { state, write, catLabel, agentById } from './store.js';
import { uid, nowISO, keywords, sanitizeExternal } from './util.js';

export const SHARE_LEVELS = [
  { id: 'none', label: '차단' },
  { id: 'read', label: '읽기 허용' },
];

export function shareOf(agentId) {
  return state.memory.shares[agentId] || 'read';
}
export function setShare(agentId, level) {
  state.memory.shares[agentId] = level;
  write('memory');
}

export function projects() {
  return ['전체', ...new Set(['기본', ...(state.memory.projects || []), ...state.memory.items.map(i => i.project)])];
}
export function addProject(name) {
  const n = (name || '').trim();
  if (!n) return false;
  state.memory.projects = [...new Set([...(state.memory.projects || []), n])];
  write('memory');
  return true;
}

export function items({ category = '', project = '', q = '' } = {}) {
  const needle = q.trim().toLowerCase();
  return state.memory.items
    .filter(i => (!category || i.category === category))
    .filter(i => (!project || project === '전체' || i.project === project))
    .filter(i => !needle || `${i.title} ${i.body} ${(i.tags || []).join(' ')}`.toLowerCase().includes(needle))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function saveItem(data) {
  const now = nowISO();
  if (data.id) {
    const it = state.memory.items.find(x => x.id === data.id);
    if (!it) return null;
    Object.assign(it, {
      category: data.category, project: data.project || '기본', title: data.title.trim(),
      body: data.body, tags: data.tags || [], sensitivity: data.sensitivity || 'low',
      scope: data.scope || 'all', updatedAt: now,
    });
    write('memory');
    return it;
  }
  const it = {
    id: uid('mem'), category: data.category, project: data.project || '기본',
    title: (data.title || '').trim() || '(제목 없음)', body: data.body || '',
    tags: data.tags || [], sensitivity: data.sensitivity || 'low', scope: data.scope || 'all',
    source: data.source || 'user', createdAt: now, updatedAt: now,
  };
  state.memory.items.unshift(it);
  prune();
  write('memory');
  return it;
}

export function deleteItem(id) {
  state.memory.items = state.memory.items.filter(i => i.id !== id);
  write('memory');
}

export function wipe(project = '') {
  state.memory.items = project ? state.memory.items.filter(i => i.project !== project) : [];
  write('memory');
}

function prune() {
  const auto = state.memory.items.filter(i => ['result', 'agentLog'].includes(i.category));
  if (auto.length > 200) {
    const drop = auto.sort((a, b) => (a.updatedAt || '').localeCompare(b.updatedAt || '')).slice(0, auto.length - 200);
    const ids = new Set(drop.map(d => d.id));
    state.memory.items = state.memory.items.filter(i => !ids.has(i.id));
  }
}

/** 관련 정보만 선별해 프롬프트 블록 생성 */
export function selectForPrompt(request, agentId) {
  if (!agentId) return { block: '', used: [], skipped: 'no-agent' };
  if (shareOf(agentId) === 'none') return { block: '', used: [], skipped: 'share-blocked' };
  const words = keywords(request);
  const scored = [];
  for (const it of state.memory.items) {
    if (it.scope !== 'all' && !(it.scope || []).includes(agentId)) continue;
    if (it.sensitivity === 'high' && !state.settings.includeSensitive) continue;
    const hay = `${it.title} ${it.body} ${(it.tags || []).join(' ')}`.toLowerCase();
    let s = 0;
    for (const w of words) if (hay.includes(w)) s += 1;
    if (it.category === 'rules') s += 0.5;
    if (['result', 'agentLog'].includes(it.category)) s -= 1.5; // 과거 결과는 후순위
    if (s > 0) scored.push({ it, s });
  }
  scored.sort((a, b) => b.s - a.s || (b.it.updatedAt || '').localeCompare(a.it.updatedAt || ''));
  let autoUsed = 0;
  const picked = [];
  for (const row of scored) {
    if (['result', 'agentLog'].includes(row.it.category)) {
      if (autoUsed >= 1) continue;
      autoUsed++;
    }
    picked.push(row);
    if (picked.length >= 5) break;
  }
  let block = '';
  const used = [];
  for (const { it } of picked) {
    const line = `- [${catLabel(it.category)}] ${it.title}: ${String(it.body).replace(/\s+/g, ' ').slice(0, 260)}`;
    if (block.length + line.length > 1500) break;
    block += (block ? '\n' : '') + line;
    used.push({ id: it.id, title: it.title, category: it.category });
  }
  return { block, used, skipped: picked.length ? '' : 'no-match' };
}

/** 외부 AI 답변을 메모리에 넣을 때 지시문을 무력화 */
export function ingestExternal(text) {
  const s = sanitizeExternal(text);
  return { body: s.text, blocked: s.blocked };
}

/** 작업 종료 시 이력·결과를 자동 메모리에 남긴다 */
export function logJob(job, { project = '기본' } = {}) {
  const ko = { done: '완료', failed: '실패', waiting_manual: '수동 대기', running: '진행 중', cancelled: '취소', pending: '대기', skipped: '건너뜀', awaiting_approval: '승인 대기' };
  const summary = job.subtasks.map(s => {
    const nm = agentById(s.agentId)?.name || 'AI';
    const st = ko[s.status] || s.status;
    return `${nm}: ${st}${s.result ? ` — ${String(s.result).replace(/\s+/g, ' ').slice(0, 160)}` : ''}`;
  }).join('\n');
  saveItem({
    category: 'result', project,
    title: job.title.slice(0, 60),
    body: `모드: ${job.mode}\n${summary}`,
    tags: ['자동기록'], sensitivity: 'low', source: 'auto',
  });
  saveItem({
    category: 'agentLog', project,
    title: `작업 이력 ${job.subtasks.length}건 · ${new Date(job.createdAt).toLocaleDateString('ko-KR')}`,
    body: job.subtasks.map(s => `${agentById(s.agentId)?.name || 'AI'} → ${ko[s.status] || s.status}`).join(', '),
    tags: ['자동기록'], sensitivity: 'low', source: 'auto',
  });
}
