# ADMIN 요청 접근 연결 구현 계획

**2026-11-12 D35 반영:** ngrok 외부 연결은 취소됐다. 아래 이력의 ngrok edge 실제 헤더 치환·sidecar 등 ngrok 전용 잔여는 후속 대상에서 제외하고, 관리자 접근·기관/역할 경계는 로컬 검증 후 Railway 경로에서 유지한다. [사용자 결정 D35](../02_DECISIONS.md#d35-local-railway-20261112).

## 관리자 접근·감사 Claude 검토 보완 · 2026-11-10

사용자 전달 Claude 판정은 **P1 0·P2 2·P3 8, 실제 DB 검증 전 보완 필요**였다. 이번에는 RC startup/probe·연결 기본값·새 forward0014, 복구 attemptId 사건 로그, 합성 검수 도구의 대상/정리/증거 및 읽기 전용 원장 확인 도구를 보완했다. **코드·도구 보완·소스/합성 검증 완료 / Claude 재검토 대기 / 실제 DB 실행·공개 차단 유지.** 검토 통과나 DB 검증 완료가 아니다.

0013 적용/원장 기록·설정 재기록 이유와18:35 이후 정확한 변경 이력은 확인 가능한 기록이 없어 미상이다. 기존34/7 DB 결과는 최종 소스 증거로 확대하지 않는다. IP 거부 감사(P3-2)는 공개 전 사용자 결정 대기이며, 실행 승인 A~D는 도구 검토 뒤 각각 받는다. 이번에 .local 설정/state·62550·A/B/C·DB/Docker를 읽거나 조작하지 않았고 composition/entrypoint는 미연결이다. Task23 IN_PROGRESS·M07 원격 미착수를 유지한다.

[번호별 보완·이력 한계·검사·실행 승인 조건](2026-11-10-request-login-audit.md#review-fixes-20261110). 아래 상태 동기화와 수치는 이전 회차 기록으로 보존한다.

## 현재 상태 동기화 · 2026-11-10

**감사 보정 구현·일부 실제 DB 검증 기록 확인 / 최종 소스 검증·독립 검토 대기 / 공개 차단 유지.** 이번 Codex 작업은 문서 정정·정적 대조에 한정한다. 아래 최초 구현·검증·“미해결 P2” 절은 당시 기록으로 그대로 보존한다.

그 뒤 `auth/runtime.ts`·`0012_request_login_audit.sql`·`0013_request_login_insert_fence.sql`에 최종 결과 원장과 감사/최근 로그인 보정이 추가됐다. 보정이 없는 상태는 아니지만, 최신 소스의 실제 DB·장애·격리 수준 검증 및 독립 검토가 끝났다는 뜻도 아니다. [현재 증거와 한계](2026-11-10-request-login-audit.md#evidence-sync-20261110)를 최신 판단 기준으로 삼는다.

- 기록상 Codex runtime48·migration 소스8·전체2,867·typecheck/lint는 후속 회차의 합성/소스 검사다. 아래 초기57·2,837과 합산하지 않는다.
- 기존 결과 JSON에는 별도 합성 대상의 실제 BetterAuth/PostgreSQL34항목·행 잠금7항목 통과 기록이 있다. 항목명은 현 도구와 대조했으나, 소스/SQL 해시·명령·종료 코드가 없고 약18:40의 runtime/테스트 수정보다 이른 결과이므로 최종 소스의 통과 증거가 아니다.
- `admin-access-isolation.ts`의 **실행 결과는 미확인**이다. 실제 외부 IP·ngrok/ingress·파일 전송·공개 안전성도 입증하지 않았다.
- [IP 모듈](2026-11-10-admin-ip-dormant.md)의 독립 검토와 아래 초기 요청 접근의 독립 정적 검토 문구는 확인했다. 해당 기록만으로 검토자·원문·정확한 대상 소스 해시를 식별하지 못하며, 최신 감사 보정/0012·0013/실행 도구 전체의 독립 검토 완료로 확대하지 않는다.
- 실제 composition·entrypoint에는 ADMIN access를 전달하지 않는다. 별도 합성 도구 안의 연결과 운영 경로 연결을 구분한다.

다음은 Claude 읽기 전용 검토와 [실제 DB 검증 착수안](2026-11-10-request-login-audit.md#db-validation-proposal)의 승인 범위 확인이다. 62550 환경·A/B/C·기존 자료를 보존하며 현재 문서 정정은 실행·마이그레이션·자격정보 변경·공개·커밋 승인이 아니다.


승인된 외부 테스트 준비의 비활성 코드와 합성 검증 묶음이다. 실제 설정·credential·원격·공개 실행은 하지 않는다.

**목표:** 현재 ADMIN에만 요청별 IP 정책을 적용할 연결부를 준비하며 PRACTITIONER·단일 조직·업무 권한을 보존한다.
**구조:** 기존 정확한 IP 정책과 요청 객체에만 연결되는 private WeakMap을 사용한다. ingress 기록 capability와 인증용 읽기 capability를 나눈다. 실제 신뢰 프록시가 확립된 뒤 최종 정규화 Request에만 기록해야 한다. 헤더·쿠키·복제 Request만으로 권한을 얻지 못한다.
**기술:** 기존 TypeScript/Node/Vitest, 새 의존성 없음.
**기준:** 2026-11-10-public-access-admin-ip-plan.md, 2026-11-10-ngrok-preparation.md.

## 선택과 한계

- path별 /admin 차단은 일반 상담/파일 경로의 ADMIN을 빠뜨리므로 배제한다.
- 공통 로그인에 일괄 IP 제한은 시술자를 막으므로 배제한다.
- 서버의 현재 역할을 확인한 후 ADMIN만 공통 인증 정책으로 검사한다. 실패는 기존 AUTH_INVALID(401)로 보내 현재 웹 세션 정리 흐름을 재사용하고 역할/IP를 노출하지 않는다.
- 이 단계에서 ngrok 헤더를 신뢰하는 listener·환경 변수·composition/entrypoint를 연결하지 않는다. 프록시 source 인증과 실제 격리 경계 증명은 별도다.
- 현재 프로세스 내부 code execution/같은 UID 또는 root 침해에 대한 sandbox가 아니다. private binder를 가진 신뢰 조립 코드가 출처를 증명할 책임이 있다.
- request를 새 객체로 정규화/복제하면 기존 문맥은 자동 상속되지 않는다. 최종 객체에 한 번만 기록한다. 같은 요청에 중복 기록은 영구 UNKNOWN으로 내려서 덮어쓰기/경합을 막는다.
- 최신 정책을 인증 시 읽고 잘못된/확인 불가 상태는 ADMIN 거부한다. 요청이 비동기 인증 중일 때 최신 역할/정책을 검사한다.
- 로그인은 세션 생성 전과 쿠키 응답 직전에 현재 업무 역할을 검사한다. 생성 후 거부 또는 오류는 해당 시도에서 만든 세션만 제거를 시도하고 성공 쿠키를 내보내지 않는다. 삭제 자체가 실패하면 재시도하지 않고 오류를 전달하며 잔존 가능성을 완료로 숨기지 않는다. 로그인 성공 직후 역할/정책이 변경되어도 다음 요청에서 다시 검사한다. 다른 시점의 DB 원자성 전체를 새로 보장한다는 뜻은 아니다.
- 기존 실행에서는 새 access 인자를 전달하지 않으므로 기본 동작을 보존한다. 실제 활성화는 공개 경계/설정 검증과 사용자 승인 후다.

## 작업과 검증

1. [x] 요청 문맥 및 role 판정 실패 테스트: 위조 헤더, 복제, 중복 바인딩, 불허·IPv6·미확인 주소, 정책 변경/예외, 시술자 보존.
2. [x] 비활성 request-access 모듈 구현. 순수 helper이고 외부 I/O 없음.
3. [x] 인증 런타임 합성 테스트: 로그인 생성 전 ADMIN 차단, 생성 중 역할 변경과 단일 세션 정리, 허용 ADMIN/PRACTITIONER, 기존 세션/업무 요청 차단, 실패/거부에 쿠키 없음.
4. [x] optional access 연결을 auth runtime과 HTTP Request 전달부에 구현. composition/entrypoint는 연결하지 않음.
5. [x] 전체 npm test·typecheck·lint, 독립 검토, 수정 대상 보존 검증.
6. [x] 토큰 내용 없이 저장 메타데이터 확인을 기록하고 남은 실제 source/파일/남용/공개 승인 범위를 보고.

## 구현 결과와 공개 차단

추가 파일은 `apps/api/src/admin-request-access.ts`와 대응 25건, `packages/server-adapters/src/auth/runtime-access.test.ts` 29건이다. 기존 auth runtime과 HTTP wrapper에 optional access를 연결하고 HTTP 전달 회귀 3건을 추가했다. composition·listener·ingress·환경 변수에는 연결하지 않았다.

- 초기 access-mode 세션 조회는 `disableRefresh:true`로 읽는다. 이미 불허인 요청은 세션 수명을 연장하지 못한다.
- 허용된 세션 조회와 업무 요청은 `session.update.before`에서 현재 역할·정책을 다시 확인한 뒤 기존 rolling refresh를 수행한다. 시술자 업무만 이어갈 때의 기존 동작도 보존한다.
- Better Auth 1.7.10의 세션 조회는 hook 오류의 원인을 지우고 다시 감싼다. AsyncLocalStorage의 서버 전용 denied 표시로 이를 복구하여 데이터·refresh cookie 없이 거부한다. 내부 예외 원문을 응답하지 않는다.
- lastLogin 조회 같은 await 뒤에도 현재 역할·정책을 재확인한다. 로그인 전후 역할/상태/정책 경합을 검사하고, 삭제 실패도 성공 쿠키 없이 실패한다.
- 정책 없는 기본 경로와 logout 계약을 보존한다. access mode의 logout은 폐기 대상 세션을 조회할 때 수명을 연장하지 않는다.

### 미해결 P2: 로그인 성공 감사 경합

세션 생성 후 최종 권한 검사에서 거부된 로그인은 새 세션 삭제에 성공해도 insert trigger의 `LOGIN_SUCCEEDED`가 남는다. 기존 감사는 불변이고 관리자 로그인 이력/lastLoginAt이 이를 성공으로 표시하므로, 접속 차단만으로 해결됐다고 볼 수 없다.

근거: `db/postgres/migrations/0003_node_auth.sql`의 감사 불변·last_login, `0004_auth_revocation_races.sql`의 세션 발급 trigger, `0007_admin_auth_records.sql`의 성공 projection. 실제 DB는 읽거나 변경하지 않았다.

다음 보완은 세션 발급과 최종 승인 기록을 트랜잭션으로 묶거나, 최종 거부를 별도 append-only 결과로 기록하고 성공 이력/lastLogin projection에서 보정하는 것이다. 기존 감사 수정·삭제 또는 기존 DB에 새 migration 즉시 적용은 하지 않는다. 독립 합성 DB에서 실제 BetterAuth/PG를 결합한 경합·rollback·정리실패 검증 전 활성화하지 않는다.

### 여전히 미검증

합성 테스트의 PG/BetterAuth 실행 효과는 외부 double이며 실제 엔진·DB transaction 증명이 아니다. 신뢰 프록시 source/격리 listener, ngrok edge의 실제 헤더 치환, ADMIN 파일 직접 다운로드 경계, 업로드 누적량/요청 제한, 합성 입력 통제와 외부 기기 실검수는 남아 있다. 실제 network/credential/공개 설정을 바꾸기 전 구체적 승인과 격리 자원 검증이 필요하다.

## 최종 검증 · 2026-11-10

새 회귀 57건(요청 문맥 25·auth runtime 29·HTTP 전달 3), 최종 전체 **2,837건**과 전체 타입 검사·린트, git diff --check가 통과했다. 신규 허용·경합·전달·갱신 테스트는 기존 누락 상태에서 실패를 확인한 뒤 구현했다. 전체 npm test는 기존 합성/loopback 테스트와 Git 제외 API/Worker 빌드를 포함한다. 실제 ngrok 연결·새 DB·실자료·실제 외부 IP 검증은 하지 않았다.

독립 정적 검토 후 비동기 세션 조회 경합, 거부 전 세션 갱신, 라이브러리 오류 재포장, 허용 업무 요청 갱신 회귀를 보완했다. 최신 검토에 추가 P1/P2는 없지만 위 감사 P2는 명시적으로 미해결이다. 테스트 통과를 보안 통합/공개 준비 완료로 표시하지 않는다.

실행 설정을 결정하는 server.ts·ingress.ts·composition.ts의 작업 전후 SHA-256은 동일하다. 새 코드의 access capability는 실제 composition에서 전달하지 않으므로 서버 IP 정책을 활성화하지 않는다. 기존 계정·실행 중 서비스·DB/네트워크·ngrok token은 변경하지 않았다. 커밋·푸시 없음.
