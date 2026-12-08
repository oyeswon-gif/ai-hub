/* AI 관리 — 추가/삭제, 역할, 연결 방식, 인증·테스트, 활성화, 사용량, 오류 */
import { state, write, usageToday, usageMonth, agentById } from '../store.js';
import { ADAPTERS, getAdapter, connLabel } from '../adapters/index.js';
import { connInfo, connState, metrics, testConnection } from '../gateway.js';
import { limitsOf } from '../limits.js';
import { CAPABILITIES } from '../seed.js';
import { h, safeUrl, fmtTime, fmtDateTime, fmtDuration, copyText } from '../util.js';
import { icon, sheet, toast, pill, avatar, empty, closeSheet, confirmBox, kv, labeled, mount } from './core.js';
import { rerender } from './nav.js';
import { openSettings } from './settings-screen.js';

export function render(root) {
  const errs = state.agents.filter(a => a.enabled && connState(a) === 'error');
  mount(root,
    h('div', { class: 'row between', style: { marginBottom: '12px' } },
      h('div', { class: 'h1' }, 'AI 관리'),
      h('div', { class: 'row', style: { gap: '4px' } },
        h('button', { class: 'iconbtn', onclick: openSettings, 'aria-label': '고급 설정' }, icon('settings', 22)),
        h('button', { class: 'iconbtn', onclick: addAgent, 'aria-label': 'AI 추가' }, icon('plus', 22)))),
    h('p', { class: 'sub', style: { marginBottom: '12px' } }, '연결 상태는 실제 설정·테스트 결과로만 표시됩니다. 주소만 등록해도 자동 연결로 표시하지 않습니다.'),
    errs.length ? h('div', { class: 'dangerbox', style: { marginBottom: '10px' } }, `연결 오류: ${errs.map(a => a.name).join(', ')} — 테스트 후 설정을 확인하세요.`) : null,
    h('div', {}, state.agents.map(agentRow)),
    h('button', { class: 'btn block', style: { marginTop: '10px' }, onclick: addAgent }, '+ AI 추가'),
    h('div', { class: 'sect' },
      h('button', { class: 'rrow card tight', style: { width: '100%' }, onclick: openSettings },
        h('span', { class: 'qi', style: { width: '32px', height: '32px', borderRadius: '10px', background: 'var(--card2)', display: 'grid', placeItems: 'center' } }, icon('shield', 18)),
        h('div', { class: 'grow' }, h('div', { class: 't' }, '비용·보안·백업 설정'), h('div', { class: 's' }, 'GAS 연결, 한도, 알림, 데이터 삭제')),
        icon('chevron', 16)),
    ),
  );
}

function agentRow(a) {
  const info = connInfo(a);
  const m = metrics(a);
  const ad = getAdapter(a.adapter);
  const autoCall = ad.mode === 'auto';
  const autoCollect = a.adapter === 'email';
  const sendLabel = ad.mode === 'auto' ? '자동 호출' : ad.mode === 'semi' ? '반자동 전달' : '수동 전달';
  return h('article', { class: 'agent-card' },
    h('div', { class: 'ah' },
      avatar(a, 40),
      h('div', { class: 'grow', style: { minWidth: '0' } },
        h('div', { class: 'row', style: { gap: '6px' } },
          h('b', {}, a.name),
          info.id === 'disabled' ? pill('gray', '비활성') : pill(info.tone, info.label)),
        h('div', { class: 'hint' }, `${a.role} · ${getAdapter(a.adapter).label}`)),
      h('button', {
        class: 'switch', role: 'switch', 'aria-checked': String(!!a.enabled), 'aria-label': a.name + ' 활성화',
        onclick: () => { a.enabled = !a.enabled; write('agents'); rerender(); },
      }),
    ),
    h('div', { class: 'row wrap', style: { marginTop: '10px', gap: '6px' } },
      pill('gray', sendLabel),
      pill('gray', autoCollect ? '답변 자동 수집' : '답변 수동'),
      m.rate !== null ? pill('gray', `성공률 ${m.rate}%`) : null,
      m.avg !== null ? pill('gray', `평균 ${fmtDuration(m.avg)}`) : null,
    ),
    h('div', { class: 'row', style: { marginTop: '12px', gap: '6px' } },
      h('button', { class: 'btn sm', onclick: () => openAgent(a.id) }, '설정'),
      h('button', { class: 'btn sm ghost', onclick: () => runTest(a.id) }, '연결 테스트'),
      a.officialUrl ? h('button', { class: 'btn sm ghost', onclick: () => window.open(a.officialUrl, '_blank', 'noopener') }, '공식 열기') : null,
    ),
    a.lastError ? h('div', { class: 'err', style: { marginTop: '8px' } }, '최근 오류: ' + a.lastError) : null,
  );
}

export async function runTest(id) {
  const a = agentById(id);
  if (!a) return;
  toast(a.name + ' 연결 확인 중…');
  const r = await testConnection(a);
  toast(r.ok ? `${a.name}: ${r.message}` : `${a.name}: ${r.message}`);
  rerender();
}

function openAgent(id) {
  const a = agentById(id);
  if (!a) return;
  const draft = structuredClone(a);
  const L = limitsOf(a);
  const m = metrics(a);
  const info = connInfo(a);

  const role = h('input', { type: 'text', value: draft.role });
  const keywords = h('input', { type: 'text', value: draft.keywords, placeholder: '예: 예약 전화 문의' });
  const url = h('input', { type: 'url', value: draft.officialUrl, placeholder: 'https://…' });
  const dDaily = h('input', { type: 'number', min: '1', max: '100', value: String(draft.limitDaily) });
  const dMonthly = h('input', { type: 'number', min: '1', max: '2000', value: String(draft.limitMonthly) });
  const adapterSel = h('select', {}, Object.values(ADAPTERS).map(x => h('option', { value: x.id, selected: x.id === draft.adapter }, x.label)));
  const cfgBox = h('div', {});
  const drawCfg = () => {
    const ad = getAdapter(adapterSel.value);
    cfgBox.replaceChildren();
    if (!ad.configFields) return;
    for (const f of ad.configFields) {
      const inp = h('input', { type: f.type === 'password' ? 'password' : f.type || 'text', value: draft.config?.[f.key] || '', placeholder: f.placeholder || '', autocomplete: 'off', spellcheck: 'false' });
      inp.addEventListener('input', () => { draft.config = { ...(draft.config || {}), [f.key]: inp.value }; });
      cfgBox.append(labeled(f.label, inp, '이 기기(localStorage)에만 저장 · 저장소에 올리지 않음'));
    }
    if (ad.id === 'email') {
      const to = h('input', { type: 'email', value: draft.config?.address || '', placeholder: 'jaewon.mun@bot.cue.im' });
      to.addEventListener('input', () => { draft.config = { ...(draft.config || {}), address: to.value.trim() }; });
      cfgBox.append(labeled('Cue 에이전트 주소', to, '@bot.cue.im 주소로 업무 메일을 보냅니다.'));
      const pre = h('input', { type: 'text', value: draft.config?.subjectPrefix || '[AI Hub]' });
      pre.addEventListener('input', () => { draft.config = { ...(draft.config || {}), subjectPrefix: pre.value }; });
      cfgBox.append(labeled('제목 접두어', pre));
    }
  };
  drawCfg();
  adapterSel.addEventListener('change', () => { draft.adapter = adapterSel.value; drawCfg(); });

  const capBox = h('div', { class: 'chips', style: { flexWrap: 'wrap', overflow: 'visible' } },
    CAPABILITIES.map(c => h('button', {
      class: 'chip', 'aria-pressed': String((draft.capabilities || []).includes(c)),
      onclick: e => {
        const on = (draft.capabilities || []).includes(c);
        draft.capabilities = on ? draft.capabilities.filter(x => x !== c) : [...(draft.capabilities || []), c];
        e.currentTarget.setAttribute('aria-pressed', String(!on));
      },
    }, c)));

  const body = h('div', {},
    h('div', { class: 'row', style: { gap: '10px', marginBottom: '6px' } },
      avatar(draft, 44),
      h('div', { class: 'grow' },
        h('div', { class: 'h3' }, draft.name),
        h('div', { class: 'hint' }, draft.service + (draft.vendor ? ` · ${draft.vendor}` : ''))),
      pill(info.tone, info.label)),
    h('dl', {},
      kv('연결 방식', getAdapter(draft.adapter).label),
      kv('인증 상태', a.auth === 'oauth' ? 'OAuth/앱 인증' : a.auth === 'app' ? '앱 계정' : a.auth === 'account' ? '서비스 계정' : '없음'),
      kv('마지막 연결', a.lastConnectedAt ? fmtDateTime(a.lastConnectedAt) : '없음'),
      kv('자동 호출', getAdapter(draft.adapter).mode === 'auto' ? '지원' : '미지원'),
      kv('답변 자동 수집', draft.adapter === 'email' ? '지원' : '미지원'),
      kv('업무 성공률', m.rate === null ? '기록 없음' : m.rate + '%'),
      kv('평균 응답', m.avg === null ? '기록 없음' : fmtDuration(m.avg)),
      kv('사용량 제한', `일 ${L.daily}건 · 월 ${L.monthly}건`),
      kv('오늘/이번 달', `${usageToday(a.id)} / ${usageMonth(a.id)}건`),
      kv('최근 오류', a.lastError || '없음'),
    ),
    h('div', { class: 'divider' }),
    labeled('역할', role),
    labeled('분배 키워드 (공백 구분)', keywords, '규칙 기반 분배에서 이 단어가 요청에 있으면 우선 배정합니다.'),
    labeled('공식 서비스 주소', url),
    labeled('연결 방식', adapterSel),
    cfgBox,
    h('div', { class: 'field' }, h('div', { class: 'flabel' }, '지원 기능'), capBox),
    h('div', { class: 'row', style: { gap: '8px' } }, labeled('일 한도', dDaily), labeled('월 한도', dMonthly)),
    a.research ? h('div', { class: 'infobox', style: { marginTop: '12px' } },
      h('b', {}, '연동 조사 결과 · ' + a.research.checkedAt),
      h('div', { style: { marginTop: '4px', lineHeight: '1.55' } }, a.research.note),
      h('div', { style: { marginTop: '6px' } }, a.research.sources.map(s => safeUrl(s)
        ? h('a', { href: s, target: '_blank', rel: 'noopener', style: { display: 'block', fontSize: '12px' } }, s)
        : h('span', { class: 'hint', style: { display: 'block' } }, s))),
    ) : null,
  );

  const foot = h('div', { class: 'row', style: { gap: '6px', width: '100%' } },
    h('button', { class: 'btn danger sm', onclick: async () => {
      if (!(await confirmBox('AI 삭제', `${a.name}을 목록에서 삭제합니다. 작업 기록은 남습니다.`, { ok: '삭제', danger: true }))) return;
      state.agents = state.agents.filter(x => x.id !== a.id);
      write('agents'); closeSheet(); rerender(); toast('삭제했습니다.');
    } }, '삭제'),
    h('button', { class: 'btn ghost sm', onclick: async () => {
      const err = applyDraft();
      if (err) return toast(err);
      const r = await testConnection(a); toast(r.message); rerender();
    } }, '테스트'),
    h('button', { class: 'btn primary grow', onclick: () => {
      const err = applyDraft();
      if (err) return toast(err);
      closeSheet(); rerender(); toast('저장했습니다.');
    } }, '저장'),
  );
  sheet(a.name + ' 설정', body, { foot });

  function applyDraft() {
    if (url.value.trim() && !safeUrl(url.value.trim())) return 'HTTPS 주소만 등록할 수 있습니다.';
    a.role = role.value.trim() || a.role;
    a.keywords = keywords.value.trim();
    a.officialUrl = url.value.trim();
    a.adapter = adapterSel.value;
    a.config = { ...(a.config || {}), ...(draft.config || {}) };
    const ad = getAdapter(a.adapter);
    a.autoCall = ad.mode === 'auto';
    a.autoCollect = ad.id === 'email';
    a.capabilities = draft.capabilities;
    a.limitDaily = Math.max(1, Number(dDaily.value) || 20);
    a.limitMonthly = Math.max(1, Number(dMonthly.value) || 300);
    a.lastTest = null;
    if (['email', 'api', 'mcp', 'messaging', 'webhook'].includes(a.adapter)) a.verifiedReply = false;
    write('agents');
    return '';
  }
}

function addAgent() {
  const name = h('input', { type: 'text', placeholder: '예: Gemini' });
  const url = h('input', { type: 'url', placeholder: 'https://…' });
  const role = h('input', { type: 'text', value: '개인 AI' });
  const adapter = h('select', {}, Object.values(ADAPTERS).map(x => h('option', { value: x.id }, x.label)));
  sheet('AI 추가', h('div', {}, labeled('이름', name), labeled('공식 주소', url), labeled('역할', role), labeled('연결 방식', adapter),
    h('div', { class: 'hint', style: { marginTop: '10px' } }, '수동/딥링크는 프롬프트 복사·화면 열기까지, API·Webhook·MCP는 사용자가 등록한 무료 엔드포인트가 있을 때만 동작합니다.')),
  {
    foot: h('button', { class: 'btn primary block', onclick: () => {
      const n = name.value.trim();
      if (!n) return toast('이름을 입력하세요.');
      if (state.agents.some(a => a.name.toLowerCase() === n.toLowerCase())) return toast('이미 등록된 이름입니다.');
      if (url.value.trim() && !safeUrl(url.value.trim())) return toast('HTTPS 주소만 등록할 수 있습니다.');
      state.agents.push({
        id: 'ag_' + Date.now().toString(36), name: n, service: n, vendor: '', role: role.value.trim() || '개인 AI',
        keywords: '', officialUrl: url.value.trim(), icon: '', color: '#4e5968', adapter: adapter.value,
        autoCall: getAdapter(adapter.value).mode === 'auto', autoCollect: adapter.value === 'email',
        config: {}, capabilities: [], auth: 'none', autoCall: false, autoCollect: false, enabled: true,
        lastTest: null, lastError: '', lastConnectedAt: null, successCount: 0, failCount: 0, totalMs: 0,
        verifiedReply: false, limitDaily: 20, limitMonthly: 300, usageNote: '', research: null,
      });
      write('agents'); closeSheet(); rerender();
    } }, '추가'),
  });
}

export { connLabel };
