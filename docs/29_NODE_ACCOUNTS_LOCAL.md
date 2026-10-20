# M03C Node 관리자 계정·감사 연결

## M03D 후속 보존·완료 구분 · 2026-10-17

합성 과거 Auth archive·제한 조회/수입·매핑 계약·전환/복귀 계획은 [M03D](30_AUTH_ARCHIVE_LOCAL.md)에서 연결했다. D34에 따라 부모 M03의 로컬 완료와 후속 운영/실자료 승인을 별도로 추적한다. 아래 M03C 결과·부모 IN_PROGRESS는 당시 기록으로 보존한다.

2026-10-17. D33의 Better Auth1.7.10·DB 세션·폐기·감사 결정을 유지한다. M03C는 **로컬 구현·검증 범위 DONE**, M03 전체는 **IN_PROGRESS**다. 실제 계정·과거 Auth 감사 이전과 운영 승인은 포함하지 않는다. [실행 계획](plans/2026-10-17-m03c.md), [M03B 기반](28_NODE_AUTH_LOCAL.md), [완료 대조](#완료-기준과-후속-책임)를 함께 읽는다.

## 기존 포트 대응과 트랜잭션

| 요구/기존 규칙 | Node 구현 | 이번 검증 | 남은 경계 |
| --- | --- | --- | --- |
| StaffAuthenticator / StaffDirectory | M03B DB 세션·현재 직원/기관/아이디 매핑 그대로 | Auth26 회귀, 관리 API29 | 파일·Worker 포함 전체 업무 M06 |
| AuthAdmin / AccountStore | `transactionalAccounts.ts`의 런타임 중립 원자 관리 포트 + `server-adapters/src/auth/accounts.ts` | 실제 제한 API 계정·동시 요청·실패/중단 복구 | Supabase의 외부 Auth 절차는 변경하지 않음 |
| P24 아이디·자기 변경 금지·역할/version | 기존 `lockForAccountAdmin`, Zod와 업무 SQL helper 재사용 | 정규화·전역 중복·자기 변경 거부·상호 강등·기관 비활성 | O13/P30 제안 기본값 유지, 운영 승인 아님 |
| PENDING 생성·재개·취소 | 예약 원장 + 소유 Auth ID/업무 ID/기관 확인 | Auth INSERT 실패·감사 실패·백엔드 중단·같은 키 복구 | 입력 아이디가 같은 기존 계정은 채택/초기화/삭제하지 않음 |
| 초기화·중지·재활성화 | 같은 SQL transaction의 제한 함수, 기존 authVersion/세션 폐기 trigger | 옛 비밀번호/세션·늦은 로그인·동시 변경·롤백 | 이미 승인된 모든 업무를 중도 취소하는 보장 아님 |
| 계정관리 감사 | 기존 `audit_logs`에 같은 transaction으로 추가 | 감사 제약 실패 시 Auth/업무/결과 원장 롤백 | 상세/이력 SQL와 최종확정 권한은 그대로 |
| T16 audit/logins | 제한 `staff_auth_audit.admin_records` + 기존 이벤트별 DTO | 실제 성공/불일치→관리자 조회·페이지·미확인 귀속 | 과거 Auth archive와 실제 수입은 아직 없음 |
| 사용자 관리/감사 UI | 기존 화면·Node 서비스 연결 | Chrome18 확인 중 M03C11, 기존 인증7 | 다양한 브라우저·원격은 M06/M07/T17 |

두 pool을 같은 transaction으로 취급하지 않는다. 관리 API는 업무 postgres 연결 한 개에서 아래 단계를 처리한다. Better Auth pg.Pool은 로그인/세션용으로 계속 분리한다. 업무 잠금 중 별도 Auth pool/외부 네트워크 요청은 없다.

1. 현재 행위자/대상을 ID 순으로 잠그고 기관 사용 상태를 확인한다. 기관의 공유 잠금도 유지한다. 요청의 정규화된 본문/동작/대상 fingerprint와 기관·요청자·UUID 키를 비교하고 CREATE만 PENDING 예약을 먼저 커밋한다.
2. 잠금 밖에서 기존 생성기로 임시 비밀번호를 만들고 공식 `hashPassword`로 인코딩한다. 평문/해시를 요청 원장이나 감사에 넣지 않는다.
3. 새 transaction에서 직원 정렬 잠금 → 기관 → 요청 원장/대상 Auth 순서를 지킨다. 현재 관리자·대상·version·동작을 다시 확인한다. Auth 변경·업무 상태·세션 폐기·업무 감사·완료 원장을 함께 커밋한다. 버전 충돌을 최신 값으로 자동 재실행하지 않는다.
4. 응답/COMMIT 결과가 불명확하면 같은 요청 키로만 확인한다. 미실행으로 단정하지 않는다. phase2 실패 후 예약은 남을 수 있지만 Auth/활성화/감사는 부분 커밋되지 않는다. 명시 재개/취소가 원래 CREATE 원장도 종결한다. 취소된 CREATE를 다시 보내 새 계정을 만들지 않는다(원래 생성 응답으로 변환할 수 없으면 INVALID_STATE).

중지/초기화/재활성은 기존 D33 trigger를 재사용한다. 재활성 후 옛 세션이 살아나지 않으며 강등은 세션 자체를 끊지 않는다. 실제 검사에서 같은 강등 쿠키로 관리자403, `/me`·환자 검색·담당자 조회200을 확인했다. 환자 조회는 별도 합성 키를 메모리에 사용한 빈 목록 검사이며 실제 환자·키를 읽지 않았다. 담당 상담 수정·파일/분석 전체 흐름은 M06 책임이다.

## 계약·결과 불명·화면

기존 `/api/v1/admin/users` 목록/생성, `/:id` 변경, `/:id/password-reset`, `/:id/provisioning` POST/DELETE를 재사용한다. **Node 변경 요청은 UUID `Idempotency-Key` 필수**다. 같은 키/요청자는 완료 결과를 반환하고 다른 정규화 내용·동작·대상·요청자는409 REQUEST_KEY_REUSED다. 재전송에도 현재 관리자 권한을 검사한다. Supabase의 기존 계약에는 키를 필수화하지 않았다.

- 최초 생성/초기화/재개 응답만 임시 비밀번호를 포함한다.
- 저장한 결과의 재전송은 `temporaryPassword:null, credentialDelivery:"NOT_REDELIVERABLE"`다. 비밀번호를 다시 바꾸지 않는다. 목록을 다시 확인하고 사용자가 새 초기화를 명시해야 한다.
- 상태/역할 완료 재전송은 `replayed:true`다. 화면은 과거 완료 응답을 현재 상태로 덮어쓰지 않고 다시 조회한다.
- 키와 최초 본문은 해당 세션의 메모리에만 둔다. 불명확한 응답 뒤 같은 동작은 최초 version/키로 확인한다. 미확정 CREATE의 입력을 바꾸면 키 재사용 충돌로 안내한다. 로그아웃/세션 변경 때 지운다. 새로고침·브라우저 종료 이후의 키 영구 복구는 구현하지 않았으므로 목록/PENDING을 확인하고 명시 조치한다.
- 화면의 busy 보호, 고정 요청 대상, 세션 비교, unmount/대상 변경 guard로 늦은 결과를 버린다. 일회 비밀번호는 전달 창을 닫거나 대상/세션이 바뀌면 지운다. URL·localStorage·sessionStorage·감사에는 저장하지 않는다.
- 공개 가입·범용 라이브러리 admin/reset/social/impersonation은 계속 열지 않는다. 관리자도 자기 변경은 기존 규칙대로 거부하며 최종 시술 판단 권한을 얻지 않는다.

## DB·최소 권한·감사 출처

후속 **업무0006/0007**만 추가했다. 적용된0001~0005·role0001~0003와 Supabase 원본/체크섬은 변경하지 않았다. 앱 시작 DDL/seed는 없다.

- 0006: `staff_auth.account_requests`(불변 완료 요청·해시·결과)와 `account_ownership`, 제한 require/claim/reserve/finish/manage 함수. API는 함수를 실행하지만 비밀번호 해시/세션/원장 직접 읽기·쓰기는 불가하다. Auth 역할도 업무 표/관리 함수 권한을 얻지 않는다.
- API 함수는 owner=outfoot_owner·SECURITY DEFINER·search_path=pg_catalog, PUBLIC EXECUTE 회수, 두 새 표 RLS 활성화. 실제 제한 연결과 catalog 양쪽을 검사했다. RLS만으로 기관 격리가 된다고 주장하지 않는다.
- 0007: 기존 T16 업무 사건 projection과 새 native 사건을 합친다. HTTP는 기존 이벤트별 허용 DTO로 정제해 raw metadata를 노출하지 않는다. private helper는 API 직접 실행 불가다. 방문/파일/분석/불변 최종개정 링크는 기존 조회/권한 경로를 그대로 사용한다.
- 로그인 성공 source=NODE_BETTER_AUTH, actorType=AUTH·확인된 업무 대상. 비밀번호 불일치는 actorType=UNVERIFIED/actorId=null, 확인된 APP_USER 대상과 분리한다. 기관은 사건 발생 당시 저장값만 사용하며 이후 매핑으로 소급 귀속하지 않는다. 귀속 불명은 기관 관리자 조회에서 제외한다.
- 정렬/cursor는 `(occurredAt,id,source)`로 같은 시각·UUID의 서로 다른 출처도 빠짐없이 조회한다. 화면 행 key도 source+id다. 과거 cursor의 source 생략은 호환만 유지하며 새 native 응답은 source를 포함한다.
- 최근 로그인 source=NODE_LOGIN_AUDIT, 성공 발생시각 max만 사용한다. 실패·세션 조회·갱신·수집시각은 반영하지 않는다. 기록 없음은 null/미확인, 조회 실패는 별도 오류다.
- authenticationCoverage=PASSWORD_FAILURES는 D31 제한 범위다. runtimeStatus=UNVERIFIED는 상시 관측/전달 완전성을 보장하지 않는 표시다. collector 오류는 M03B503으로 유지하고 일반 비밀번호 실패 사건을 조작하지 않는다. 미등록·선행 차단·속도 제한·네트워크 오류는 제외되며 전체 실패0건으로 해석하지 않는다.
- 새 과거 감사 archive/수입 기능은 없다. 향후 출처+원본 사건 ID·원본 당시 기관·불변 원문 보존/최소 조회 DTO·재처리 중복 방지 설계가 필요하다. 이번에 과거 Supabase 감사를 읽거나 복제하지 않았다.

pool/종료·쿼리/잠금 시간은 M03B와 동일하다(API postgres2 + Auth pg2 + collector pg1). 관리 함수 때문에 새 pool/LOGIN/비밀값을 추가하지 않았다. 기존 postgres3.4.9 패치/체크섬, 인증 SDK의 서버 전용 import 경계도 유지한다.

## 실행·복구·정리

```sh
npm run pg:up
npm run pg:prepare-auth
npm run api:build
npm run web:build-node
npm run auth:check-accounts-node
npm run auth:check-accounts-browser
npm run auth:check-node
npm run pg:test
npm run pg:test-api
npm run pg:stop
```

DB 검사는 순차 실행한다. 첫 관리자만 서버 전용 fixture로 만들고 이후 정상 생성/초기화/상태/역할은 실제 업무 API로 준비한다. 기존 대상 소유 표식·컨테이너/볼륨·클러스터·동적 loopback 포트 검증을 유지한다. localhost라는 이유로 임의 DB를 허용하지 않는다. 로컬 API/Auth private 설정은 재개용이며 출력하지 않는다. 이번 실제 포트32784는 기록일 뿐 다음 실행에서 다시 확인한다.

검사 도구는 자기 기관 UUID에 해당하는 계정/원장/감사/세션만 정리한다. 불변 trigger를 잠시 끄는 정리는 해당 트랜잭션 안에서 다시 켜고, 실패하면 롤백한다. 실패 주입은 자기 기관/계정만 조건으로 걸고 finally에서 제거한다. 브라우저는 별도 headless 프로필을 만들어 종료/삭제하며 사용자의 탭을 건드리지 않는다. 임시 자격증명은 파일0600 또는 메모리에만 있고 도구 종료 때 제거한다.

마이그레이션 실패는 기존 원장/transaction 절차로 처리하고 적용된 파일을 수정하지 않는다. 계정 변경 실패는 새 비밀번호를 자동으로 재발급하지 않고 원장·현재 상태를 같은 키로 확인한다. 소유 확인 실패는 AUTH_ACCOUNT_CONFLICT이며 임의 Auth 정리/채택은 하지 않는다. 실제 플랫폼 복귀/계정 동기화 절차는 M07/M08에서 별도 승인해야 한다.

## 이번 실행 증거

과거 M03B1172/26/45/25+3/Chrome7과 이번 실행은 별개다. 아래 재실행은 중복 합산하지 않는다.

| 검사 | 이번 결과 | 구분 |
| --- | --- | --- |
| 전체 `npm test` | 1,180 통과 | Node43·web498·api-core328·contracts104·질문지34·server-adapters8·PoC5·scripts152·PG도구8 |
| `auth:check-accounts-node` | 29 시나리오 | 실제 Better Auth+PG+Node 업무 HTTP. 초기 관리자만 fixture, 정상 관리 동작은 API |
| `auth:check-node` | 26 | M03B 실제 Auth 회귀. 정상/오류·중복/귀속·필수 감사·late login·rate admission |
| `pg:test` | 45 | 실제 표준 PG SQL/권한/이력/복구 회귀 |
| `pg:test-api` | 25+기본3 | 실제 DB·production/pool 회귀. 합성 principal이므로 실제 업무 E2E와 구분 |
| Chrome155.0.8059.82 | M03C11+기존7 | 실제 production JS+Vue·1440×1000 독립 프로필; 추가 탭/직원 별도 context |
| production 시작/종료 | 3 | SIGTERM·SIGINT·collector 설정 오류 뒤 Auth/업무 pool0 |
| 타입·lint·기존/Node 웹·Node JS 빌드 | 통과 | 번들 비밀값·import/코어 경계·postgres 패치 검사 포함 |
| Deno2.1.4 check | 통과 | 기존 Edge 진입점의 공통 SQL helper 분리 호환 |

실제 관리29에는 동시 생성/키 replay·충돌, PENDING 재개/취소, 타 계정 소유 충돌, 원자 초기화/중지 롤백, 동시 초기화/상호 강등, 로그인 직전 초기화 경합, 권한/기관/역할, 실제 로그인→관리자 감사, 원래 귀속 불명 유지, 최근 성공만 표시, source cursor, 직접 수집 위조/해시 접근 거부가 들어 있다.

**실패 주입 구분:** 감사/사용자 INSERT 제약, 실제 Auth INSERT 이후 감사 전 대기를 만든 뒤 그 API DB backend만 종료(롤백·같은 키 복구), 늦은 로그인 advisory gate, 합성 무매핑/타기관 변경이다. 실제 애플리케이션 프로세스 SIGKILL/호스트 장애와 COMMIT 패킷 단절을 재현한 것은 아니다. SQL rollback, DB backend 단절, Chrome 응답 유실은 서로 다른 증거다.

**Chrome11:** 생성/중복 클릭/일회 표시, 새 계정 로그인, 초기화·옛 세션 거부, 중지/재활성, 강등/시술자 접근, 실제 초기화 응답 유실 후 재확인(추가 초기화 없음), 실제 비밀번호 실패 감사/출처/미확인/수집범위, 최근 로그인 조회 실패, 화면 이동 뒤 늦은 비밀번호, 대상 변경 뒤 늦은 비밀번호, 다른 탭 로그아웃 후 표시 정리. CDP 응답/전송 지연·차단은 가짜 API 성공이 아닌 실제 서버 응답의 실패 주입이다. 사용자 브라우저·물리 출력·원격은 사용하지 않았다.

초기 신규 계약/코어 테스트의 실패를 확인한 뒤 구현했다. 화면의 비밀번호 표시를 선택 대상 watcher가 즉시 지우던 문제와 재활성화의 구 플랫폼 문구를 고쳤다. 브라우저 도구의 목록 로드 전 선택, 새 탭 기본 viewport, 버린 늦은 결과 뒤 이전 version 재사용은 도구를 보완해 최종 재검사했다. 샌드박스 loopback EPERM·Deno registry ENOTFOUND는 제한 밖 재실행으로 구분했고 통과로 세지 않았다.

새 패키지/lockfile 변경 없이 기존 도구를 썼다. 이번 `npm audit`는 기존5건(높음4/중간1: miniflare·sharp·source-map-js·undici·wrangler)으로 자동 업그레이드하지 않았다. 기존 큰 웹 chunk 경고는 남아 있다.

미실행: 기존 Supabase DB/seed/계정 변경 검사·pgTAP/Data API 검사·기존 T15/AI/발도장 통합과 cron, 실제 TLS/프록시·원격/다양한 브라우저, 전체 업무/파일/Worker·백업복원, 실제 계정/hash/과거 감사 이전·모델 호출. 기존 플랫폼 SQL의 공통 account helper는 동등 추출만 했고 Deno·코어/웹/스크립트·새 DB 회귀로 검사했다. 공통 업무 정책/분석 SQL·실행기는 변경하지 않아 기존 DB를 쓰는 검사를 재실행하지 않았다. 이것을 해당 AT 전체 통과로 바꾸지 않는다.

## 완료 기준과 후속 책임

| 기준 | 이번 충족 | 남은 책임 |
| --- | --- | --- |
| M03C 계정관리 API/UI·중복/복구·폐기·권한·감사 조회 | 로컬 구현/실제 검증 완료 | 운영 인증·계정발급 승인 아님 |
| AT-01 | 관리자 생성→실제 로그인→중지, API/Chrome | 원격 M07/T17 |
| AT-23 | 중지/초기화 뒤 옛 쿠키·늦은 로그인 거부, 재활성 새 로그인 | 파일 URL은 M04/M06, 진행 중 모든 업무 취소 아님 |
| AT-24 | 강등 뒤 관리자403, 같은 쿠키로 /me·환자 검색·담당자 조회200, Chrome403 | 새 인증으로 담당 상담 수정 포함 전체 흐름 M06 |
| AT-25 | P24·아이디 매핑·공개 경로 차단 회귀, 해시는 별도 Auth 스키마/제한 권한 | O13 운영 계정·비밀번호 강제 변경 정책 미정 |
| AT-26 | 새 DB 제한 역할의 해시/세션·수집·소유자 우회 거부 | Data API 숫자를 새 DB 검사로 복사하지 않음. Storage M04/M07 |
| AT-19·20·21·30 관련 감사 | 계정 version/감사 원자성, 기존 이력/삭제/불변 링크 DTO 회귀 | T16 삭제·T15 확정/인쇄 전체 E2E 재실행 아님 |
| RM-03/M03 부모 | M03A/B/C 합성 인증·계정·D31·관리자 조회 확인 | 원래 M03 계획의 과거 감사 archive 구현·chosen mapping/전환 기록, 운영 게이트가 아직 남아 IN_PROGRESS |

M03C를 완료해도 부모 M03의 미완료 조건을 없애지 않는다. **과거 감사 archive의 저장/이전 경계는 미구현**이며 실제 자료를 가져오지 않는 합성 설계/검사 범위를 별도 작업으로 닫아야 한다. 실제 계정/hash·과거 감사 재고/내보내기 가능성은 미확인, A안 해시 이전/B안 재설정 선택과 실제 이전 승인은 M07/M08 전 별도다. 운영 세션 수명·요청 제한·HTTPS/프록시·계정정책(O13)은 M06/M07/운영 게이트에 남고 자동 승인하지 않는다. M03A의 비교 실험은 실제 이전 성공이 아니다.

다음 M04의 기술 연결점은 현재 DB 세션/현재 직원·기관·담당 권한 및 D30이다. 새 S3 파일 발급 경로에서도 이 검사를 재사용하고 삭제·비활성 차단, 기발급 URL TTL, 불변 파일 참조/분석 해시를 지켜야 한다. M04의 기존 M03 선행조건은 부모 잔여 정리 후 판단하며 이번에는 시작하지 않는다. M05/M06 이후 전체 업무 흐름과 기관 상태 변경 대 이미 진행 중인 일반 업무 경합을 검증한다. 임상/동의/보존/파기·실제 분석은 기존 보류 그대로다.

## 공식 근거와 구현 관찰

- [Better Auth database](https://better-auth.com/docs/concepts/database): 생성 스키마/수동 migration 경계. 실제 설치1.7.10의 테이블과 공식 hash 함수·합성 로그인으로 호환성을 확인했다. 라이브러리 문서가 이 프로젝트의 직접 관리 SQL 원자성을 보장하는 것은 아니다.
- [Session management](https://better-auth.com/docs/concepts/session-management): DB 세션/폐기·cookie cache 경계. D33에 따라 캐시를 끄며 프로젝트 trigger·실제 경합으로 추가 보장 범위를 검증했다.
- [공식 보안 공지](https://github.com/better-auth/better-auth/security/advisories): 현재 공지와 설치 고정 버전을 대조했다. 업데이트/전이 의존성 변경은 하지 않았다. 이것을 취약점 없음·운영 보안 보장으로 해석하지 않는다.

## 종료 확인

최종 읽기 집계: 기준 DB의 Auth 사용자/세션/감사/요청/소유 원장·업무 직원/기관/감사·admission 모두0. 진행 AI/발도장0, API/Auth 연결0, disabled trigger/주입 constraint·function0, 임시 Auth 설정0. 업무 migration7개 SHA와 원본26파일/442문장 매핑 일치. 검증 Node 프로세스0, 기존 Vite1 유지, 기존 Supabase 활성 cron0·AI/발도장 진행 작업 각0을 읽기 확인했다. 기준 PG와 PoC PG는 중지 상태이며 볼륨/스키마·state/api/auth private 재개 설정은 보존했다. 정리 실패0. 기존 자료/키/계정은 변경하지 않았다. 영구 재개 설정은 삭제 대상인 임시 검증 자격증명과 다르다.

최종 문서 검증: 신규 관련 상대 링크/anchor24개 깨짐0, M03C 작업행/P76 번호 중복0, M03 IN_PROGRESS·M04 TODO와 기존 DONE 보존을 대조했다. `git diff --check` 통과. 사용자 지침에 따라 하위 에이전트 없이 변경 내용을 직접 검토했으며 별도 독립 리뷰를 받은 것은 아니다.
