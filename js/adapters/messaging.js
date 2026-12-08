/* Messaging Adapter — Telegram Bot API(무료)로 업무 전달. 발신 전용(회신 자동 수집 없음).
   봇 토큰은 localStorage에만 저장한다. getUpdates는 다른 소비자와 충돌하므로 사용하지 않는다. */
import { state } from '../store.js';

const API = 'https://api.telegram.org';

export default {
  id: 'messaging',
  label: 'Messaging',
  mode: 'semi',
  summary: 'Telegram 봇으로 업무 메시지를 보냅니다. 회신 수집은 지원하지 않습니다.',
  evaluate(agent) {
    if (!agent.config?.token || !agent.config?.chatId) return 'needs_setup';
    if (!agent.lastTest?.ok) return 'needs_auth';
    return 'semi_auto';
  },
  configFields: [
    { key: 'token', label: 'Bot 토큰 (이 기기에만 저장)', type: 'password', placeholder: '123456:ABC…' },
    { key: 'chatId', label: '채팅 ID', type: 'text', placeholder: '123456789' },
  ],
  async test(agent) {
    const t0 = performance.now();
    try {
      const res = await fetch(`${API}/bot${agent.config.token}/getMe`, { signal: AbortSignal.timeout(8000) });
      const d = await res.json();
      if (!d.ok) throw new Error(d.description || 'getMe 실패');
      return { ok: true, ms: Math.round(performance.now() - t0), message: `봇 @${d.result.username} 확인` };
    } catch (e) {
      return { ok: false, ms: Math.round(performance.now() - t0), message: 'Telegram 연결 실패: ' + (e?.message || e) };
    }
  },
  async dispatch(agent, task) {
    try {
      const res = await fetch(`${API}/bot${agent.config.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: agent.config.chatId,
          text: `[AI Hub ${task.code}]\n${task.title}\n\n${task.prompt}`.slice(0, 3900),
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(state.settings.timeouts.dispatchMs || 25000),
      });
      const d = await res.json();
      if (!d.ok) return { ok: false, status: 'failed', error: d.description || '전송 실패' };
      return { ok: true, status: 'waiting_manual', note: 'Telegram으로 전송했습니다. 결과가 오면 이 작업에 입력하세요.' };
    } catch (e) {
      return { ok: false, status: 'failed', error: 'Telegram 오류: ' + (e?.message || e), retryable: true };
    }
  },
};
