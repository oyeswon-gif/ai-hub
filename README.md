# AI Hub v0.9

여러 개인형 AI(Pickle · Cue · Dots · Muse)에게 **한 번의 요청으로 업무를 나눠 보내고, 진행 상태와 결과를 한곳에서 받는** 개인용 AI 오케스트레이션 앱입니다.
GitHub Pages 정적 호스팅, 설치형 PWA, 추가 비용 0원, 유료 API 없음.

- 서비스: <https://oyeswon-gif.github.io/ai-hub/>
- 이전 버전: `v0.3.1` (`baseline-v0.3.1` 태그) — 문제가 생기면 이 태그로 롤백
- **v1.0 아님**: 아래 "실제 검증 상태"에서 미검증 항목이 남아 있는 동안 v1.0을 붙이지 않습니다.

## 실제 검증 상태 (정직 고지)

| 항목 | 상태 |
|---|---|
| 모바일 UI·다크모드·오프라인·마이그레이션·백업/복원 | 실제 브라우저에서 검증 (docs/verification.md) |
| 7개 실행 모드·승인·취소·재시도·한도 중단 | 실제 브라우저에서 검증(자동 호출 불가 AI는 수동 대기로 표시) |
| Cue 이메일 발송·회신 수집 | **미검증** — 사용자가 Apps Script를 배포하고 테스트 메일을 보내야 확인됨 |
| Pickle·Dots·Muse 자동 호출 | **불가(공식 API 없음)** — 수동/딥링크만 |
| 백그라운드 실행(앱 닫힘) | **불가** — 정적 사이트 한계. Cue 회신 수집만 GAS 트리거로 가능 |

## 주요 기능

- **통합 입력**: 요청을 규칙으로 분석해 9개 목적·7개 실행 모드(자동/개별/병렬/순차/협업/교차 검증/장애 대응)로 분배
- **Agent Gateway**: 7종 Adapter(API·Email·Webhook·MCP·Messaging·Deep Link·Manual), 연결 상태 7단계, AI별 15개 관리 항목, 성공률·평균 응답
- **공통 메모리**: 10개 항목, 프로젝트 분리, AI별 공유 승인, 관련 정보만 선별, 프롬프트 인젝션 차단
- **자동화·알림**: 매일/매주/간격 규칙, 실행 이력, 중복 방지, 인앱 알림, 브라우저 알림
- **비용·보안**: 일/월/에이전트 한도와 자동 중단, 중복·재시도 제한, 로그 마스킹, 토큰 폐기, 전체 삭제, JSON 백업
- **모바일**: iPhone Safe Area, 키보드 대응, 가로 스크롤 0, 다크모드, 180/192/512 아이콘, SW 업데이트

## 빠른 시작

1. iPhone Safari에서 <https://oyeswon-gif.github.io/ai-hub/> 열기 → 공유 → **홈 화면에 추가**
2. 홈에서 업무 입력 → 실행 방식 선택 → 보내기
3. 수동 AI는 **작업 → 답변 입력**에 결과를 붙여넣기
4. Cue 자동 발송·회신 수집: [docs/cue-apps-script-setup.md](docs/cue-apps-script-setup.md)

## 구조

```
index.html · css/app.css · sw.js · manifest.json
js/            엔진(store·gateway·planner·orchestrator·memory·automation·limits) + ui/
js/adapters/   7종 Adapter (새 AI는 파일 하나 추가)
gas/           Cue Gmail 브리지 (Apps Script)
docs/          연동 조사 · 설정 가이드 · 아키텍처 · 검증 기록
tools/check_sw.py  캐시/이미지/import 일관성 검사
```

자세한 설계는 [docs/architecture.md](docs/architecture.md), AI별 연동 조사는 [docs/connection-research.md](docs/connection-research.md)를 보세요.

## 보안

- API 키·토큰은 브라우저 localStorage에만 저장하고 저장소에 올리지 않습니다. 백업 JSON에도 기본 포함되지 않습니다.
- 모든 외부 요청은 HTTPS만, 사용자가 등록한 엔드포인트로만 전송합니다.
- 외부 AI 답변에 섞인 명령문은 실행하지 않고 차단 표시합니다.

## 개발

```bash
python3 -m http.server 8000     # 로컬 확인 (모듈 로딩)
python3 tools/check_sw.py       # 캐시·아이콘·import 검사
```
