/* 규칙 기반 업무 분석·분할·배정 (무료 LLM 없이 동작. AI 판단이 아니라 규칙임을 UI에 명시) */
import { state, agentById } from './store.js';
import { taskId, keywords } from './util.js';
import { isAuto, connState } from './gateway.js';

export const MODES = [
  { id: 'auto', label: '자동 분배', desc: '요청을 나눠 역할에 맞는 AI에 배정' },
  { id: 'single', label: '개별 실행', desc: '한 AI에게만 요청' },
  { id: 'parallel', label: '병렬 실행', desc: '여러 AI에게 동시에 요청' },
  { id: 'sequential', label: '순차 실행', desc: '앞 AI의 결과를 다음 AI에게 전달' },
  { id: 'collab', label: '협업', desc: '조사·작성·검증 역할을 나눠 취합' },
  { id: 'verify', label: '교차 검증', desc: '같은 요청을 여러 AI에 보내 비교' },
  { id: 'failover', label: '장애 대응', desc: '실패하면 다른 AI로 재배정' },
];
export const modeLabel = id => MODES.find(m => m.id === id)?.label || id;

const PURPOSES = [
  { id: 'research', label: '조사·분석', keys: ['조사', '알아봐', '리서치', '분석', '검색', '뉴스', '시장', '동향', '출처', '벤치마킹'] },
  { id: 'schedule', label: '일정·할 일', keys: ['일정', '캘린더', '약속', '할일', '할 일', '브리핑', '리마인더', '스케줄'] },
  { id: 'reservation', label: '예약·문의', keys: ['예약', '예매', '티켓', '전화', '문의', '호텔', '식당', '병원', '좌석'] },
  { id: 'purchase', label: '구매·비교', keys: ['구매', '주문', '쇼핑', '결제', '최저가', '가격', '할인', '쿠폰'] },
  { id: 'writing', label: '글쓰기', keys: ['글', '원고', '초안', '작성', '블로그', '스레드', '카드뉴스', '대본', '문구', '카피'] },
  { id: 'dev', label: '개발', keys: ['개발', '코드', '버그', '배포', '앱', 'api', '깃허브', '수정', '구현'] },
  { id: 'travel', label: '여행', keys: ['여행', '항공', '숙소', '나고야', '유럽', '일정표', '환전', '입국'] },
  { id: 'report', label: '정리·보고', keys: ['보고서', '정리', '요약', '취합', '리포트'] },
];

const RISKY = ['예약', '결제', '송금', '전화', '문자', '발송', '주문', '구매', '개인정보', '연락처', '예매', '예약 취소', '취소 요청'];

export function analyze(request) {
  const q = (request || '').toLowerCase();
  let best = { id: 'general', label: '일반 업무', score: 0 };
  for (const p of PURPOSES) {
    const score = p.keys.reduce((n, k) => n + (q.includes(k) ? 1 : 0), 0);
    if (score > best.score) best = { id: p.id, label: p.label, score };
  }
  const risky = RISKY.some(k => q.includes(k));
  return { purpose: best.id, label: best.label, needsApproval: risky, riskyHits: RISKY.filter(k => q.includes(k)) };
}

const TEMPLATES = {
  research: [['배경·현황 조사', '요청의 배경과 현황을 조사하고 확인된 사실과 출처를 정리'], ['옵션·대안 비교', '가능한 대안을 비교표 형태로 정리하고 추천과 이유를 제시']],
  schedule: [['일정·할 일 정리', '요청과 관련된 일정·할 일을 시간순으로 정리하고 빠진 준비물을 짚기']],
  reservation: [['가능 여부·조건 조사', '예약 가능 여부, 가격, 취소 조건을 먼저 조사'], ['예약 실행 준비(승인 후)', '확정된 조건으로 실행 절차를 준비하고 승인 전에는 실행하지 않기']],
  purchase: [['가격·재고 비교', '가격, 배송, 후기를 비교하고 총액 기준으로 추천'], ['구매 조건 확인', '쿠폰·카드 할인 적용 후 최종 결제액을 확인']],
  writing: [['자료·근거 정리', '글에 필요한 사실과 수치를 출처와 함께 정리'], ['초안 작성', '읽는 사람과 목적에 맞춰 초안을 작성'], ['검토·수정', '과장·추정을 걷어내고 사실과 다른 부분을 표시']],
  dev: [['요구·제약 정리', '요구사항과 기술 제약, 기존 구조와의 충돌 지점을 정리'], ['구현 계획', '단계별 구현·검증 계획과 위험 요소를 제시']],
  travel: [['일정·경비 점검', '일정, 이동 시간, 예산을 점검하고 빠진 준비를 확인'], ['현지 조건 확인', '운영 시간, 휴무, 날씨, 예약 필요 여부를 확인']],
  report: [['자료 취합', '흩어진 자료를 모아 핵심만 추리고 빠진 항목을 표시']],
  general: [['업무 분해', '요청을 실행 가능한 단계로 나누고 각 단계의 결과물을 정의']],
};

function scoreAgent(agent, text) {
  if (!agent.enabled) return -1;
  const hay = `${agent.role} ${agent.keywords} ${agent.capabilities.join(' ')}`.toLowerCase();
  const words = keywords(text);
  let s = 0;
  for (const w of words) if (hay.includes(w)) s += 2;
  if (agent.adapter === 'email' && connState(agent) !== 'needs_setup') s += 0.4;
  if (isAuto(agent)) s += 0.3;
  const st = connState(agent);
  if (['needs_setup', 'needs_auth', 'error', 'unlinked'].includes(st)) s -= 2.5; // 미설정 AI는 후순위
  return s;
}

function pickAgents(text, pool, n) {
  const ranked = pool.map(a => ({ a, s: scoreAgent(a, text) })).sort((x, y) => y.s - x.s);
  return ranked.map(x => x.a).slice(0, n);
}

export function plan(request, { mode = 'auto', agentIds = [] } = {}) {
  const a = analyze(request);
  const pool = state.agents.filter(x => x.enabled && (agentIds.length === 0 || agentIds.includes(x.id)));
  if (!pool.length) return { error: '사용 가능한 AI가 없습니다. AI 관리에서 활성화하세요.' };
  const cap = state.settings.caps.perJobSteps;
  const notes = [];

  const mk = (title, instruction, agentId, deps = [], fallbackIds = []) => ({
    id: taskId(), title, instruction, agentId, deps, fallbackIds,
    code: taskId(), status: 'pending', attempts: 0, result: '', error: '', auto: false,
    startedAt: null, endedAt: null, prompt: '', link: '', note: '',
  });

  let subtasks = [];
  if (mode === 'single') {
    const ag = pool.find(x => x.id === agentIds[0]) || pickAgents(request, pool, 1)[0];
    subtasks = [mk(a.label + ' 요청', request, ag.id)];
  } else if (mode === 'parallel' || mode === 'verify' || mode === 'failover') {
    if (mode === 'failover') {
      const primary = (agentIds.length ? pool.find(x => x.id === agentIds[0]) : pickAgents(request, pool, 1)[0]) || pool[0];
      const order = { bidirectional: 0, semi_auto: 1, manual: 2, needs_auth: 3, needs_setup: 4, unlinked: 5, error: 6 };
      const others = state.agents.filter(x => x.enabled && x.id !== primary.id)
        .sort((x, y) => (order[connState(x)] ?? 9) - (order[connState(y)] ?? 9));
      const fallback = others.map(x => x.id);
      subtasks = [mk('기본 실행 · ' + primary.name, request, primary.id, [], fallback)];
      if (!fallback.length) notes.push('대체 AI가 없어 장애 대응은 재시도까지만 동작합니다.');
    } else {
      const chosen = (agentIds.length ? pool.filter(x => agentIds.includes(x.id)) : pickAgents(request, pool, mode === 'parallel' ? 3 : 2));
      const list = chosen.length ? chosen : pool.slice(0, 1);
      subtasks = list.map(ag => mk(mode === 'verify' ? '교차 검증' : a.label, request, ag.id));
      if (mode === 'verify') notes.push('교차 검증은 규칙 기반 유사도 비교입니다. AI 판정이 아닙니다.');
    }
  } else if (mode === 'sequential') {
    const list = (agentIds.length ? pool.filter(x => agentIds.includes(x.id)) : pickAgents(request, pool, 2));
    const seq = list.length >= 2 ? list : [...list, ...pickAgents(request, pool, 2).filter(x => !list.includes(x))];
    subtasks = seq.slice(0, Math.min(3, cap)).map((ag, i, arr) => mk(
      i === 0 ? '1단계 · ' + a.label : `${i + 1}단계 · 이전 결과 이어받기`,
      request, ag.id, i === 0 ? [] : ['prev'], []
    ));
  } else if (mode === 'collab') {
    const list = (agentIds.length >= 2 ? pool.filter(x => agentIds.includes(x.id)) : pickAgents(request, pool, 3));
    const roles = [['조사', '필요한 정보·사실을 조사해 출처와 함께 정리'], ['작성', '조사 결과를 바탕으로 사용할 수 있는 결과물 초안 작성'], ['검증', '초안의 사실 오류·과장·빠진 조건을 지적']];
    subtasks = roles.slice(0, Math.max(2, Math.min(3, list.length || 3))).map(([r, ins], i) => {
      const ag = list[i] || list[list.length - 1];
      return mk(`${r} · ${ag?.name || 'AI'}`, ins, ag?.id, i === 0 ? [] : ['prev']);
    });
  } else {
    const tpl = TEMPLATES[a.purpose] || TEMPLATES.general;
    const n = Math.min(tpl.length, cap, Math.max(1, pool.length));
    subtasks = tpl.slice(0, n).map(([t, ins]) => mk(t, ins, null));
    const used = new Set();
    subtasks.forEach(s => {
      const cand = pickAgents(request + ' ' + s.instruction, pool, pool.length).filter(x => !used.has(x.id));
      const ag = cand[0] || pickAgents(s.instruction, pool, 1)[0];
      s.agentId = ag.id; used.add(ag.id);
    });  }

  return { purpose: a, mode, subtasks: subtasks.filter(Boolean), needsApproval: a.needsApproval, notes, ruleBased: true };
}

export function buildPrompt(job, sub, agent, { memoryBlock = '', previous = '' } = {}) {
  const L = [];
  L.push(`[AI Hub · ${modeLabel(job.mode)} · ${sub.code}]`);
  L.push(`전체 요청: ${job.title}`);
  L.push(`이번 단계: ${sub.title}`);
  if (sub.instruction) L.push(`지시: ${sub.instruction}`);
  if (agent) L.push(`담당: ${agent.name} (${agent.role})`);
  if (previous) L.push('', '앞 단계 결과:', previous.slice(0, 2400));
  if (memoryBlock) L.push('', '승인된 공통 메모리(참고용):', memoryBlock);
  L.push('', '작성 규칙:',
    '- 확인된 사실과 추정을 구분해 주세요.',
    '- 예약·결제·외부 발송은 사용자 승인 전에 실행하지 말고 준비만 해 주세요.',
    '- 답변 첫 줄에 이 Task ID를 그대로 적어 주세요: ' + sub.code);
  return L.join('\n');
}

export function compareSubResults(subs) {
  const done = subs.filter(s => s.status === 'done' && s.result.trim());
  if (done.length < 2) return { comparable: false, rows: [] };
  const rows = done.map(s => ({
    agentId: s.agentId,
    length: s.result.length,
    lines: s.result.split('\n').filter(Boolean).length,
    overlap: 0,
  }));
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < rows.length; j++) {
      if (i === j) continue;
      const A = new Set(keywords(done[i].result));
      const B = new Set(keywords(done[j].result));
      let inter = 0; for (const w of A) if (B.has(w)) inter++;
      rows[i].overlap = Math.max(rows[i].overlap, Math.round((inter / Math.max(1, A.size)) * 100));
    }
  }
  return { comparable: true, rows, agreement: Math.round(rows.reduce((n, r) => n + r.overlap, 0) / rows.length) };
}
