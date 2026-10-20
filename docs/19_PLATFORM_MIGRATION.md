# 플랫폼 의존성과 전환 경계

## M06C 로컬 복원 확인 · 2026-10-18

DB/Auth/파일/registry/두 합성 보호 키를 독립 PG/S3 대상으로 복원했다. 접속 신원은 새로 만들고 업무 UUID/Auth ID·안정 참조·snapshot/hash·감사/확정 원본을 보존한다. 로컬 완료는 원격 데이터 존재/export 가능성·Railway 지원·운영 보호/O16·AWS 복원 보장을 뜻하지 않는다. [포함/제외·독립성·후속 승인](36_RESTORE_LOCAL.md).

M05(2026-10-17): 독립 Node Worker가 기존 런타임 중립 실행기와 순수 SQL factory를 재사용한다. factory의 기존 Supabase 폴더 위치는 보존하지만 새 프로세스는 별도 제한 PostgreSQL 연결만 사용한다. 새 환경에 Edge/pg_cron/pg_net/Vault 의존을 복제하지 않는다. 파일 resolver·v1/v2 논리 참조와 hash는 보존하며 mock은 이미지 바이트를 읽지 않는다. [실행 경계·단일 실행 주체 전환·미완료 게이트](33_NODE_WORKER_LOCAL.md).

## 현재 적용 기준 · D32

2026-10-16부터 **Cloudflare/Supabase → Railway 전환이 현재 방향**입니다. 이 문서는 플랫폼 의존 기록을 유지하며 실행 기준은 [24 Railway 전환](24_RAILWAY_TRANSITION.md)과 [M01~M08 계획](plans/2026-10-16-railway-migration.md)으로 연결합니다. 아래 Supabase→AWS 표는 D26/D29 당시 참고 이력으로, Railway에 그대로 적용할 migration/설정 지침이 아닙니다.

| 의존 | Railway 대체와 재검증 책임 |
| --- | --- |
| Deno Edge/import map | M01 Node Fetch 진입점·JS 빌드/HTTP/종료 완료(업무 미연결). M02A 독립 DB 기반 완료, M02B 같은 출처 웹/SQL 연결 로컬 완료(Auth 미연결) |
| auth-js/JWKS/Auth Admin·audit·공식 훅 | 인증 라이브러리 후보+DB 세션·직원 관리·불변 감사 archive·D31 동등 실패 수집, M03. 어댑터 하나 교체로 화면/세션/감사가 모두 해결된다고 보지 않음 |
| Supabase SQL 역할·auth/storage schema | M02A 표준 PG baseline/원본 mapping·최소 역할 검증 완료. M02B SQL 연결 완료, 인증/파일/실제 자료 import는 M03/M04 이후. 옛 표의 “같은 migration”은 현재 완성 스키마 전체에 성립하지 않음 |
| Storage REST·SUPABASE_STORAGE 스냅샷 | S3 adapter+파일 위치 registry, 원본 참조/해시 유지, M04. bucket/key만 치환 금지 |
| pg_cron·pg_net·Vault/HMAC/nonce | DB 작업을 쓰는 상시 Worker, M05. 기존 보호를 유지한 채 실행 주체를 전환 |
| 환자 전화번호 두 키 | 같은 값·형식·ID/AAD와 안전한 비밀 주입·독립 복원, M06~M08 |
| Cloudflare/Supabase 배포·검수 도구 | Railway Docker 서비스/환경·대표 흐름·권한/로그/복원, M06/M07(T18A). 과거 Data API 검증과 새 DB 역할 검증을 분리 |

AWS는 Railway 운영 뒤 검토하는 후보입니다. ECS+Fargate 웹/Worker·RDS·S3·인증 구현/계정 유지의 [최소 준비·판단 기준·복귀 원칙](24_RAILWAY_TRANSITION.md#aws는-운영-이후의-판단-대상)만 다룹니다. AWS 전용 구현·IaC·이중 운영은 하지 않습니다. 아래 과거 기록의 “다음 작업 대기”와 “참고 자료”는 당시 상태이며 현재 전체 문서의 실행 상태가 아닙니다.

M02A의 DB 기반은 [새 PostgreSQL 로컬 절차](25_POSTGRES_LOCAL.md)를 따릅니다. M02B SQL/정적 제공·driver 보완과 미연결 책임은 [Node 절차](26_NODE_POSTGRES_LOCAL.md)를 따릅니다. 기존 Supabase 이력/소스/자료는 보존합니다.

## 과거 구현·검토 기록 (D25~D31)

## T16 현재 연결 · 2026-10-16

T16의 PostgreSQL 관리자 경계 함수·Auth audit 조회·업무/worker 트리거와 D31 공식 비밀번호 검증 훅은 Supabase 어댑터/마이그레이션 의존입니다. 계약과 감사 허용 투영은 api-core에 유지합니다. 제한 NOLOGIN 소유자·Auth 전용 실행 권한으로 훅이 별도 트랜잭션에 저장하고 네이티브 오류/시간 초과 정책을 따릅니다. 기존 실행 중 Auth는 보존했고 config.toml의 훅은 다음 재기동 때 적용됩니다. 같은 설치 이미지의 임시 Auth로 실제 요청을 검증했습니다. 원격 훅 지원/플랜·설정·로그 접근/귀속/보존·장애 관측은 T18A/T17 책임이며 이번에 착수하지 않습니다. AWS 구현·원격 변경은 없습니다. 상태는 **DONE(로컬 구현·검증, D31 범위)**이며 [구현·API·검증·제한](23_ADMIN_RECORDS_LOCAL.md#d31-결정-후-종료-검증--2026-10-16)을 따릅니다. 다음 작업은 대기하며 아래 과거 단계 기록은 당시 근거로 보존합니다.


T15 경계(2026-10-16): 최종본 정책/계약은 contracts·api-core에, PostgreSQL 잠금·역할·저장은 Edge adapter/마이그레이션에 둡니다. 고객 안내는 정적 웹 브라우저 인쇄이며 별도 PDF 서버·공유 링크·큐 서버를 추가하지 않았습니다. AWS 추가 구현/이전 준비 없이 D29 구조를 유지합니다. [T15 연결](22_FINAL_REPORTS_LOCAL.md).

> **당시 상태(2026-10-06 D29, 플랫폼 부분은 D32로 대체): 참고 자료입니다.** OUTFOOT는 Cloudflare 정적 웹 + Supabase로 운영하며 AWS 이전 계획·일정은 없습니다. 사용자 증가나 기능 고도화로 필요해질 때 성능·비용·운영 측면에서 재검토합니다(O14, T19는 현재 계획 밖). 이 문서는 현재 실행 계획이 아니며 AWS 전용 구현·추가 이전 준비를 하지 않습니다. 계속 유지하는 것은 이미 둔 런타임 중립 경계(`packages/api-core`의 실행환경 분리, 웹 `services/` 경계, 그 경계 검사)와 아래 Supabase 전용 기능의 사용 기록입니다. 아래 본문은 D26 기준으로 작성했습니다.

2026-10-02 사용자 결정 D26의 실행 기준입니다(2026-10-06 D29로 참고 자료로 바뀜). MVP는 Cloudflare 정적 웹 + Supabase로 출시하고, 서비스 지속이 확인되면 AWS(Vue + Node.js + PostgreSQL, EC2·RDS·S3)로 옮길 수 있게 준비합니다. **이전 일정·여부는 미정(O14)이며 지금 AWS 자원을 만들지 않습니다.** 이전 대비는 작은 경계와 기록으로만 하고, 아직 쓰지 않는 범용 계층이나 모든 공급자용 구현을 미리 만들지 않습니다.

## 교체 관계

| 현재(MVP) | 이전 후보 | 유지되는 것 | 바뀌는 것 |
| --- | --- | --- | --- |
| Cloudflare Workers Static Assets | S3+CloudFront 또는 EC2의 정적 제공(이전 시 결정) | `apps/web` 빌드 결과 전체, SPA 대체 응답 규칙 | 배포 설정·명령, 도메인 |
| Supabase PostgreSQL | AWS RDS PostgreSQL | `supabase/migrations`의 표준 SQL(테이블·인덱스·제약·DB 함수), 데이터 | Supabase 전용 스키마·확장 의존 부분, 백업·복구 방식, 접속 정보 |
| Supabase Storage(비공개 버킷) | AWS S3(비공개 버킷) | `StoredObjectRef`(저장소·버킷·객체 경로) 기준 메타데이터, 권한 확인 후 짧은 URL 발급 흐름 | `ObjectStorage` 구현(Storage SDK → S3 SDK·사전 서명 URL), 객체 복사, `storageProvider` 값 |
| Supabase Edge Functions(Deno) | Node.js API 서버 + 분석 작업 프로세스 | `packages/api-core`(웹 표준 Request/Response 처리기, 업무 규칙, 설정 검증), `packages/contracts` | 진입점(`Deno.serve` → Node HTTP 서버 어댑터), 환경변수 읽기, 로그 전송, 작업 실행 주기(pg_cron → Node 스케줄러·워커) |
| Supabase Auth | 유지(외부 인증으로 계속 사용) 또는 별도 인증 체계 | 업무 사용자 ID·권한·기관·활성 상태(업무 DB), `StaffAuthenticator`·`AccessTokenVerifier`·`StaffDirectory` 경계, JWKS 기반 토큰 검증(`packages/api-core`, 표준 JWT) | JWKS 주소·발급자 설정, 로그인 화면의 SDK 호출(`apps/web/src/services/auth.ts`), 사용자 이전(아래 쟁점) |

## 유지할 코드와 교체할 코드

- 유지: `apps/web`의 화면·컴포넌트·스토어, `services/` 이하 기능별 서비스(기준 주소만 교체), `packages/contracts`, `packages/questionnaire-definitions`, `packages/api-core`의 업무 규칙·라우팅·설정 검증, 표준 SQL 마이그레이션.
- 교체: `supabase/functions/*` 진입점과 그 안의 Supabase SDK·DB 연결·Storage 구현, `apps/web/src/services`의 인증 SDK 연동(인증 전환 시), Supabase 전용 SQL(아래), 배포 설정(`apps/web/wrangler.jsonc`, `supabase/config.toml`).
- 이를 지키기 위한 규칙: `packages/api-core`는 Supabase SDK·Deno·Node 전용 API를 import하지 않습니다(ESLint `no-restricted-imports`·`no-restricted-globals`). 웹 화면은 `services/` 밖에서 Supabase SDK를 쓰지 않습니다. 공용 코드 의존성은 Node(Vitest)와 Deno(`npm run functions:check`) 양쪽에서 확인합니다.

## Supabase 전용 기능과 대체

사용 여부는 해당 작업에서 쓰기 시작할 때 이 표를 갱신합니다. 2026-10-06 D29 뒤에도 "사용 계획"·"필요한 이유"(플랫폼 의존 기록)는 계속 갱신하되, "이전 시 대체" 열은 참고로만 적고 AWS 대체 방법을 따로 조사·구현하지 않습니다.

| 기능 | 사용 계획 | 필요한 이유 | 이전 시 대체 |
| --- | --- | --- | --- |
| `auth` 스키마·`auth.uid()` | 업무 테이블 외래키로 쓰지 않음. RLS 정책에서 쓸 경우 해당 정책만 | 인증 사용자 확인 | 업무 API 권한 검사로 대체, `authUserId` 재매핑 |
| RLS 정책 | 업무 테이블 기본 차단(정책 최소화) | Data API 직접 호출 방어 | RDS에서도 RLS는 표준 PostgreSQL 기능이나 Data API가 없으므로 앱 권한 검사가 주 방어선 |
| Data API(PostgREST) 노출 | 업무 테이블 미노출(P19) | — | 해당 없음 |
| Storage 스키마·서명 URL | T09 | 비공개 파일 | S3 사전 서명 URL |
| pg_cron | T10A 로컬 사용·검증 완료(1분 주기 작업 회수) | 별도 서버 없이 지속 실행 | RDS PostgreSQL의 pg_cron 지원 여부를 이전 시 확인하거나 Node 스케줄러·워커로 대체 |
| pg_net | T10A 로컬 사용·검증 완료(cron에서 함수 호출) | DB에서 함수 HTTP 호출 | Node 워커가 DB 작업 테이블을 직접 폴링 |
| Vault | T10A 로컬 사용·검증 완료(작업 서명 키 보관) | cron 호출 키 비밀 보관 | AWS Secrets Manager 등 |
| pgTAP·`supabase test db` | T02 DB 검사(`supabase/tests/database`) | RLS·권한·제약 회귀 검사 | pgTAP은 PostgreSQL 확장이므로 RDS 지원 여부를 이전 시 확인하고, 실행은 `pg_prove` 등 일반 도구로 대체 |
| Data API(PostgREST) 접근 검사 스크립트 | T02(`scripts/check-data-api-access.mjs`) | Supabase Data API로 업무 테이블에 접근할 수 없음을 확인 | Data API가 없는 RDS에서는 불필요(DB 권한 검사는 pgTAP으로 유지) |
| Edge Function 자동 주입 변수 | `SUPABASE_URL`(T03: JWKS 주소), `SUPABASE_DB_URL`(T03: 직접 연결). `SUPABASE_SERVICE_ROLE_KEY`(T03 후속: Auth Admin API와 T09 Storage REST 전용, 업무 DB 접근에는 쓰지 않음, 웹·로그로 내보내지 않음). 그 밖의 `SUPABASE_*_KEY(S)`는 쓰지 않음. 원격에서 레거시 키를 끄면 새 secret 키 주입 방식으로 바꿔야 하는지 T18(2026-10-06 D29로 T18A) 확인 | 연결 정보 | 진입점에서 일반 환경변수로 대체(`EnvReader`), JWKS 주소·DB 접속 정보 직접 지정 |
| 서버 전용 DB 역할 `outfoot_api`(T03) | 함수가 트랜잭션 안에서 `SET LOCAL ROLE`로 전환. 권한은 마이그레이션이 연 범위뿐: 직원 인증용 열 조회(1단계, `app_users` 8열·`organizations` 3열), 계정관리용 `app_users` 조회 열 3개 추가·`PENDING` 예약 행 추가·삭제·지정 5개 열(`role`·`status`·`password_change_required`·`version`·`auth_sync_required`) 수정·`audit_logs` 추가(T03 후속), 환자 조회·추가·수정과 회차 표시 열 조회(T05), 상담 접수·담당자·단계 수정과 질문지 링크 조회(토큰 해시 제외)·발급·폐기(T06), 각각 행 정책(2026-10-05 정정·T05·T06 추가). 상담 단계 전이 트리거와 질문지 토큰 해시(SHA-256, WebCrypto)는 표준 PostgreSQL·웹 표준이라 Supabase 전용 기능이 아닙니다. 같은 번호 직렬화에 쓰는 `pg_advisory_xact_lock`·`hashtextextended`는 PostgreSQL 기본 함수 | 직접 연결의 최소 권한 | 표준 PostgreSQL 기능이라 RDS에서도 같은 마이그레이션. 연결 계정(`grant outfoot_api to postgres`)만 RDS 마스터·앱 계정으로 바꿈 |
| Supabase Auth JWKS·토큰 형식(T03) | `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, 대상 `authenticated`, 발급자 `AUTH_JWT_ISSUER` | 직원 토큰 서명 검증 | Supabase Auth를 유지하면 그대로, 바꾸면 새 체계의 JWKS·발급자·대상으로 설정만 교체(검증 코드는 표준 JWT) |
| `auth.users` 직접 조회(로컬 준비 스크립트만) | `scripts/setup-local-staff-auth.mjs`가 이메일로 기존 인증 사용자를 찾음(재실행 대비) | 로컬 합성 계정 준비 | 앱 실행 경로에는 없음. 이전 시 새 인증 체계의 관리 API로 대체 |
| Supabase Auth Admin API(T03 후속) | `supabase/functions/api/authAdmin.ts`가 `/auth/v1/admin/users`로 사용자 생성(지정 ID·`email_confirm`·`app_metadata.outfoot_app_user_id`)·조회·비밀번호 설정·ban(`ban_duration` 876000h, 해제 `none`)·삭제. 업무 규칙은 `AuthAdmin` 경계(`packages/api-core/src/ports.ts`)에만 의존 | 관리자 계정 생성·사용 중지·비밀번호 초기화 | 인증 체계를 바꾸면 `AuthAdmin` 구현만 교체(사용자 생성·조회·비밀번호 설정·로그인 차단·삭제). ban이 세션을 지우지 않고 비밀번호 설정이 세션을 폐기하는 동작(P29)은 Supabase Auth 관찰값이라 새 체계에서 다시 확인 |
| 함수 비밀값의 환자 전화번호 보호 키(T05) | `PATIENT_PHONE_ENCRYPTION_KEY`·`PATIENT_PHONE_LOOKUP_KEY`(로컬 `supabase/functions/.env`, 원격 `supabase secrets`는 T18 → 2026-10-06 D29로 중간 검수 환경 T18A·운영 T18B). 암호화·해시는 웹 표준 WebCrypto(AES-256-GCM·HMAC-SHA-256)라 `packages/api-core`에 있음 | 환자 전화번호 암호화·중복 확인 | Node에서도 같은 코드. 키는 AWS Secrets Manager 등으로 옮기되 같은 키를 옮겨야 기존 암호문·조회 해시를 그대로 씀(키를 바꾸면 재암호화·해시 재계산) |
| `auth.users`·`auth.sessions` 조회(로컬 검사 스크립트만) | `scripts/check-admin-accounts.mjs`가 인증 사용자 수·이메일 확인 상태·`app_metadata`·세션 행 수를 읽어 판정(쓰기 없음) | 계정관리 통합 검사 | 앱 실행 경로에는 없음. 이전 시 새 인증 체계의 조회 API로 대체 |

## 인증 이전 쟁점

인증 이전은 DB 복사만으로 끝나지 않습니다. 이전 착수 전(O14) 다음을 따로 결정합니다.

- **비밀번호**: Supabase Auth가 보관한 비밀번호 해시를 새 체계가 같은 알고리즘으로 검증할 수 있는지, 내보내기가 가능한지 확인해야 합니다. 불가하면 전원 비밀번호 재설정(관리자 발급 임시 비밀번호) 절차가 필요합니다.
- **세션**: 기존 접근·갱신 토큰은 이전 후 무효가 됩니다. 전환 시점에 모든 직원이 다시 로그인하도록 공지·전환 시간을 정합니다.
- **사용자 ID**: 업무 데이터는 업무 사용자 ID를 참조하므로 그대로 두고, 새 인증 ID를 `authUserId`에 다시 연결합니다. 매핑 누락·중복을 이전 전 점검합니다.
- **권한 정책**: 역할·기관·활성 상태는 업무 DB에 있으므로 유지됩니다. RLS 정책에 `auth.uid()`를 쓴 부분은 새 체계에서 다시 작성해야 합니다.
- **아이디 로그인**: 내부 인증 이메일 매핑(P20)을 쓰는 경우 새 체계에서 아이디 로그인을 그대로 지원할지, 매핑을 걷어낼지 정합니다(O13 결과에 따름).
- **감사 기록**: 이전 전후 로그인 기록의 행위자 ID가 이어지는지 확인합니다.

## 운영비 발생 항목과 추정에 필요한 사용량

금액은 요금제·환율·약관이 바뀌므로 문서에 고정하지 않고, 계정·예산 결정(O08) 때 공식 요금표로 계산합니다. 원격 중간 검수 환경(T18A)도 비용 대상입니다(D29).

| 항목 | 비용 발생 요인 | 추정에 필요한 사용량 |
| --- | --- | --- |
| Supabase 요금제 | 프로젝트 기본 요금, 무료 등급의 일시정지·한도 조건(공식 요금표로 확인)과 운영 적합성 | 운영 프로젝트 수(스테이징 포함), 백업 보존 필요 기간 |
| Supabase DB | 컴퓨트 크기, 디스크 용량 | 기관당 월 상담 수, 회차당 행 수, 보관 기간 |
| Supabase Storage | 저장 용량, 내보내기 트래픽 | 회차당 사진·발도장 수와 평균 크기(P09 제안 10MiB 이하), 조회 빈도, 보관 기간 |
| Edge Functions | 호출 수 | 일 업무 요청 수, 작업 회수 주기(1분 = 월 약 4.3만 회 기본 발생) |
| Auth | 월간 활성 사용자 | 직원 계정 수 |
| Cloudflare 정적 제공 | 정적 자산 요청은 무료·무제한(2026-10-02 공식 문서). 도메인 비용은 별도 | 도메인 보유 여부 |
| 외부 AI(O06·O07 이후) | 호출당 입력·출력 토큰, 이미지 전송 여부, 재시도 | 회차당 분석 횟수, 건당 토큰, 실패·재시도율 |
| 발도장 분석 서버(필요 시) | 외부 실행 서버 상시 비용 | 분석 방식 결정(O01·O02) 후 처리 시간·빈도 |
| AWS 이전 시(현재 계획 없음, D29) | EC2·RDS·S3·전송·백업 | 위 사용량 실측값(MVP 운영 데이터) |

T08(2026-10-08) 사용 기록: 기존 PostgreSQL JSONB·행 잠금·트리거·열별 GRANT/RLS로 불변 방문 개정을 추가하고 직원 원답 SELECT를 열었습니다. DB 직접 연결·outfoot_api 경계와 Auth 방식은 그대로이며 AWS 이전 준비·새 추상화는 추가하지 않았습니다. 문항 검증·권한·충돌 규칙은 런타임 중립 core/정의 패키지, SQL은 Supabase 함수 어댑터에 둡니다.

## T09 Storage 경계 기록 (2026-10-13, 참고)

MediaObjectStorage는 업로드 서명·바이트 검증/불변 final 생성·읽기 서명을 담당하고 Supabase REST는 functions/api/mediaStorage.ts에 둡니다. MediaStore와 PostgreSQL GRANT/트리거는 DB 경계입니다. SDK 추가 없이 Web fetch/crypto를 쓰며 서비스 키는 Auth Admin·Storage REST에만 사용합니다. 안정 참조의 provider/bucket/objectPath와 TTL차이·로그 설정·Storage/DB부분실패를 기록하지만 AWS 구현·추가 이전 준비는 하지 않습니다(D29).

## T10A 작업 실행 경계 기록 (2026-10-15)

P21의 pg_cron·pg_net·Vault를 실제 로컬 경로에 사용했습니다. 장기 키는 Vault/함수 비밀값에만 두고 pg_net에는 짧은 유효시간의 HMAC 서명을 전달합니다. 플랫폼별 큐 헤더 접근 권한과 로그 동작을 [보안 문서](13_SECURITY_OPERATIONS.md)에 기록했습니다. 스케줄러 SQL·outfoot_worker 최소 권한은 마이그레이션, PostgreSQL 트랜잭션과 환경 주입은 함수 진입점입니다. api-core는 WebCrypto와 저장소 인터페이스만 사용합니다. Cloudflare 서버 코드·별도 큐 서버·AWS 코드·새 패키지는 추가하지 않았습니다. 원격 동작/비용/한도 확인은 T18A/T18B입니다.

## T13 플랫폼 사용 기록 (2026-10-15)

AI는 T10A와 같은 PostgreSQL claim/lease/CAS와 Supabase pg_cron·pg_net·Vault를 별도 AI 작업/내부 경로에 연결했습니다. Node 로컬 도구만 .env/Vault를 구성하며 core는 WebCrypto·TS/Zod와 저장소 포트만 사용합니다. 새 패키지·OpenAI SDK·AWS 구현·Cloudflare 업무 서버는 추가하지 않았습니다. 실제 공급자의 제한·사용량·모델 호환성과 원격 실행 검증은 T14/T18A에서 별도로 수행합니다.
