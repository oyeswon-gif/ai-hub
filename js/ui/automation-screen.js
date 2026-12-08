/* 자동화 화면(시트) — 규칙 관리, 실행 이력 */
import { state } from '../store.js';
import { MODES } from '../planner.js';
import { saveRule, deleteRule, toggleRule, runNow, describe, nextRun, WEEKDAYS, dueCount } from '../automation.js';
import { h, fmtDateTime } from '../util.js';
import { icon, sheet, toast, pill, closeSheet, confirmBox, labeled, empty } from './core.js';
import { rerender } from './nav.js';

export function open() {
  const body = h('div', {});
  const draw = () => {
    const rules = state.automation.rules;
    body.replaceChildren(
      h('p', { class: 'hint', style: { marginBottom: '10px' } },
        '매일·매주·간격 실행. 앱이 열려 있을 때 도는 구조라, 닫혀 있으면 다음 실행 때 밀린 예약 1회가 실행됩니다. 외부 발송·예약이 있는 작업은 항상 승인 대기로 열립니다.'),
      rules.length ? h('div', {}, rules.map(r => h('div', { class: 'card tight', style: { marginBottom: '8px' } },
        h('div', { class: 'row between' },
          h('div', { class: 'grow' },
            h('div', { class: 'row', style: { gap: '6px' } }, h('b', {}, r.name), r.enabled ? pill('ok', '켜짐') : pill('gray', '꺼짐')),
            h('div', { class: 'hint' }, `${describe(r)} · 다음 ${r.nextAt ? fmtDateTime(r.nextAt) : '—'}`),
            h('div', { class: 'hint' }, `${r.prompt.slice(0, 60)}${r.prompt.length > 60 ? '…' : ''}`)),
          h('button', { class: 'switch', role: 'switch', 'aria-checked': String(r.enabled), onclick: () => { toggleRule(r.id); draw(); } })),
        h('div', { class: 'row', style: { gap: '6px', marginTop: '10px', flexWrap: 'wrap' } },
          h('button', { class: 'btn sm', onclick: async () => { const x = await runNow(r); if (x.error) toast(x.error); else toast('실행했습니다.'); closeSheet(); rerender(); } }, '지금 실행'),
          h('button', { class: 'btn sm ghost', onclick: () => editRule(r, draw) }, '수정'),
          h('button', { class: 'btn sm ghost', onclick: async () => {
            if (!(await confirmBox('자동화 삭제', r.name + ' 규칙을 삭제합니다.', { ok: '삭제', danger: true }))) return;
            deleteRule(r.id); draw();
          } }, '삭제')),
      ))) : empty('등록된 자동화가 없습니다.'),
      h('button', { class: 'btn block', style: { marginTop: '6px' }, onclick: () => editRule(null, draw) }, '+ 자동화 추가'),
      h('div', { class: 'sect' },
        h('div', { class: 'sect-head' }, h('div', { class: 'h2' }, '실행 이력')),
        state.automation.runs.length ? h('div', { class: 'rows', style: { boxShadow: 'none' } }, state.automation.runs.slice(0, 12).map(run => {
          const rule = state.automation.rules.find(x => x.id === run.ruleId);
          return h('div', { class: 'rrow' },
            h('div', { class: 'grow' },
              h('div', { class: 't' }, rule?.name || '(삭제된 규칙)'),
              h('div', { class: 's' }, `${fmtDateTime(run.at)} · ${run.status === 'created' ? '작업 생성' : run.status}`)),
            run.jobId ? h('button', { class: 'btn sm ghost', onclick: () => { closeSheet(); import('./nav.js').then(n => n.setScreen('jobs', { jobFocus: run.jobId })); } }, '보기') : null);
        })) : empty('실행 이력이 없습니다.'),
      ),
    );
  };
  draw();
  sheet('자동화', body);
}

function editRule(rule, after) {
  const name = h('input', { type: 'text', value: rule?.name || '', placeholder: '예: 아침 일정 브리핑' });
  const type = h('select', {}, [['daily', '매일'], ['weekly', '매주'], ['interval', '간격']].map(([v, l]) => h('option', { value: v, selected: (rule?.type || 'daily') === v }, l)));
  const time = h('input', { type: 'time', value: rule?.time || '08:00' });
  const day = h('select', {}, WEEKDAYS.map((w, i) => h('option', { value: i, selected: Number(rule?.day ?? 1) === i }, w + '요일')));
  const hours = h('input', { type: 'number', min: '1', max: '72', value: String(rule?.hours || 6) });
  const mode = h('select', {}, MODES.map(m => h('option', { value: m.id, selected: (rule?.mode || 'auto') === m.id }, m.label)));
  const prompt = h('textarea', { rows: 4, placeholder: '예약 시 보낼 업무' }); prompt.value = rule?.prompt || '';
  const proj = h('input', { type: 'text', value: rule?.project || '기본' });
  const agents = new Set(rule?.agentIds || []);
  const agentBox = h('div', { class: 'chips', style: { flexWrap: 'wrap', overflow: 'visible' } },
    state.agents.filter(a => a.enabled).map(a => h('button', {
      class: 'chip', 'aria-pressed': String(agents.has(a.id)),
      onclick: e => { agents.has(a.id) ? agents.delete(a.id) : agents.add(a.id); e.currentTarget.setAttribute('aria-pressed', String(agents.has(a.id))); },
    }, a.name)));

  const sync = () => {
    const t = type.value;
    time.parentElement.style.display = t === 'interval' ? 'none' : '';
    day.parentElement.style.display = t === 'weekly' ? '' : 'none';
    hours.parentElement.style.display = t === 'interval' ? '' : 'none';
  };
  [type, time, day, hours].forEach(el => el.addEventListener('change', sync));
  sync();

  sheet(rule ? '자동화 수정' : '자동화 추가', h('div', {},
    labeled('이름', name),
    labeled('반복', type),
    h('div', { class: 'row', style: { gap: '8px' } }, labeled('시각', time), labeled('요일', day), labeled('간격(시간)', hours)),
    labeled('실행 방식', mode),
    labeled('참여 AI (선택)', agentBox),
    labeled('업무 내용', prompt),
    labeled('프로젝트', proj),
  ), {
    foot: h('button', { class: 'btn primary block', onclick: () => {
      if (!name.value.trim()) return toast('이름을 입력하세요.');
      if (!prompt.value.trim()) return toast('업무 내용을 입력하세요.');
      saveRule({
        id: rule?.id, name: name.value, type: type.value, time: time.value, day: Number(day.value),
        hours: Number(hours.value), mode: mode.value, prompt: prompt.value,
        agentIds: [...agents], project: proj.value.trim() || '기본',
        enabled: rule ? rule.enabled : true, needsApproval: true,
      });
      closeSheet(); after();
      toast('저장했습니다.');
    } }, '저장'),
  });
}
