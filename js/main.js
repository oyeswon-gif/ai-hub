/* AI Hub v0.9 — 진입점 */
import { load, state, write, VERSION } from './store.js';
import { ui, setRenderer, setScreen, rerender } from './ui/nav.js';
import { icon, toast } from './ui/core.js';
import { openNotices } from './ui/notices.js';
import * as home from './ui/home.js';
import * as chat from './ui/chat.js';
import * as jobs from './ui/jobs.js';
import * as agents from './ui/agents.js';
import * as memory from './ui/memory.js';
import { unreadCount } from './notify.js';
import { tick as automationTick } from './automation.js';
import { pollReplies } from './orchestrator.js';

const TABS = [
  ['home', '홈', 'home'],
  ['chat', '채팅', 'chat'],
  ['jobs', '작업', 'jobs'],
  ['agents', 'AI 관리', 'agents'],
  ['memory', '메모리', 'memory'],
];
const SCREENS = { home, chat, jobs, agents, memory };

const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
const bell = document.getElementById('bell');
const themeBtn = document.getElementById('theme');

function applyTheme() {
  const t = state.settings.theme || 'auto';
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  themeBtn.replaceChildren(icon(t === 'dark' ? 'sun' : 'moon', 21));
  themeBtn.setAttribute('aria-label', t === 'dark' ? '라이트 모드로' : '다크 모드로');
}

function render() {
  view.replaceChildren();
  (SCREENS[ui.screen] || home).render(view);
  [...tabbar.querySelectorAll('button')].forEach(b => {
    if (b.dataset.tab === ui.screen) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const n = unreadCount();
  bell.replaceChildren(icon('bell', 21));
  if (n) bell.append(document.createTextNode(''), Object.assign(document.createElement('span'), { className: 'badge', textContent: n > 9 ? '9+' : String(n) }));
  applyTheme();
}

function build() {
  tabbar.replaceChildren();
  const inner = document.createElement('div');
  inner.className = 'tabbar-inner';
  for (const [id, label, ic] of TABS) {
    const b = document.createElement('button');
    b.dataset.tab = id;
    b.append(icon(ic, 22), document.createTextNode(label));
    b.addEventListener('click', () => setScreen(id));
    inner.append(b);
  }
  tabbar.append(inner);
}

/* ---------- 부트 ---------- */
const result = load();
setRenderer(render);
build();
const hashScreen = (location.hash.match(/screen=(\w+)/) || [])[1] || new URLSearchParams(location.search).get('screen');
if (hashScreen && SCREENS[hashScreen]) ui.screen = hashScreen;
window.addEventListener('hashchange', () => {
  const m = (location.hash.match(/screen=(\w+)/) || [])[1];
  if (m && SCREENS[m]) { ui.screen = m; render(); }
});
document.getElementById('ver').textContent = 'v' + VERSION;
bell.addEventListener('click', openNotices);
bell.addEventListener('click', () => setTimeout(render, 50));
themeBtn.addEventListener('click', () => {
  const cur = state.settings.theme || 'auto';
  const next = cur === 'dark' ? 'light' : cur === 'light' ? 'dark' : 'dark';
  state.settings.theme = next; write('settings'); applyTheme();
  toast(next === 'dark' ? '다크 모드' : '라이트 모드');
});
render();

if (result?.migrated) {
  toast(`기존 ${result.from} 데이터를 옮겼습니다.`);
}

/* 키보드 대응: 입력 중에는 하단 탭을 숨겨 가림 방지 */
document.addEventListener('focusin', e => {
  if (e.target.matches('textarea, input[type=text], input[type=url], input[type=email], input[type=number], input[type=search], input[type=password]')) document.body.classList.add('kb');
  if (window.visualViewport) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
});
document.addEventListener('focusout', () => document.body.classList.remove('kb'));

/* 저장 실패 안내 */
window.addEventListener('aihub:storage-error', () => toast('저장 공간이 부족합니다. 백업 후 오래된 작업을 정리하세요.'));

/* 작업 진행·알림 → 화면 갱신 */
let pending = false;
function softRerender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    if (!document.getElementById('sheet-root')?.classList.contains('on')) render();
    else render();
  });
}
window.addEventListener('aihub:job', softRerender);
window.addEventListener('aihub:notice', () => {
  render();
});

/* 자동화: 열려 있는 동안 60초마다 확인 */
setTimeout(() => { try { automationTick(); } catch (e) { console.warn(e); } }, 1500);
setInterval(() => { try { automationTick(); } catch (e) { console.warn(e); } }, 60000);

/* Cue 회신 자동 수집(설정된 경우, 열 때 1회) */
setTimeout(async () => {
  if (!state.settings.gas.url || !state.settings.gas.token) return;
  if (!Object.values(state.bridge.tasks).some(t => t.status === 'waiting')) return;
  try {
    const r = await pollReplies();
    if (r.ok && r.count) render();
  } catch (e) { console.warn('reply poll failed', e); }
}, 2600);

/* Service Worker */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        sw?.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            toast('새 버전이 준비되었습니다. 앱을 다시 열면 적용됩니다.');
          }
        });
      });
    }).catch(() => {});
  });
}

export { setScreen, rerender };
