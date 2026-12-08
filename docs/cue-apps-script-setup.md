# Cue × AI Hub — Apps Script 설정 가이드

AI Hub가 **Gmail에서 Cue 에이전트(`jaewon.mun@bot.cue.im`)로 업무를 보내고, 회신을 다시 작업함에 붙이는** 무료 구조입니다.
PC를 켜 둘 필요가 없습니다. Google Apps Script(무료)가 Gmail을 대신 다룹니다.

```
AI Hub (GitHub Pages, 정적)
   ├─ POST /exec  action=send    → Apps Script → Gmail 발송 → Cue 에이전트 메일함
   └─ POST /exec  action=collect → Apps Script → Gmail 스레드에서 회신 추출
                                      ↑ 5분 트리거(scheduledPoll)가 미리 모아 둠
Cue 에이전트가 자기 주소로 회신 → 사용자의 Gmail로 도착 → Task ID로 매칭
```

> 실제 양방향(발송 → Cue 수행 → 회신 → AI Hub 표시)은 **이 설정을 마친 뒤 테스트 메일로만 검증됩니다.**
> 설정 전에는 AI 관리에서 Cue가 `설정 필요`로 표시됩니다. 주소만 등록해도 연결 완료로 바뀌지 않습니다.

## 0. 준비

- Google 계정(현재 AI Hub에 연결된 Gmail) 1개
- Cue 앱에서 에이전트 메일 주소 확인: Cue → 에이전트 → **Mail** (주소는 `이름@bot.cue.im`)
- Cue 에이전트에게 메일이 오면 **Mail > Inbox**에 들어갑니다. 에이전트가 답장을 보내려면 지시(Instructions)에 "받은 업무 메일은 확인 후 답장" 같은 규칙이 있으면 좋습니다. (Cue 동작 방식은 계정마다 다를 수 있음)

## 1. Apps Script 프로젝트 만들기

1. https://script.google.com → **새 프로젝트**
2. 프로젝트 이름: `AI Hub Gmail Bridge`
3. `gas/Code.gs` 전체를 편집기에 붙여넣기
4. `gas/appsscript.json` 내용을 **프로젝트 설정 → "appsscript.json 매니페스트 파일 표시"** 후 교체
5. `setup()` 안의 `CUE_ADDRESS`를 본인 주소로 바꾸기

## 2. 토큰 생성 · 속성 저장

편집기에서 `setup` 함수를 선택해 **실행** → 권한 승인(본인 계정) → **실행 로그**에 표시되는

```
AIHUB_TOKEN=xxxxxxxx...
```

를 복사합니다. 이 토큰은 다시 보여주지 않으니 안전한 곳에 두고, **GitHub·채팅·스크린샷에 올리지 마세요.**

`setup()`이 하는 일:
- Script Properties에 `AIHUB_TOKEN`, `ALLOWED_TO`(본인 Cue 주소), `ALLOWED_SENDER`(`@bot.cue.im`), `DAILY_SEND_CAP`(80) 저장
- `scheduledPoll` 5분 트리거 생성(중복 제거)

## 3. 웹 앱 배포

1. **배포 → 새 배포** → 유형 **웹 앱**
2. 설명: `ai-hub v1`
3. **실행 계정: 나**
4. **액세스 권한: 모든 사용자** (익명 허용 — AI Hub가 브라우저에서 호출하므로 필요)
5. 배포 → **웹 앱 URL**(`https://script.google.com/macros/s/…/exec`) 복사

> "모든 사용자"는 URL+토큰을 아는 사람이 호출할 수 있다는 뜻입니다. 토큰이 사실상 비밀번호이므로 노출하지 마세요. 의심되면 `setup()`을 다시 실행해 토큰을 교체하고 AI Hub에 새 토큰을 넣으면 됩니다.

## 4. AI Hub에 연결

1. AI Hub → **AI 관리 → ⚙ 고급 설정**
2. **배포 URL**과 **공유 토큰** 입력 → **저장** → **연결 테스트**
3. `Gmail 연결 확인 · 계정 · 오늘 남은 발송 N건`이 나오면 성공 (AI 관리에서 Cue가 `반자동 연결`로 표시)
4. **AI 관리 → Cue → 설정**에서 Cue 주소가 `jaewon.mun@bot.cue.im`인지 확인 → **저장 → 테스트**

## 5. 실제 양방향 검증 (필수)

브라우저 테스트만으로는 "Cue가 실제로 수행했는지"를 알 수 없습니다. 아래를 직접 한 번 확인해야 `양방향 자동 연결`로 바뀝니다.

1. AI Hub 홈에서 요청 입력: 예) `Cue에게 오늘 저녁 7시 식당 예약 가능한 곳 3곳만 조사해서 알려줘`
2. 실행 방식 **개별 실행 → Cue** 선택 → 보내기
3. Cue가 `반자동 연결`이면 발송 성공 후 작업이 **진행 중(회신 대기)** 로 표시됩니다
4. Cue 앱 → 에이전트 → **Mail > Inbox**에서 업무 메일 확인 (제목에 `[AI Hub] AH-XXXX-XXXX …`)
5. Cue가 회신하면 Gmail 받은편지함에 도착 → AI Hub **작업 → 회신 확인**
6. 회신이 작업에 붙고 Cue가 **양방향 자동 연결**로 표시됩니다

> 회신이 오지 않으면: Cue 에이전트의 Mail 알림/지시 설정, 스팸함, Gmail 필터를 확인하세요.
> 자동 수집은 `보낸 사람`이 `@bot.cue.im`인 메일만 인정합니다(발신자 검증).

## 6. 무료 한도와 자동 중단

| 항목 | 무료 한도 | AI Hub 동작 |
|---|---|---|
| Gmail 발송(무료 계정) | 약 100통/일 | `DAILY_SEND_CAP`(기본 80)에서 중단, AI Hub도 일 한도에서 중단 |
| Apps Script 트리거 | 일 90분 실행 | 5분 주기 폴링은 수 분 이내로 끝남 |
| Apps Script URL 호출 | 일 20,000회 | AI Hub는 발송·회신 확인 때만 호출 |
| Gmail 읽기 | 무료 | 회신 스레드만 조회(`newer_than:21d`) |

유료 결제수단은 어디에도 등록하지 않습니다.

## 7. 자주 막히는 곳

- **`응답이 JSON이 아닙니다`** — 배포 액세스가 "모든 사용자"가 아니거나, `/dev` URL을 넣은 경우. 반드시 `/exec` 사용.
- **CORS/프리플라이트 오류** — AI Hub는 `text/plain` POST로 보내 프리플라이트를 피합니다. 직접 curl로 확인: `curl -L "$URL" -H "Content-Type: text/plain" -d '{"action":"ping","token":"..."}'`
- **`토큰이 올바르지 않습니다`** — `setup()` 재실행 후 AI Hub에 새 토큰 저장.
- **발송은 되는데 회신이 안 붙음** — 제목의 Task ID가 유지되는지, 회신 발신자가 `@bot.cue.im`인지 확인.
- **중복 발송** — 같은 Task ID는 서버가 재발송하지 않고 기존 결과를 돌려줍니다.

## 8. 끄기 / 토큰 폐기

- AI Hub → 고급 설정 → **인증 토큰 폐기** → 브라우저에서 토큰 삭제
- Apps Script → 트리거에서 `scheduledPoll` 삭제
- Apps Script → 배포 → 보관처리(Archive)
