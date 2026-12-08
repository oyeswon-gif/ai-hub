/* 알림 센터 */
import { state, markNoticesRead } from '../store.js';
import { h, fmtTime } from '../util.js';
import { icon, sheet, toast, empty, closeSheet } from './core.js';
import { setScreen, rerender } from './nav.js';

const TYPES = { done: '완료', fail: '실패', approval: '승인', connection: '연결', limit: '한도', routine: '자동화' };

export function openNotices() {
  const list = state.notices;
  sheet('알림', h('div', {},
    list.length ? h('div', {}, list.map(n => h('div', { class: 'card tight', style: { marginBottom: '8px' } },
      h('div', { class: 'row', style: { gap: '6px' } },
        h('span', { class: 'tag' }, TYPES[n.type] || n.type),
        !n.read ? h('span', { class: 'pill info' }, '새 알림') : null,
        h('span', { class: 'grow' }),
        h('span', { class: 'hint' }, fmtTime(n.at))),
      h('div', { style: { fontWeight: '700', marginTop: '4px' } }, n.title),
      n.body ? h('div', { class: 'hint', style: { marginTop: '2px' } }, n.body) : null,
      n.jobId ? h('button', { class: 'btn sm ghost', style: { marginTop: '8px' }, onclick: () => { closeSheet(); setScreen('jobs', { jobFocus: n.jobId }); } }, '작업 보기') : null,
    ))) : empty('알림이 없습니다.'),
  ), {
    foot: h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: () => { markNoticesRead(); rerender(); toast('모두 읽음 처리했습니다.'); } }, '모두 읽음'),
      h('button', { class: 'btn primary grow', onclick: () => { markNoticesRead(); closeSheet(); rerender(); } }, '닫기')),
    onClose: () => { markNoticesRead(); rerender(); },
  });
}
