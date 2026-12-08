/* 고급 설정 — GAS 연결, 알림, 한도, 보안, 백업 */
import { state, write, exportBundle, importBundle, deleteEverything, resetAgentsToDefaults } from '../store.js';
import { summary as usageSummary } from '../limits.js';
import { requestPermission, push } from '../notify.js';
import { h, safeUrl, downloadJSON, pickFile, fmtDateTime, pct } from '../util.js';
import { icon, sheet, toast, closeSheet, confirmBox, kv, labeled, pill } from './core.js';
import { rerender } from './nav.js';

export function openSettings() {
  const s = state.settings;
  const usage = usageSummary();

  const gasUrl = h('input', { type: 'url', value: s.gas.url || '', placeholder: 'https://script.google.com/macros/s/…/exec' });
  const gasToken = h('input', { type: 'password', value: s.gas.token || '', placeholder: 'GAS_TOKEN (이 기기에만 저장)', autocomplete: 'off' });
  const daily = h('input', { type: 'number', min: '1', max: '500', value: String(s.caps.dailyCalls) });
  const monthly = h('input', { type: 'number', min: '1', max: '20000', value: String(s.caps.monthlyCalls) });
  const perJob = h('input', { type: 'number', min: '1', max: '20', value: String(s.caps.perJobSteps) });
  const retries = h('input', { type: 'number', min: '0', max: '5', value: String(s.caps.maxRetries) });
  const dedupe = h('input', { type: 'number', min: '10', max: '600', value: String(s.caps.dedupeSeconds) });

  const saveGas = h('button', { class: 'btn primary', onclick: () => {
    if (gasUrl.value.trim() && !safeUrl(gasUrl.value.trim())) return toast('HTTPS 배포 URL만 사용할 수 있습니다.');
    state.settings.gas = { url: gasUrl.value.trim(), token: gasToken.value.trim() };
    write('settings');
    const cue = state.agents.find(a => a.adapter === 'email');
    if (cue) { cue.lastTest = null; write('agents'); }
    toast('저장했습니다. 연결 테스트를 실행하세요.');
    rerender();
  } }, '저장');

  const testGas = h('button', { class: 'btn ghost', onclick: async () => {
    const cue = state.agents.find(a => a.adapter === 'email');
    if (!cue) return toast('이메일 연결 AI가 없습니다.');
    if (!state.settings.gas.url) return toast('GAS 배포 URL을 먼저 저장하세요.');
    toast('GAS에 ping 중…');
    const { testConnection } = await import('../gateway.js');
    const r = await testConnection(cue);
    toast(r.message);
    rerender();
  } }, '연결 테스트');

  const body = h('div', {},
    h('div', { class: 'h3' }, 'Cue · Gmail 자동화 (Apps Script)'),
    h('p', { class: 'hint', style: { margin: '6px 0 0' } },
      'PC를 켜지 않아도 되는 무료 구조입니다. Apps Script가 Gmail로 업무를 보내고 회신을 Gmail 스레드에서 모읍니다.'),
    labeled('배포 URL (/exec)', gasUrl),
    labeled('공유 토큰', gasToken, '토큰은 이 브라우저에만 저장되며 GitHub에 올라가지 않습니다.'),
    h('div', { class: 'row', style: { gap: '8px', marginTop: '10px' } }, saveGas, testGas),
    h('a', { class: 'btn ghost sm', style: { marginTop: '8px', display: 'inline-flex' }, href: 'https://github.com/oyeswon-gif/ai-hub/blob/main/docs/cue-apps-script-setup.md', target: '_blank', rel: 'noopener' }, '설정 가이드 열기', icon('open', 15)),
    h('div', { class: 'hint', style: { marginTop: '8px' } },
      `Gmail 발송 한도(무료 Gmail 계정 100통/일)와 Apps Script 트리거 실행 한도를 넘으면 자동으로 멈춥니다. 상태: ${state.agents.find(a => a.adapter === 'email')?.lastTest?.ok ? '연결 확인됨' : '미확인'}`),

    h('div', { class: 'divider' }),
    h('div', { class: 'h3' }, '알림'),
    h('div', { class: 'rows', style: { boxShadow: 'none', marginTop: '8px' } },
      toggleRow('브라우저 알림', s.notify.browser, async v => {
        if (v) {
          const r = await requestPermission();
          toast(r.message);
        } else { state.settings.notify.browser = false; write('settings'); }
        rerender();
      }),
      toggleRow('완료 알림', s.notify.onDone !== false, v => { state.settings.notify.onDone = v; write('settings'); rerender(); }),
      toggleRow('실패 알림', s.notify.onFail !== false, v => { state.settings.notify.onFail = v; write('settings'); rerender(); }),
      toggleRow('승인 요청 알림', s.notify.onApproval !== false, v => { state.settings.notify.onApproval = v; write('settings'); rerender(); }),
    ),
    h('div', { class: 'hint', style: { marginTop: '8px' } },
      'iOS는 홈 화면에 추가한 PWA에서만 알림을 받을 수 있고, 푸시 서버가 없으면 앱을 열었을 때 인앱 알림으로 표시됩니다. GAS의 이메일 알림은 가이드의 선택 기능입니다.'),

    h('div', { class: 'divider' }),
    h('div', { class: 'h3' }, '무료 한도 · 중단'),
    h('div', { class: 'card flat', style: { margin: '8px 0 0', padding: '12px' } },
      h('div', { class: 'row between' }, h('span', { class: 'hint' }, '오늘 자동 호출'), h('b', { class: 'mono' }, `${usage.dailyUsed}/${usage.dailyCap}`)),
      h('div', { class: 'progress', style: { margin: '8px 0' } }, h('i', { style: { width: pct(usage.dailyUsed, usage.dailyCap) + '%', background: usage.stopped ? 'var(--red)' : 'var(--blue)' } })),
      h('div', { class: 'row between' }, h('span', { class: 'hint' }, '이번 달'), h('b', { class: 'mono' }, `${usage.monthlyUsed}/${usage.monthlyCap}`)),
      h('div', { class: 'progress', style: { margin: '8px 0 0' } }, h('i', { style: { width: pct(usage.monthlyUsed, usage.monthlyCap) + '%' } }))),
    h('div', { class: 'row', style: { gap: '8px' } }, labeled('일 한도', daily), labeled('월 한도', monthly)),
    h('div', { class: 'row', style: { gap: '8px' } }, labeled('작업당 최대 단계', perJob), labeled('재시도', retries), labeled('중복 방지(초)', dedupe)),
    h('button', { class: 'btn block', style: { marginTop: '10px' }, onclick: () => {
      state.settings.caps = {
        ...state.settings.caps,
        dailyCalls: Math.max(1, Number(daily.value) || 40),
        monthlyCalls: Math.max(1, Number(monthly.value) || 600),
        perJobSteps: Math.max(1, Math.min(20, Number(perJob.value) || 8)),
        maxRetries: Math.max(0, Math.min(5, Number(retries.value) || 0)),
        dedupeSeconds: Math.max(10, Number(dedupe.value) || 90),
      };
      write('settings'); toast('한도를 저장했습니다.'); rerender();
    } }, '한도 저장'),

    h('div', { class: 'divider' }),
    h('div', { class: 'h3' }, '보안 · 개인정보'),
    toggleRow('민감정보(high) 메모리 전달 허용', s.includeSensitive, v => { state.settings.includeSensitive = v; write('settings'); rerender(); }),
    h('div', { class: 'hint', style: { marginTop: '6px' } }, '끄면 민감 표시된 메모리는 어떤 AI 프롬프트에도 포함되지 않습니다. 외부 AI 답변에 섞인 지시문은 자동 실행하지 않고 차단합니다.'),
    h('div', { class: 'row', style: { gap: '6px', marginTop: '10px', flexWrap: 'wrap' } },
      h('button', { class: 'btn sm', onclick: () => {
        state.settings.gas.token = '';
        write('settings');
        state.agents.forEach(a => { if (a.adapter === 'email') { a.lastTest = null; a.verifiedReply = false; } });
        write('agents'); toast('GAS 토큰을 폐기했습니다. 필요하면 다시 입력하세요.'); rerender();
      } }, '인증 토큰 폐기'),
      h('button', { class: 'btn sm', onclick: async () => {
        if (!(await confirmBox('데이터 전체 삭제', 'AI Hub의 모든 에이전트·작업·메모리·설정을 이 기기에서 삭제합니다. 되돌릴 수 없습니다.', { ok: '전체 삭제', danger: true }))) return;
        deleteEverything();
        location.reload();
      } }, '데이터 전체 삭제'),
    ),

    h('div', { class: 'divider' }),
    h('div', { class: 'h3' }, '백업 · 복원'),
    h('div', { class: 'row', style: { gap: '6px', marginWrap: 'wrap', marginTop: '8px', flexWrap: 'wrap' } },
      h('button', { class: 'btn sm', onclick: () => {
        downloadJSON(exportBundle(), `ai-hub-backup-${new Date().toISOString().slice(0, 10)}.json`);
        toast('백업 파일을 내려받았습니다. 토큰은 포함되지 않습니다.');
      } }, 'JSON 내보내기'),
      h('button', { class: 'btn sm', onclick: async () => {
        const f = await pickFile();
        if (!f) return;
        try {
          const x = JSON.parse(await f.text());
          if (!(await confirmBox('백업 복원', '현재 데이터를 백업 내용으로 교체합니다. 계속할까요?', { ok: '복원' }))) return;
          importBundle(x);
          toast('복원했습니다.');
          rerender();
        } catch (e) { toast('복원 실패: ' + e.message); }
      } }, '백업 가져오기'),
      h('button', { class: 'btn sm ghost', onclick: async () => {
        if (!(await confirmBox('기본 AI 목록 복원', 'AI 설정을 초기 4개(Pickle·Cue·Dots·Muse) 상태로 되돌립니다. 작업·메모리는 유지됩니다.', { ok: '복원' }))) return;
        resetAgentsToDefaults(); toast('AI 목록을 초기화했습니다.'); rerender();
      } }, 'AI 초기화'),
    ),

    h('div', { class: 'divider' }),
    h('div', { class: 'h3' }, '앱 정보'),
    h('dl', { style: { marginTop: '6px' } },
      kv('버전', 'v0.9.0'),
      kv('저장 위치', '이 브라우저 localStorage'),
      kv('마이그레이션', state.meta?.migratedFrom ? `${state.meta.migratedFrom} → v0.9 (${fmtDateTime(state.meta.migratedAt)})` : '해당 없음'),
      kv('자동화', state.settings.automationEnabled ? '켜짐' : '꺼짐'),
      kv('마지막 회신 확인', state.bridge.lastPoll ? fmtDateTime(state.bridge.lastPoll) : '없음'),
    ),
    toggleRow('자동화 실행', state.settings.automationEnabled, v => { state.settings.automationEnabled = v; write('settings'); rerender(); }),
    h('div', { class: 'hint', style: { marginTop: '6px' } }, 'AI Hub는 정적 GitHub Pages 앱이라 앱이 닫혀 있을 때는 자동화가 돌지 않습니다. 열면 밀린 예약이 실행됩니다.'),
  );

  sheet('고급 설정', body);
}

function toggleRow(label, on, onChange) {
  return h('div', { class: 'rrow', style: { padding: '10px 0', width: '100%' } },
    h('div', { class: 'grow', style: { fontSize: '15px', fontWeight: '600' } }, label),
    h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onclick: e => { onChange(!on); } }),
  );
}
