# Edge origin 로컬 구현 계획

**최신:** 첫 독립 검토에서 P1/P2 없음·세 P2 경계 반영으로 보고됐다. 후속 P3 두 건은 직접 재현/보완했고 source index→실제 listener 양성 연결도 추가했다. 이번9건을 포함한 최종 전체2,473건·타입·린트·API 빌드 통과. 아래 최초2,464건은 이전 회차이며 맨 아래 후속 검토 보완을 현재 상태로 따른다. 실제 활성화/원격 차단은 유지한다.

**Goal:** 보완 설계의 세 P2와 fail-closed 경계를 합성 시험으로 구현하되 실제 환경은 기본 비활성으로 보존한다.

**Spec:** [위협 모델과 최소 계약](2026-11-09-edge-origin-design.md). 이번 후속 지시는 로컬 구현을 허용한다. 실제 활성화/배포·접근 확대·키 생성·기존 자료 삭제·커밋/푸시는 포함하지 않는다.

**Architecture:** 새 `apps/api/src/ingress.ts`는 mode/config, raw target/header 검사를 담당한다. `server.ts`의 공통 listener에서 URL 변환 전 검사하고 검증한 고정 URL만 Hono Request의 body/signal을 보존하여 전달한다. 기존 auth/core 권한은 그대로 실행한다. `composition.ts`는 명시적 mode와 완전한 Auth/CORS가 있어야 정책을 만들고 `index.ts`가 listener에 전달한다. `OUTFOOT_INGRESS_MODE` 미설정/direct는 비활성이다. 실제 환경 값은 설정하지 않는다.

**Tech Stack:** 기존 TypeScript/Node/Hono/Vitest. 새 의존성 없음.

## 구현 순서

- [x] API-only/Web wrapper의 legacy alias, 정상 normalization, raw target, 정확한 health 예외, 중복 raw header 및 mode+auth 누락의 RED를 기존 코드에서 확인한다.
- [x] 최소 validator/listener/조립 구현. Node legacy alias는 direct에서도 거부하는 명시 보강이며 core Edge prefix 지원은 유지한다.
- [x] early denial의 body/Expect100/keep-alive/pipeline·정상 스트림/취소와 origin/쿠키/기관 권한 회귀를 확장한다. 각각 필요한 실패를 먼저 확인한다.
- [x] 전체 테스트·타입·린트·API/Worker·양쪽 웹 빌드/번들·공백 검사. npm test의 API 산출물 재생성은 기록하고 실행 중 서버/Docker는 재시작하지 않는다.
- [x] 기존 해시·HEAD 보존, 독립 검토 범위, 미검증/활성화 차단을 보고한다.

## 구현 판단 기록

- 설정 모드는 `direct`(미설정 기본)와 `fixed-https`만 받으며 오탈자/빈 값은 시작 실패로 한다. fixed-https는 staging+정상 Auth+한 개의 동일 CORS origin을 요구한다.
- authority 헤더는 설정의 canonical 소문자 hostname/정확한 port 문자열과 일치해야 한다. 대소문자/기본 port 별칭을 요청에서 추측해 허용하지 않는다.
- raw pathname은 //·구조를 바꾸는 인코딩·dot segment를 거부한다. query는 형식 검사 후 byte 순서/escape를 유지하며 URL 파서가 표현을 바꾸면 거부한다.
- 내부 caller의 동일 헤더 위조는 판별 불가다. 인증·기관 경계는 유지하지만 edge 신원·실제 내부 전송 보호를 증명하지 않는다.
- 개인정보나 비밀값을 환경값·로그·테스트 fixture에 넣지 않는다. 테스트용 fixture는 실제 계정 생성/발급이 아니다.

## 구현과 실제 검사 결과

2026-11-09 로컬 구현은 완료, 독립 코드 검토 대기다. 실제 모드는 비활성 상태로 유지한다. 기본 `/api` 직접 연결은 유지하지만 Node에서 사용하지 않는 `/functions/v1/*` alias는404, auth의 liveness 예외는 query/fragment가 없는 정확한 GET/live만 허용하는 의도적 보강이다. `packages/api-core`와 Supabase 경로는 바꾸지 않았다.

### 코드 계약

- `ingress.ts`: 명시적 `direct`/`fixed-https` 파싱, staging/Auth/CORS 한 origin, canonical HTTPS authority와 raw target/raw headers 검사. raw target을 먼저 검사하고 정확한 GET/live에만 authority 예외를 준다.
- canonical hostname은 소문자 ASCII DNS/IPv4형이며 literal wildcard·userinfo·경로·query·fragment·trailing dot/기본포트 별칭을 받지 않는다. non-default 명시 port는 그대로 대조한다. IPv6·비canonical Unicode/대소문자 authority를 추측해 확장하지 않는다. 실제 provider 형태가 다르면 활성화를 멈추고 재검토한다.
- path는 `//`, dot로 시작하는 segment, encoded separator/percent/control, raw backslash/#/control, absolute/authority/asterisk 형식을 거부한다. percent-encoded Unicode와 query 데이터의 URL/`%23`/`%25`/`+`·반복 키·빈 값·빈 `?` 표식은 의미/문자열을 보존한다. URL parser가 표현을 바꾸면 거부한다.
- Host/Origin/Auth/Cookie/Fetch Metadata/session/framing 및 forwarded 계열의 중복을 rawHeaders에서 거부한다. canonical Host·X-Forwarded-Host와 단일 https proto가 모두 일치해야 하며 Forwarded는 거부한다. IP/proxy 힌트는 제거하고 인증·권한·감사 IP로 사용하지 않는다.
- `server.ts`: API-only/정적 웹 공통 listener가 Hono 변환 전에 검사한다. socket의 TLS 속성을 조작하지 않고 검증한 URL만 Request에 적용하며 body와 signal을 보존한다. 거부는 body를 drain하지 않고 pause, 고정 오류/Connection:close, 응답 완료 또는 최대1초 후 종료한다. 같은 소켓 뒤 요청은 실행하지 않고 Expect100도 검사 뒤 허용한다.
- `composition.ts`/`index.ts`: 실제 Auth 구성·probe와 정확한 CORS를 통과해야 정책을 반환/전달한다. 누락/잘못된 mode·Auth 시작/probe 실패는 listener 개방 전 실패하고 열린 자원을 정리한다. 기존 S3 await 변경을 보존했다.

### 증거와 한계

- 신규 전용94건 + production JS 시작 실패3건 = **97건**. API-only/Web wrapper, 미지/정적/내부 경로, Node alias와 core Edge 보존, raw target/중복 헤더, 정확한 health 예외, fail-closed, CSRF/CORS, 합성 기관 경계, cookie 전달/조건부 logout 인자, 지연 CL/chunked/Expect100 거부, 잘못된 framing, pipeline·keep-alive·chunked body·실제 HTTP 중단 signal을 검사했다.
- 최초 RED 28건에는 당시 Node fetch가 Host override를 무시한 하네스 오류가 섞여 있었다. node:http/raw socket으로 바꾸고 Vitest 배열 인자 전달도 수정했다. 검증 완료 후 raw validator 제거14실패·health 예외 확대4실패·Auth 요구 제거1실패의 mutation을 별도로 확인하고 원문을 복원했다. 이는 전체 시험 수에 중복 합산하지 않는다.
- 최종 `npm test`: **2,464건**. API161, web1,398, Worker5, core393, contracts147, definitions34, adapters32, Auth PoC5, storage3, scripts156, PG tools49, container tools15, UI tools66. 모두 통과. `npm test`는 Git 제외 API dist를 재생성했다. 실행 중 프로세스를 재시작한 것이 아니다.
- `npm run typecheck`, `npm run lint`, API 빌드(npm test 내), `npm run worker:build`, `npm run build`, `npm run web:build-node`와 두 번들 비밀값 검사를 통과했다. 기존 웹 청크500kB 경고는 유지한다. Deno·Docker·원격/브라우저 E2E는 이번에 실행하지 않았다.
- 새 auth cookie 검사는 합성 Auth port에서 반환한 속성의 HTTP 보존과 조건부 logout 인자 전달이다. 실제 Better Auth 세션 발급/삭제·DB·브라우저 쿠키 동작을 새 모드로 검증한 것은 아니다. 교차 기관 검사는 실제 core/환자 service와 합성 identity/data port의 연결이며 실제 DB RLS 검증을 대체하지 않는다. 파일 권한/토큰·상한·동시성은 기존 전체 회귀를 통과했으나 새 모드+실제 S3 업로드 조합은 미실행이다.
- 본문/취소 시험은 소유한 임시 loopback에서 수행했다. 무한 스트림/대규모 부하·모든 proxy 재전송·실제 네트워크 공격의 메모리/시간 상한을 보장한 것으로 확대하지 않는다.
- 내부 caller도 canonical 헤더를 만들 수 있으며 이 구현은 edge 신원을 인증하지 않는다. 정확한 헤더와 합성 인증이 있는 요청의 통과는 이 한계를 숨기지 않는다. 실제 edge-to-app TLS/동등 보호·private caller 범위는 미입증이다.
- 증거 폴더: `.local/m07-edge-implementation-2026-11-09/`. 로그에는 원시 자격정보·사용자 자료를 넣지 않았다. 합성 설정 임시 디렉터리/자체 HTTP 서버는 각 테스트에서 정리했다. 기존 데이터·실행 중 API/Docker·환경 설정·권한은 변경하지 않았다.

## 독립 검토 요청문

이번 요청은 기본 비활성 ingress 코드 묶음의 독립 보안 검토다. 실제 mode 설정·배포·DB/Auth/Docker 실행·자격정보 생성·커밋/푸시는 하지 말아 주세요. 기존 UI/S3 미커밋 변경을 보존하고 수정 없이 findings를 먼저 보고해 주세요.

검토 파일:

1. 제품: `apps/api/src/ingress.ts`, `server.ts`, `auth.ts`, `composition.ts`, `index.ts`.
2. 신규 테스트: `ingress.test.ts`, `ingress-config.test.ts`, `ingress-composition.test.ts`; 기존 `production.test.ts`의 새3건.
3. 계약: 이 문서, `2026-11-09-edge-origin-design.md`, `docs/38_RAILWAY_PREFLIGHT.md` 최신 절. composition의 S3 await 2줄은 앞선 검토 범위로 구분한다.

필수 판정: 전체 listener 적용/API-only alias, raw target→raw headers→정확한 health 예외 순서와 origin/path/query 불변, fail-closed 및 index 정책 전달, body/Expect100/connection lifecycle, 기존 CSRF·쿠키·기관/파일 권한과 direct/core 회귀, 민감정보 로그 제외. 헤더 일치를 edge 신원 또는 실제 TLS 증명으로 오해하는 표현도 확인해 주세요. P1/P2/P3별 실제 재현과 코드 추론을 구별하고 file:line·영향·재현·최소 수정 방향을 보고해 주세요.

빠른 로컬 재검증은 `npm exec --offline --workspace @outfoot/api -- vitest run --config vitest.config.ts src/ingress.test.ts src/ingress-config.test.ts src/ingress-composition.test.ts`이며 자체 loopback 권한/임시 파일 쓰기가 필요하다. `npm test`는 Git 제외 API 산출물을 다시 빌드한다. 기존 실행 중 서비스는 재시작하지 않는다. 실제 provider 헤더/신뢰/전송 보호를 확인하기 전에는 호환성을 추측해 허용 목록을 넓히지 않는다.

## 다음 단계

독립 코드 검토 뒤 필요한 좁은 보완을 진행한다. 그동안 권한 변경 없는 다음 M07 작업은 runtime-only private 설정 주입·DB 준비 설계/합성 검증이다. 원격 대상·비용/도메인·운영자·내부 신뢰 inventory·TLS/edge 경로 입증과 명시 승인 전 활성화/배포는 차단한다. 기존 Task23 미완료를 이 결과로 완료 처리하지 않는다.

## 보존·종료 확인

HEAD `20467a7` 유지, 미커밋 총47파일이다. 시작 시38파일 중33파일은 SHA-256이 같고, 나머지5파일은 이번 API 조립/결과 문서의 의도한 갱신뿐이다. 기존 UI·S3 구현/시험은 그대로 보존했다. 커밋·푸시·배포·실제 모드/보안 설정·자격정보 생성 없음. 임시 caffeinate PID69878은 22:21:01~22:36:40 KST에만 실행하고 정확한 전체 명령 확인 후 종료·PID 없음·대기 세션 종료를 확인했다.

## 후속 독립 검토 P3 보완 · 2026-11-09

전달받은 첫 독립 로컬 보안 리뷰는 새 P1/P2 없음, 앞선 세 P2 경계 반영이다. 리뷰어40 합성 assertion은 리뷰어의 직접 검사이며 전체 테스트 재실행은 아니었다. 새 P3 두 건과 index 전달 양성 검사 제안만 이번 범위로 삼았다.

1. **빈 구분자:** direct `withNodeAuth`의 `URL.search/hash`는 빈 `#`/`?#`를 빈 문자열로 표시해 liveness 예외가 넓어졌다. internal origin의 직접 Request에서 두 조건204를 재현했고, URL 원문에 `?` 또는 `#`가 있으면 예외로 삼지 않도록 수정해403을 확인했다. 정확한 GET/live와 기존 query/fragment 거부까지6회귀를 추가했다.
2. **지원 불가 메서드:** fixed 모드 TRACE가 실제 raw HTTP에서 Request 생성 중500을 내는 것을 재현했다. canonical authority 검사 후 TRACE/TRACK을 명시적405/METHOD_NOT_ALLOWED로 거부해 handler·adapter 오류까지 가지 않는다. 현재 Node parser는 TRACK을 listener 전에400으로 거부하며 그 기존 결과를 보존한다. CONNECT는 기존 별도 종료 처리, 그 밖의 메서드/업무 라우팅은 변경하지 않았다. raw HTTP2회귀를 추가했다.
3. **양성 조립 연결:** 합성0600 설정과 DB/Auth 외부 효과 대역만 사용하고 실제 `index.ts`를 import해 진짜 listener를 열었다. canonical 헤더 요청이 실제 core health200에 도달하고 소유 종료 handler로 자원을 닫는1회귀를 추가했다. index의 정책 전달을 임시 제거했을 때403으로 실패함을 확인한 뒤 정확히 복원했다. production 코드의 테스트 전용 분기나 설정은 추가하지 않았다. 이는 실제 source 진입점 연결 시험이며, 원격/실제 DB·Auth나 빌드된 production 양성 환경 실행을 뜻하지 않는다.

수정 전 실패는 빈 구분자2 + TRACE1의3건을 확인했다. TRACK은 기존400 회귀다. 처음 작성한 종료 callback 시험에 TypeScript signal 인자가 없어 전체 검사/API 빌드가 한 번 중단됐으며, 테스트 인자를 보완한 뒤 전부 다시 실행했다. 최초 실패를 제품 실패나 통과로 숨기지 않는다.

최종 신규9건, 관련4파일106건, **전체2,473건(API170 포함)**·전체 타입·린트·API 빌드·공백 검사 통과. 전체 npm test의 Git 제외 API dist 재생성을 기록하며 기존 실행 중 API/Docker는 재시작하지 않았다. 이번에 Worker/웹 빌드를 별도 다시 실행하지 않았고 관련 소스는 해시 동일하다. 앞선 빌드 결과를 새 실행으로 세지 않는다.

이번 추가 제품 범위는 `auth.ts`, `ingress.ts`, `server.ts`의405 타입이며 테스트는 `auth.test.ts`, `ingress.test.ts`, `ingress-composition.test.ts`다. `index.ts`는 변이 확인 후 이전 바이트 그대로다. 후속 검토는 이 차이와6+2+1 회귀에 집중할 수 있다. 실제 쿠키 발급·DB/S3 통합, private caller 신뢰·edge-to-app TLS·원격 활성화는 계속 미검증/차단이다.

증거는 `.local/m07-edge-review-fixes-2026-11-09/`의 RED/GREEN·index 변이·최종 전체 로그와 해시 manifest에 남겼다. 실제 설정·자격정보·원격·권한 변경, 커밋·푸시는 없다.

후속 검증의 임시 caffeinate PID73189은 22:43:32 KST에 시작하고 2026-11-09T22:50:30.004141+09:00에 종료·PID 없음 확인했다. HEAD20467a7·총48파일 미커밋을 유지한다.

## 제한 재검토 종료와 다음 조사 · 2026-11-09

후속 독립 제한 재검토에서 P3 두 건 및 index 정책 전달 연결의 누락이 해소됐고 새 중요 결함이 없다고 전달받았다. 실제 원격/신뢰 범위/TLS 검증을 포함한 판정은 아니다. 이 코드 묶음의 로컬 보완을 정리하고 [runtime private 설정·DB 준비 설계](2026-11-09-runtime-private-design.md)로 진행했다. 새 구현/원격 활성화는 아직 하지 않았다.
