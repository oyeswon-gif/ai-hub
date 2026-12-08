/* 알림 — 인앱 알림 센터 + 브라우저 Notification (권한 있을 때만) */
import { state, addNotice, write } from './store.js';

export function push(type, title, body = '', extra = {}) {
  const n = addNotice(type, title, body, extra);
  window.dispatchEvent(new CustomEvent('aihub:notice', { detail: n }));
  const pref = state.settings.notify || {};
  const allowed = { done: pref.onDone !== false, fail: pref.onFail !== false, approval: pref.onApproval !== false }[type] ?? true;
  if (pref.browser && allowed && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try { new Notification(title, { body: body.slice(0, 160), tag: n.id, icon: './assets/icons/app-192.png' }); } catch { /* iOS 제한 */ }
  }
  return n;
}

export async function requestPermission() {
  if (!('Notification' in window)) return { ok: false, message: '이 브라우저는 알림을 지원하지 않습니다.' };
  if (Notification.permission === 'granted') return { ok: true, message: '알림이 이미 허용되어 있습니다.' };
  const p = await Notification.requestPermission();
  state.settings.notify.browser = p === 'granted';
  write('settings');
  return { ok: p === 'granted', message: p === 'granted' ? '알림을 허용했습니다.' : '알림이 허용되지 않았습니다. iOS는 홈 화면에 추가한 뒤 설정에서 알림을 켤 수 있습니다.' };
}

export function unreadCount() {
  return state.notices.filter(n => !n.read).length;
}
