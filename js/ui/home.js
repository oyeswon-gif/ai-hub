/* 홈 — 통합 입력, 연결된 AI, 진행 중 작업, 빠른 실행, 최근 작업 */
import { state } from '../store.js';
import { MODES, modeLabel } from '../planner.js';
import { connInfo } from '../gateway.js';
import { activeJobs, JOB_LABELS, createJob, startJob } from '../orchestrator.js';
import { summary as usageSummary } from '../limits.js';
import { h, fmtTime, pct } from '../util.js';
import { icon, sheet, toast, pill, avatar, empty, sectionHead, closeSheet, mount } from './core.js';
import { setScreen, rerender } from './nav.js';
import { nextSummary, describe } from '../automation.js';

let mode = 'auto';
let chosen = new Set();

export function render(root) {
  const connected = state.agents.filter(a => a.enabled);
  const errs = connected.filter(a => ['error', 'needs_auth', 'needs_setup'].includes(connInfo(a).id));
  const active = activeJobs();
  const usage = usageSummary();

  mount(root,
    h('section', { class: 'hero' },
      h('div', { class: 'h1' }, '무엇을 도와드릴까요?'),
      h('p', { class: 'sub', style: { marginTop: '6px' } }, '여러 AI에게 한 번에 지시하고, 결과는 한곳에서 받습니다.'),
    ),
    composer(),
    errs.length ? h('div', { class: 'warnbox', style: { marginTop: '12px' } },
      `${errs.length}개 AI 연결을 확인하세요 · ${errs.map(a => a.name).join(', ')}`) : null,

    h('div', { class: 'sect' },
      sectionHead('연결된 AI', h('button', { class: 'btn sm ghost', onclick: () => setScreen('agents') }, '관리')),
      h('div', { class: 'ai-grid' }, connected.length ? connected.map(agentCard) : [empty('등록된 AI가 없습니다.')]),
    ),

    h('div', { class: 'sect' },
      sectionHead('진행 중인 작업', active.length ? h('button', { class: 'btn sm ghost', onclick: () => setScreen('jobs') }, '전체') : null),
      active.length
        ? h('div', { class: 'rows' }, active.slice(0, 3).map(j => h('button', { class: 'rrow', onclick: () => setScreen('jobs', { jobFocus: j.id }) },
          h('div', { class: 'grow' },
            h('div', { class: 't' }, j.title),
            h('div', { class: 's' }, `${modeLabel(j.mode)} · ${JOB_LABELS[j.status]} · ${j.subtasks.length}단계`)),
          icon('chevron', 16),
        )))
        : h('div', { class: 'card tight' }, h('div', { class: 'sub' }, '진행 중인 작업이 없습니다.')),
    ),

    h('div', { class: 'sect' },
      sectionHead('빠른 실행'),
      h('div', { class: 'quicklist' },
        quick('spark', '매일 아침 일정·할 일 브리핑', '오늘 일정과 할 일을 정리하고 빠진 준비물을 알려줘', 'auto'),
        quick('chart', '여행 준비 상황 점검', '나고야 여행 준비 상황을 점검하고 남은 할 일을 정리해줘', 'auto'),
        quick('search', '상품 가격 비교', '같은 상품의 최저가와 배송비를 비교해줘', 'parallel'),
        h('button', { onclick: openAutomation }, h('span', { class: 'qi' }, icon('clock', 18)),
          h('div', { class: 'grow' }, h('div', {}, '자동화'), h('div', { class: 'hint' }, nextSummary())),
          icon('chevron', 16)),
      ),
    ),

    h('div', { class: 'sect' },
      sectionHead('최근 작업', state.jobs.length ? h('button', { class: 'btn sm ghost', onclick: () => setScreen('jobs') }, '전체') : null),
      state.jobs.length
        ? h('div', { class: 'rows' }, state.jobs.slice(0, 3).map(j => h('button', { class: 'rrow', onclick: () => setScreen('jobs', { jobFocus: j.id }) },
          h('div', { class: 'grow' },
            h('div', { class: 't' }, j.title),
            h('div', { class: 's' }, `${fmtTime(j.createdAt)} · ${JOB_LABELS[j.status] || j.status}`)),
          icon('chevron', 16),
        )))
        : empty('아직 작업이 없습니다.'),
    ),

    h('div', { class: 'sect' },
      h('div', { class: 'card tight' },
        h('div', { class: 'row between' },
          h('div', { class: 'h3' }, '오늘 자동 호출'),
          h('div', { class: 'mono', style: { color: 'var(--ink2)' } }, `${usage.dailyUsed} / ${usage.dailyCap}`)),
        h('div', { class: 'progress', style: { marginTop: '10px' } }, h('i', { style: { width: pct(usage.dailyUsed, usage.dailyCap) + '%', background: usage.stopped ? 'var(--red)' : 'var(--blue)' } })),
        h('div', { class: 'hint', style: { marginTop: '8px' } }, usage.stopped ? '한도에 도달해 자동 호출이 멈췄습니다.' : `이번 달 ${usage.monthlyUsed} / ${usage.monthlyCap} · 한도 도달 시 자동 중단`),
      ),
    ),
  );
}

function composer() {
  const ta = h('textarea', { id: 'ask', rows: 3, placeholder: '업무를 적으면 역할에 맞는 AI로 나눠 보냅니다.' });
  const send = h('button', { class: 'send', 'aria-label': '업무 시작', disabled: true, onclick: () => run() }, icon('send', 20));
  ta.addEventListener('input', () => { send.disabled = !ta.value.trim(); });
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); }
  });
  function run() {
    const text = ta.value.trim();
    if (!text) return toast('요청 내용을 입력하세요.');
    const res = createJob({ request: text, mode, agentIds: [...chosen] });
    if (res.error) return toast(res.error);
    ta.value = ''; send.disabled = true;
    setScreen('jobs', { jobFocus: res.job.id });
    startJob(res.job.id).then(r => {
      if (r?.needsApproval) toast('외부 영향 가능성이 있어 승인 후 실행합니다.');
    });
  }
  return h('section', { class: 'card composer' },
    ta,
    h('div', { class: 'composer-bar' },
      h('button', { class: 'modebtn', onclick: openModeSheet },
        h('span', {}, modeLabel(mode) + (chosen.size ? ` · ${chosen.size}개` : '')),
        icon('down', 16)),
      send,
    ),
    h('div', { class: 'hint', style: { marginTop: '8px' } }, '규칙 기반 분배입니다 · LLM 판단 아님 · 실행 전 확인'),
  );
}

function agentCard(a) {
  const info = connInfo(a);
  return h('button', { class: 'ai-card', onclick: () => setScreen('agents', { chatAgentId: a.id }) },
    h('div', { class: 'top' }, avatar(a, 34),
      h('div', { class: 'grow' }, h('div', { class: 'nm' }, a.name), h('div', { class: 'rl' }, a.role))),
    pill(info.tone, info.label),
  );
}

function quick(ic, title, prompt, m) {
  return h('button', { onclick: () => {
    const res = createJob({ request: prompt, mode: m });
    if (res.error) return toast(res.error);
    setScreen('jobs', { jobFocus: res.job.id });
    startJob(res.job.id);
  } },
  h('span', { class: 'qi' }, icon(ic, 18)),
  h('div', { class: 'grow' }, h('div', {}, title), h('div', { class: 'hint' }, modeLabel(m))),
  icon('chevron', 16));
}

export function openModeSheet() {
  const localMode = { v: mode };
  const localChosen = new Set(chosen);
  const list = h('div', { class: 'stack', style: { gap: '6px' } });
  const agentBox = h('div', { class: 'stack', style: { gap: '6px', marginTop: '10px' } });
  const draw = () => {
    list.replaceChildren(...MODES.map(m => h('button', {
      class: 'rrow', style: { borderRadius: '12px', background: localMode.v === m.id ? 'var(--blue-weak)' : 'transparent' },
      onclick: () => { localMode.v = m.id; draw(); },
    },
      h('div', { class: 'grow' }, h('div', { class: 't' }, m.label), h('div', { class: 's' }, m.desc)),
      localMode.v === m.id ? h('span', { style: { color: 'var(--blue)' } }, icon('check', 20)) : null,
    )));
    const needAgents = ['single', 'parallel', 'verify', 'sequential', 'collab', 'failover'].includes(localMode.v);
    agentBox.replaceChildren();
    if (!needAgents) return;
    agentBox.append(h('div', { class: 'flabel', style: { marginTop: '8px' } },
      localMode.v === 'single' ? '담당 AI (1개)' : '참여 AI (여러 개 선택 가능)'));
    agentBox.append(h('div', { class: 'chips', style: { flexWrap: 'wrap', overflow: 'visible' } },
      state.agents.filter(a => a.enabled).map(a => {
        const on = localChosen.has(a.id);
        return h('button', {
          class: 'chip', 'aria-pressed': String(on),
          onclick: () => {
            if (localMode.v === 'single') { localChosen.clear(); localChosen.add(a.id); }
            else if (on) localChosen.delete(a.id); else localChosen.add(a.id);
            draw();
          },
        }, a.name);
      })));
  };
  draw();
  sheet('실행 방식', h('div', {}, list, agentBox, h('p', { class: 'hint', style: { marginTop: '14px' } },
    '수동 AI는 "수동 작업 대기"로 표시되고 자동 실행되지 않습니다.')), {
    foot: h('button', { class: 'btn primary block', onclick: () => {
      mode = localMode.v; chosen = localChosen; closeSheet(); rerender();
    } }, '적용'),
    onClose: () => rerender(),
  });
}

function openAutomation() {
  import('./automation-screen.js').then(m => m.open());
}

export { mode as currentMode };
