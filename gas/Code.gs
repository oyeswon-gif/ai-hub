/**
 * AI Hub ↔ Cue (Gmail bridge) — Google Apps Script Web App
 * ------------------------------------------------------------
 * 하는 일
 *  1) AI Hub가 보낸 업무를 사용자의 Gmail에서 Cue 에이전트 주소로 발송
 *  2) Cue 회신을 Gmail 스레드에서 찾아 AI Hub에 돌려줌 (Task ID 매칭 + 발신자 검증)
 *  3) 시간 트리거로 회신을 미리 모아 둠 → PC를 켜지 않아도 동작
 *
 * 필요한 설정 (파일 맨 아래 setup() 참고)
 *  - Script Properties: AIHUB_TOKEN, ALLOWED_TO, ALLOWED_SENDER(기본 @bot.cue.im), DAILY_SEND_CAP
 *  - 배포: 웹 앱 / 실행: 나 / 액세스: 모든 사용자
 *
 * 보안 원칙
 *  - 토큰은 Script Properties에만 저장. 저장소(GitHub)에 올리지 않는다.
 *  - ALLOWED_TO 목록의 주소로만 발송한다(임의 주소 발송 차단).
 *  - 회신은 ALLOWED_SENDER 도메인에서 온 것만 인정한다.
 *  - 로그에 메일 본문·주소를 남기지 않는다.
 */

const PROP = PropertiesService.getScriptProperties();

function props() {
  return {
    token: PROP.getProperty('AIHUB_TOKEN') || '',
    allowedTo: (PROP.getProperty('ALLOWED_TO') || '').split(',').map(s => s.trim()).filter(Boolean),
    allowedSender: (PROP.getProperty('ALLOWED_SENDER') || '@bot.cue.im').toLowerCase(),
    dailyCap: Number(PROP.getProperty('DAILY_SEND_CAP') || 80),
    notifyEmail: PROP.getProperty('NOTIFY_EMAIL') || '',
  };
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ok(data) { return json(Object.assign({ ok: true }, data || {})); }
function fail(message, extra) { return json(Object.assign({ ok: false, error: message }, extra || {})); }

function checkToken(p) {
  const conf = props();
  if (!conf.token) return '서버에 AIHUB_TOKEN이 설정되지 않았습니다.';
  if (!p.token || String(p.token) !== conf.token) return '토큰이 올바르지 않습니다.';
  return '';
}

function parseEvent(e) {
  try {
    if (e && e.postData && e.postData.contents) return JSON.parse(e.postData.contents);
    if (e && e.parameter) return e.parameter;
  } catch (err) { /* fall through */ }
  return {};
}

/* ---------------- GET: 상태 확인(비밀값 없음) ---------------- */
function doGet(e) {
  const p = parseEvent(e);
  const conf = props();
  if (p.token && p.token === conf.token) {
    return ok({ service: 'ai-hub-gmail-bridge', account: Session.getEffectiveUser().getEmail(), remaining: MailApp.getRemainingDailyQuota() });
  }
  return ok({ service: 'ai-hub-gmail-bridge', auth: 'token required' });
}

/* ---------------- POST: ping / send / collect ---------------- */
function doPost(e) {
  const p = parseEvent(e);
  const bad = checkToken(p);
  if (bad) return fail(bad);

  switch (p.action) {
    case 'ping': return ping();
    case 'send': return sendMail(p);
    case 'collect': return collect(p);
    case 'summary': return summary();
    default: return fail('알 수 없는 action: ' + (p.action || '(없음)'));
  }
}

function ping() {
  return ok({
    account: Session.getEffectiveUser().getEmail(),
    remaining: MailApp.getRemainingDailyQuota(),
    allowedTo: props().allowedTo.length,
    senderRule: props().allowedSender,
    time: new Date().toISOString(),
  });
}

function summary() {
  const sent = JSON.parse(PROP.getProperty('SENT_INDEX') || '{}');
  return ok({ tasks: Object.keys(sent).length, remaining: MailApp.getRemainingDailyQuota() });
}

/* ---------------- 발송 ---------------- */
function sendMail(p) {
  const conf = props();
  const to = String(p.to || '').trim().toLowerCase();
  const taskId = String(p.taskId || '').trim();
  const subject = String(p.subject || '').trim();
  const body = String(p.body || '');

  if (!taskId || !/^AH-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(taskId)) return fail('Task ID 형식이 올바르지 않습니다.');
  if (!to || !/^[a-z0-9._%+-]+@bot\.cue\.im$/.test(to)) return fail('Cue 주소(@bot.cue.im)가 아닙니다.');
  if (conf.allowedTo.length && conf.allowedTo.map(x => x.toLowerCase()).indexOf(to) === -1) return fail('허용 목록에 없는 주소입니다.');
  if (subject.indexOf(taskId) === -1) return fail('제목에 Task ID가 없습니다.');

  // 중복 발송 방지
  const index = JSON.parse(PROP.getProperty('SENT_INDEX') || '{}');
  if (index[taskId] && index[taskId].status === 'sent') {
    return ok({ duplicate: true, messageId: index[taskId].messageId, threadId: index[taskId].threadId });
  }

  // 일일 발송 한도
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const countKey = 'SEND_COUNT_' + today;
  const count = Number(PROP.getProperty(countKey) || 0);
  if (count >= conf.dailyCap) return fail('일일 발송 한도(' + conf.dailyCap + ')에 도달했습니다.', { retryable: false });
  if (MailApp.getRemainingDailyQuota() <= 1) return fail('Gmail 무료 발송 한도에 도달했습니다.', { retryable: false });

  try {
    GmailApp.sendEmail(to, subject, body, {
      name: 'AI Hub',
      replyTo: Session.getEffectiveUser().getEmail(),
      htmlBody: '<div style="font-family:-apple-system,Apple SD Gothic Neo,sans-serif;font-size:14px;line-height:1.6;white-space:pre-wrap">' +
        escapeHtml(body) + '</div>',
    });
    // 방금 만든 스레드 찾기
    const thread = GmailApp.search('to:' + to + ' subject:"' + taskId + '"', 0, 1)[0] || null;
    const messageId = thread ? thread.getMessages().slice(-1)[0].getId() : '';
    index[taskId] = {
      status: 'sent', at: new Date().toISOString(), messageId: messageId,
      threadId: thread ? thread.getId() : '', title: subject.slice(0, 120), replies: 0,
    };
    PROP.setProperty('SENT_INDEX', JSON.stringify(trimIndex(index)));
    PROP.setProperty(countKey, String(count + 1));
    return ok({ messageId: messageId, threadId: thread ? thread.getId() : '', remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    index[taskId] = { status: 'failed', at: new Date().toISOString(), error: String(err).slice(0, 120) };
    PROP.setProperty('SENT_INDEX', JSON.stringify(trimIndex(index)));
    return fail('발송 실패: ' + String(err).slice(0, 160), { retryable: true });
  }
}

/* ---------------- 회신 수집 ---------------- */
function collect(p) {
  const conf = props();
  const taskId = String(p.taskId || '').trim();
  if (!taskId) return fail('taskId가 필요합니다.');
  const seen = Array.isArray(p.seen) ? p.seen : [];
  const index = JSON.parse(PROP.getProperty('SENT_INDEX') || '{}');
  const rec = index[taskId] || {};

  const threads = [];
  if (p.threadId) {
    try { threads.push(GmailApp.getThreadById(p.threadId)); } catch (err) { /* 삭제된 스레드 */ }
  }
  if (!threads.filter(Boolean).length) {
    GmailApp.search('subject:"' + taskId + '" newer_than:21d', 0, 5).forEach(t => threads.push(t));
  }

  const me = Session.getEffectiveUser().getEmail().toLowerCase();
  const out = [];
  threads.filter(Boolean).forEach(thread => {
    thread.getMessages().forEach(msg => {
      const id = msg.getId();
      if (seen.indexOf(id) !== -1) continue;
      const from = (msg.getFrom() || '').toLowerCase();
      const fromAddr = (from.match(/[a-z0-9._%+-]+@[a-z0-9.-]+/) || [''])[0];
      if (!fromAddr) return;
      if (fromAddr === me) return;                                   // 내가 보낸 메일 제외
      if (fromAddr.indexOf(conf.allowedSender) === -1) return;        // 발신자 검증
      if (msg.getDate().getTime() < Date.now() - 21 * 86400000) return;
      out.push({
        messageId: id,
        threadId: thread.getId(),
        from: fromAddr,
        subject: msg.getSubject(),
        date: msg.getDate().toISOString(),
        text: cleanReply(msg.getPlainBody()),
      });
    });
  });

  if (out.length) {
    rec.replies = (rec.replies || 0) + out.length;
    rec.lastReplyAt = out[out.length - 1].date;
    index[taskId] = rec;
    PROP.setProperty('SENT_INDEX', JSON.stringify(trimIndex(index)));
  }
  return ok({ messages: out, remaining: MailApp.getRemainingDailyQuota() });
}

/** 인용·서명·플랫폼 푸터 제거 */
function cleanReply(text) {
  let t = String(text || '').replace(/\r\n/g, '\n');
  const cut = [
    /^On .+ wrote:$/m,
    /^\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\..+wrote:$/m,
    /^-{2,}\s*Original Message\s*-{2,}$/mi,
    /^보낸 사람:/m,
  ];
  for (const re of cut) {
    const m = t.match(re);
    if (m && m.index > 0) t = t.slice(0, m.index);
  }
  t = t.split('\n').filter(line => !line.trim().startsWith('>')).join('\n');
  t = t.replace(/Powered by Manus[\s\S]*$/i, '')
       .replace(/Sent on behalf of[^\n]*$/im, '')
       .replace(/^Unsubscribe[\s\S]*$/im, '')
       .replace(/\n{3,}/g, '\n\n');
  return t.trim();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function trimIndex(index) {
  const entries = Object.entries(index).sort((a, b) => String(b[1].at || '').localeCompare(String(a[1].at || '')));
  return Object.fromEntries(entries.slice(0, 300));
}

/* ---------------- 시간 트리거: 회신 미리 모으기 ---------------- */
/** 5분마다 실행. 새 회신이 있으면 알림 메일(선택)을 보낸다. */
function scheduledPoll() {
  const conf = props();
  const index = JSON.parse(PROP.getProperty('SENT_INDEX') || '{}');
  const pending = Object.entries(index).filter(([, v]) => v.status === 'sent').slice(0, 20);
  let found = 0;
  for (const [taskId, rec] of pending) {
    try {
      const r = collect({ taskId: taskId, threadId: rec.threadId || '', seen: [] });
      const data = JSON.parse(r.getContent());
      if (data.ok && data.messages && data.messages.length > rec.replies) {
        found += data.messages.length - (rec.replies || 0);
      }
    } catch (err) { /* 다음 주기에 재시도 */ }
  }
  if (found && conf.notifyEmail) {
    MailApp.sendEmail(conf.notifyEmail, '[AI Hub] Cue 회신 ' + found + '건', 'AI Hub를 열어 작업함에서 확인하세요.');
  }
  return { found: found };
}

/* ---------------- 초기 설정 도우미 ---------------- */
/**
 * 편집기에서 한 번 실행하세요.
 * 1) 아래 CUE_ADDRESS를 본인 Cue 주소로 바꿉니다.
 * 2) 실행하면 AIHUB_TOKEN이 무작위로 생성되어 Script Properties에 저장됩니다.
 * 3) 로그에 표시된 토큰을 AI Hub → 고급 설정에 붙여넣습니다. (로그를 캡처해 공유하지 마세요)
 */
function setup() {
  const CUE_ADDRESS = 'jaewon.mun@bot.cue.im'; // ← 본인 주소
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  PROP.setProperties({
    AIHUB_TOKEN: token,
    ALLOWED_TO: CUE_ADDRESS,
    ALLOWED_SENDER: '@bot.cue.im',
    DAILY_SEND_CAP: '80',
    NOTIFY_EMAIL: Session.getEffectiveUser().getEmail(),
  }, false);
  // 5분 트리거 (중복 생성 방지)
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'scheduledPoll').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('scheduledPoll').timeBased().everyMinutes(5).create();
  Logger.log('AIHUB_TOKEN=' + token);
  Logger.log('CUE_ADDRESS=' + CUE_ADDRESS);
  Logger.log('이 토큰을 AI Hub → 고급 설정 → 공유 토큰에 붙여넣으세요. 다른 곳에 공유하지 마세요.');
  return 'ok';
}
