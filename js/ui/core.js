/* UI 공통: 아이콘, 시트, 토스트, 배지 */
import { h } from '../util.js';

const P = {
  home: 'M3 10.5 12 3l9 7.5V21H3z M9.5 21v-6.5h5V21',
  chat: 'M4 5h16v11H9l-5 4z',
  jobs: 'M8 4h11v17H4V4h4 M9 2.5h6v4H9z M8 11h8 M8 15h8',
  agents: 'M3.5 3.5h7v7h-7z M13.5 3.5h7v7h-7z M3.5 13.5h7v7h-7z M13.5 13.5h7v7h-7z',
  memory: 'M4 4h6l2 3h8v13H4z M8 12h8 M8 16h5',
  bell: 'M6 9a6 6 0 0 1 12 0c0 4 1.5 5 2 6H4c.5-1 2-2 2-6 M10 19a2 2 0 0 0 4 0',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  sun: 'M12 7.5A4.5 4.5 0 1 0 12 16.5 4.5 4.5 0 0 0 12 7.5z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M5 19l1.5-1.5 M17.5 6.5 19 5',
  send: 'M4 12 20 4l-7 16-2.5-6.5z',
  plus: 'M12 5v14 M5 12h14',
  chevron: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  refresh: 'M20 11a8 8 0 1 0-2.3 6.3 M20 5v6h-6',
  copy: 'M9 9h10v11H9z M5 15V4h10',
  open: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',
  check: 'M4.5 12.5 9.5 17.5 20 6.5',
  close: 'M6 6l12 12 M18 6 6 18',
  play: 'M7 4.5 19 12 7 19.5z',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6',
  edit: 'M4 20h4l11-11-4-4L4 16z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M16 16l4 4',
  settings: 'M4 7h16 M4 12h16 M4 17h16 M8 4v6 M16 9v6 M10 14v6',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M9 12l2 2 4-4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l4 2',
  chart: 'M4 20V4 M4 20h16 M8 16v-4 M12 16V8 M16 16v-6',
  link: 'M10 14a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1 M14 10a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1',
  alert: 'M12 3 22 20H2z M12 9v5 M12 17v.5',
  spark: 'M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6z',
  download: 'M12 3v12 M7 11l5 5 5-5 M4 20h16',
  upload: 'M12 21V9 M7 13l5-5 5 5 M4 4h16',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  people: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2 20c0-3.3 2.7-5 6-5s6 1.7 6 5 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 15c2 .6 4 2 4 5',
  lock: 'M6 10h12v11H6z M8.5 10V7a3.5 3.5 0 0 1 7 0v3',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3.5 9h17 M3.5 15h17 M12 3c-3 3-3 15 0 18 M12 3c3 3 3 15 0 18',
  pause: 'M8 4v16 M16 4v16',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
};

export function icon(name, size = 22) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7'); svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', P[name] || P.spark);
  svg.append(path);
  return svg;
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2400);
}

/* 시트 */
let sheetRoot, sheetBody, onCloseCb;
export function sheet(title, body, { foot = null, onClose = null, id = '' } = {}) {
  sheetRoot = document.getElementById('sheet-root');
  onCloseCb = onClose;
  sheetRoot.replaceChildren();
  const close = () => closeSheet();
  const scrim = h('div', { class: 'scrim', onclick: close });
  sheetBody = h('div', { class: 'sheet-body', id: id || undefined }, body);
  const el = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-grab' }),
    h('div', { class: 'sheet-head' }, h('div', { class: 'h2' }, title), h('button', { class: 'iconbtn', onclick: close, 'aria-label': '닫기' }, icon('close', 20))),
    sheetBody,
    foot ? h('div', { class: 'sheet-foot' }, foot) : null,
  );
  sheetRoot.append(scrim, el);
  sheetRoot.classList.add('on');
  document.body.style.overflow = 'hidden';
  return sheetBody;
}
export function closeSheet() {
  const r = document.getElementById('sheet-root');
  if (!r) return;
  r.classList.remove('on');
  r.replaceChildren();
  document.body.style.overflow = '';
  const cb = onCloseCb; onCloseCb = null;
  if (cb) cb();
}
export const currentSheetBody = () => sheetBody;

export function confirmBox(title, message, { ok = '확인', cancel = '취소', danger = false } = {}) {
  return new Promise(resolve => {
    let settled = false;
    const done = v => { if (!settled) { settled = true; resolve(v); } };
    const foot = h('div', { class: 'row', style: { gap: '8px', width: '100%' } },
      h('button', { class: 'btn ghost grow', onclick: () => { done(false); closeSheet(); } }, cancel),
      h('button', { class: `btn ${danger ? 'danger' : 'primary'} grow`, onclick: () => { done(true); closeSheet(); } }, ok),
    );
    sheet(title, h('p', { class: 'sub', style: { padding: '4px 0 12px' } }, message), { foot, onClose: () => done(false) });
  });
}

export function pill(tone, label) {
  return h('span', { class: `pill ${tone}` }, h('span', { class: 'd' }), label);
}

export function statusPill(info) {
  return pill(info.tone, info.label);
}

export function avatar(agent, size = 34) {
  if (agent?.icon) {
    return h('img', { class: 'avatar', src: agent.icon, width: size, height: size, alt: '', loading: 'lazy' });
  }
  const el = h('div', { class: 'avatar letter', style: { width: `${size}px`, height: `${size}px`, background: agent?.color || '#4e5968' } }, (agent?.name || 'AI').slice(0, 1).toUpperCase());
  return el;
}

export function empty(text) {
  return h('div', { class: 'empty' }, text);
}

/** null/배열을 안전하게 붙입니다 (append는 배열을 문자열로 바꿈) */
export function mount(root, ...kids) {
  root.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
}

export function card(...kids) {
  return h('div', { class: 'card' }, ...kids);
}

export function sectionHead(title, action = null) {
  return h('div', { class: 'sect-head' }, h('div', { class: 'h2' }, title), action);
}

export function kv(k, v) {
  return h('dl', { class: 'kv' }, h('dt', {}, k), h('dd', {}, v));
}

export function labeled(label, input, hint = '') {
  return h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('div', { class: 'hint' }, hint) : null);
}
