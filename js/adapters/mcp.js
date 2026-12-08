/* MCP Adapter — Streamable HTTP MCP 서버에 JSON-RPC 2.0으로 tools/call.
   무료로 운영 가능한 MCP 서버를 사용자가 직접 등록해야 동작한다. 미등록 시 '설정 필요'. */
import { safeUrl } from '../util.js';
import { state } from '../store.js';

let rpcId = 1;

async function rpc(agent, method, params, timeout) {
  const url = safeUrl(agent.config?.endpoint);
  if (!url) throw new Error('MCP 엔드포인트가 없습니다.');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(agent.config.token ? { Authorization: `Bearer ${agent.config.token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params }),
    signal: AbortSignal.timeout(timeout || state.settings.timeouts.dispatchMs || 25000),
  });
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch {
    // SSE 프레임 대응
    const line = raw.split('\n').find(l => l.startsWith('data:'));
    data = line ? JSON.parse(line.slice(5).trim()) : null;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!data) throw new Error('JSON-RPC 응답을 해석할 수 없습니다.');
  if (data.error) throw new Error(data.error.message || 'JSON-RPC 오류');
  return data.result;
}

export default {
  id: 'mcp',
  label: 'MCP',
  mode: 'auto',
  summary: 'MCP 서버의 도구를 호출합니다(JSON-RPC). 서버 URL과 도구 이름이 필요합니다.',
  evaluate(agent) {
    if (!safeUrl(agent.config?.endpoint)) return 'needs_setup';
    if (!agent.config?.tool) return 'needs_setup';
    if (!agent.lastTest?.ok) return 'needs_auth';
    return 'bidirectional';
  },
  configFields: [
    { key: 'endpoint', label: 'MCP 서버 URL (HTTPS)', type: 'url', placeholder: 'https://…/mcp' },
    { key: 'tool', label: '도구 이름', type: 'text', placeholder: 'ask_agent' },
    { key: 'token', label: 'Bearer 토큰(선택, 이 기기에만 저장)', type: 'password' },
  ],
  async test(agent) {
    if (!safeUrl(agent.config?.endpoint)) return { ok: false, ms: 0, message: 'MCP 서버 URL을 입력하세요.' };
    const t0 = performance.now();
    try {
      const r = await rpc(agent, 'tools/list', {}, 10000);
      const names = (r?.tools || []).map(t => t.name).slice(0, 6).join(', ');
      return { ok: true, ms: Math.round(performance.now() - t0), message: `도구 ${r?.tools?.length ?? 0}개${names ? ` · ${names}` : ''}` };
    } catch (e) {
      return { ok: false, ms: Math.round(performance.now() - t0), message: 'MCP 연결 실패: ' + (e?.message || e) };
    }
  },
  async dispatch(agent, task) {
    if (!safeUrl(agent.config?.endpoint) || !agent.config?.tool) return { ok: false, status: 'failed', error: 'MCP 서버 URL과 도구 이름을 설정하세요.' };
    try {
      const res = await rpc(agent, 'tools/call', {
        name: agent.config.tool,
        arguments: { prompt: task.prompt, task_id: task.code, title: task.title },
      });
      const parts = (res?.content || []).filter(c => c.type === 'text').map(c => c.text);
      const text = parts.join('\n').trim();
      if (!text) return { ok: false, status: 'failed', error: '도구 응답에 텍스트가 없습니다.' };
      return { ok: true, status: 'done', result: text };
    } catch (e) {
      return { ok: false, status: 'failed', error: 'MCP 오류: ' + (e?.message || e), retryable: true };
    }
  },
};
