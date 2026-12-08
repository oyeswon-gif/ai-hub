/* 화면 전환 상태 */
export const ui = { screen: 'home', chatAgentId: null, jobFocus: null, memProject: '전체', memCategory: '' };
let renderer = () => {};
export function setRenderer(fn) { renderer = fn; }
export function setScreen(s, opts = {}) {
  ui.screen = s;
  Object.assign(ui, opts);
  renderer();
  window.scrollTo({ top: 0 });
}
export function rerender() { renderer(); }
