/* Adapter 공통 규약
   id, label, kind(자동/반자동/수동), 
   evaluate(agent) -> 연결 상태 id
   test(agent, ctx) -> {ok, ms, message}
   dispatch(agent, task, ctx) -> {ok, status:'running'|'done'|'failed'|'waiting_manual', result?, error?, note?, link?}
   collect?(agent, task, ctx) -> {ok, status, messages:[{text, at, from}]}
*/
import manual from './manual.js';
import deeplink from './deeplink.js';
import email from './email.js';
import api from './api.js';
import webhook from './webhook.js';
import mcp from './mcp.js';
import messaging from './messaging.js';

export const ADAPTERS = { manual, deeplink, email, api, webhook, mcp, messaging };
export const getAdapter = id => ADAPTERS[id] || manual;

export const CONN_STATES = {
  unlinked: { label: '미연결', tone: 'gray' },
  needs_setup: { label: '설정 필요', tone: 'warn' },
  needs_auth: { label: '인증 필요', tone: 'warn' },
  manual: { label: '수동 전달 가능', tone: 'info' },
  semi_auto: { label: '반자동 연결', tone: 'info' },
  bidirectional: { label: '양방향 자동 연결', tone: 'ok' },
  error: { label: '연결 오류', tone: 'bad' },
};
export const connLabel = id => CONN_STATES[id]?.label || id;
export const connTone = id => CONN_STATES[id]?.tone || 'gray';
