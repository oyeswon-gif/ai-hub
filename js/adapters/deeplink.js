/* Deep Link Adapter — 공식 웹/앱 화면을 열고 프롬프트를 붙여넣는 반자동 연결.
   '자동 호출'이 아니라 사용자가 직접 전송한다. */
import { safeUrl } from '../util.js';

export default {
  id: 'deeplink',
  label: 'Deep Link',
  mode: 'semi',
  summary: '공식 화면을 열어 주고 프롬프트를 복사합니다. 전송은 사용자가 직접 합니다.',
  evaluate(agent) {
    const url = safeUrl(agent.config?.deeplink || agent.officialUrl);
    return url ? 'semi_auto' : 'needs_setup';
  },
  async test(agent) {
    const url = safeUrl(agent.config?.deeplink || agent.officialUrl);
    if (!url) return { ok: false, ms: 0, message: '딥링크(HTTPS)를 입력하세요.' };
    return { ok: true, ms: 0, message: '딥링크가 등록되어 있습니다. 화면 열기·붙여넣기까지만 자동입니다.' };
  },
  async dispatch(agent, task) {
    const url = safeUrl(agent.config?.deeplink || agent.officialUrl);
    if (!url) return { ok: false, status: 'failed', error: '딥링크가 설정되지 않았습니다. AI 관리에서 주소를 등록하세요.' };
    return {
      ok: true,
      status: 'waiting_manual',
      note: '공식 화면을 열고 프롬프트를 붙여넣은 뒤, 답변을 이 작업에 입력하세요.',
      link: url,
    };
  },
};
