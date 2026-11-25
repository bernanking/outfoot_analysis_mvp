# M07 Edge·HTTPS origin 경계 조사와 설계 제안

## 최신 상태

이 문서는 최초 조사와 보완 설계 이력을 담는다. 후속 로컬 구현 요청에 따라 아래 최소 계약을 기본 비활성 코드와 합성 테스트로 구현했다. [최종 구현·검증·독립 검토 범위](2026-11-09-edge-origin-implementation.md)를 현재 실행 상태로 따른다. 아래 ‘구현 보류’는 설계 검토 당시 경계이며, **실제 모드 활성화·원격 배포/접근 확대 차단은 지금도 유효**하다. 원격 신뢰 범위와 내부 구간 보호를 입증했다는 뜻은 아니다.

2026-11-09. **조사·제안이며 제품 구현·활성화 승인이 아니다.** HEAD20467a7의 기존37파일을 보존하고 현재 보호 경계만 합성 재현했다. 실제 Railway 접근·원격 생성/배포·비밀/키 생성·접근 권한/네트워크 변경은 하지 않았다.

## 독립 보안 검토 반영 · 2026-11-09

구현 전 P2 명세3건을 반영했다. **① API-only와 정적 웹을 포함한 모든 Node API listener에서 ingress 검사, ② 새 raw-target 검증과 path/query·origin 불변 조건, ③ 검증을 지난 정확한 GET/live만 health 예외**가 필수다. 인증 설정 누락·중복 raw 헤더·거부된 업로드/keep-alive·쿠키·교차 기관 회귀도 추가했다. 제품 구현은 계속 보류한다.

추가 직접 진단에서 API-only `/functions/v1/api/v1/health`는200, canonical `/api/v1/health`는403이었다. 정적 웹 wrapper에서는 같은 alias가404였다. 이는 합성 API-only의 origin 경계 차이이며 **배포된 운영 경로나 직원 인증 우회를 입증한 것이 아니다.** core의 legacy prefix 지원과 Node guard의 `/api` 조건이 다르다는 코드 근거와 일치한다.

기존 `isSafeRequestPath`가 `//`, encoded slash, raw `#`, query 내 제어 문자를 허용하는 입력도 직접 확인했다. backslash와 absolute-form은 기존 helper가 거부하는 조건이다. 따라서 이 helper의 true를 신규 URL 정규화의 안전 증거로 재사용하지 않는다. 추가 진단은 실제 loopback health4조건·helper9조건이며 새 보호 구현의 통과 수가 아니다. 증거는 `.local/m07-edge-review-2026-11-09/`다.

내부 서비스의 헤더 위조 가능성 및 **실제 edge-to-app 구간의 TLS/동등 전송 보호 미입증**을 그대로 남긴다. HTTPS라는 설정·헤더나 일반 private-network 설명은 이 연결의 암호화/peer 인증 증거가 아니다. 별도 입증과 대상·신뢰 범위 승인 전 활성화는 차단한다.

## 결론

403에는 독립적인 두 원인이 있다. Node HTTP adapter가 내부 연결을 `http://` origin으로 변환하고, `withNodeAuth`는 전달 헤더 자체도 거부한다. 헤더 삭제만으로 HTTPS origin 불일치가 해소되지 않는다.

권고는 **고정된 공개 HTTPS origin 하나를 사용하는 명시적 배포 모드**를 별도 검토하는 것이다. 요청 헤더에서 origin·사용자·권한·신뢰 IP를 추론하지 않는다. 기본/로컬 모드는 그대로 유지하고, 신뢰 범위와 대상이 승인되기 전에는 새 모드를 활성화하지 않는다.

다만 Host·전달 헤더가 맞는다는 사실은 **Railway edge를 거쳤다는 증명은 아니다.** 같은 환경의 내부 서비스도 같은 헤더를 보낼 수 있다. 따라서 이 제안은 ‘승인된 프로젝트/환경 전체를 내부 네트워크 신뢰 범위로 삼고, 모든 업무 권한은 세션·기관·직원 상태 등 앱 인증으로 검사’하는 모델이다. 내부 요청까지 edge 경유만 허용해야 한다면 별도의 검증 가능한 ingress 식별/격리 수단이 필요하다. 이 차이는 숨기거나 코드만으로 해결됐다고 표현하지 않는다.

## 1. 현재 코드와 직접 확인한 원인

- `apps/api/src/server.ts`는 `node:http` listener를 쓴다. 설치된 `@hono/node-server`2.1.5는 HTTP/1 요청의 `incoming.headers.host`와 소켓 TLS 여부로 URL을 만든다. `X-Forwarded-Proto`를 자동 반영하지 않는다.
- `apps/api/src/auth.ts`는 origin이 설정된 API에서 URL origin 일치, 전달 헤더 부재, 요청 Origin/Fetch Metadata, 쓰기 메서드의 명시적 Origin을 검사한다. GET `/api/v1/live`만 예외이고 `/ready`·HEAD/live는 예외가 아니다.
- `packages/server-adapters/src/auth/runtime.ts`는 고정 baseURL/trustedOrigins와 HTTPS 기준 Secure 쿠키, HttpOnly·SameSite=Lax·Path=/api를 사용한다. IP 추적은 꺼져 있고 로그인 제한은 DB의 공통 제한이어서 이번 문제를 해결하려고 클라이언트 IP 신뢰 기능을 도입할 필요가 없다.
- API core는 `ALLOWED_ORIGINS`로 별도 CORS 검사를 하고 직원 세션/기관/상태/작업 권한을 확인한다. origin 통과는 인증 성공이 아니다. 공개 질문지의 토큰 경계도 유지해야 한다.

### 합성 관찰 16조건

현재 제품 코드를 직접 호출한 Request9조건과 자체 임시 loopback HTTP7조건을 실행했다. 아래204는 **진단용 downstream 도달 표시**이며 실제 로그인/업무 성공이 아니다.

| 조건 | 관찰 |
| --- | --- |
| canonical HTTPS·전달 헤더 없음 | 진단204 |
| canonical HTTPS에 X-Forwarded-Proto만 추가 | 403 |
| HTTP로 구성된 URL에서 모든 전달 헤더 제거 | 403 |
| HTTPS 쓰기·Origin 정확히 일치 | 진단204 |
| 쓰기 Origin 누락/외부, cross-site, null Origin, 중복 Origin | 각각403 |
| 실제 HTTP public Host·전달 헤더 없음 | URL이 http, 403 |
| 실제 HTTP public Host·Railway 형태 전달 헤더 | URL이 여전히 http, 403 |
| 내부 Host·외부 X-Forwarded-Host | 내부 http URL, 403 |
| 중복 Host 원시 HTTP | URL은 첫 Host, Headers.get(host)는 두 값 결합, 현재403 |
| GET/live 대 HEAD/live·GET/ready | 진단204 대403·403 |

중복 Host는 단순 Request 단위 검사만으로 충분하지 않다. 향후 고정 origin 재구성 전에 rawHeaders에서 단일 authority인지 검사해야 한다. 지금의403 관찰을 향후 정규화 코드에서도 안전하다는 증거로 재사용하지 않는다.

진단은 외부 통신·자격증명 없이 수행했고 자체 서버 종료와 로그의 raw host/IP 제외를 확인했다. 최초 중복 Host 진단은 Node HTTP 클라이언트의 배열 인자 거부로 서버에 도달하지 않아, raw loopback 요청으로 하네스만 수정해 재실행했다. 제품 결함이나 성공으로 세지 않았다. 기존 auth/server **29건**도 직접 통과했다. 증거는 `.local/m07-edge-design-2026-11-09/`다.

## 2. 플랫폼에서 확인한 것과 아직 없는 근거

2026-11-09 공식 문서 기준:

- 공개 HTTP edge는 HTTPS를 요구하고 `X-Forwarded-Proto:https`, 원래 Host를 나타내는 `X-Forwarded-Host` 등을 설명한다. client-supplied/중복 헤더의 세부 처리나 앱이 신뢰할 고정 peer 대역/암호학적 edge 증명은 이 문서에서 확인하지 못했다. [공개 네트워크 명세](https://docs.railway.com/networking/public-networking/specs-and-limits).
- private mesh는 같은 project/environment의 서비스를 연결하고 프로젝트·환경 사이를 격리한다. 따라서 내부 서비스 접근은 edge 출처 보증과 다르다. [private networking 구조](https://docs.railway.com/networking/private-networking/how-it-works).
- TCP proxy는 별도 외부 접근 경로다. 검수 API에는 이를 임의로 열지 않는다. [TCP proxy](https://docs.railway.com/networking/tcp-proxy).
- 실제 계정의 공개/사설 경로, alias domain, proxy 추가 여부, edge-to-app 전송 보호와 헤더 보존/재작성·중복 처리 계약은 아직 확인하지 않았다. 커뮤니티 자동응답을 공식 보안 보증으로 채택하지 않는다. 예상 peer IP나 hop 수를 신뢰 규칙으로 하드코딩하지 않는다.

## 3. 비교한 접근과 권고

| 접근 | 장점 | 한계/판정 |
| --- | --- | --- |
| 승인된 격리 환경 + 고정 HTTPS origin 정규화 | 최소 변경. 동적 Host/IP 신뢰 불필요. 현재 인증·쿠키·CSRF를 보존할 수 있음 | 내부 caller도 정확한 헤더를 만들 수 있다. 환경 전체의 신뢰 범위 승인·통제 필요. **권고안, 아직 채택/구현하지 않음** |
| edge만 증명하는 별도 ingress 인증/격리 | 내부 direct 요청까지 구별 가능 | 플랫폼의 검증 가능한 peer/mTLS/서명/ACL 계약 또는 별도 경로 설계가 필요하다. 현재 근거·권한 없음. sidecar를 추가하는 것만으로는 해결되지 않음 |
| 모든 전달 헤더 또는 고정 hop/IP 추측을 신뢰 | 구현이 짧음 | origin 주입·내부 위조·proxy topology 변화 위험. 채택하지 않음 |

새 원격 환경을 맡을 사용자가 승인할 범위는 ‘어떤 프로젝트/환경의 어느 서비스·운영자가 내부 통신에 접근할 수 있는지’다. 일반 기능 구현 승인이나 이번 조사 지시를 이 네트워크 신뢰 범위 승인으로 확대하지 않는다.

## 4. 보완된 최소 계약

이 절은 검토할 설계이며 제품·실행 가능한 설정을 추가하지 않았다.

### 4.1 적용 지점과 fail-closed 설정

- ingress는 `withNodeAuth`의 `/api` 분기 안이 아니라 **Node API listener의 URL 변환 전 공통 진입점**에서 검사한다. API-only와 정적 웹 조립, 정상/오류/미지 경로에 모두 적용한다. wrapper 존재가 보안 조건이 되지 않는다.
- 새 모드가 없을 때의 정상 direct/local `/api` 동작은 유지한다. 다만 Node에서 `/functions/v1/*` legacy prefix를 **명시적으로 거부**하는 보완을 별도 회귀로 고정한다. core의 Supabase/Edge legacy 경로 지원은 바꾸지 않는다. Node에서 alias를 canonical 경로로 rewrite/redirect하지 않는다.
- Railway 환경변수·헤더 존재·배포 추측으로 모드를 켜지 않는다. 새 staging ingress 모드는 고정 HTTPS auth origin, 정상 인증 조립과 정확한 CORS origin을 모두 요구한다. 누락/불일치/초기화 실패를 `origin=undefined`인 실행 상태로 되돌리지 않고 listener를 열기 전에 실패시킨다. 운영 활성화는 M08 승인과 분리한다.
- 설정에는 공개 가능한 canonical authority 한 개만 둔다. userinfo·경로·query·fragment·literal `*`·다중 origin을 거부한다. 실제 자격증명/대상은 합성 계획에 넣지 않는다.

### 4.2 raw request-target 계약

`isSafeRequestPath`는 기존 정적 경로 보호용이며 새 parser의 대체가 아니다. 새로운 validator는 Node의 원래 request-target을 **URL 생성·percent decoding·health 판정 전에** 검사한다.

1. origin-form만 받는다. 단일 `/`로 시작하고 pathname의 `//`·빈 authority 유사 형태, absolute-form, authority-form/CONNECT, asterisk-form을 거부한다.
2. raw target 전체에서 backslash, `#`, 공백·C0/DEL 제어 문자, 잘못된 percent escape를 거부한다. Node HTTP parser 거부에만 의존하지 않는다.
3. 첫 `?`에서 raw pathname과 query를 분리한다. pathname의 encoded separator(`/`, `\`, `?`, `#`), encoded control, dot/traversal 및 이중 인코딩으로 구조가 달라질 수 있는 경로를 거부한다. decode는 검사에만 사용하고 decode한 문자열로 경로를 재작성하지 않는다.
4. query는 authority/path가 아닌 데이터다. 예를 들어 query 값의 `https%3A%2F%2F...`, `%23`, `%25`, `+`는 위 raw 형식 검사를 통과하면 그대로 유지한다. path의 separator 거부를 query 값 전체에 무차별 적용하지 않는다. 중복 키·순서·빈 값·percent 대소문자·빈 query 표식을 조용히 바꾸지 않는다.
5. 설정 origin과 검증된 raw path/query를 사용한 결과의 origin이 **정확히 설정 origin**이어야 한다. URL parser가 경로/query를 정규화해 의미나 표현을 바꾸는 입력은 조용히 수용하지 말고 거부한다. `new URL(rawTarget, origin)`부터 호출해 authority/dot segment가 이미 변한 뒤 검사하지 않는다.

최종 입력 표는 구현 전 순수 validator 테스트로 고정한다. Unicode는 정상 percent-encoded 값과 raw/오류 인코딩을 구분하고, 허용된 경로/query의 바이트와 의미를 모두 대조한다.

### 4.3 raw headers와 처리 순서

검사 순서는 **startup 설정 → raw target → raw header/framing의 모호성 → 정확한 health 예외 → Node alias 거부 → ingress authority 검사/정규화 → 기존 앱 인증·권한**이다.

- rawHeaders에서 Host·Origin·X-Forwarded-Proto·X-Forwarded-Host 등의 중복을 대소문자와 값 동일 여부에 무관하게 검출한다. Node의 첫 Host 선택이나 Web Headers 결합 결과만 보지 않는다. 잘못된 framing은 기존 parser와 함께 거부한다.
- 일반 요청의 Host와 forwarded host는 단일 canonical authority와 일치하고 forwarded proto는 단일 https여야 한다. 포트·대소문자·IDNA/정규화 규칙은 입력 표로 확정한다. 실제 플랫폼이 제공하는 형태와 충돌하면 허용을 넓히지 말고 활성화를 중단한다.
- `Forwarded`는 거부한다. IP/추가 proxy 힌트는 사용자·권한·rate limit·감사 IP에 사용하지 않는다. 인증 계층에 전달하지 않을 메타데이터 목록을 구현 리뷰에서 확정하며 주소/헤더 원문은 로깅하지 않는다.
- 검증 후에도 헤더는 edge 신원 증명이 아니다. `socket.encrypted`를 조작하지 않고 URL 검사 자체를 제거하지 않는다. 메서드·본문·signal·쿠키·원래 Origin/Fetch Metadata를 보존한다.

### 4.4 정확한 liveness와 앱 경계

- health 예외는 위 raw 형식 검사를 모두 통과한 **메서드 GET + raw target 정확히 `/api/v1/live`** 하나다. query·trailing slash·encoded spelling·alias·비슷한 경로도 예외가 아니다. HEAD/live, /ready, 업무·미디어·내부 job은 예외에서 제외한다.
- 이 예외는 canonical public Host/forwarding 정책에만 적용한다. invalid raw target·중복 헤더·잘못된 framing·새 모드의 누락된 startup 인증 설정을 우회하지 않는다. healthcheck 전용 Host는 허용하되 인증/업무 준비 완료를 뜻하지 않는다.
- 정규화 후에도 withNodeAuth, CORS, 직원 세션·기관·상태·작업 권한과 공개 질문지 토큰을 모두 적용한다. 쓰기 Origin 누락/외부/null·cross-site는 거부하고 클라이언트 identity header를 인증으로 사용하지 않는다.
- 쿠키의 Secure·HttpOnly·SameSite·host-only·Path와 조건부 logout/세션 변경을 검증한다. 기존 공개 signup/admin endpoint 차단, 교차 기관/비활성 계정·파일 권한을 유지한다.

### 4.5 거부된 본문과 내부 신뢰 한계

- ingress 거부 시 업로드 본문을 무제한 drain/버퍼링하지 않고 업무 handler를 호출하지 않는다. bounded 오류 응답 뒤 연결 종료/abort 처리를 명세한다. unread body 또는 뒤따른 keep-alive/pipelined 요청이 새 요청으로 잘못 처리되지 않아야 한다. `Expect: 100-continue`, chunked/지연/중도 취소도 검사한다.
- 허용된 요청에서는 정상 keep-alive, 본문 한 번 소비, backpressure·상한·timeout·cancel을 보존한다. 거부 처리 때문에 기존 두 전송 동시성 제한이나 idempotency 의미가 달라지지 않아야 한다.
- 내부 caller가 모든 canonical 값을 위조하면 이 모델은 edge와 구별하지 못한다. 앱 인증/토큰/기관 경계는 여전히 필수다. **모든 direct/private 요청 차단·내부 TLS 보호를 이 코드로 보장한다고 주장하지 않는다.** 실제 구간 보호와 신뢰 범위 입증·승인 전 활성화를 차단한다.

## 5. 안전한 로컬 테스트 계획

아래는 **미구현·미실행인 후속 계획**이다. 직접 실행한 기존16조건·auth/server29건·이번 추가13조건과 구별한다. 실제 계정·키·Docker·원격·보안 설정 없이, 합성 credential 및 소유한 임시 loopback listener만 사용한다.

| 묶음 | 입력/상황 | 필요한 판정 |
| --- | --- | --- |
| E01 기본/설정 | direct/local, 모드 누락, HTTP/다중/별표 origin, Auth/CORS 누락·불일치, auth 초기화 실패 | 정상 기존 경로 유지. 새 모드 실패 시 listener 미개방·fallback 없음 |
| E02 공통 진입 | API-only/정적 웹 각각 canonical·미지·오류·legacy health/ready/업무/미디어/내부 경로 | 모두 동일 ingress 검사. Node legacy 거부, core Edge 지원 불변 |
| E03 target 거부 | //, path 내부 //, absolute/authority/asterisk form, slash/backslash/?/#의 raw·encoded 변형, dot·double encoding·control | URL 생성/health/handler 전 거부. 요청 origin 탈출 없음 |
| E04 의미 보존 | 정상 ID/Unicode percent 경로, query의 URL/encoded separators/%25/+·반복 키·빈 값·대소문자·빈 query | 허용 입력의 origin·path/query 원문·route/params 동일. silent normalization 없음 |
| E05 raw 헤더 | 중복 Host/Origin/Proto/Forwarded-Host 동일값·다른값·다른 case, comma/port/IDNA 경계, CL/TE | Web Headers 단위와 별개로 raw HTTP에서 모호성 거부 |
| E06 요청 origin | 정확한 canonical, wrong Host/default alias/private Host, Forwarded·위조 IP·proxy hints | 고정 origin만 사용, redirect·IP 신뢰·로그 원문 없음 |
| E07 CSRF/CORS | 쓰기 Origin 누락/외부/null·cross-site, GET/OPTIONS 허용/비허용, 중복 Origin | 기존403 및 정확한 CORS. Origin 통과를 인증 성공으로 대체하지 않음 |
| E08 인증·기관 | 정상/무효/중지 세션, 다른 기관·담당, forged role/Bearer/session header | 기존 인증·기관/직원·파일 권한 유지, unauthorized handler 미호출 |
| E09 쿠키 | 합성 login/session/logout, 기대 세션 불일치, 캐시/Domain/Path/Secure/HttpOnly/SameSite | cookie 속성과 session 효과 보존. 실제 계정 생성/재설정 없음 |
| E10 liveness | 정확한 GET/live, HEAD/POST/live, query·trailing slash·encoded spelling·alias·유사 경로·ready·내부 job | 형식 검사 뒤 단 하나만 예외. 실패한 startup 인증을 health로 우회하지 않음 |
| E11 거부 업로드 | Content-Length/TE·Expect100·지연/무한/중단 본문, 다음 keep-alive/pipeline 요청 | handler/저장0, bounded 응답·메모리·종료, unread body 재해석 없음 |
| E12 허용 stream | 정상 keep-alive·공개 질문지/미디어 전송·상한·동시성·idempotency·취소 | 한 번만 소비하고 signal/backpressure·기존 계약 보존 |
| E13 내부 위조 | 내부 caller의 정확한 canonical 헤더 | edge 판별 불가를 기록. 세션/토큰 없는 업무 요청은 거부. 모델 한계 숨김 없음 |
| E14 로그·오류 | hostile host/IP/query/body/token/cause, 초기화·전송 오류 | 고정 분류만 기록, 원문·cookie·credential 미노출 |
| E15 전체 조립 | compose→index→모든 Node listener, Web wrapper 유무, 종료/실패 정리 | 정책 전달 누락/자동 활성화 없음. 임시 자원 종료·기존 변경 보존 |

### 로컬 진행 순서와 중단점

1. **명세 재검토:** 위3개 P2와 target 허용/거부 표·처리 순서·framing/본문 종료 정책을 먼저 독립 검토한다. 지금은 여기까지이며 제품 구현은 보류다.
2. 이후 구현 범위가 정해지면 순수 raw-target/header validator의 실패 테스트부터 작성한다. 테스트 모듈이 실제 런타임을 자동 활성화하지 않도록 한다.
3. 실제 Node raw HTTP/stream fixture로 중복 헤더·alias·health·거부 업로드를 검사한다. API-only/웹 조립을 반드시 같은 행렬로 실행한다. 이 층에서 직접 Request만 만든 성공으로 대체하지 않는다.
4. DB/Auth 외부 효과만 좁게 대역화해 앱 인증·쿠키·교차 기관·공개 토큰 회귀를 연결한다. 필요 fixture가 없으면 미검증으로 남기고 실제 계정/키를 만들지 않는다.
5. 승인된 코드 묶음의 전체 npm test·typecheck·lint·API/Worker·양쪽 웹 빌드/번들을 검증하고 독립 보안 리뷰한다. npm test의 Git 제외 API 빌드 재생성은 기록한다. 실행 중 서비스/Docker는 자동 재시작하지 않는다.
6. 로컬 통과 후에도 원격/활성화는 차단된 상태로 인계한다. 실제 ingress 경로·전송 보호·권한/범위 승인과 원격 검증은 별도 단계다.

### 향후 독립 검토 범위

- 진입/조립: `apps/api/src/server.ts`, `index.ts`, `composition.ts`, `auth.ts`와 해당 테스트. 새 ingress validator와 테스트 파일은 구현 계획에서 확정한다.
- 양쪽 경로: API-only 조립 테스트 및 `static.test.ts`. core `apiPath`의 legacy 지원은 변경하지 않는 회귀 대상으로만 검토한다.
- 계약: 새 target/header 정책, early denial/connection lifecycle, 기존 session/cookie·기관·미디어 계약, startup fail-closed·로그 원문 제외.
- 문서: 이 설계와 M07 사전 점검의 연결 절. S3/UI 전체 변경이나 원격 운용 완료를 이번 검토로 확대하지 않는다.
- 판정 기준: 세 P2가 구체적인 구현/검증 근거로 해소되어야 다음 코드 묶음을 준비 완료로 본다. 내부 위조/전송 보호의 한계는 테스트 성공으로 소거하지 않는다.

## 6. 다음 실행 경계

- 지금 완료: 현행 원인 재현, S3 한정 독립 검토 기록, 플랫폼 공식 문서 대조, 최소 모델·위협·시험표 작성.
- 권한 변경 없이 가능한 다음 일: 보완된 이 설계의 독립 재검토와 테스트 입력 표 확정. 현재 제품 구현은 보류이며 이번 문서 수정으로 구현 승인이 생기지 않는다.
- 실행 전 필요한 확인: O08 검수 프로젝트/환경·리전·도메인·예산·운영자, 내부 서비스 inventory/신뢰 범위, 다른 proxy/TCP 노출 없음, 플랫폼 헤더와 실제 edge-to-app 전송 보호의 입증, 별도 원격 배포·접근 권한 승인. 내부 TLS가 확인됐다고 간주하지 않는다.
- ‘edge 전용’이 필수이면 현재 근거로 진행 불가다. 검증 가능한 ingress 인증/격리 경로부터 다시 설계해야 한다. 임의 allowlist·새 비밀·외부 서비스는 만들지 않는다.
- 제품 코드·테스트·기존 검수 환경 변경 없음. 전체2,367건은 직전 코드의 결과이며 이번에 다시 실행한 것으로 적지 않는다. VoiceOver·실기기·실제 업로드·높이4,438px/목표약3,500px·M07 원격 검증은 미완료다.
