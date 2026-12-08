/* Webhook Adapter — 사용자의 n8n/Make/자체 서버 등 HTTPS 수신 URL로 업무를 POST.
   응답에 결과 텍스트가 있으면 완료, 202면 '진행 중'으로 두고 사용자가 결과를 입력한다. */
import { safeUrl } from '../util.js';
import { state } from '../store.js';

export default {
  id: 'webhook',
  label: 'Webhook',
  mode: 'auto',
  summary: '등록한 수신 URL로 업무 JSON을 보냅니다. 회신은 URL 응답 또는 수동 입력.',
  evaluate(agent) {
    const url = safeUrl(agent.config?.url);
    if (!url) return 'needs_setup';
    if (!agent.lastTest?.ok) return 'needs_auth';
    return 'semi_auto';
  },
  configFields: [
    { key: 'url', label: '수신 Webhook URL (HTTPS)', type: 'url', placeholder: 'https://…/hook' },
    { key: 'secret', label: '공유 토큰(선택, 이 기기에만 저장)', type: 'password' },
  ],
  async test(agent) {
    const url = safeUrl(agent.config?.url);
    if (!url) return { ok: false, ms: 0, message: 'Webhook URL을 입력하세요.' };
    const t0 = performance.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ping', from: 'ai-hub', at: new Date().toISOString() }),
        signal: AbortSignal.timeout(8000),
      });
      return { ok: res.ok, ms: Math.round(performance.now() - t0), message: res.ok ? `응답 HTTP ${res.status}` : `HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, ms: Math.round(performance.now() - t0), message: '연결 실패: ' + (e?.message || e) };
    }
  },
  async dispatch(agent, task) {
    const url = safeUrl(agent.config?.url);
    if (!url) return { ok: false, status: 'failed', error: 'Webhook URL이 없습니다.' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(agent.config.secret ? { 'X-AIHub-Token': agent.config.secret } : {}) },
        body: JSON.stringify({ task_id: task.code, job_id: task.jobId, title: task.title, prompt: task.prompt, agent: agent.name }),
        signal: AbortSignal.timeout(state.settings.timeouts.dispatchMs || 25000),
      });
      if (res.status === 202) return { ok: true, status: 'waiting_manual', note: '수신 서버가 접수(202)했습니다. 결과가 오면 이 작업에 입력하세요.' };
      const raw = await res.text();
      let data; try { data = JSON.parse(raw); } catch { data = { text: raw }; }
      if (!res.ok) return { ok: false, status: 'failed', error: `HTTP ${res.status}`, retryable: res.status >= 500 };
      const text = data.text || data.result || data.output || data.message || '';
      if (!text) return { ok: true, status: 'waiting_manual', note: '응답에 결과 텍스트가 없습니다. 결과를 직접 입력하세요.' };
      return { ok: true, status: 'done', result: String(text) };
    } catch (e) {
      return { ok: false, status: 'failed', error: 'Webhook 오류: ' + (e?.message || e), retryable: true };
    }
  },
};
