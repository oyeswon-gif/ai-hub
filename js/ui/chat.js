/* 채팅 — 개별/그룹 대화, AI별 답변 구분, 통합 답변 */
import { state, agentById } from '../store.js';
import { modeLabel, MODES } from '../planner.js';
import { SUB_LABELS, JOB_LABELS, createJob, startJob, submitResult, buildReport } from '../orchestrator.js';
import { connInfo } from '../gateway.js';
import { h, copyText, fmtTime, fmtDateTime } from '../util.js';
import { icon, sheet, toast, pill, avatar, empty, closeSheet, mount } from './core.js';
import { ui, setScreen, rerender } from './nav.js';

let mode = 'auto';

export function render(root) {
  const agents = state.agents.filter(a => a.enabled);
  const filter = ui.chatAgentId || 'group';
  const jobs = state.jobs.filter(j => filter === 'group' || j.subtasks.some(s => s.agentId === filter)).slice(0, 15).reverse();

  mount(root,
    h('div', { class: 'chat-head' },
      h('div', { class: 'row between', style: { marginBottom: '8px' } },
        h('div', { class: 'h2' }, filter === 'group' ? '그룹 대화' : agentById(filter)?.name || 'AI'),
        h('button', { class: 'btn sm ghost', onclick: openModeSheet }, modeLabel(mode) + ' ▾')),
      h('div', { class: 'chips' },
        h('button', { class: 'chip', 'aria-pressed': String(filter === 'group'), onclick: () => setScreen('chat', { chatAgentId: null }) }, '전체 그룹'),
        agents.map(a => h('button', {
          class: 'chip', 'aria-pressed': String(filter === a.id),
          onclick: () => setScreen('chat', { chatAgentId: a.id }),
        }, a.name)),
      ),
    ),
    h('div', { class: 'msgs' },
      jobs.length ? jobs.map(jobView(filter)) : empty(filter === 'group' ? '첫 업무를 보내면 AI별 답변이 여기에 쌓입니다.' : '이 AI와의 대화가 없습니다.'),
    ),
    composer(filter),
  );
}

function jobView(filter) {
  return job => {
    const subs = job.subtasks.filter(s => filter === 'group' || s.agentId === filter);
    return h('div', { class: 'stack', style: { gap: '10px' } },
      h('div', { class: 'msg user' },
        h('div', { class: 'meta' }, `${fmtTime(job.createdAt)} · ${modeLabel(job.mode)}`),
        h('div', { class: 'pre' }, job.request)),
      subs.map(s => {
        const a = agentById(s.agentId);
        return h('div', { class: 'msg' },
          h('div', { class: 'meta' }, pill(statusTone(s.status), SUB_LABELS[s.status] || s.status), s.code),
          h('div', { class: 'bubble' },
            h('div', { class: 'who' }, avatar(a, 22), h('b', {}, a?.name || 'AI'), h('span', { class: 'hint' }, a?.role || '')),
            s.result ? h('div', { class: 'result' }, s.result)
              : h('div', { class: 'tasktext', style: { color: 'var(--muted)' } }, s.note || s.error || '아직 답변이 없습니다.'),
            h('div', { class: 'row wrap', style: { marginTop: '10px', gap: '6px' } },
              h('button', { class: 'btn sm', onclick: () => openAnswer(job.id, s.id) }, s.result ? '답변 수정' : '답변 입력'),
              h('button', { class: 'btn sm ghost', onclick: async () => { (await copyText(s.prompt)) ? toast('프롬프트를 복사했습니다.') : toast('복사에 실패했습니다.'); } }, '프롬프트 복사'),
              s.link || a?.officialUrl ? h('button', { class: 'btn sm ghost', onclick: () => window.open(s.link || a.officialUrl, '_blank', 'noopener') }, 'AI 열기') : null,
            ),
          ),
        );
      }),
      h('div', { class: 'row', style: { gap: '6px' } },
        h('button', { class: 'btn sm', onclick: () => openReport(job.id) }, '통합 답변'),
        h('button', { class: 'btn sm ghost', onclick: () => setScreen('jobs', { jobFocus: job.id }) }, '작업 상세'),
      ),
    );
  };
}

function composer(filter) {
  const ta = h('textarea', { rows: 1, placeholder: filter === 'group' ? '여러 AI에게 보낼 업무' : `${agentById(filter)?.name || 'AI'}에게 보낼 업무`, style: { minHeight: '44px', maxHeight: '140px', padding: '11px 13px' } });
  const send = h('button', { class: 'send', 'aria-label': '보내기', onclick: run }, icon('send', 18));
  ta.addEventListener('input', () => { send.disabled = !ta.value.trim(); });
  function run() {
    const text = ta.value.trim();
    if (!text) return;
    const res = createJob({ request: text, mode: filter === 'group' ? mode : 'single', agentIds: filter === 'group' ? [] : [filter] });
    if (res.error) return toast(res.error);
    ta.value = '';
    rerender();
    startJob(res.job.id).then(r => { if (r?.needsApproval) toast('승인 후 실행됩니다.'); });
  }
  return h('div', { class: 'card tight', style: { position: 'sticky', bottom: 'calc(66px + var(--safe-b))', marginTop: '14px', display: 'flex', gap: '8px', alignItems: 'flex-end', zIndex: '5' } },
    h('div', { class: 'grow' }, ta), send);
}

function statusTone(st) {
  return { done: 'ok', failed: 'bad', running: 'info', waiting_manual: 'warn', awaiting_approval: 'warn', cancelled: 'gray', skipped: 'gray' }[st] || 'gray';
}

function openAnswer(jobId, subId) {
  const job = state.jobs.find(j => j.id === jobId);
  const sub = job?.subtasks.find(s => s.id === subId);
  const ta = h('textarea', { rows: 8, placeholder: 'AI 답변을 붙여넣으세요. 외부 지시문은 자동 실행되지 않습니다.' });
  ta.value = sub?.result || '';
  const save = () => {
    const r = submitResult(jobId, subId, ta.value);
    if (r.error) return toast(r.error);
    closeSheet();
    toast(r.blocked?.length ? `저장했습니다. 외부 지시 ${r.blocked.length}건을 차단했습니다.` : '답변을 저장했습니다.');
    rerender();
  };
  sheet('답변 입력', h('div', {},
    h('div', { class: 'hint', style: { marginBottom: '8px' } }, '복사한 프롬프트를 AI에 붙여넣고 받은 답변을 그대로 넣으세요.'),
    ta,
  ), {
    foot: h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: closeSheet }, '취소'),
      h('button', { class: 'btn primary grow', onclick: save }, '저장')),
  });
}

function openReport(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  const md = job.report || buildReport(job);
  sheet('통합 답변', h('div', {},
    h('div', { class: 'row', style: { gap: '6px', marginBottom: '10px' } },
      pill(job.status === 'done' ? 'ok' : 'gray', JOB_LABELS[job.status] || job.status),
      h('span', { class: 'hint' }, `${fmtDateTime(job.createdAt)} · ${modeLabel(job.mode)}`)),
    h('div', { class: 'pre mono', style: { fontSize: '12.5px', background: 'var(--card2)', padding: '12px', borderRadius: '12px' } }, md),
  ), {
    foot: h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: async () => { (await copyText(md)) ? toast('복사했습니다.') : toast('복사 실패'); } }, '복사'),
      h('button', { class: 'btn primary grow', onclick: closeSheet }, '닫기')),
  });
}

function openModeSheet() {
  sheet('채팅 실행 방식', h('div', { class: 'stack', style: { gap: '4px' } },
    MODES.map(m => h('button', { class: 'rrow', style: { borderRadius: '12px' }, onclick: () => { mode = m.id; closeSheet(); rerender(); } },
      h('div', { class: 'grow' }, h('div', { class: 't' }, m.label), h('div', { class: 's' }, m.desc)),
      mode === m.id ? h('span', { style: { color: 'var(--blue)' } }, icon('check', 20)) : null)),
  ));
}
