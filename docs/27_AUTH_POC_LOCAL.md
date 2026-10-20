# M03A 격리 인증 후보 검증

> 2026-10-17 현재: D33 승인과 새 Node 인증/제한 감사 연결은 [M03B](28_NODE_AUTH_LOCAL.md)를 따른다. 이 문서의 과거 상태·검증 수치는 보존하며, 관리자 전체 감사 조회·실계정/과거 감사 이전 완료를 뜻하지 않는다.

착수 2026-10-16, 종료 검증 2026-10-17(KST). **Better Auth는 채택 후보이며 O15/P29 승인이 아니다.** `tools/auth-poc`만 실제 후보 인증에 연결한다. 기존 Node production은 Auth NOT_CONNECTED, businessReady=false를 유지한다. 기존 Supabase 계정/해시/세션/설정·M02A 업무 스키마는 실험 대상으로 쓰지 않았다. 원격 자료와 내보내기 가능성은 미확인이다.

## 재현과 안전 경계

루트 Node24.15.0·Docker와 기존 의존성 설치가 필요하다. root npm lockfile 하나를 사용하며 패키지 설치 뒤 기존 `node scripts/patch-postgres.mjs --check`가 통과해야 한다.

```sh
npm run auth:poc:up
npm run auth:poc:prepare
node --experimental-transform-types --no-warnings tools/auth-poc/src/generate.ts
npm run auth:poc:check
npm run auth:poc:browser
# 출력된 새 loopback /poc/ 주소에서 검사, 터미널 Enter로 자기 fixture 정리·자동 종료
node tools/auth-poc/src/cli.ts status
npm run auth:poc:stop
```

- 공식 `postgres:17.11-bookworm`의 **별도 컨테이너·볼륨**, OS 배정127.0.0.1 포트다. M02A와 Supabase 안에 DB를 추가하지 않는다. 표식 M03A/nonce, 컨테이너·이미지 ID, 정확한 볼륨/라벨·네트워크·포트, DB명·PG17·nonce·실제 cluster system identifier를 대조한다. 불일치·연결 실패는 쓰기 전에 중단한다. Docker는 준비/검사 도구에만 사용한다.
- `.local/auth-poc-m03a`의 소유자 전용0600 파일에 재개 정보·DB 역할 자격증명·Auth secret을 둔다. 기존 `.env`나 PG/Supabase 환경으로 fallback하지 않는다. 경로/값/SQL/매개변수/라이브러리 오류를 출력하지 않는다. 이미지에 추가 확장을 설치하지 않았고 PostgreSQL License 및 Debian 기반 이미지 조건은 [공식 이미지](https://hub.docker.com/_/postgres)를 따른다.
- `prepare`만 명시 DDL을 실행한다. `sql/generated-auth.sql`은 후보가 생성한 최초4표/3인덱스, `experiment.sql`은 합성 업무 매핑·불변 감사·권한, `atomic-session-audit.sql`은 실험용 성공 감사 원자 저장 확장이다. 적용은 단일 트랜잭션·advisory lock·SHA256 원장으로 관리하고 적용 파일 변경을 거부한다. 서버 시작은 DDL/seed를 하지 않는다. 기존 PostgreSQL/Supabase migration에 섞지 않는다.
- 최초 생성 DDL은 후보의 `getMigrations().compileMigrations()`로 준비해 검토 후 적용했다. 현재 `generate.ts`는 **읽기 전용** 스키마 차이 검사와 private `schema-review.sql`만 생성한다. 적용 파일을 덮어쓰거나 `runMigrations()`를 부르지 않는다. 추가 필드를 포함한 현재 후보 계획에서 누락 표/필드/인덱스·위험/문제 각각0을 확인했다.
- 검사와 browser fixture는 동일한 독점 advisory lock을 사용한다. 7개 합성 표가 모두 비어 있을 때만 시작하며, 종료 시 자기 실행이 만든 행을 정리한다. 남은 행이 있으면 BUSY로 중단하고 자동 reset/강제 정리하지 않는다. 중단된 검사는 실행 ID·원인을 조사한 뒤 자기 자료만 정리한다. 볼륨 삭제 명령은 제공하지 않는다.
- browser fixture의 버튼은 **실제 Better Auth Vue client→비밀번호 검증→DB 세션**을 사용한다. 전용 서버가 메모리에서 만든 일회 합성 계정의 자격증명만 same-origin POST로 브라우저에 전달하며 값은 화면/로그/빌드에 넣지 않는다. 이 fixture 전용 전달 경로·지연 조회 경로는 제품 코드가 아니다. 공개 가입·임의 계정 선택·메일·소셜·가장·관리자 Auth HTTP 경로는 닫혀 있다. 브라우저에 비밀번호 저장을 요청하지 않는다.

## 의존성과 공식 지원 / 소스 관찰

| 대상 | 정확한 검증 버전·라이선스 | 선택 근거·한계 |
| --- | --- | --- |
| Better Auth / core / adapters(직접 관찰용 kysely-adapter 포함) | 1.7.10, MIT | 공식 PostgreSQL·Vue client·username/admin plugin. 실험 workspace devDependency만 추가; 최종 채택 아님 |
| pg / @types/pg | 8.23.1 / 8.23.1, MIT | 공식 Kysely PostgreSQL 경로가 pg.Pool 사용. pg Node>=16, 전체 후보의 Kysely0.29.6은 Node>=22. 기존 postgres3.4.9를 교체하지 않음 |
| bcryptjs | 3.0.3, BSD-3-Clause | 합성 bcrypt 이전 가설만 검사; production 검증기로 연결하지 않음 |
| 기존 실행 도구 | Node24.15.0, TypeScript6.0.3, Vue3.5.43, Vite8.3.0, Hono adapter2.1.5 | 실제 타입·빌드·HTTP·Vue client 검사. Node22/26와 실제 TLS는 미실행 |
| 주요 전이 의존 | Kysely0.29.6, better-call1.4.2, jose6.2.12, nanostores1.5.5, Zod4.6.5, 후보 내부 noble hashes/ciphers2.4.0 | MIT. noble2.4 Node>=20.19, nanostores Node20/22이상. 기존 루트 noble1.x와 구분. pg-pool3.14.0 MIT 및 pg-protocol/types/pass 등은 lockfile 고정 |

Better Auth는 drizzle/mongo/prisma/memory adapter 패키지도 전이 설치하지만 PoC에서 호출하지 않는다. telemetry는 비활성이다. [설치](https://better-auth.com/docs/installation), [PG adapter](https://better-auth.com/docs/adapters/postgresql), [username](https://better-auth.com/docs/plugins/username), [Vue client](https://better-auth.com/docs/concepts/client), [admin](https://better-auth.com/docs/plugins/admin), [session](https://better-auth.com/docs/concepts/session-management), [hooks](https://better-auth.com/docs/concepts/hooks), [password](https://better-auth.com/docs/authentication/email-password), [pg pool](https://node-postgres.com/apis/pool), [bcryptjs](https://github.com/dcodeIO/bcrypt.js)를 확인했다. 세부 기본 동작과 실패 결과는 아래 **설치 소스와 실제 실험 근거**이며 문서의 지원 범위와 구분한다.

온라인 `npm audit --json`은 기존 경로5건(높음4·중간1: miniflare/sharp/source-map-js/undici/wrangler)을 보고했다. HEAD lockfile과 버전/경로가 동일했고 후보 신규 경로의 보고는 없었다. 전체 보안 무결성의 증거는 아니다. 범위 밖 자동 업그레이드는 하지 않았으며 배포 전 M06/M07에서 재평가한다. 후속 offline install의 “0 vulnerabilities”는 온라인 검사 대체 근거로 쓰지 않는다.

## 기존 구현과 대응

| 기존 구현 / 요구 | PoC에서 확인한 대응 | 실제 연결 책임 |
| --- | --- | --- |
| contracts P24 loginId 정규화·내부 email 매핑 | 같은 normalizeLoginId/loginIdSchema를 username plugin에 적용. NFKC/trim/소문자·3~32자·영숫자 구간과 단일 ._-·중복 검사 | 실제 내부 Auth email 규칙/ID 소유 표식 유지. O13 식별자/임시 비밀번호 정책 미확정 그대로 |
| `ports.ts` StaffAuthenticator/StaffDirectory, `/me` | 서명 cookie→DB session→현재 합성 직원/기관·role/status·Auth UUID/아이디 일치 확인. library admin과 업무 ADMIN 별도 | production 쿠키 인증 포트·헤더/CSRF 계약·기존 라우터 주입, 실제 담당 권한 E2E 미구현 |
| AuthAdmin/AccountStore, PENDING/보상 | server createUser의 지정 UUID·중복 거부·부분 실패·재조회·보상 후 같은 UUID 생성 실험 | `modules/admin/accounts.ts`의 PENDING/소유 증명/감사/재시도 재사용. 일부 현재 코드가 Auth 호출 동안 업무 잠금을 유지하므로 새 PG pool과 연결할 때 그대로 복사하지 말고 별도 조립/경합 검토 |
| 비활성/재활성·비밀번호 초기화 | 실제 ban/unban/reset/revokeUserSessions 비교. 초기화만으로 폐기되지 않음 | 아래 P29 선택 후 업무 상태/버전·Auth 결과 불명·동기화 상태 연결. 일반 관리자 Auth API는 HTTP로 노출하지 않음 |
| 웹 auth service/store/API client | 별도 Vue client·cookie·logout·generation/BroadcastChannel 실험 | 기존 production service/store는 미연결 안내 유지. 실제 업무 화면·중복 클릭/계정 변경 흐름은 다음 단계 |
| D31 login 성공/실패·최근 로그인 | 별도 불변 events + 제한 조회 DTO; 진짜 인증 완료/불일치와 수집 장애 분리 | M02A `admin_records` audit/logins의 AUTH_NOT_CONNECTED를 승인 후 새 adapter로 교체. 이번에 빈 성공으로 바꾸지 않음 |
| 기존 auth_user_id·업무 UUID·과거 감사 | 지정 Auth UUID 생성, 별도 합성 business UUID 매핑, LEGACY_SYNTHETIC 출처/원본 사건 키 유지 | 실제 archive/매핑/참조 제약은 별도 migration과 검증. 실제 과거 감사·계정은 읽거나 이전하지 않음 |

라이브러리의 범용 admin role/API를 업무 권한 원장으로 채택하지 않는다. PoC의 private admin API 실험은 library admin 세션으로 후보 자체 동작을 검사한 것이며, 업무 권한 검사는 독립된 현재 directory로 한다. 실제 AuthAdmin 연결은 코어에서 현재 ADMIN을 확인한 **서버 전용 연산**으로 제한해야 한다. plugin role을 동기화해 곧바로 업무 권한을 부여하거나 내부 관리자 세션을 웹에 발급하는 방식은 채택하지 않았다. 이 wrapper/소유 증명·원자성·잠금 검증은 M03 후속의 구현 책임이다.

## DB 권한과 실행

- `poc_bootstrap`: 검증 인스턴스 생성/대상 확인/합성 fixture·한정 실패 주입. 앱 연결에 사용하지 않는다.
- `poc_owner`: NOLOGIN 객체 소유자. `poc_migrator`: 명시 prepare에서만 SET LOCAL ROLE owner. PUBLIC/default 함수 EXECUTE·표 권한 제거, SECURITY DEFINER 소유자와 `search_path=pg_catalog` 고정.
- `poc_auth`: Auth4표 CRUD만, 업무 directory·감사 직접 읽기/쓰기·DDL·owner 전환 불가. 생성 DDL에는 사용하지 않는 OAuth/verification 열이 있지만 그 기능은 열지 않는다.
- `poc_api`: 합성 directory SELECT·현재 ADMIN의 기관 한정 감사 DTO/최근 로그인 함수 실행만. Auth password/session 표와 수집 함수 접근 금지.
- `poc_collector`: append_event만 EXECUTE. 사건 원문 조회/변경/삭제·DDL 불가. 성공 원자 저장 trigger는 owner 함수에서만 감사에 접근한다.
- 런타임은 모두 NOINHERIT, superuser/BYPASSRLS/CREATEROLE/CREATEDB·owner 멤버십 없음. Auth 표의 role별 RLS using(true)는 **Auth 서버 경계**이지 기관 격리 증명이 아니다. API의 현재 principal 확인과 관리자 조회 함수의 현재 기관/사용 상태 검사가 함께 필요하다. 브라우저 직접 SQL/Data API는 없다.
- pg.Pool은 역할별 max2(통상3pool, 합계6), connect2초·statement2.5초·query3초·lock750ms·idle3초. 컨텍스트별 종료·부분 시작 실패 정리·서버 종료를 검사했다. 실험 인스턴스 복수 실행 시 그만큼 늘어나며 production API의 기존 postgres pool2와 합산해 M03/M06에서 예산을 정해야 한다. pg에는 postgres3.4.9 패치를 적용하지 않는다. 기존 패치/버전/체크섬/production bundle 검사는 그대로 통과해야 한다.

## 실제 인증 관찰과 정책 차이

| 실험 | 관찰 | 해석/제한 |
| --- | --- | --- |
| 계정 생성·중복·중간 실패 | chosen UUID 허용. credential INSERT 실패 후 user만 남음. 동일 생성 재시도 거부; 소유 확인 후 remove/recreate로 회복 | 라이브러리 createUser 자체는 업무 PENDING/전체 원자성을 보장하지 않음. 성공 반환을 버린 실험 뒤 UUID getUser·credential1건으로 복구 확인. 계정 생성의 실제 네트워크 응답 유실까지 재현한 것은 아님 |
| 올바른/틀린/미등록 비밀번호 | 실제 cookie 발급·현재 사용자 조회, 불일치401·미등록401 | 미등록은 실패 감사 대상 계정으로 추정하지 않음 |
| ban→unban | ban이 세션 삭제, unban 뒤 옛 cookie401 | 기존 Supabase 관찰의 이전 refresh 세션 부활과 다름. P29 결정 필요 |
| setUserPassword | 옛 비밀번호 거부·새 비밀번호 성공이나 옛 cookie는 여전히 유효 | explicit revokeUserSessions 후 옛 cookie401. reset+revoke를 묶는 권장안은 아직 미승인 |
| logout/전체 폐기/만료/변조 | 실제 DB session과 서명 cookie에서 거부 | `/me`/갱신은 로그인 성공 추가 기록·최근 로그인 변경 없음 |
| 역할 강등·직원/기관 비활성 | 기존 cookie라도 다음 `/poc/me` 또는 audit 요청에서 현재 상태 반영 | 진행 중 이미 권한 확인한 업무 변경의 직렬화는 별개. 기존 기관 상태 경합 한계를 해결한 것이 아님 |
| 매핑 누락/PENDING/불일치/중복 | 미매핑·비활성·Auth username/directory login 불일치 거부, duplicate Auth UUID 제약 거부 | 실제 업무 매핑·소유 표식·기존 ID 제약 전환은 다음 단계 |
| cookieCache enabled 비교 | DB session 삭제 뒤 cached get-session은 성공할 수 있음; authoritative lookup은401 | 기본 권장안 cache=false + 매 요청 DB 확인. 캐시 폐기 지연 실제 재현 |
| DB 연결 장애/조회 lock timeout | 시작 실패 또는503, 과거 principal/익명 성공으로 fallback 없음 | 실제 전체 PostgreSQL 전원 장애/복원 실험은 M06 |
| 쿠키/출처 | HttpOnly·SameSite=Lax·Path=/poc·host-only, HTTP local 예외; HTTPS 설정이면 Secure 확인. 다른 Origin/Host·임의 Forwarded·Origin 없는 POST·공개 가입 거부 | TLS 실제 전송·Railway 신뢰 프록시/도메인/CORS는 미검증. 세션1시간·갱신60초·캐시 비교300초는 PoC값이며 운영 정책 아님 |
| 속도 제한 | IP tracking 비활성 시 라이브러리 기본 limiter가 건너뛰는 설치 소스 확인. 별도 실험의 no-trusted-ip 공유 memory bucket은2회 뒤429, IP/UA 저장0 | 이 공유 bucket은 운영 속도 제한안이 아님. 프록시/IP 수집·인스턴스 간 제한은 O15/M06/M07 설계 필요 |

D31 대상 관찰은 공식 `@better-auth/kysely-adapter` factory의 findOne 결과만 감싼다. 비밀번호 알고리즘·라이브러리 라우트를 복제하지 않는다. username plugin의 조회→credential 조회→verifier 호출 순서에 의존하므로 정확한 버전을 고정하고 변경 시 실제 대상·동일 해시·타기관·동시 요청을 다시 검사해야 한다. 예상 대상 문맥 없이 verifier가 불일치하면 수집 성공으로 넘기지 않고 오류로 막는다. 초기 hash-only 재조회는 동일 합성 해시 회귀 실패를 확인한 뒤 제거했다.

`dist/plugins/admin/routes.mjs`, `dist/plugins/username/index.mjs`, `dist/db/internal-adapter.mjs`·hooks, session/rate-limit 소스에서 호출 순서를 확인하고 실제 위 결과와 대조했다. `logger.disabled`만으로는 better-call의 예외 console 출력이 남았다. **PoC의 `onAPIError.throw=true` + 최외곽 고정 오류 분류**로 바꾸고 library console 출력0·중단 child stdout/stderr0을 검사했다. 원문 오류를 포괄적으로 숨겨 정상 성공으로 처리하지 않고503/불명으로 표시한다.

## D31 수집·장애·중단

| 경로 | 사건/최근 로그인 | 수집 근거와 제외 |
| --- | --- | --- |
| 세션 발급 완료 | LOGIN_SUCCEEDED, 최근 로그인 갱신 | DB 세션 발급 확인. 올바른 비밀번호만 확인한 단계는 성공 아님. 클라이언트가 응답을 받았는지는 별도 |
| 확인된 계정의 비밀번호 불일치 | PASSWORD_MISMATCH, 최근 로그인 불변 | 공식 Kysely adapter의 실제 username 조회 반환 UUID를 요청별 문맥에 연결하고, 후보 verifier가 그 계정 credential의 불일치를 판단한 뒤 기록. 별도 아이디/해시 검색으로 추정하지 않음. 같은 합성 hash를 가진 두 계정도 실제 조회 대상만 기록. 실패 행위자 UNVERIFIED/null, 대상 직원/기관 별도 |
| 미등록·미연결 credential | D31 실패 사건 없음 | 미수집/대상 미확인. 실패0건이나 직원 시도라고 표현하지 않음 |
| Auth ban·선행 차단 | 실패 사건 제외 | 업무 비활성은 별도 다음 요청 거부이며 Auth 선행 차단과 같다고 가정하지 않음. 실제 verifier 불일치까지 도달한 사건을 업무 상태만으로 누락시키지 않음 |
| 429·잘못된 출처/입력·네트워크 단절 | 비밀번호 실패로 기록 안 함 | 검증/전달 전후가 불명확할 수 있음 |
| 감사 오류/timeout | 성공으로 처리 안 함, 클라이언트503 등 | 고정 안전 오류 분류만. 존재하지 않는 실패/성공 사건을 생성하지 않음 |
| session 조회/갱신·로그아웃 | 로그인 사건/최근 로그인 갱신 없음 | library 세션 작업과 신규 로그인 구분 |

서버가 각 실제 로그인 시도에 UUID를 만들고 source+eventId를 PK로 사용한다. 같은 사건의 같은 내용 재전달은1건, 충돌은거부, 별도 HTTP 로그인 시도는 각각 기록된다. 클라이언트가 키/직원/기관/시각을 지정할 수 없다. 발생시각은 verifier 판단 또는 세션 생성 시 서버 시각, 수집시각은 DB clock_timestamp다. 이미 수집한 기관 미귀속 사건을 나중 매핑으로 소급 귀속하지 않는다. 과거 출처도 다른 source/eventId로 보존하고 원본을 재작성하지 않는다.

**분리 저장 방식의 결함을 실제로 재현했다.** 세션 INSERT 뒤 after hook과 별도 수집 사이에서 프로세스가 죽으면 세션1·성공 감사0이었다. 수집 INSERT 오류도 발급된 세션을 저절로 되돌리지 않는다. 따라서 이 방식만으로 감사 동등성을 충족했다고 하지 않는다.

대안 실험은 server-only session 추가 필드(input:false/returned:false)의 사건 ID/시각과 DB trigger로 **session INSERT와 성공 감사 INSERT를 같은 트랜잭션**에 둔다. 감사 실패는 두 표 모두 롤백하고, commit 뒤 프로세스 중단은 두 표 모두 보존한다. 원자 모드 성공 경로는 별도 collector에 다시 쓰지 않는다. 실패 감사는 별도 제한 collector 연결에서 commit한 뒤401을 반환하므로 실패 요청/이후 중단에도 보존된다. 성공 원자 저장과 실패 독립 저장 모두 실제 프로세스 SIGKILL로 검사했다.

중단 위치별 두 방식의 관찰(각1회, 기존 행 대비 증가):

| 중단 위치 | 분리: 세션/감사 | 원자 성공: 세션/감사 |
| --- | --- | --- |
| MISMATCH_STORED, 401 전달 전 | 0 / 실패1 | 0 / 실패1 |
| SESSION_CREATED, 응답 전 | 1 / 성공0 | 1 / 성공1 |
| SUCCESS_STORED, 응답 전 | 1 / 성공1 | 1 / 성공1 |

이때 브라우저는 네트워크 오류다. 감사는 **서버 발급 사실**이고 사용자 수신 완료의 증거가 아니다. 미커밋·미수집 상태에서 죽은 사건을 복원하거나 전체 무손실 수집을 보장하지 않는다. 수집 오류/timeout에서는 로그인을 실패시키는 PoC안을 적용했지만, 이를 실제 정책으로 켜지 않았다. 기존 D31 훅 오류→Auth 실패와 유사한 **fail-closed 권장안**은 성공 감사까지 확장되는 영향이 있으므로 O15 확인이 필요하다. 수집 장애 중에도 성공을 허용하는 대안은 감사 공백·후속 회수 설계가 더 필요해 추천하지 않는다.

## 계정 이전 가설

[실행 중과 같은 Supabase Auth v2.197.0 공개 소스](https://github.com/supabase/auth/blob/v2.197.0/internal/crypto/password.go)는 bcrypt 생성 및 여러 legacy 검증 경로를 가진다. **실제 저장 해시의 형식/비율은 조회하지 않았다.** 후보 기본 scrypt verifier는 합성 bcrypt를 거부했고, 명시 bcrypt 비교 함수를 쓴 별도 실험만 성공했다. 자동 재해싱은 발생하지 않았고 비밀번호 재설정 뒤 후보 native 형식으로 바뀌었다. bcrypt72바이트/Unicode·과거 알고리즘/비용 값·재해싱/오류 분류 전체를 검증한 것이 아니다.

| 경로 | 장점/실험 | 결정 시점·남은 검사 |
| --- | --- | --- |
| A. 호환 ID/hash 이전 + 재로그인 | 후보 chosen UUID 허용·합성 bcrypt 검증 성공. 사용자 비밀번호 유지 가능성 | 실제 export/알고리즘·권한·호환/재해싱·기간 제한·복귀 검증 뒤 M07/M08에서 선택. 실제 Supabase 계정 이전 성공 아님 |
| B. 업무 UUID 유지 + Auth ID 매핑/재설정 | 후보 native hash로 신규 계정 구성, 업무 관계와 과거 감사 별도 유지 | 초기화 통지/임시 비밀번호/본인 확인/O13 승인 필요. 자료가 적고 초기 검증 계정만 있다면 단순한 후보지만 실제 계정 inventory 전 확정하지 않음 |

이전 session/token은 재사용하지 않는 방향을 권장한다. 새 환경에서 생긴 사용자·비밀번호 변경·세션 폐기·감사는 옛 DB에 자동 반영되지 않는다. 양쪽 신규 쓰기/ID 매핑/감사 출처를 기록하고, 복귀 때 최종 동기화 가능 여부 또는 재설정 절차를 승인해야 한다. 주소만 옛 DB로 되돌리는 복귀는 불완전하다. 기존 전화번호 보호 키/환자 자료/계정 원본은 사용하지 않았다.

## 사용자 결정안과 다음 연결

| 결정 | 권장안 | 영향/시점 |
| --- | --- | --- |
| O15 후보 채택 | Better Auth1.7.10 + pg8.23.1 + DB 세션, cookieCache 비활성. 후보의 부족한 업무 절차는 기존 ports/PENDING/감사를 연결해 보완 | M03 실제 연결 전 승인. 라이브러리 기본 설정 그대로 배포한다는 뜻이 아님 |
| P29 중지/재활성/초기화 | 중지 시 업무 즉시 차단+전체 세션 폐기, 재활성은 옛 세션 부활 없이 재로그인, 초기화는 명시 전체 폐기와 함께 처리 | 기존 Supabase 재활성/초기화 효과와 차이 있음. 세션 유효기간/갱신 수치는 PoC값을 운영값으로 확정하지 않음 |
| O15 감사 장애 | 성공 세션+감사 원자 저장, 실패 감사 독립 commit, 필수 수집 실패/timeout 시 인증 성공을 반환하지 않음 | 로그인 가용성에 영향. 프로세스 중단/응답 유실은 서버 발급 사실과 클라이언트 결과 불명 구분. 실제 적용 전 승인 |
| 계정 이전/재설정 | 지금 A/B를 확정하지 않고 ID·출처 보존 경계를 구현. 실제 자료 inventory 후 선택 | M03 구현 전 정책·인터페이스만, M07/M08 실제 계정 이전 전 선택·승인. 원격 조사도 별도 범위 |

다음 요청의 작은 구현 묶음(가칭 M03B)은 위 결정 후 **표준 PG 인증 migration·제한 Auth 연결, StaffAuthenticator/현재 directory, 같은 출처 login/me/logout·세션/CSRF, D31 원자 감사·최근 로그인과 실제 로컬 HTTP 검증**이다. PENDING 계정관리·비밀번호/중지 재동기화·admin_records·기존 웹 전체 연결과 경합은 M03의 후속 묶음에서 끝내야 한다. 스키마 채택 시 PoC SQL을 그대로 baseline으로 복사하지 않고 기존 업무 UUID/제약/권한/마이그레이션 매핑을 검토한다. M04/M05/M06/M07·실제 이전은 시작하지 않았다.

## 검증 기록과 완료 판정

아래 최종 결과는 이번 실행만 기록하며 이전 M02B 1,154·25+3·45와 합산하지 않는다. 초기 실패(후보 예외 로그, 생성 중 부분 실패, 분리 감사 공백, 타입/린트)를 최종 성공과 구분한다. DB/브라우저 검사는 합성 자료이며 실제 업무 API 인증·운영 승인·전체 보안 보장이 아니다.

**M03A DONE(2026-10-17, 격리 기술검증·결정 준비 범위), M03 IN_PROGRESS. O15/P29 미승인, 실제 연결은 대기한다.**

| 이번 검사 | 결과·증거 범위 |
| --- | --- |
| `npm test` | **1,160**: Node40·웹492·api-core326·contracts99·questionnaire34·server-adapters4·PoC 단위5·기존 스크립트/경계152·DB 도구 단위8. 실제 DB35와 별도 집계 |
| `auth:poc:check` | **실제 후보+별도 PostgreSQL35시나리오**. 실제 비밀번호/session·제한 역할·현재 매핑/기관/역할·중복/부분 생성·불변 감사·동일 해시/동시 대상 분리·DB 장애·캐시 지연·제한 범위·합성 bcrypt 포함. 행 주입/legacy 사건 재전달/오류 주입/6회 프로세스 중단은 해당 검사 안에서 따로 표시 |
| 실제 PoC HTTP/프로세스 | 위35에 포함. Hono loopback HTTP·실제 cookie·logout, session/audit 저장 경계6회 SIGKILL·클라이언트 네트워크 실패·DB 최종 증가량, 원자 실패 rollback. 추가 합산하지 않음 |
| 실제 Chrome / Vue client | 전용2탭의 성공·실패·수집 범위/미확인 행위자·최근 성공 시각, reload·복수 탭·logout 후 재진입·실제2.5초 지연 응답 폐기1건 확인. 로그아웃 뒤 세션/감사 자료 없음. 최종 adapter 변경 뒤 로그인/실패·reload/tabs/늦은 응답 재확인. 제품 업무 UI/E2E 검증 아님 |
| fixture 전체 수명 | 실제 root `auth:poc:browser` build→생성→Chrome→Enter→자기 행 정리→pool/HTTP 종료·자동 exit0. 별도 블록 검사로 대체하지 않음 |
| `pg:test` | 기존 M02A 기준 DB에서 **45시나리오** 회귀. 기존 Supabase pgTAP 결과 아님 |
| M02B 실제 진입점 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-api-local.ts`: **25시나리오+기본3검사**. Node/Deno 동일 SQL, production HTTP·Auth 미연결 거부/readiness false·정적 제공·DB 단절/권한/지연·SIGINT/TERM·pool 정리. 위45와 순차 실행 |
| 정적 검사/빌드 | 전체 typecheck·lint, 기존 Vue build·Node Vue build·Node API production JS build, 두 웹의 번들 비밀값 검사, PoC Vue build, 기존 Deno `functions:check` 통과. 기존 큰 chunk 경고는 남음 |
| 격리/원본 | production JS3파일에서 PoC/후보/fixture 식별자0, ESLint 정적/동적 import 차단. postgres3.4.9 패치 확인, 원본26 migration/442문장 매핑 일치. 원본 SQL·기존 DB/역할 migration 변경 없음 |
| 준비/재개/정리 | 최초 독립 DB 준비·명시 DDL·재실행·현재 생성 계획 차이0, 중지→재개(실제 포트 갱신)→기존 SHA 검증→자료/연결0→중지. 코드/문서 `git diff --check`와 관련11문서 링크218개 대상 존재/새 anchor·작업 상태 대조 |

**미실행/이관:** 실제 업무 API의 후보 인증/담당 권한 E2E·계정관리/최종확정/삭제 연결은 M03 후속, 기존 Supabase DB를 변경하는 Auth/pgTAP/Data API/seed·T15/AI/발도장 통합은 원본 코드 미변경이므로 실행하지 않았다. 실제 TLS·원격 프록시/속도 제한/여러 인스턴스·전체 DB 전원 장애/복원·다른 Node/브라우저는 M06/M07/T17, Storage/Worker는 M04/M05다. 계정 생성 응답 유실은 반환값 폐기/재조회 실험이고, 실제 네트워크/프로세스 중단은 로그인 전송 경계에서만 재현했다. 실제 Supabase hash/계정/감사 이전, 원격 inventory, 공급자/유료 호출은 하지 않았다. 모의 과거 사건 조회를 실제 Auth 수집으로 집계하지 않는다.

## 종료 상태와 보존

- PoC `outfoot-m03a-aa3c5864`: **중지**, 볼륨과 스키마3파일 원장·private 재개 설정 보존. 마지막 포트32782은 기록용이며 재개 시 다시 확인한다. 합성7표 행 합계0, 다른 DB 연결0, 실패 주입 제약0, 비정상 runtime 역할0. 일회 합성 비밀번호는 메모리에서만 사용했고 fixture/세션/감사는 정리했다.
- private 재개 파일8개는0600·현재 소유자·symlink0, Git 제외. 여기의 DB 역할 암호·Auth secret·bootstrap 파일은 이 **PoC만 재현하기 위한 지속 설정**이며 운영/기존 키가 아니다. 임시 schema-review.sql은 삭제했다. 실행 후 남은 임시 자격증명/환경 파일·검증 Node 프로세스0, 확인된 정리 실패 없음.
- M02A `outfoot-m02a-ce08ca6e`: 회귀를 위해 대상 확인 후 재개·실제 포트로 기존 API 설정을 갱신했고 검사 정리 후 다시 중지했다. 스키마·볼륨·API 계정·기존 비밀 설정 형식은 보존했다. Supabase/Vite 기존4프로세스는 유지했다.
- 기존 Supabase는 수정하지 않았고 종료 시 read-only 집계로 활성 cron0·발도장/AI QUEUED/RUNNING 각각0을 확인했다. 최초 집계의 테이블명 오기는 읽기 실패였으며 실제 migration 이름을 확인해 재조회했다. 계정·해시·Auth 설정은 조회/변경하지 않았다.
- 기존 M00~M02B 및 별도 UI 계획·미커밋 변경을 보존했다. 이번 변경은 실험 workspace/루트 lockfile·실험 import 경계/검사·관련 문서다. 커밋·푸시·기존 데이터/볼륨 삭제·원격 변경은 없다.
