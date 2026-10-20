# M03B 정식 Node 인증·로컬 검증

## M03D 후속 완료 기준 · 2026-10-17

M03D의 합성 archive/매핑 계약·전환/복귀 계획과 D34의 로컬/운영/실자료 게이트를 [별도 문서](30_AUTH_ARCHIVE_LOCAL.md)로 추적한다. 아래 M03B/C의 IN_PROGRESS/미구현 설명은 당시 기록이다. 로그인/세션/D31 구현과 실제 이전 승인 경계는 유지한다.

## M03C 후속 연결 완료 · 2026-10-17

[M03C 관리 API·화면·감사 조회](29_NODE_ACCOUNTS_LOCAL.md)를 로컬 연결·검증했다. 이 문서의 아래 M03B 결과/미연결 항목은 당시 증거로 남긴다. 신규 migration0006/0007의 원자 관리 함수는 업무 postgres transaction 안에서 실행하며 Auth pg pool을 업무 잠금 안에서 호출하지 않는다. 기존 D31/authVersion/현재 권한을 재사용한다. 부모 M03은 archive/이전 기록·운영 게이트가 남아 IN_PROGRESS다. 실제 계정·과거 감사 이전과 M04 이상은 시작하지 않았다.

2026-10-17. D33 사용자 승인에 따라 Better Auth1.7.10 + PostgreSQL 저장 세션을 새 환경에 연결한다. **M03B DONE(로컬 연결·검증 범위), M03 전체 IN_PROGRESS**. 기존 Supabase·M03A PoC·실제 계정/해시/키/원격 자료는 변경·이전하지 않는다. 이 문서는 새 환경 범위이고 과거 플랫폼 동작을 소급 변경하지 않는다.

## 연결 범위

| 영역 | 이번 연결 | 남은 책임 |
| --- | --- | --- |
| Auth | 정식 `staff_auth`, 제한 pg.Pool, username/password, 쿠키 세션, 서버 DB 확인 | 실제 ID/hash 이전/재설정은 자료 확인 뒤 M07/M08 승인 |
| 현재 업무 권한 | 기존 StaffDirectory와 공통 `authenticateStaffRecord`, 기존 api-core 업무 라우트 | 전체 업무 E2E·기존 기관 상태와 진행 중 업무 쓰기의 경합은 M03 후속/M06 |
| 계정 상태 | app_users 상태/매핑 변경에 세션 폐기, Auth ban/unban·초기화·전체 폐기 서버 전용 연결 지점 | 관리자 생성/PENDING/재동기화/응답 유실·취소/관리 화면은 후속 M03C(가칭) |
| D31 | 성공 원자 감사, 확인된 대상 불일치 독립 감사, 현재 직원 자신의 최근 성공시각 | 관리자 전체 audit/logins DTO·검색은 미연결 유지. 기존 `AUTH_NOT_CONNECTED`를 빈 목록으로 바꾸지 않음 |
| 웹 | Node 모드 로그인·복원·로그아웃·현재 역할, 같은 출처 cookie | 파일·Worker·전체 계정관리 연결 아님. 합성 시안 경로는 계속 별도 |
| readiness | 실제 DB/권한 probe, Auth pool 검사 후 CONFIGURED | Storage NOT_CONNECTED, businessReady=false. 로그인 성공은 전체 업무/운영 준비 아님 |

## 재현과 비밀 설정

```sh
npm run pg:up
npm run pg:prepare-auth
npm run api:build
npm run web:build-node
npm run auth:check-node
npm run auth:check-browser
npm run pg:test
npm run pg:test-api
npm run pg:stop
```

DB 검사는 순차 실행한다. 원본 M02A의 컨테이너/라벨/볼륨/이미지/클러스터·nonce/실제 loopback 포트 검증을 유지한다. Supabase나 PoC DB로 fallback하지 않는다. 이번에 재개한 포트32783은 기록용이며 다음 재개 시 다시 확인한다. `prepare-auth`는 원본 역할 원장을 검사하고 새 역할/스키마만 명시 적용한다. 앱 시작에 DDL/seed/Docker 의존성이 없다.

`.local/postgres-m02a/auth-config.json`은0600·현재 사용자 소유·비심볼릭 파일로 생성하며 API 설정과 별도다. Auth와 API가 같은 host/port/database/nonce/system identifier인지 시작 시 비교한다. origin·세션 expiresIn/updateAge·loginWindowSeconds/loginMax는 명시 설정이고 환경값/기존 `.env`로 자동 대체하지 않는다. 로컬 생성값3600초/60초, 공통 admission60초100회는 **검증용 제안**이며 운영 세션·차단 정책이 아니다. 기존 API·새 Auth 설정을 값 원문 없이 지정해서 실행한다. 아직 일반 계정 발급 도구는 없으며 검사 도구가 일회 합성 계정만 생성한다.

라이브러리/SQL 오류는 고정 오류코드로 경계 밖에 전달한다. API 로그는 요청ID·상태·고정 분류만 담고, Auth raw 응답·비밀번호·해시·토큰·입력 아이디·SQL·접속값은 출력하지 않는다. 서버 error.cause는 내부 조사용이며 HTTP/로그에 직렬화하지 않는다.

## 스키마·역할·이전 이력

- 기존 Supabase26개/442문장 매핑, PostgreSQL0001/0002와 role0001 원본은 그대로다. 새 업무0003 인증/감사,0004 인증 개정/재설정 경합,0005 중지·재활성/매핑 변경 중 늦은 인증 거부를 추가했다.
- role0002는 `outfoot_auth_connection`→`outfoot_auth`, collector 연결→`outfoot_auth_collector`만 구성한다. role0003은 bootstrap이 두 스키마를 정확히 준비한다. 최초0003 적용은 owner의 DB CREATE 권한 없음으로42501 롤백됐고, DB 전체 CREATE를 넓히지 않고 이 후속 역할 마이그레이션으로 해결했다. 적용된 파일은 수정하지 않았다.
- 원장·SHA·순서·동시 advisory lock을 보존한다. 기존 prepare-api도 알려진 전체 역할 원장을 대조하므로 새 역할 때문에 이전 파일 검사가 우회되지 않는다.
- `outfoot_owner`/migrator는 런타임이 아니다. Auth는 라이브러리4표 CRUD와 제한 admission 함수, collector는 mismatch 함수 EXECUTE만 갖는다. API는 기존 업무 권한과 최근 로그인 함수만 가지며 credential/session 표나 수집 함수에 접근하지 못한다. PUBLIC/default EXECUTE 회수, SECURITY DEFINER 소유자/search_path=pg_catalog 고정, Auth 역할 RLS는 서버 경계다. 이것만으로 기관 격리가 완성됐다고 주장하지 않는다.
- pg.Pool은 Auth2+collector1, 기존 postgres API2로 한 프로세스 최대5연결이다. 연결2초, 쿼리3초/서버2.5초, 잠금750ms, idle3초다. 정상 종료는 HTTP 신규 접수 중단·최대5초 요청 drain 뒤 Auth/collector·API pool 종료다. 시작 실패도 열린 pool을 정리한다. 기존 postgres3.4.9 패치/체크섬을 유지한다.
- auth_user_id는 기존에도 unique UUID·FK 없음이었다. 제약을 삭제하지 않았다. Auth UUID·업무 사용자 UUID를 별도로 유지하고 아이디 일치·ACTIVE·기관 상태를 발급과 매 보호 요청에서 다시 확인한다. 무매핑/PENDING/불일치 거부. 과거 참조의 실제 변환/이전은 하지 않는다.

## 세션·HTTP·웹 경계

정식 허용 경로는 `/api/v1/auth/login` POST, `/auth/session` GET, `/auth/logout` POST다. 공유 Zod DTO는 strict·4KiB JSON 상한을 적용하며 공개 signup/admin/reset/social/impersonation/기타 라이브러리 endpoint는404다. 기존 `/me`와 업무 라우트는 현재 StaffAuthenticator를 재사용한다. Supabase bearer를 받아들이거나 이전 서버로 프록시하지 않는다.

쿠키는 HttpOnly·SameSite=Lax·host-only·Path=/api, HTTPS 설정에서는 Secure다. 로컬 HTTP는 loopback 명시 예외다. origin은 서버 설정 하나로 고정하고 임의 Host/Forwarded 계열·교차 Origin/사이트·Origin 없는 변경 요청을 거부한다. 프록시 허용 정책/실제 HTTPS·TLS는 아직 미검증이며 M06/M07에서 설계·검증한다. DB의 전역 admission counter는 IP/UA/아이디 키를 저장하지 않고 여러 pool에 공유되는 상한이다. 계정별 brute-force 방어를 완성한 것으로 취급하지 않으며 운영 제한·공유 부하/가용성 정책은 배포 전 필수 항목이다.

쿠키 토큰은 JS 응답/storage에 없다. 반환하는 sessionId/authUserId는 비교용 공개 식별자이며 인증 수단이 아니다. 기존 SessionRef의 Node transport는 accessToken 빈 문자열을 사용하고 Bearer를 만들지 않는다. 업무 요청의 `x-outfoot-session`은 실제 쿠키의 DB 세션과 일치해야 하며 다른 상담/세션 응답 혼합을 방지하는 비교값이다.

웹은 Web Locks로 인증 요청을 직렬화하고 세대 번호·BroadcastChannel로 늦은 결과/다른 탭 변경을 버린다. 로그아웃 중 비밀이 아닌 pending 표식만 localStorage에 남겨 네트워크 실패 뒤 과거 세션을 조용히 복원하지 않는다. 명시 재로그인이 표식을 해제한다. 서버 응답 유실·브라우저 종료는 쿠키 수신/서버 세션 폐기까지 보장하지 않으며 서버에 남은 세션은 만료/명시 폐기 대상이다. 자동 재로그인은 하지 않는다. Web Locks 없는 브라우저는 설정 오류로 거부하며 다양한 브라우저는 후속 검수다.

app_users 상태·매핑 변경 및 Auth ban/unban은 이전 세션을 폐기한다. 후속0005는 업무 상태 변경에서도 authVersion을 증가시켜 중지→재활성 사이에 시작된 옛 인증 시도를 막는다. 실제 경합 검사의 변경 전 실패와 변경 후401·쿠키 없음·새 로그인 성공을 확인했다. AUTH_REJECTED만 일반401로 바꾸고 권한 오류/감사 장애는503으로 유지한다. 비밀번호 변경과 세션 삭제는 같은 트랜잭션이며 authVersion을 증가시킨다. 실제 검증한 버전으로만 세션을 발급하므로 초기화 뒤 늦은 옛 비밀번호 검증이 새 세션을 만들지 못한다. 역할 강등은 세션을 불필요하게 끊지 않고 다음 요청에서 현재 역할로 판단한다. 이미 승인된 일반 업무 트랜잭션의 기관 상태 경합까지 모두 해결한 것은 아니다.

## D31 사건 의미·중단·장애

성공은 세션 INSERT와 `staff_auth_audit.events` INSERT를 같은 트랜잭션에서 커밋한 사건이다. session 추가 필드 event UUID/발생시각/authVersion은 입력 불가·응답 비공개다. 성공을 별도 collector에 복제하지 않는다. 감사 제약 실패 시 세션도 롤백되고 성공 쿠키/200을 내보내지 않는다. COMMIT/응답 유실로 서버 세션이 남을 수 있으며 이를 브라우저 수신 성공으로 바꾸지 않는다.

불일치는 Better Auth1.7.10의 username 조회가 **실제로 반환한 Auth UUID**를 요청별 AsyncLocalStorage에 담고 실제 verifier false일 때 별도 collector autocommit으로 기록한다. 입력 아이디/해시 재검색을 사용하지 않는다. 같은 해시·동시 요청의 귀속을 분리한다. 이 adapter→verifier 순서/필드는 버전 의존이므로 업그레이드 전 회귀한다. 대상 문맥 누락/collector 오류·시간 초과는503이며 정상 불일치 수집으로 처리하지 않는다.

source+서버 사건 UUID가 중복 키다. 동일 재전달은1건, 내용 충돌은 거부, 별도 HTTP 시도는 별도 사건이다. 발생시각과 수집시각은 별도다. UPDATE/DELETE는 불변 trigger로 막는다. 과거 미수집 사건을 보충하지 않는다. 실패 행위자 ID는 저장하지 않으며 향후 조회 DTO는 UNVERIFIED/null로 표현한다. auth_id/target_user_id/organization_id는 확인된 **대상** 정보다. 대상 매핑이 없으면 기관도 null이고 나중에 매핑돼도 사건을 소급 귀속하지 않는다. 미래 관리자 DTO는 이 구분을 지켜야 하며 현재 전체 감사 조회는 여전히 미연결이다.

| 경우 | 이번 수집 |
| --- | --- |
| 실제 세션 발급 완료 | LOGIN_SUCCEEDED, 같은 트랜잭션 |
| 확인된 credential 계정의 실제 verifier 불일치 | PASSWORD_MISMATCH, 독립 커밋 |
| 업무 비활성 계정이 실제 비밀번호 검증까지 수행됨 | 불일치면 수집; 해당 직원을 행위자로 표시하지 않음 |
| 미등록/credential 없음/검증 전 차단/admission 제한 | D31 제외, 실패0건의 의미 아님 |
| 네트워크·저장 오류/시간 초과 | 인증/수집 상태 미확인 또는 unavailable; 불일치 사건을 만들어내지 않음 |
| 세션 조회·갱신·/me | 새 로그인 사건/최근 로그인 갱신 아님 |

## 이번 검증 기록

이전 M03A1160/35, M02B1154/25+3과 별도로 집계한다. 아래는 이번 최종 코드로 실행한 결과이며 개별 재실행을 합산하지 않는다.

- 실제 Better Auth+새 PostgreSQL+Node HTTP **26개**: 로그인/불일치/미등록, 현재 역할·기관/사용 상태, 매핑, 동일 해시/동시 실패, 서버 폐기/초기화, 성공 rollback·실패 collector/lock timeout, 불변·중복/충돌·귀속 불명, 실제 초기화 경합·중지/재활성 중 늦은 인증 거부, 세션 DB 장애, 로그/메타데이터 비밀 제외. 합성 계정 준비는 서버 전용 fixture SQL+공식 hash 함수이며 관리자 계정 생성 API E2E가 아니다.
- 실제 Chrome155.0.8059.82, 독립 headless 프로필1440×1000: 실제 production JS+production Vue에서 틀린 비밀번호·로그인·/me·최근 성공시각·새로고침·2탭·로그아웃·재진입과 CDP로 지연한 실제 세션 응답 뒤 다른 탭 로그아웃(7개 화면 확인), screenshot 실제 렌더 확인. production SIGTERM·SIGINT 및 collector 자격 오류 시작 실패(3개) 뒤 Auth/collector/업무 연결0을 확인했다. 상담 목록은 전화번호 보호 키 등 미설정 오류를 그대로 표시하며 전체 업무 E2E로 집계하지 않는다. 사용자 브라우저 탭/프로필은 건드리지 않았다. 초기 도구의 좁은 viewport에서 숨겨진 로그아웃을 기다린 실패는 도구 조건 문제였고 고정 viewport 후 재검증했다.
- M02A 실제 PostgreSQL **45개**, M02B 실제 DB/production **25개+기본3개** 회귀. 합성 principal 기반 업무 SQL/종료 검증이며 새로운 인증의 전체 업무 E2E와 구분한다.
- 전체 `npm test` **1,172 통과**: Node43 + 웹495 + api-core326 + 계약101 + 질문지34 + 서버 어댑터8 + PoC 도구 단위5 + 스크립트152 + PG 도구 단위8. 실제 DB/브라우저 검사는 이 단위 합계에 넣지 않는다.
- 전체 타입·린트, 기존 Vue build/비밀값3파일, Node Vue build/비밀값4파일, 별도 Node production JS build, Deno2.1.4 check 통과. 기존 웹 큰 청크 경고 유지. Deno 최초 sandbox DNS 실패 뒤 허용 환경 재검사 성공. import 경계와 postgres3.4.9 패치 검사는 전체 테스트에 포함된다. 변경 문서17개 상대 파일 링크273곳 존재 확인·상태/의존성 수동 대조·git diff --check 통과.
- 온라인 npm audit: 이전과 같은 기존 경로5건(높음4/중간1: miniflare/sharp/source-map-js/undici/wrangler). 신규 Auth 경로 보고 없음. offline install의0은 이 온라인 결과를 대체하지 않는다. 자동 upgrade 하지 않았다.

미실행: 기존 Supabase DB 변경 검사/seed/Auth/계정관리/파일/분석/확정 통합·cron(기존 진입점/작업 SQL 미변경), 실제 TLS·프록시·원격·다양한 브라우저/Node 버전·전체 새 인증 업무 E2E·실계정/hash 이전·전체 백업복원·새 Auth 프로세스 crash6패턴 재실행. 응답 유실은 HTTP 응답 폐기 주입으로 확인했으며 실제 프로세스 중단과 혼동하지 않는다. 기존 M03A crash 실험은 이전 근거다.

## 후속 책임·정리

M03 후속(가칭 M03C): AuthAdmin/AccountStore의 PENDING·소유 확인·보상/재시도, 관리자 초기화/중지/재활성 API와 화면, Auth와 업무 pool 경계의 결과 불명·재동기화, 전체 admin_records/최근 로그인 DTO·기관별 감사 조회, 실제 권한/담당·계정 경합 E2E. 내부 Auth 호출 중 업무 행 잠금을 유지하는 기존 패턴을 그대로 복제하지 않는다. M04 파일, M05 Worker, M06 로컬 전체/복원·컨테이너/정책, M07/M08 원격·실자료는 시작하지 않는다.

검사 도구는 자기 UUID 목록만 정리하며 불변 감사 정리는 소유 fixture에 한해 bootstrap 트랜잭션 안에서 trigger를 일시 해제/복원한다. 실패 주입도 자기 대상 ID 제약으로 제한한다. 브라우저 도구는 임시 Auth 설정·임시 프로필·자기 Node/Chrome를 삭제/종료한다. 기준 DB 스키마/볼륨·재개 설정은 보존하고 종료 시 중지한다. 최종 검사에서 Auth user/session/account/verification/audit 사건·합성 업무 직원·실패 주입 제약·비활성 trigger·검증 연결/프로세스·임시 Auth 설정은 모두0이었다. 이번 합성 실행의 admission counter도 정리했다. 새 PG의 AI/발도장 QUEUED/RUNNING 각0; 기존 Supabase는 읽기 집계로 활성 cron0·두 작업 각0을 확인했다. 기존 Supabase/Vite/함수 wrapper는 유지했다. 기준 PG와 PoC PG는 중지, 볼륨·원장·API/Auth 연결 재개 설정0600은 보존했다. 자기 임시 Chrome 프로필/설정은 제거했고 정리 실패 없음. 로그/합성 렌더 캡처는 임시 검증 근거이며 자격증명을 포함하지 않는다.

## 공식 근거와 정확한 버전

[Better Auth 세션](https://better-auth.com/docs/concepts/session-management), [PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql), [1.7.10 release](https://github.com/better-auth/better-auth/releases/tag/v1.7.10), [보안 공지](https://github.com/better-auth/better-auth/security/advisories), [pg Pool](https://node-postgres.com/apis/pool). Better Auth/kysely-adapter1.7.10·pg8.23.1 MIT, 기존 Node24.15.0·TS6.0.3·Vue3.5.43. 운영 코드에 bcrypt 호환 검증기를 넣지 않았다. 선택 버전의 실제 설치 소스·실행 검사를 공식 API 지원과 구분한다. 루트 lockfile 하나, 기존 postgres3.4.9 보완과 Node/Deno 경계 유지.
