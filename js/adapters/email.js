/* Email Adapter — Google Apps Script Web App 경유 Gmail 발송 + 회신 수집.
   PC를 켜지 않아도 GAS 시간 트리거가 회신을 모읍니다. (gas/Code.gs)
   - 비밀 토큰과 배포 URL은 이 기기의 localStorage에만 저장한다. 저장소에 넣지 않는다. */
import { postText, safeUrl } from '../util.js';
import { state, write } from '../store.js';

const busy = new Set();

function gasReady() {
  const g = state.settings.gas || {};
  return !!(safeUrl(g.url) && g.token);
}

export function buildMail(agent, task) {
  const prefix = agent.config?.subjectPrefix || '[AI Hub]';
  const subject = `${prefix} ${task.code} ${task.title}`.slice(0, 180);
  const lines = [
    `[AI Hub 업무 요청] ${task.code}`,
    '',
    `업무: ${task.title}`,
    `프로젝트: ${task.project || '기본'}`,
    '',
    task.prompt,
    '',
    '---',
    `회신할 때 제목에 ${task.code} 를 유지해 주세요. AI Hub가 이 코드로 답변을 매칭합니다.`,
    '예약·결제 등 외부에 영향을 주는 실행은 결과 보고 전에 확인을 요청해 주세요.',
  ];
  return { subject, body: lines.join('\n') };
}

export default {
  id: 'email',
  label: 'Email (GAS)',
  mode: 'auto',
  summary: 'Apps Script로 Gmail에서 발송하고, 회신을 모아 작업함에 붙입니다.',
  evaluate(agent) {
    if (!gasReady()) return 'needs_setup';
    const to = (agent.config?.address || '').trim();
    if (!to) return 'needs_setup';
    if (!agent.lastTest?.ok) return 'needs_auth';
    if (agent.verifiedReply) return 'bidirectional';
    return 'semi_auto';
  },
  async test(agent, ctx) {
    if (!gasReady()) return { ok: false, ms: 0, message: 'Apps Script 배포 URL과 토큰을 먼저 저장하세요.' };
    if (!/^[a-z0-9._%+-]+@bot\.cue\.im$/i.test(agent.config?.address || '')) {
      return { ok: false, ms: 0, message: 'Cue 전용 주소(@bot.cue.im)를 입력하세요.' };
    }
    const t0 = performance.now();
    const r = await postText(state.settings.gas.url, { action: 'ping', token: state.settings.gas.token }, ctx?.timeout || 12000);
    const ms = Math.round(performance.now() - t0);
    if (!r.ok) return { ok: false, ms, message: r.error || 'GAS 응답 오류' };
    return { ok: true, ms, message: `Gmail 연결 확인 · ${r.account || 'account'} · 오늘 남은 발송 ${r.remaining ?? '?'}건` };
  },
  async dispatch(agent, task) {
    if (!gasReady()) return { ok: false, status: 'failed', error: 'GAS 설정이 없습니다. AI 관리 → 연결 설정에서 배포 URL과 토큰을 저장하세요.' };
    const to = (agent.config?.address || '').trim();
    if (!/^[a-z0-9._%+-]+@bot\.cue\.im$/i.test(to)) return { ok: false, status: 'failed', error: 'Cue 전용 주소(@bot.cue.im)가 올바르지 않습니다.' };
    if (busy.has(task.id)) return { ok: false, status: 'failed', error: '이미 발송 요청이 진행 중입니다.' };
    busy.add(task.id);
    try {
      const mail = buildMail(agent, task);
      const r = await postText(state.settings.gas.url, {
        action: 'send', token: state.settings.gas.token, to,
        subject: mail.subject, body: mail.body, taskId: task.code, jobId: task.jobId,
      });
      if (!r.ok) return { ok: false, status: 'failed', error: r.error || '발송 실패', retryable: !!r.retryable };
      state.bridge.tasks[task.code] = {
        taskId: task.code, jobId: task.jobId, agentId: agent.id,
        sentAt: new Date().toISOString(), messageId: r.messageId || '', threadId: r.threadId || '',
        replies: state.bridge.tasks[task.code]?.replies || [], status: 'waiting',
      };
      write('bridge');
      return {
        ok: true, status: 'running',
        note: `Gmail에서 ${to} 로 발송했습니다. Cue 회신을 기다립니다.`,
        result: `[발송 완료] ${mail.subject}\n수신: ${to}\nMessage-ID: ${r.messageId || '(없음)'}`,
      };
    } catch (e) {
      return { ok: false, status: 'failed', error: '발송 오류: ' + (e?.message || e), retryable: true };
    } finally {
      setTimeout(() => busy.delete(task.id), 4000);
    }
  },
  /** 회신 수집: GAS가 Gmail 스레드를 조회해 새 메시지만 돌려준다. */
  async collect(agent, task) {
    if (!gasReady()) return { ok: false, status: 'failed', error: 'GAS 설정이 없습니다.' };
    const box = state.bridge.tasks[task.code];
    if (!box) return { ok: false, status: 'failed', error: '이 작업의 발송 기록이 없습니다.' };
    const r = await postText(state.settings.gas.url, {
      action: 'collect', token: state.settings.gas.token,
      taskId: task.code, threadId: box.threadId || '', seen: box.replies.map(x => x.messageId),
    });
    if (!r.ok) return { ok: false, status: 'failed', error: r.error || '회신 조회 실패' };
    const msgs = (r.messages || []).filter(m => m && m.messageId && !box.replies.some(x => x.messageId === m.messageId));
    if (!msgs.length) return { ok: true, status: 'waiting', messages: [] };
    box.replies.push(...msgs.map(m => ({ messageId: m.messageId, at: m.date || new Date().toISOString(), from: m.from || '', text: m.text || '' })));
    box.status = 'replied';
    write('bridge');
    return { ok: true, status: 'replied', messages: msgs };
  },
  async collectAll() {
    if (!gasReady()) return { ok: false, error: 'GAS 설정 없음' };
    const pending = Object.values(state.bridge.tasks).filter(t => t.status === 'waiting');
    let n = 0;
    for (const box of pending) {
      try {
        const r = await postText(state.settings.gas.url, {
          action: 'collect', token: state.settings.gas.token, taskId: box.taskId,
          threadId: box.threadId || '', seen: box.replies.map(x => x.messageId),
        });
        if (r.ok && r.messages?.length) {
          const fresh = r.messages.filter(m => m && m.messageId && !box.replies.some(x => x.messageId === m.messageId));
          box.replies.push(...fresh.map(m => ({ messageId: m.messageId, at: m.date, from: m.from, text: m.text })));
          box.status = 'replied';
          n += fresh.length;
        }
      } catch { /* 다음 폴링에서 재시도 */ }
    }
    state.bridge.lastPoll = new Date().toISOString();
    write('bridge');
    return { ok: true, count: n };
  },
};
