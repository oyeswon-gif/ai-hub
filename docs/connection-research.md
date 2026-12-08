# AI별 연동 조사 결과 (2026-12-08 확인)

조사 원칙: **공식 문서에 있는 것만 인정**. 확인되지 않은 API·MCP·웹훅은 "없음"이 아니라 "문서에서 확인되지 않음"으로 적고, 기능으로 표시하지 않습니다.

## 요약

| AI | 정체 | 공식 자동 호출 | 자동 답변 수집 | AI Hub 연결 방식 | 상태 표기 |
|---|---|---|---|---|---|
| **Cue** | Manus의 개인 에이전트 앱 (`cue.im`) | 이메일 수신(에이전트 메일함) | Gmail 회신 조회 | **Email (GAS)** | 설정 필요 → 반자동 → 양방향(실회신 확인 시) |
| **Pickle** | 개인 AI 비서 앱 (iOS/Android, 웹 없음) | 없음 | 없음 | **Manual** | 수동 전달 가능 |
| **Dots** | OpenAI의 ChatGPT 내 개인 에이전트(`chatgpt.com/dots`, 닷직이) | 없음(전용 공개 API 없음) | 없음 | **Deep Link** | 반자동 연결 |
| **Muse** | Meta의 개인 에이전트 (`muse.ai`) | 없음(공개 API 문서 없음) | 없음 | **Manual** | 수동 전달 가능 |

---

## 1. Cue (`jaewon.mun@bot.cue.im`)

- **정체**: Cue AI — Manus(Butterfly Effect)의 개인 에이전트 앱. 각 에이전트가 자기 이름의 `@bot.cue.im` 메일함, 전화번호, 지갑, 클라우드 컴퓨터를 가질 수 있음. 웹·macOS·Windows·iOS·Android 및 Apple Messages/WhatsApp 채널.
- **확인된 것**
  - 에이전트가 **자기 주소로 메일을 주고받는다**. 받은 메일은 에이전트의 **Mail > Inbox**에 들어간다.
  - 에이전트가 보낸 메일에 `Powered by Manus · Sent on behalf of …` 푸터가 붙고 Gmail에서 프로모션 탭으로 분류될 수 있다.
  - **Manus API v2**의 `agent.list` / `task.sendMessage`가 "Cue에서 만든 에이전트"의 main task에 접근할 수 있다.
- **확인되지 않은 것**
  - Cue 전용 웹훅(인바운드/아웃바운드 HTTP) 문서 없음.
  - 외부에서 에이전트를 호출하는 Cue 전용 공개 API 없음.
- **선택한 구조**: Gmail ↔ Apps Script 브리지.
  - AI Hub → GAS `send` → Gmail → `jaewon.mun@bot.cue.im` → Cue 에이전트가 수행 → 자기 주소로 회신 → 사용자의 Gmail → GAS `collect`(Task ID + 스레드 + 발신자 `@bot.cue.im` 검증) → AI Hub 작업함.
  - PC가 꺼져 있어도 GAS 5분 트리거가 회신을 모읍니다.
- **Manus API v2를 쓰지 않은 이유**: 크레딧을 소모하는 API로, 무료 한도가 보장되지 않아 "추가 비용 0원" 원칙과 충돌. 필요하면 별도 Adapter로 추가할 수 있으나 **기본 비활성**.
- **남은 확인**: 실제 계정에서 (1) 에이전트가 인바운드 업무 메일을 실제로 처리하는지, (2) 답장이 오는지. → 사용자 테스트 체크리스트 5단계.
- 출처: <https://cue.im/>, <https://help.cue.im/en/articles/17212554-what-is-cue-and-how-do-i-get-started>, <https://open.manus.ai/docs/v2/agents-overview>

## 2. Pickle (피클)

- **정체**: 개인 AI 비서 앱. **웹·데스크톱 버전이 없는 앱 전용** 서비스.
- **확인된 것**: 앱 안에서 채팅·전화·작업·예약 대행. 다른 앱에서 받은 내용을 앱으로 넘기는 공유 시트가 있음.
- **확인되지 않은 것**: 공개 API, MCP, 웹훅, 이메일 수신 주소, 개인 에이전트 호출 인터페이스, 문서화된 딥링크/URL 스킴, iOS 단축어 액션.
- **결론**: AI Hub → Pickle 자동 호출은 **불가**. `Manual` Adapter로 프롬프트 복사 + 앱 열기까지만 지원하고, 답변은 사용자가 붙여넣습니다. UI에서도 "수동 전달 가능"으로만 표시합니다.
- **자동화 대안**: 없음(공식 수단 부재). 차기 확인 대상은 앱 업데이트로 URL 스킴/단축어가 공개되는 경우입니다.

## 3. Dots (OpenAI dots · 개인 에이전트 '닷직이')

- **정체**: OpenAI가 ChatGPT에 넣은 개인 에이전트 **dots**. ChatGPT 모바일 앱·데스크톱 앱·데스크톱 웹에서 만들고 대화하며, 이름을 정하면 `@이름-dot` 핸들을 씁니다. 자체 클라우드 컴퓨터, 플러그인(4,000+ 앱), 병렬 백그라운드 작업, 메모리를 가집니다.
- **확인된 것**: ChatGPT Plus/Pro 등에서 사용. **모바일 웹은 미지원**. 컴퓨터 연결은 ChatGPT 앱이 켜져 있어야 함. Slack 등 메시징 채널 연동.
- **확인되지 않은 것**: **dots 전용 공개 개발자 API**. (ChatGPT API는 별개 제품이며 유료 — brief의 "OpenAI 유료 API 임의 사용 금지"에 해당)
- **결론**: `Deep Link` Adapter로 `https://chatgpt.com/dots`를 열고 프롬프트를 복사합니다. 전송·수집은 사용자 수동. `반자동 연결`로 표시하며 자동 호출로 표시하지 않습니다.
- **ChatGPT Work/Codex**: dots를 외부에서 호출하는 인터페이스가 아니므로 연결 대상에서 제외(문서상 dots의 플러그인/메시징 채널은 dots 쪽에서 당기는 구조).
- 출처: <https://openai.com/index/introducing-dots/>, <https://learn.chatgpt.com/docs/dots>, <https://help.openai.com/en/articles/20001530-getting-started-with-your-dot>

## 4. Muse (Meta Muse)

- **정체**: Meta의 개인 AI 에이전트. `muse.ai`, iOS/Android 앱, **WhatsApp** 채널. 브라우저 자동화로 실제 업무를 수행하고, 토큰(무료 주간 1억 + 추천 10억)으로 과금.
- **확인되지 않은 것**: 공개 API, 웹훅, MCP, 문서화된 딥링크/단축어. 초기 US 한정 안내가 있었고 지역 지원은 변동.
- **결론**: `Manual` Adapter. 프롬프트 복사 + 공식 웹 열기. WhatsApp으로 AI Hub가 먼저 말을 거는 것은 WhatsApp Business API가 필요해 무료 범위를 벗어나므로 제외.
- 출처: <https://muse.ai/join>, <https://www.allthingsmuse.com/articles/muse-invite-codes/>

---

## 백그라운드 처리 구조 비교 (Cue 브리지)

| 방식 | 무료 조건 | 인증 | PC 꺼짐 | 장점 | 단점 |
|---|---|---|---|---|---|
| **Google Apps Script** ✅ | Gmail 100통/일, 트리거 90분/일, URL 호출 20,000/일 | 본인 Google 계정 OAuth | ✅ | 이미 쓰는 Gmail 그대로, 설정 파일 1개, 시트/메일 API | 콜드 스타트 수 초, CORS는 `text/plain` 우회 필요 |
| Cloudflare Workers | 10만 요청/일, CPU 10ms | 자체 토큰 + Gmail OAuth 직접 구현 | ✅ | 빠름 | Gmail OAuth 토큰 갱신·저장을 직접 구현해야 함(무료 KV 의존) |
| Firebase | Hosting 무료, Cloud Functions는 유료(Blaze) | Firebase Auth | ✅ | 확장성 | **무료 원칙 위반 위험**(함수 과금) |
| GitHub Actions cron | 2,000분/월 | 저장소 시크릿 | ✅ | git과 통합 | 최소 5분·지연 큼, 시크릿을 저장소에 두게 됨(키 노출 위험) |

→ **GAS 채택**: 추가 결제 0원, 비밀키가 저장소가 아닌 Google 속성에 있고, 이미 Gmail을 쓰는 구조와 일치.

## 한계 (명시)

- Cue가 인바운드 메일을 실제로 처리하는지는 **계정 설정에 의존**하며, AI Hub가 그것을 강제할 수 없습니다.
- Gmail 회신은 `@bot.cue.im`만 인정하므로, Cue가 다른 주소로 회신하면 수집되지 않습니다(수동 입력 가능).
- 자동화·회신 수집은 **AI Hub를 열 때** 또는 GAS 트리거에서만 동작합니다. AI Hub 자체는 정적 사이트라 앱이 닫혀 있으면 브라우저 작업이 돌지 않습니다.
