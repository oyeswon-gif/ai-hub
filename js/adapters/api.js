/* API Adapter — 사용자가 자기 서버/서비스의 HTTPS 엔드포인트를 등록했을 때만 동작.
   무료 한도가 확인되지 않은 유료 API는 기본 비활성. 키는 localStorage에만 저장. */
import { safeUrl } from '../util.js';
import { state } from '../store.js';

function pick(obj, path) {
  if (!path) return '';
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export default {
  id: 'api',
  label: 'API',
  mode: 'auto',
  summary: '등록한 HTTPS API로 JSON 요청을 보내고 응답 텍스트를 받습니다.',
  evaluate(agent) {
    const url = safeUrl(agent.config?.endpoint);
    if (!url) return 'needs_setup';
    if (!agent.config?.token) return 'needs_auth';
    if (agent.lastTest?.ok) return 'bidirectional';
    return 'needs_auth';
  },
  configFields: [
    { key: 'endpoint', label: 'HTTPS 엔드포인트', type: 'url', placeholder: 'https://…/v1/run' },
    { key: 'token', label: '인증 토큰(선택, 이 기기에만 저장)', type: 'password' },
    { key: 'responsePath', label: '응답 텍스트 경로', type: 'text', placeholder: 'output_text' },
  ],
  async test(agent) {
    const url = safeUrl(agent.config?.endpoint);
    if (!url) return { ok: false, ms: 0, message: '엔드포인트를 입력하세요.' };
    const t0 = performance.now();
    try {
      const res = await fetch(url, { method: 'OPTIONS', signal: AbortSignal.timeout(8000) });
      return { ok: res.ok || res.status === 204, ms: Math.round(performance.now() - t0), message: res.ok ? '엔드포인트 응답 확인' : `HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, ms: Math.round(performance.now() - t0), message: '연결 실패: ' + (e?.message || e) };
    }
  },
  async dispatch(agent, task) {
    const url = safeUrl(agent.config?.endpoint);
    if (!url) return { ok: false, status: 'failed', error: 'API 엔드포인트가 없습니다.' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(agent.config.token ? { Authorization: `Bearer ${agent.config.token}` } : {}) },
        body: JSON.stringify({ task_id: task.code, title: task.title, prompt: task.prompt, agent: agent.name }),
        signal: AbortSignal.timeout(state.settings.timeouts.dispatchMs || 25000),
      });
      const raw = await res.text();
      let data; try { data = JSON.parse(raw); } catch { data = { text: raw }; }
      if (!res.ok) return { ok: false, status: 'failed', error: `HTTP ${res.status} ${data?.error || ''}`.trim() };
      const text = pick(data, agent.config.responsePath) || data.text || data.result || data.output || '';
      if (!text) return { ok: false, status: 'failed', error: '응답에 텍스트가 없습니다. 응답 경로를 설정하세요.' };
      return { ok: true, status: 'done', result: String(text) };
    } catch (e) {
      return { ok: false, status: 'failed', error: 'API 오류: ' + (e?.message || e), retryable: true };
    }
  },
};
