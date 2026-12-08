/* Manual Adapter — 공식 자동 호출 수단이 없는 AI. 프롬프트 복사 + 답변 붙여넣기. */
export default {
  id: 'manual',
  label: 'Manual',
  mode: 'manual',
  summary: '프롬프트를 복사해 앱에 붙여넣고, 답변을 직접 가져옵니다.',
  evaluate(agent) {
    if (!agent.officialUrl) return 'unlinked';
    return 'manual';
  },
  async test() {
    return { ok: true, ms: 0, message: '수동 전달 방식입니다. 네트워크 연결 테스트가 없습니다.' };
  },
  async dispatch(agent, task) {
    return {
      ok: true,
      status: 'waiting_manual',
      note: '프롬프트를 복사해 ' + agent.name + '에 붙여넣고, 답변을 이 작업에 입력하세요.',
      link: agent.officialUrl || '',
    };
  },
};
