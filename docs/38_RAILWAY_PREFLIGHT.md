# M07/T18A 원격 중간 검수 사전 점검

<a id="railway-first-deploy"></a>

## 첫 Railway 배포 준비 · 2026-11-30

앱 기준 커밋은 `37c5383`이다. API가 웹과 HTTP 요청을 같은 주소에서 제공하고, Worker는 별도 프로세스로 실행한다. Railway의 각 서비스에서 GitHub 저장소 `bernanking/outfoot_analysis_mvp`의 `main`을 선택한다. 빌드 루트는 저장소 최상위이며, 서비스별 **Config File Path**와 **Variables**에 다음 값을 사용한다. 시작 명령은 Docker 이미지의 기본값을 사용한다. [Railway 설정 파일 경로](https://docs.railway.com/config-as-code) · [Docker 빌드 변수](https://docs.railway.com/builds/dockerfiles)

| 서비스 설정 | 웹/API | Worker |
| --- | --- | --- |
| Config File Path | `/deploy/railway/api.json` | `/deploy/railway/worker.json` |
| 서비스 변수 `OUTFOOT_IMAGE_TARGET` | `api` | `worker` (필수, 기본값은 `api`) |
| 주소 | Railway 기본 HTTPS 도메인 | 공개 도메인 없이 실행 |
| 기동 확인 | Railway 헬스체크 `/api/v1/live`, 이후 서비스 도메인에서 `/api/v1/ready` 200 확인 | 로그에서 `worker_started`, `databaseChecked: true` 확인 |

**2026-11-30 원격 적용 결과.** Railway가 서비스별 Config File Path 지정을 거부해, 서비스 설정에 Dockerfile 경로와 API 헬스체크를 직접 적용했다. Worker는 전용 이미지 타깃을 사용하며 공개 주소가 없다. 두 서비스 모두 GitHub `main`의 `4207151`로 빌드됐다. 공개 도메인의 `/api/v1/live`와 `/api/v1/ready`에서 HTTP 200, Worker 로그에서 `worker_started`와 `databaseChecked: true`를 확인했다. [원격 배포 기록](15_TASKS.md#railway-첫-배포--2026-11-30-2335-kst)

**브라우저 사진 읽기 설정 · 2026-12-01.** 원본 버킷의 CORS 규칙에 웹의 정확한 HTTPS 출처(`https://outfoot-api-production.up.railway.app`), 메서드 `GET`, 사전 요청 캐시 `MaxAgeSeconds: 300`을 지정한다. 새 버킷을 준비하거나 웹 도메인을 바꾸면 해당 출처의 Chrome에서 합성 파일의 서명 URL을 받아 이미지 디코딩까지 확인한다. 이번 설정은 원본 버킷에 적용했고 업로드 검증용 버킷은 별도다.

**로컬에서 확인한 범위.** 두 서비스 설정을 Railway 공식 JSON 스키마로 검증했다. Git에 추적된 소스와 운영용 웹 빌드 기본값으로 `linux/amd64` 이미지를 빌드했다. 두 이미지 모두 UID/GID 1000으로 실행한다. 외부 네트워크를 끈 API 이미지에 로컬 점검용 환경값을 주고 로그인 페이지·웹 진입 번들·live의 HTTP 200과 DB 미연결 시 ready의 HTTP 503을 확인했다. 운영 환경에서 필수 설정을 비운 두 이미지는 각각 `PRODUCTION_CONFIG_INVALID`, `WORKER_CONFIG_INVALID`로 시작을 차단했다. 웹 번들 비밀값 검사 59파일 통과, 메인 청크 500kB 초과 경고가 있다. [Railway 헬스체크](https://docs.railway.com/deployments/healthchecks)

**원격 첫 실행 순서**

1. 대상 워크스페이스와 프로젝트를 지정한다. 싱가포르 컴퓨트와 버킷 리전을 선택하고, API·Worker·DB·두 버킷·백업·임시 복원을 포함해 월 50달러 예산을 확인한다. [컴퓨트 리전](https://docs.railway.com/deployments/regions) · [버킷 리전](https://docs.railway.com/cli/bucket) · [비용 관리](https://docs.railway.com/pricing/cost-control)
2. 합성 자료용 빈 PostgreSQL 17과 비공개 업로드 검증용·원본용 버킷 두 개를 준비한다. DB private hostname과 CA로 `verify-full`을 확인한다. 새 전용 DB 이름을 `outfoot_m02a`로 준비한 뒤, 아래 일회성 CLI로 역할 마이그레이션 7개와 업무 마이그레이션 20개, 저장소 등록, 최초 관리자 생성을 검증한다. 아래 11월 14일 기록의 `0014`는 당시 기준이다. [현재 필수 마이그레이션](../packages/server-adapters/src/postgres/required-migrations.ts) · [초기화 범위](#remote-db-bootstrap)
3. 두 서비스에 `APP_ENV=production`과 서비스별 `OUTFOOT_RUNTIME_BUNDLE_JSON`, 독립 검증한 `OUTFOOT_RUNTIME_MANIFEST_JSON`, 같은 대상의 `OUTFOOT_RUNTIME_DEPLOYMENT_ID`를 설정한다. API에는 `AI_MODE=disabled`, `OUTFOOT_INGRESS_MODE=fixed-https`, 인증 origin과 동일한 단일 `ALLOWED_ORIGINS`가 필요하다. mock 플래그는 양쪽 모두 미설정 또는 `false`다. 비밀값은 서비스별 런타임 변수로 전달한다. [서비스별 입력 계약](#구현한-연결과-입력)
4. 합성 자료로 API의 ready, 직원 로그인, 상담 저장, 사진 업로드·다운로드와 Worker 기동을 확인한다. 독립 백업을 임시 대상에 복원해 검증한 뒤 실자료 전환 여부를 결정한다. [운영 전환 조건](#최소-연결과-실행-경계)

<a id="d40-preflight-20261114"></a>

## D40 사전 조사·MVP-03 검토 보완 · 2026-11-14

공식 문서/공식 소스만 조사했다. Railway 로그인·계정·서비스·DB·비밀값에는 접근하지 않았다. 아래 과거의 TLS/last stage 설명보다 이 절의 확인 수준을 우선한다. 사용자 전달 Claude MVP-03 판정은 통과이며 비차단 P3 네 건을 이번에 함께 보완한다.

| 항목 | 공식 자료에서 직접 확인한 사실 | 적용 판단·미확인 |
| --- | --- | --- |
| PostgreSQL 17 | [Railway PostgreSQL](https://docs.railway.com/databases/postgresql)은 SSL 이미지 사용을 안내하고, [공식 이미지 저장소](https://github.com/railwayapp-templates/postgres-ssl/pkgs/container/postgres-ssl)에 17 계열 이미지가 있다. [공식 HA 문서](https://docs.railway.com/databases/postgresql-ha)도 17을 지원 major로 명시한다. HA 도입 결정은 아님 | PG17 선택은 가능하다는 근거다. 실제 계정 제공값·선택할 tag/digest·실행 버전은 미확인. latest로 자동 선택하지 않고 실제 검사 전 고정 |
| private verify-full TLS | [공식 init-ssl.sh](https://github.com/railwayapp-templates/postgres-ssl/blob/main/init-ssl.sh)의 현재 main은 자체 CA로 서명하고 `RAILWAY_PRIVATE_DOMAIN`이 있으면 SAN에 추가한다. root.crt는 서비스 내부 certs 위치에 저장된다. 유효한 localhost SAN 인증서가 있으면 기존 인증서를 유지하는 분기도 있다 | **소스상 엄격한 private hostname 검증이 가능한 경로가 있다(추론).** 모든 배포 이미지/기존 볼륨이 이 경로를 쓴다고 확인한 것은 아니다. 선택 이미지에 변경이 포함됐는지, CA 공개 인증서 안전한 전달, 실제 SAN/호스트명·재시작/갱신 때 CA 지속성은 실물 확인 필요. TLS 검증을 끄지 않음 |
| edge 헤더 | [Specs & Limits](https://docs.railway.com/networking/public-networking/specs-and-limits)는 X-Forwarded-Proto=https, 원래 Host를 식별하는 X-Forwarded-Host를 설명한다 | 클라이언트가 보낸 동명 헤더의 제거/덮어쓰기/중복 결합, 원본 Host의 exact 보존 정책은 문서만으로 확정 못함. 배포 점검 때 정상·위조·중복 요청의 허용/거부를 실제 확인. 현재 엄격 헤더 정책 유지 |
| 헬스체크 | [Healthchecks](https://docs.railway.com/deployments/healthchecks)는 PORT와 `healthcheck.railway.app` hostname, 시작 시 2xx 확인을 명시하며 지속 감시는 하지 않는다 | **Railway Healthcheck Path는 `/api/v1/live`**. `/ready`는 고정 Host 검사 때문에 해당 hostname으로 실패한다. live 성공은 업무 준비/Worker 보증 아님. canonical HTTPS 주소의 ready 및 실제 업무 검사를 별도 수행 |
| Docker 빌드 | [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles)는 서비스 변수를 Docker ARG로 사용 가능하며 사용 stage에 선언하도록 설명한다. [Docker 다단계 문서](https://docs.docker.com/build/building/multi-stage/)는 마지막 산출물과 명시적 --target을 설명한다 | 현재 마지막 `FROM ${OUTFOOT_IMAGE_TARGET} AS railway`, API=api·Worker=worker ARG를 사용한다. **Railway 문서에서 마지막 stage 선택을 명시한 문장은 이번에 확인하지 못했다.** Docker 기본 동작에 따른 설계 추론이며 실제 서비스별 빌드 로그·실행 진입점 확인 필요. 비밀값은 ARG에 넣지 않음 |

TLS 확인이 실패하면 선택지는 (1) 검증 가능한 공식 PG17 이미지/CA 전달 경로, (2) 자체 PG17 이미지·호스트 SAN/CA 운영, (3) PG17·verify-full을 지원하는 별도 DB다. (2)는 인증서 보관/갱신·백업·운영 책임과 추가 구현·검증 **4~8시간 가정**, (3)은 별도 서비스 요금·네트워크/리전·국외 처리 경계 검토가 추가된다. 비용 실견적은 미확인이며 월$50 내라고 보장하지 않는다. **이번에는 대안 채택·CA/인증서 도구 개발을 하지 않으며**, 실제 불일치가 확인될 때 영향과 견적을 모아 사용자 결정에 올린다. 이 원격 검토는 D37의 로컬 검수 인증서 갱신 금지를 변경하지 않는다.

<a id="remote-db-bootstrap"></a>

### 빈 PostgreSQL 최초 초기화

전용 PostgreSQL 17의 빈 `outfoot_m02a` 데이터베이스에 한 번 실행한다. 기존 역할 SQL의 네 파일이 이 이름으로 CONNECT 권한을 부여하므로 최초 실행기는 DB 이름을 고정한다. 실행 위치는 DB의 인증서 호스트명으로 접속할 수 있고 저장소 전체와 루트 npm 의존성이 설치된 운영자 환경이다. API와 Worker는 일반 실행 중 이 명령을 호출하지 않는다.

운영자가 Railway에서 대상 서비스와 데이터 볼륨을 식별한 뒤 해당 DB의 관리 콘솔에서 다음 읽기 전용 쿼리로 클러스터 ID와 DB OID를 확인한다. 새 UUID를 `identityToken`으로 정하고 API·Worker 런타임 설정에도 같은 값을 사용한다.

```sql
select current_database(), d.oid::text as database_oid, s.system_identifier::text as system_id
from pg_database d cross join pg_control_system() s where d.datname = current_database();
```

비공개 JSON 입력은 소유자 전용 디렉터리와 파일(0700/0600)에 보관한다. 아래 표의 키는 모두 필수다. DB 소유권과 클러스터 역할 생성·대상 조회·세션 로깅 설정 권한을 갖춘 초기화 계정으로 실행한다. 이 계정과 migrator 자격은 앱 환경변수에 포함하지 않는다. 실행 호스트와 DB에서 바인드 인자·SQL 원문을 외부 APM 또는 감사 확장에 수집하는 설정도 먼저 확인한다.

| 입력 | 값 |
| --- | --- |
| `host`, `port`, `database`, `databaseOid`, `systemId`, `identityToken` | 인증서 SAN과 일치하는 호스트명, 숫자 포트, `outfoot_m02a`, 숫자 OID, 문자열 클러스터 ID, 대상 UUID |
| `ca`, `username`, `password` | 신뢰한 CA의 PEM 본문, 초기화 계정명과 비밀번호 |
| `passwords` | `outfoot_migrator`, `outfoot_api_connection`, `outfoot_auth_connection`, `outfoot_auth_collector_connection`, `outfoot_storage_connection`, `outfoot_worker_connection` 여섯 키. 각 값은 독립 생성한 32바이트 난수의 소문자 16진수 64자 |
| `storage` | `configurationId`, `finalBucket`. 사전에 준비한 비공개 원본 버킷의 이름을 DB에 등록한다. 격리 버킷과 S3 연결은 별도 런타임 설정에 둔다. |
| `admin` | `organizationName`, `displayName`, `loginId`, `password`. 임시 비밀번호는 10~64자이며 첫 로그인에서 변경하도록 표시한다. |

```sh
npm run --silent pg:first-deploy -- plan < /private/path/bootstrap.json
npm run --silent pg:first-deploy -- apply < /private/path/bootstrap.json
```

- `plan`은 읽기 전용으로 대상·SQL 체크섬을 검사한다. 새 대상은 `EMPTY`, 완료된 같은 대상은 `INITIALIZED`로 표시한다.
- `apply`는 같은 잠금과 트랜잭션 안에서 역할, 업무 스키마, 두 원장, 저장소 등록, 최초 관리자와 완료 기록을 함께 커밋한다. 업무 SQL은 `outfoot_owner` 역할로 실행한다. 중간에 프로세스가 종료되면 PostgreSQL이 전체 트랜잭션을 취소한다.
- 커밋 후 여섯 제한 계정으로 각각 다시 로그인해 대상과 권한을 검사한다. 첫 성공은 `CREATED`와 `verifiedLogins: 6`이다. 완료된 입력을 다시 실행하면 원장과 계정 연결을 확인하고 `INITIALIZED`를 반환한다. 이후에 변경한 직원 비밀번호를 초기화하지 않는다.
- 응답 유실 시 같은 입력으로 먼저 `plan`을 실행한다. `EMPTY`면 다시 적용하고 `INITIALIZED`면 `apply`로 제한 계정 확인을 마친다. `BOOTSTRAP_BUSY`면 실행 중인 트랜잭션 종료 후 상태를 확인한다. `BOOTSTRAP_LOGIN_PROBE`는 커밋된 DB에서 계정 검사가 실패했음을 뜻한다. `BOOTSTRAP_TARGET`, `BOOTSTRAP_FOREIGN`, `BOOTSTRAP_NOT_EMPTY`, `BOOTSTRAP_DRIFT`는 대상이나 원장을 확인해야 한다. 기존 DB 또는 원장을 자동으로 고치지 않는다.
- 로컬 검증 명령은 `npm run pg:test-first-deploy`다. 전용 임시 Docker PostgreSQL 17을 생성하고 두 단계에서 CLI를 강제 종료한다. 완전 재시도, 중복 실행, 잘못된 대상, 로그인·원장 실패를 검사한 뒤 이 테스트의 컨테이너만 정리한다.

### 이번 코드 보완과 검증 경계

- API·Worker production parser는 빌드에 포함된 `required-migrations.ts`의 **0001~0014 이름·SHA-256 전체와 순서까지 일치**해야 통과한다. 두 Vite 빌드는 원본 SQL과 목록을 대조하고 불일치 시 빌드 자체를 막는다. runtime은 SQL 파일을 읽거나 적용하지 않는다. 로컬 기존 부분 이력 진단 계약은 유지한다. SQL 원문은 수정하지 않았다.
- Docker context에도 해당 검사기와 업무 마이그레이션 SQL만 명시적으로 포함했다. 독립 코드 검토의 누락 지적 후 build-input 회귀를 실패→통과로 확인했으며, 실제 Docker 이미지 빌드는 하지 않았다. 최종 전체 자동 회귀 3,023건·타입·린트 결과와 기본 웹 dist 덮어쓰기/내용 복구 사고는 [이번 검사·보존 기록](plans/2026-11-10-request-login-audit.md#d40-implementation-20261114)을 따른다.
- 시작 로그는 RUNTIME_INPUT_INVALID / PRODUCTION_CONFIG_INVALID / DATABASE_NOT_READY / AUTH_NOT_READY / STORAGE_NOT_READY / BUSINESS_NOT_READY / INGRESS_CONFIG_INVALID 등의 고정 코드만 사용한다. 원문 오류·cause·설정값을 로그에 넣지 않는다. 새 public mapper는 runtime-private 정책/입력 경계 밖의 단순 allowlist이며 entrypoint가 private parser를 직접 실행하지 않는다.
- 관리자용 임시 비밀번호 안내는 비밀번호를 잊은 시술자·관리자가 관리자에게 초기화를 요청하도록 안내하는 문장으로 바꿨다. 본인 변경/첫 로그인 강제 기능은 추가하지 않는다. 환자 등록·질문지 수집 안내는 전문가 확인 전 상태를 유지한다.
- 기존 UI의 local scalar/direct ingress·loopback TLS 구성을 최신 조립 코드로 검사한다. 실제 DB는 대체한 합성 회귀이며 기존 서비스 접속이나 실제 기동 성공이 아니다.

### runtime 파일 PRESERVED 처리

PRIVATE_RUNTIME_PRESERVED 또는 자원 종료 실패가 보고되면 자동 삭제·재시작 반복을 하지 않는다. 해당 실행의 OS 임시 `outfoot-runtime-*` 생성물만 대상으로 한다. `/tmp`는 OS에 따라 경로가 다르며 전체 이름 패턴을 대상으로 삭제하지 않는다.

1. 실행/배포 ID·PID·시작/종료 코드로 소유 프로세스와 생성 디렉터리를 특정한다. 경로가 로그에 없으면 운영자 승인 범위에서 메타데이터만 조사하고 후보가 하나라도 불명확하면 STOP한다. 원문 JSON·키를 출력하지 않는다.
2. 자원 종료·프로세스 부재를 확인한다. 소유 UID·0700 디렉터리/0600 regular 파일·링크 수·예상 파일명/생성 시점/변경 여부를 확인하고 현재 사용 중이면 정리하지 않는다.
3. 보존 사유(변경·추가 파일·종료 실패)를 조사한다. 변경/정체 불명 파일은 별도 보호 보관하고, 확인된 자기 세대 파일만 운영자의 구체적 정리 승인 범위에서 수동 삭제한다. wildcard/recursive 강제 정리·자동 정리 기능은 추가하지 않는다.
4. 기록에는 대상의 비밀 없는 식별·해시, 확인자·시점·삭제/보존 결과만 남긴다. 누출 의심이면 해당 서버 비밀의 교체 필요성을 운영자에게 보고한다. 테스트의 합성 임시 파일 정리와 기존 private 대상 삭제를 혼동하지 않는다.

실제 TLS/헤더/Buckets·Docker 이미지·DB 업무·원격 비용은 미검증이다. 후속 실제 승인 목록은 [D40 감사 계획](plans/2026-11-10-request-login-audit.md#d40-execution-approval-20261114)을 따른다.

<a id="mvp03-runtime-20261113"></a>

## MVP-03 runtime 연결·로컬 자동 검사 · 2026-11-13

**코드 연결·자동 회귀·빌드 범위의 결과다. 실제 DB/원격 배포 성공이 아니다.** D39에 따라 반복 문서 승인 없이 합의한 MVP-03 구현을 수행했다. 아래 staging 전용 ingress·항상 false인 readiness·한 쌍의 bucket credentials·M1 미연결 설명은 당시 이력이고 현재 계약은 이 절을 따른다. 공급자 지원/가격은 공식 문서 확인과 계정/실물 검증을 구분한다.

### 구현한 연결과 입력

| 입력 | 현재 계약 |
| --- | --- |
| `APP_ENV` | 원격 운영은 `production`. `staging`으로 위장하지 않는다. JSON 입력은 bundle/manifest/실행 환경이 같아야 함 |
| `OUTFOOT_RUNTIME_BUNDLE_JSON` | 서비스별 비밀 설정 JSON. API는 database/auth/storage/서로 다른 전화번호 키, Worker는 제한 DB 설정만 허용 |
| `OUTFOOT_RUNTIME_MANIFEST_JSON` | 별도로 확인한 대상의 비밀 없는 JSON. version/environment/service/deploymentId/source revision 및 DB identity/TLS/마이그레이션 checksum, API origin·storage 위치를 고정. bundle에서 자동으로 만들어 승인 근거로 삼지 않음 |
| `OUTFOOT_RUNTIME_DEPLOYMENT_ID` | 검토된 manifest/bundle의 deploymentId와 일치해야 함. 두 JSON 중 하나 누락·서로 다른 대상/환경·중복 키·과대 입력·기존 scalar 설정과 혼용이면 시작 차단 |
| `OUTFOOT_INGRESS_MODE`, `ALLOWED_ORIGINS` | production API는 명시적 `fixed-https`, Auth와 같은 단일 canonical HTTPS origin. 기존 Host/전달 헤더 중복·위조, CSRF/쿠키/인증 검사는 유지 |
| `AI_MODE`, mock flags | API는 `AI_MODE=disabled`, production API/Worker의 `FOOTPRINT_MOCK_ENABLED`·`AI_MOCK_ENABLED`는 미설정 또는 `false`. 실제 공급자는 NOT_CONFIGURED |

정확한 JSON 구조는 [입력 schema](../packages/server-adapters/src/runtime-private/input.ts), scalar loader는 기존 API/Worker 조립 함수를 따른다. `runtime.ts`는 검증 후 OS 임시 위치에 자기 디렉터리0700·파일0600을 배타 생성하고 기존 loader에 파일 경로를 전달한다. 전화번호 키는 조립용 reader로만 전달한다. 기존 파일 설정 방식은 유지하며 JSON 입력과 동시에 사용하지 않는다. 기존 `.local`·state·인증서·대상 파일은 열거나 덮어쓰지 않는다. API bundle의 secret을 Worker에 넣으면 거부한다.

서비스 자원을 닫은 뒤 자신이 생성한 파일의 inode/소유자/mode/link/size/time과 디렉터리를 대조해 자기 세대만 정리한다. 파일 변경·추가 파일·정체 불명 또는 서비스 종료 실패 때 보존한다. 광범위 cleanup/writer, 기존 private 상태 복구, 인증서 생성/갱신은 추가하지 않았다. manifest의 출처/승인은 실제 운영자가 입증해야 하며 schema 통과를 실행 승인으로 취급하지 않는다.

### 준비→검사→결과의 범위

1. 승인된 새 대상에서 PostgreSQL17·verify-full TLS·대상 token/systemId/database/역할을 확인하고, 독립 manifest와 runtime bundle을 준비한다. API/Worker를 실행하기 전 DB bootstrap/마이그레이션을 마쳐야 한다.
2. 새 빈 DB의 실제 실행은 [최초 초기화 절차](#remote-db-bootstrap)에 따른다. 원격 대상의 권한과 적용 범위를 확인한 뒤 앱 기동 전에 수행한다.
3. 앱 계정은 API/Auth collector/Storage verifier/Worker 제한 계정으로 나눈다. storage registry의 final 위치와 quarantine/final credentials를 고정한다. 가짜 자료 DB와 이후 빈 실자료 DB에 같은 검증된 schema/권한을 적용하되 키·Auth secret·대상 identity는 재사용하지 않는다.
4. API 조립은 DB identity/설정된 migration checksum·권한 probe, Auth, Storage, 서로 다른 전화번호 키와 핵심 업무 서비스의 연결을 확인한다. production에서 빠지거나 실패하면 HTTP 포트를 열기 전에 종료한다. Worker는 자기 DB probe 후에만 polling을 시작한다.
5. `/api/v1/live`는 프로세스 생존만 표시한다. `/api/v1/ready`는 현재 DB/Auth/Storage probe와 업무 서비스 조립을 함께 만족해야200, 아니면503이다. 시작 로그도 시작 시 probe 결과를 사용한다. **readiness는 업로드/조건부 쓰기·Worker 실동작·업무 전체 왕복·운영 승인을 보장하지 않는다.** 실제 PG 감사/업무 결과와 정리·보존 증거는 MVP-04에서 따로 저장한다.

기존 A 전용 준비 도구는 Worker 계정 활성화와 API/Worker 서버 시작을 하지 않는다. 이번 연결은 이를 실행하거나 완료한 것이 아니며, MVP-04에서 새 대상의 준비→실제 검사→결과 저장이 이어지도록 필요한 기동 범위만 보완해야 한다. 로컬 대상은 기존 local scalar 파일 경로를 사용할 수 있으므로 DNS-only 원격 bundle 계약을 loopback 허용으로 완화하지 않는다.

### 이미지와 파일 연결

- 기존 `deploy/docker/Dockerfile`의 api/worker stage와 UID1000·PORT/bind·종료 처리는 유지했다. Railway가 마지막 stage를 빌드하므로 비밀이 아닌 `OUTFOOT_IMAGE_TARGET=api`(기본) 또는 `worker` build ARG로 마지막 stage를 고른다. 각 서비스를 별도로 설정하며 기존 로컬 `--target api/worker`는 그대로다. 실제 Docker 빌드는 미실행이다. [Railway Dockerfile/ARG 공식 문서](https://docs.railway.com/builds/dockerfiles).
- API는 웹+Node 같은 출처, Worker는 공개 도메인 없이 별도 서비스다. 실제 Railway의 `PORT`를 사용하고 종료 유예는 기존 API/Worker drain 시간보다 길게 설정·검증한다. healthcheck `/live`만으로 업무 통과를 판정하지 않는다. [설정 변수 공식 문서](https://docs.railway.com/variables/reference).
- 합성 표시의 `OUTFOOT_SYNTHETIC_ENVIRONMENT`는 공개 build-time 값이다. 가짜 자료 점검은 true, 실자료용은 false로 새 빌드·검사한다. 비밀 JSON·DB/전화번호 키를 Docker ARG나 웹 VITE 변수로 넣지 않는다.
- `storage.credentials`는 final에, 선택적인 `storage.quarantineCredentials`는 quarantine의 읽기·조건부 쓰기·서명에 사용한다. 생략 시 기존 로컬 공유 credential 계약을 유지한다. 버킷을 합치거나 권한을 넓히지 않는다. 실제 bucket별 권한은 미검증이다. Railway 공식 문서는 bucket credentials·virtual-hosted URL과 이전 path-style 구분을 설명한다. [Buckets](https://docs.railway.com/storage-buckets).
- CSP는 기존 final 서명 origin 하나만 허용한다. 앱의 업로드는 기존 Node 경유 방식이며 브라우저의 final 파일 읽기 CORS는 실제 canonical origin으로 확인한다. 조건부 PUT 미지원 시 unconditional 쓰기로 대체하지 않는다. [공식 CORS 안내](https://docs.railway.com/storage-buckets/uploading-serving).
- 공식 bucket 저장료는 확인일 기준 $0.015/GB-month, bucket egress/API는 무료이나 서비스 업로드 egress는 별도다. 실제 API/Worker/PG/임시 복원·독립 백업 비용 및 싱가포르 제공 여부는 계정/실물 미확인이고 월$50 충족을 단정하지 않는다. [공식 요금](https://docs.railway.com/storage-buckets/billing).

### 직접 실행한 검사와 남은 조건

새 동작의 실패 회귀를 확인한 뒤 보완했다. runtime 입력/기존 loader→실제 조립→readiness는 외부 DB/Auth/Storage 효과만 합성 대체하고 실제 파일·parser·HTTP 경계를 검사했다. 별도 Node 빌드 산출물의 실제 HTTP/종료·누락 설정 시작 차단과 S3 합성 wire의 버킷별 키·조건부 쓰기·서명도 검사했다. 통합 코드 검토에서 P1/P2 없음, 비차단 두 의견(시작 readiness 로그, 시작 실패/종료 실패 시 파일 정리·보존 검사)을 함께 보완했다. 독립 검토자는 실행 검사를 하지 않았으며 아래는 Codex가 직접 실행한 결과다.

- 전체 `env -u NODE_OPTIONS OUTFOOT_API_BUILD_DIR=/private/tmp/outfoot-mvp03-build-2mfxDd/api npm test`: **3,004건 통과**. API270·Web1398·Worker9·core393·contracts147·definitions34·adapters362·Auth3 + Node 그룹5/156/58/15/154. 이전 부분 회귀 수치와 중복 합산하지 않음.
- 최종 타입 검사와 `npm run lint -- --max-warnings=0`: 종료0. API/Worker/Node 웹 빌드와 웹 번들 비밀값 검사(4파일): 종료0. 최종 Dockerfile 선택 변경 뒤 기존 build-input 정적3건도 종료0.
- 결과·산출물: `/private/tmp/outfoot-mvp03-build-2mfxDd/{tests-reviewed.log,typecheck.log,lint.log,worker-build.log,web-build.log,api,worker,web-node}`. API의 `OUTFOOT_API_BUILD_DIR`는 기존 dist 덮어쓰기를 피하는 build/test 전용 입력이다. 임시 루트의 node_modules 연결·type:module 패키지 선언을 준비한 뒤 검사했다. 첫 시도의 임시 의존성 누락과 샌드박스의 loopback/합성 홈폴더 차단은 정식 권한 절차·임시 경로 보완 후 재검증했다. 경로 외부 outDir 안내와 기존 웹500kB 초과 경고는 남는다.
- 제품 검증용 현재 `.local`·기존 인증서·62550·DB·Docker·launchd·원격은 접근/실행하지 않았다. 테스트 자체의 합성 임시 HTTP/TLS 서버·파일만 사용했다. SQL·검수 도구·r1~r4·패키지/lockfile·기존 자료는 보존했고 커밋/푸시는 하지 않았다.
- 작업 전 HEAD `20467a716032009b1f226e59522e080607adb80c`와 기존849파일 해시를 저장해 작업 후 대조했다. 수정20파일 외 기존829파일은 동일하고, 신규4파일(runtime 연결/검사와 API·Worker 회귀)·삭제0이다. SQL·검수 도구·r1~r4의 해시도 동일하다. `.local`은 열지 않았으므로 이 해시 집계의 증거 범위에 넣지 않는다. `git diff --check`와 수정 문서의 줄 끝 공백·로컬 파일 링크 검사도 통과했다.
- 미완료: 실제 대상·TLS·DB/권한·Docker 이미지·Railway 헤더/쿠키·파일 CORS/조건부 쓰기·복원·전문가 검토. 환자 등록/질문지 수집 안내는 전문가 확인 전 현행 문구를 보존했고, 비밀번호 안내만 D37 확정 정책으로 교체했다. Task23/MVP-02/MVP-03는 IN_PROGRESS, MVP-04 미실행·M07 원격 미착수·M08 운영 미개시다.

<a id="d37-preflight-20261113"></a>

## D37 운영 project 점검과 최소 배포 조건 · 2026-11-13

[D37](02_DECISIONS.md#d37-mvp01-20261113)으로 **별도 Railway 합성 검수 환경을 생략**한다. 운영 project에서 실자료 입력 전 가짜 자료로 로그인·환자/질문지·방문·사진·백업 복원을 점검하고, 임시 DB 복원을 확인한 뒤 **DB와 파일 저장소를 새로 준비해** 신규 실자료를 시작한다. 이 절이 아래 D35/D36의 “합성 검증 환경 먼저” 순서를 대체하며 이전 기록은 이력으로 보존한다. M07/T18A는 이 운영 project의 실자료 전 점검, M08/T18B는 빈 대상 전환·실자료 운영 인수로 구분한다.

### 선택한 대상과 확인이 남은 값

| 항목 | 사용자 결정 | 배포 준비에서 확인할 것 |
| --- | --- | --- |
| 계정/대상 | Railway 개인 계정, 별도 검수 환경 없음 | 실제 account/workspace/project 식별과 접근·자원별 실행 범위 |
| 리전 | 싱가포르 | 실제 리전 목록·DB/API/Worker 및 싱가포르 Buckets 제공 여부. 한국 리전 부재를 단정하지 않음 |
| 주소 | Railway 기본 `*.up.railway.app` | 실제 hostname과 production 고정 origin·TLS·쿠키/CSRF |
| 비용 | 월 $50 이하 | 실제 가격·API/Worker/PG/Buckets/임시 DB·보존 자원을 포함한 견적, 한도/알림 수단. 예산 내 충족 미확인 |
| 파일 | Railway Buckets + Railway 밖 독립 백업 | bucket별 권한/조건부 쓰기·CSP/CORS·보호/리전, 독립 백업 대상·방식·비용 |
| 운영 | 사용자 전담 운영·장애/비용 알림·백업 확인 | 실제 확인 수단·장애 연락·복구 실행 절차 |
| 복구/보존 | RPO 24시간·RTO 1일, 마지막 방문 후 3년·백업 30일 | 임시 복원 결과·복구 시간, 수동 삭제 절차와 전문가 검토 |
| 키 사본 | 비밀번호 관리자 + 오프라인 사본, 데이터 백업과 분리 | 실제 보관/접근·복구 절차. 값은 문서·로그·Git에 기록하지 않음 |
| 기관 | 1곳, 시술자 3~5명, 첫 관리자는 사용자 본인 | Chrome/Edge PC·노트북, iPad/iPhone Safari 핵심 업무·계정 전달/초기화 절차 |

위 값은 운영 선택이며 공급자 지원·가격·법적 적합성 확인 결과가 아니다. 이번에 공식 리전/가격 재조회나 실제 계정·원격 자원 접근을 하지 않았다. 실제 환자 수집 전 전문가 검토 항목은 [D37](02_DECISIONS.md#d37-mvp01-20261113)을 따른다. 공급자 조건이 맞지 않으면 리전·저장소·예산을 임의 변경하지 않고 대안을 검토한다.

### 최소 연결과 실행 경계

- **코드 범위:** 배포 연결(설정 주입·production 접속·준비 상태·마이그레이션·Buckets)과 안내 문구 교체만 남긴다. Runtime private M3 전체는 후속이며 기존 loader·0600/소유자 검사·TLS를 재사용하고 필수 설정 실패 시 시작을 차단한다.
- **production 경로:** `apps/api/src/ingress.ts`의 `fixed-https`가 staging 전용이므로 운영 모드 진입을 별도로 설계·검증한다. 별도 staging 생략을 origin/헤더/세션/CSRF 보호 해제나 staging 위장 운영으로 처리하지 않는다.
- **API/Worker:** 모두 배포한다. Worker의 실제 AI·발도장 공급자는 `NOT_CONFIGURED`, mock 비활성이다. 일반 케어 확정 제한을 유지하며 정상 종료점은 상담/방문 기록 저장·조회다.
- **후속 확정:** 관리자 IP 허용목록 신규 활성화·IP 거부 전용 로그(P3-2), M3 전체, 범용 B/C 도구·N-6·D-4. 기본 관리자 인증·역할/기관/파일 권한과 실제 PostgreSQL 감사 검증은 필수다.
- **가짜 자료 점검:** 운영 project에 가짜 자료용 DB/저장소를 먼저 연결해 실제 HTTPS/DB/파일 경로를 검증한다. 복원용 임시 DB와 파일 위치는 한시 점검 자원으로 실행안에 식별하며 별도 상시 검수 환경을 만들지 않는다. 운영과 같은 복원 경로로 가짜 데이터는 Railway 밖 독립 백업에서, 가짜 자료 단계 키는 데이터와 분리된 비밀번호 관리자/오프라인 보관처에서 가져온다. 이 합성 시험으로 출시 전 복구 근거를 남긴다.
- **실자료 전환:** 가짜 자료 쓰기를 중지하고 새 빈 DB/파일 저장소에 검증된 schema·역할·대상 식별·연결을 준비한다. 실자료 대상의 전화번호 암호화·조회 키와 Auth 비밀은 새로 생성하고 가짜 자료 단계 값을 재사용하지 않는다. 새 키 사본은 데이터 백업과 분리해 보관하며 가짜 자료 백업·복원 대상에 넣지 않는다. 가짜 자료/감사/계정/세션을 복제하지 않고 실제 직원 계정을 기존 방식으로 발급한다. API와 Worker의 새 대상·이전 세션/링크 거부·가짜 업무 자료 부재를 확인한다.
- **보존/폐기:** 가짜 자료 자원과 백업의 보존·정지·폐기, 실패 시 중단/복귀를 구체적인 실행안에 적는다. 새 운영 자원 준비 결정을 기존 62550·A/B/C·M06 자료 삭제에 적용하지 않는다. 이번에 자원 생성·재생성·삭제를 실행하지 않는다.
- **운영 진입:** 전문가 검토, 수동 삭제·독립 백업/키·계정 전달 절차, 기관 핵심 기기 검수와 사용자 인수를 실자료 시작 전에 충족한다. 기관 연습을 DB 재생성 전 가짜 자료 단계에서 하는 안과 환자 휴대폰 iPhone/Android 각 1회 검수는 미결정 제안이다.

**현재:** MVP-01 결정 문서 반영만 완료, Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시다. A RESOURCE_BEFORE STOP·r1~r4·재실행 금지와 MVP-02 별도 지시 조건을 유지한다. 로컬 인증서 2026-11-16 08:47:58 KST 만료 기록은 보존하며 연장·갱신 기능은 만들지 않는다. 만료 후 실제 로컬 DB 검증은 별도 승인 후 기존 `recreate`의 새 대상에서 7일 안에 수행하고 기존 대상·A/B/C·`.local`을 보존한다. 기존 A 유지/대체는 MVP-02 결과를 따르며, 이번에 인증서 재확인·진단·`recreate`는 실행하지 않았다. 상세 실행 순서·시간은 [개정 계획](plans/2026-11-05-remaining-work-plan.md#d37-execution-20261113)을 따른다. 아래 회차의 IP/M3 선행·별도 합성 환경 안내는 당시 이력이다.

## 로컬 테스트 다음 배포 대상으로 변경 · 2026-11-12

[사용자 결정 D35](02_DECISIONS.md#d35-local-railway-20261112)에 따라 ngrok 외부 연결을 취소하고 **로컬 검증 후 Railway M07/T18A로 바로 진행**한다. [최신 실행 순서](plans/2026-11-05-remaining-work-plan.md#local-to-railway-20261112)가 아래 회차별 다음 작업 안내보다 우선한다. 이 문서의 O08 대상·리전·예산·담당 및 실행 범위 확인, 합성 자료·최소 권한·TLS·파일 저장·복원 검증 조건은 유지한다.

ngrok 전용 sidecar·헤더 정책은 구현하지 않는다. 기존 관리자 IP 정책과 감사 보정은 유지하고 실제 Railway의 ingress 신뢰 경로·인증 origin·private 설정 주입·스토리지 연결에 맞춰 남은 작업을 확정한다. 플랫폼 지원·비용·설정은 배포 준비 시 공식 자료와 승인된 대상에서 다시 확인하며, 기존 로컬 합성 결과로 원격 성공을 주장하지 않는다. 현재 **원격 미착수**이며 이번 문서 변경으로 자원 생성·배포를 실행하지 않았다.

## Runtime private M2 재검토·M3 설계 · 2026-11-10

M2 독립 정적 검토는 명시된 신뢰 전제에서 결함 없음으로 전달됐다. 추가7건 포함 파일 테스트44건, M1/M2 합계253건, 최종 전체2,726건·타입·린트 통과. 이번 제품 변경은 없으며 files.test.ts만 보강했다. openat/ACL·동일 UID·mount, I/O 시간 제한, provenance와 다중 파일 snapshot은 보장하지 않는다.

다음은 단일 bundle과 별도 신뢰 manifest를 메모리로 검증하는 M3A 준비안이다. 실제 writer·삭제·서버/probe·credential·원격 활성화 없이 범위를 나눈 설계이며 아직 구현하지 않았다. M07/Task23 전체와 UI 미검증 항목은 그대로 남긴다. [M3 설계](plans/2026-11-10-runtime-private-m3-design.md).


## Runtime private M2 파일 경계 · 2026-11-10

M1 독립 정적 검토는 P1/P2/P3 없음으로 전달됐다. 후속 M2에서 기존 합성 scope의 **읽기 전용 anchor/FD 검사와 유한 읽기**, generation·대상·소유 기록에 따른 **cleanup 일치/보존 판정**을 구현했다. 파일 생성 writer·삭제 실행·entrypoint 연결은 없다.

새 **66건**, M1 포함 **246건**, 최종 전체 **2,719건**과 타입·린트·API/Worker·양쪽 웹 빌드·번들 비밀 검사 통과. 실제 symlink/hardlink/FIFO와 성장·교체·종료 경합을 합성 파일로 검사했다. POSIX mode/inode 검사로 확장 ACL·provider filesystem 또는 같은 UID/root 공격까지 방어한다고 주장하지 않는다. 실제 credential·DB/원격·활성화·배포 없음. [M2 범위와 제한](plans/2026-11-10-runtime-private-m2.md). M07/Task23 전체 완료가 아니며 M3 writer/조립/TLS는 후속이다.


## Runtime private M1 로컬 구현 · 2026-11-10

승인된 M1 순수 입력·정책 검사만 구현했다. raw JSON의 byte/depth·UTF-8·중복 key, API/Worker 분리, DNS-only와 별도 target manifest 일치, direct/fixed-https 공통 준비실패 차단을 검사한다. **기존 entrypoint/barrel에는 연결하지 않았으며 파일 writer·실제 DB 준비·원격 TLS·자격정보 생성·환경 활성화는 없다.** manifest의 출처/승인과 실제 probe는 후속 실행기가 별도로 입증해야 한다. 결과는 실제 READY/승인이 아니다.

새 합성 **180건**, 최종 전체 **2,653건**, 타입·린트·API/Worker·양쪽 웹 빌드와 웹 번들 비밀 검사 통과. 웹의 500kB chunk 경고는 남았다. 전체 npm test는 Git 제외 API dist와 기존 합성/loopback 검증을 실행하며 새 M1 원격 TLS 입증과 구분한다. 다음 범위는 독립 검토 후 M2 파일 경계이며 M07/Task23 및 실제 검수 잔여는 완료하지 않았다. [M1 범위·결과](plans/2026-11-10-runtime-private-m1.md).


## Runtime private 설정·DB 준비 조사 · 2026-11-09

Edge 제한 재검토는 P3 두 건·index 연결 누락 해소 및 새 중요 결함 없음으로 전달됐다. 다음 private 설정/DB 준비는 현행29조건·기존 관련46건을 합성 검증하고 [설계·위협·범위](plans/2026-11-09-runtime-private-design.md)에 정리했다. 기본 파일 모드 유지와 opt-in staging private bundle, 읽기 전용 DB 계획/승인된 일회 실행의 분리를 권고한다. 부모 경로/link 검사, 고정 DB 이름과 provider build/runtime·pre-deploy 제약을 명시했다. **새 제품 구현·credential 생성·실제 DB/원격·보안 설정 변경 없음**. 모드 활성화·M07/Task23 전체 완료는 여전히 차단한다.


독립 설계 리뷰의 P2 두 건을 반영했다. 새 private 모드는 **DNS-only와 실제 SAN/CA 시험**, ingress와 별도의 **DB·Auth·Storage 시작 차단**을 요구한다. 실행별 anchor/FD·raw JSON·독립 target manifest·실효 권한·합성 결과 분리도 구체화했다. 다음 최소안은 I/O·writer·활성화 없는 순수 입력/정책 검사(M1)이며 아직 제품 구현은 없다. 75건은 앞선 조사 결과로, 이번 문서 보완에서 재실행하지 않았다.

## Edge origin 로컬 구현 · 2026-11-09

보완 설계에 따라 공통 Node ingress와 raw-target/헤더 검증, 정확한 GET `/api/v1/live` 예외, 인증 설정 누락 시 시작 실패를 구현했다. `OUTFOOT_INGRESS_MODE` 미설정/direct는 기본 비활성이다. Node legacy alias 거부와 query를 포함한 health 예외 축소는 명시적 보강이며 Supabase core legacy 경로는 유지한다.

새 합성 회귀 **106건**(최초97 + 후속9), 최종 전체 **2,473건**과 타입·린트·API 빌드를 통과했다. Worker·양쪽 웹 빌드/번들은 관련 소스가 같은 직전 회차의 통과 결과이며 후속 P3 검사에서 다시 실행하지 않았다. 실제 환경 변수·네트워크·자격정보·실행 중 API/Docker는 바꾸지 않았다. 내부 caller의 canonical 헤더 위조와 실제 edge-to-app TLS 미입증은 해소하지 못하므로 **독립 코드 검토 및 별도 환경 입증·승인 전 모드 활성화/배포 금지**다. [구현·검증·검토 범위](plans/2026-11-09-edge-origin-implementation.md).

첫 독립 검토는 P1/P2 없음·이전 세 경계 반영으로 보고됐다. 후속 P3인 direct 빈 `#`/`?#` 예외와 TRACE 500을 직접 재현해 보완했고, 실제 source index→listener 양성 연결을 합성 외부 의존성으로 확인했다.

M07/Task23 전체 완료가 아니다. 실제 Auth/DB/파일 전송을 결합한 새 모드 검수, VoiceOver·남은 Safari·실기기·실제 업로드·높이4,438px/목표약3,500px 미달은 유지한다. 아래 수치와 설계 보류 문장은 각 이전 회차 기록이다.

## 최신 검토와 다음 로컬 조사 · 2026-11-09

Edge 설계의 독립 보안 검토 P2 세 항목(전체 Node listener/alias, 새 raw-target 계약, 정확한 liveness 예외)을 [설계와 로컬 시험 계획](plans/2026-11-09-edge-origin-design.md)에 반영했다. API-only alias health200 대 canonical403·정적 wrapper alias404 및 기존 path helper의 허용 범위를 추가13조건으로 확인했다. 운영 인증 우회로 단정하지 않으며 **제품 구현과 실제 활성화는 보류**한다. 내부 위조 가능성과 실제 내부 구간 보호 미입증도 유지한다.

전달받은 Claude의 S3/CSP 한정 검토는 P1/P2 없음·합성43건 통과다. literal `*` endpoint 명시 거부 부재는 비차단 잔여이며, 공개 CSP에 보이는 bucket/domain에는 민감정보를 넣지 않는다. cleanup cause 부재는 검토자의 코드 확인 범위다. [상세 결과](plans/2026-11-09-s3-csp-plan.md#후속-독립-검토-결과--2026-11-09).

다음 Edge/origin 작업에서는 제품을 바꾸지 않고 현행 보호를16조건으로 재현하고 기존 auth/server29건을 통과했다. HTTP URL 재구성과 전달 헤더 거부가 각각403 원인이다. 고정 HTTPS origin 정규화는 제안일 뿐이며, 헤더 일치는 edge 신원 증명이 아니므로 환경 전체의 신뢰 범위와 edge 전용 요구를 구분했다. [신뢰 모델·위협·합성 시험 계획](plans/2026-11-09-edge-origin-design.md). 실제 원격/접근 권한 변경 없음.

## 후속 S3/CSP 보완 · 2026-11-09

사전 점검 1.2의 **서명 출처/CSP 불일치만 로컬 코드에서 보완했다.** 기존 signer의 final bucket 합성 URL을 전송 없이 한 번 만들고 정확한 origin만 CSP에 전달한다. registry 생성과 호출부를 async로 연결했으며 이번 변경은 host 조립·서명 변경·와일드카드·추가 출처를 도입하지 않았다. 기존 endpoint 입력에서 literal `*`를 명시적으로 거부하지 않는 제한은 별도로 남는다. 실패하면 생성한 S3 client를 닫고 고정 오류만 반환한다. path-style은 기존 endpoint origin, SDK IP fallback도 기존 결과를 유지한다.

새 회귀 **14건**: virtual-hosted 두 조건의 수정 전 실패, path-style/공개 endpoint/HTTPS IP fallback/로컬 HTTP, 잘못된 endpoint 거부와 실패 시 정리를 확인했다. cleanup을 제거한 임시 mutation도 실패한 뒤 코드를 복원했다. 최종 전체 **2,367건**, 타입·린트·API/Worker·기존/Node 웹 빌드·번들 검사·공백 검사 모두 통과했다. 기존 웹 500kB 청크 경고는 유지한다. `npm test`가 Git 제외 API 산출물을 재생성했으며 실행 중 API/Docker는 재시작하지 않았다.

제품 변경은 `packages/server-adapters/src/storage/registry.ts`와 `apps/api/src/composition.ts`뿐이다. 테스트는 `apps/api/src/storage-csp.test.ts`, 상세 범위/검토 요청은 [구현 계획](plans/2026-11-09-s3-csp-plan.md)을 따른다. 이전 33파일과 HEAD를 보존했고 결과 문서만 갱신했다. 총 37파일 미커밋·HEAD `20467a7`, 새 커밋·푸시·원격·자격증명 생성 없음. 검증 중 임시 caffeinate는 20:36:14~20:37:21 KST에만 적용 후 종료 확인했다.

**완료 범위는 합성 signer/실제 registry/정적 응답 헤더의 연결 검증이다.** 실제 브라우저 다운로드·Railway presigned/CORS 성공, 두 bucket credentials 호환성은 미검증이다. edge 인증·private 설정 주입·원격 구성/승인과 Task23의 VoiceOver·실기기·실제 업로드·높이 미달도 그대로 남긴다. M07/Task23 전체 완료가 아니다.

아래는 보완 전 사전 점검 기록이다. 1.2의 CSP 결함과 3절 첫 구현 항목은 위 범위에서 보완했으며, 나머지 조건과 승인 경계는 유지한다.

2026-11-09. 기준 HEAD `20467a7`과 기존 미커밋 32파일을 보존한 **로컬 사전 점검**이다. 제품 코드·보안 정책·원격 자원은 변경하지 않았다. M07 원격 생성·배포·복원은 여전히 미실행이며 이 문서는 실행 승인이 아니다.

사용자는 스크린리더 미완료를 인지하고 다음 작업 진행을 요청했다. 이에 기존 [잔여 계획](plans/2026-11-05-remaining-work-plan.md)의 M07 준비를 진행한다. **Task23 전체 완료로 변경하지 않는다.** VoiceOver 실제 발화, 남은 Safari 상태, 실기기와 실제 업로드는 미완료이며, 방문 높이 4,438px는 약 3,500px 목표보다 938px 길다. 높이는 후속 제품 판단, 기기·업로드는 별도 실행 조건으로 남긴다. 최신 UI 근거는 [검수 기록](37_UI_REVIEW_LOCAL.md)을 따른다.

## 요약 판정

- **사전 점검 완료:** 현재 코드와 공식 문서 대조, 관련 자동 테스트 59건, 로컬 합성 origin 진단 5조건과 S3 서명/CSP 진단 1조건.
- **현재 구성을 그대로 원격 배포할 수 없음:** edge 전달 헤더/HTTPS origin, S3 가상 호스트 서명 출처, private 설정 파일 주입 등 연결 보완이 필요하다.
- **원격 결과 아님:** Railway 계정·실제 자원·비용·지원 조건을 확인하거나 원격 요청을 실행하지 않았다. 합성 진단을 실제 Railway 장애로 표현하지 않는다.
- **권한 경계:** O08 소유·대상·리전·예산·담당과 배포 승인 전 자원 생성, 비밀 전송, 기존 서비스 변경은 하지 않는다. O16 운영 요구 충족은 별도 판정이다.

## 1. 코드로 확인한 배포 연결 조건

### 1.1 Edge 전달 헤더와 고정 HTTPS origin

`apps/api/src/auth.ts`는 고정 origin 불일치 또는 `Forwarded`, `X-Forwarded-Host/Proto/For`가 하나라도 있으면 API 요청을 거부한다. `apps/api/src/server.ts`는 Node HTTP listener이며 현재 trusted proxy 정규화 경로가 없다. 원격 인증 설정은 HTTPS origin을 요구한다.

Railway는 edge에서 `X-Forwarded-Proto`와 `X-Forwarded-Host`를 제공한다. 따라서 현재 로컬용 거부 경계와 원격 연결 방식의 조정이 필요하다. [공식 edge 헤더](https://docs.railway.com/networking/public-networking/specs-and-limits).

외부 통신·실제 인증 없이 더미 downstream과 실제 로컬 HTTP adapter로 관찰했다.

| 합성 조건 | 관찰 HTTP 상태 |
| --- | --- |
| 같은 HTTPS origin, 전달 헤더 없음 | 200 |
| 같은 HTTPS origin, Railway 형태 전달 헤더 있음 | 403 |
| public host는 같지만 upstream Request가 HTTP | 403 |
| GET `/api/v1/live`, 전달 헤더 있음 | 200 |
| 자체 임시 loopback HTTP 서버에 합성 public Host·전달 헤더 | 403 |

**후속 설계:** 고정 canonical HTTPS origin, 실제 신뢰할 ingress 조건, direct/private 접근과 위조·중복 전달 헤더 거부를 먼저 명세한다. 전달 헤더를 무조건 신뢰하거나 origin 검사를 제거하지 않는다. 로그인·세션·CSRF·쿠키·로그 비밀 제외 회귀 후 원격 edge에서 별도 검증한다. 지금은 인증 경계를 바꾸지 않았다.

### 1.2 S3 가상 호스트 URL과 CSP

`packages/server-adapters/src/storage/registry.ts`는 endpoint 자체의 origin 하나를 `connectOrigin`으로 반환한다. `apps/api/src/composition.ts`와 `static.ts`는 이를 정확한 CSP `connect-src`로 사용한다. 웹 `services/media.ts`는 서명 URL을 fetch해 blob으로 읽는다.

반면 `forcePathStyle:false` 서명은 bucket 이름을 host 앞에 붙인다. 외부 통신 없는 실제 signer와 static handler 조합에서 다음 차이를 확인했다.

- 허용 출처: `https://storage.example.invalid`
- 생성된 서명 출처: `https://synthetic-final.storage.example.invalid`
- 결과: 서명 출처가 CSP 허용 목록에 없다. 서명 URL·가짜 비밀값 원문은 기록하지 않았다.

이는 **설정·응답 헤더의 불일치 재현**이며 실제 브라우저 CSP 차단이나 Railway 다운로드 시험은 아니다. Railway의 현행 기본 URL 방식은 virtual-hosted이며 과거 bucket은 path-style일 수 있어 실제 대상의 표시를 확인해야 한다. [공식 URL 방식](https://docs.railway.com/storage-buckets).

**후속 보완:** 실제 final bucket의 서명 출처만 정확히 허용한다. 와일드카드·모든 S3 출처 허용은 금지한다. path-style/virtual-hosted, 별도 public endpoint, 유효하지 않은 endpoint, 서명 불변성 회귀를 추가한다. 기존 단위 검사는 path-style만 다룬다.

또한 현 어댑터는 서로 다른 quarantine/final bucket에 **한 쌍의 credentials**를 쓴다. Railway는 bucket instance의 격리된 credentials를 제공하므로 두 bucket 접근 모델의 호환성을 확인해야 한다. 한 키가 두 bucket을 읽고 쓸 수 없는지까지 실제로 검증한 것은 아니다. bucket을 합치거나 키 권한을 넓히지 말고 대상 지원 확인 후 최소 권한 모델을 선택한다.

### 1.3 준비 상태와 배포 health

`apps/api/src/composition.ts`는 DB/Auth/Storage probe가 성공해도 `businessReady:false`를 반환하고 `/api/v1/ready`는 503이다. [로컬 Docker 명세](34_DOCKER_LOCAL.md)에 기록된 의도적 경계다. `/api/v1/live`는 프로세스 응답 확인으로만 200이며 업무 준비를 보장하지 않는다.

Railway healthcheck는 배포 시 readiness gate이고 지속 감시는 아니며 별도 host로 요청한다. [공식 healthcheck](https://docs.railway.com/deployments/healthchecks). 후속 구성은 배포 연결 점검과 업무·실제 분석 준비를 구분해야 한다. `/ready`를 무조건 200으로 바꾸거나 `/live` 성공만으로 M07 완료를 판정하지 않는다. 최초 배포·인증 전 health 및 필요한 의존성 smoke 검사의 책임을 명세한다.

### 1.4 private 설정 파일·DB 대상 계약

API의 `OUTFOOT_DATABASE_CONFIG`, `OUTFOOT_AUTH_CONFIG`, `OUTFOOT_STORAGE_CONFIG`와 Worker의 `OUTFOOT_WORKER_DATABASE_CONFIG`는 JSON **파일 경로**다. loader는 symlink를 거부하고 현재 UID 소유, group/other 권한 없음, 일반 파일, 최대 65,536 bytes를 검사한다. 기존 Docker는 UID 1000으로 실행한다. Railway 환경변수에 JSON만 넣어서는 이 파일이 만들어지지 않는다.

- 후속 runtime-only 주입 경로는 private 디렉터리와 파일의 소유·권한 검사를 유지하고 값/예외 원문을 로그에 남기지 않아야 한다. 이미지·build argument·Git에 비밀값을 넣지 않는다.
- 전화번호 암호화/조회 키는 별도 환경변수이며 서로 다른 32-byte 키라는 기존 계약을 유지한다. 이 점검에서 키를 생성·읽기·전송하지 않았다.
- PostgreSQL major 17, target token·system ID·database, 버전별 migration checksum, API/Auth/Storage/Worker 제한 역할과 membership을 대조한다. 일반 서비스 기본 DB URL을 운영 권한으로 그대로 쓰지 않는다.
- staging/production은 `verify-full`이다. 실제 DB hostname·CA/SAN·역할 생성 지원·백업과 복원 방법을 확인해야 한다. private network를 이유로 TLS 검증을 끄지 않는다.
- 기존 로컬 마이그레이션/bootstrap 도구를 원격에 강제로 적용하지 않는다. 새 대상 확인·실패 보존·부분 실행 감지 경계를 갖춘 별도 준비가 필요하다.

근거: `apps/api/src/composition.ts`, `apps/worker/src/composition.ts`, `packages/server-adapters/src/auth/config.ts`, `postgres/pool.ts`, `postgres/worker.ts`.

### 1.5 API/Worker 이미지와 종료

`deploy/docker/Dockerfile`은 `build → api → worker`이며 마지막 target은 Worker다. root Dockerfile은 없다. API와 Worker를 구분하는 지원된 build/image 선택을 먼저 확정한다. 같은 파일을 target 선택 없이 두 서비스에 지정하지 않는다. Railway Dockerfile 경로와 현재 SDK 지원을 확인하며 존재를 확인하지 않은 target 설정 키를 만들지 않는다. [공식 Dockerfile 지원](https://docs.railway.com/builds/dockerfiles).

- 기존 non-root·잠금파일·고정 이미지·PORT·bind 계약을 보존한다.
- 합성 환경 띠는 build-time boolean이고 기본 false다. 검수 이미지 두 target에 true를 명시하며 runtime 변수만으로 띠가 바뀐다고 가정하지 않는다.
- API의 HTTP 연결 종료 5초, Worker drain 10초 뒤 자원 close와 플랫폼 종료 유예를 대조한다. Railway 기본 draining 값 0에 의존하지 말고 실제 종료/겹침/lease 시험으로 유예를 정한다. [공식 기본 변수](https://docs.railway.com/variables/reference).
- Docker build·실제 종료·원격 overlap은 이번에 실행하지 않았다.

## 2. 최신 공식 문서 확인으로 갱신할 사항

확인일은 2026-11-09이며 플랫폼 지원은 구현 직전 다시 확인한다.

1. `railway.json`/`railway.toml` 방식은 신규 서비스에 사용할 수 없고 기존 서비스도 2026-12-01 종료로 공지됐다. 새 템플릿은 폐기 예정 방식으로 작성하지 않는다. [Config as Code 공지](https://docs.railway.com/config-as-code).
2. TypeScript `.railway/railway.ts`가 현행 IaC 경로다. `plan`은 변경 미적용, `apply`는 변경 적용이다. 프로젝트 전체 그래프에서는 누락 자원이 삭제 대상으로 해석될 수 있다. 기존 자원을 먼저 확인하고 소유 범위를 한정해야 하며 불완전한 예제를 apply하지 않는다. 비밀값 표시 옵션도 사용하지 않는다. 이 회차에는 SDK 설치·로그인·link·plan·apply 모두 미실행이다. [IaC 명세](https://docs.railway.com/infrastructure-as-code).
3. Railway는 모든 리전의 volume·backup·bucket·환경변수에 플랫폼 관리 AES-256 at-rest를 명시한다. 이는 이전 O16의 공개 근거 부족을 보완하는 **공식 문서 근거**이며 해당 계정·계약·운영 적합성을 확인한 것은 아니다. [보안 설명](https://docs.railway.com/enterprise/security).
4. Buckets의 S3 server-side encryption API·versioning·object lock·lifecycle 미지원은 별도 제약이다. 플랫폼 디스크 암호화와 S3 API 기능을 혼동하지 않는다. 조건부 쓰기/overwrite 경합, 리전, 독립 백업·복원, 보존 요구와 실제 권한은 아직 확인해야 하므로 O16은 닫지 않는다. [Buckets 기능](https://docs.railway.com/storage-buckets).

## 3. 다음 구현 순서와 완료 기준

일반 로컬 준비는 단계마다 사용자에게 다시 요청하지 않는다. 다만 실제 권한 확대·비밀 전송·원격 자원·과금은 정확한 대상과 영향이 정해진 시점에 승인받는다. 아래는 후속 구현 계획이며 이 회차에서 구현하거나 완료 표시하지 않았다.

1. **다운로드 출처 보완:** 외부 통신 없는 failing regression을 먼저 추가하고 정확한 서명 출처/CSP를 일치시킨다. 기존 path-style·HTTP 예외·서명·권한 계약이 유지돼야 한다.
2. **Edge 인증 연결 설계:** public origin·신뢰 ingress·위조 전달 헤더·direct 요청·cookie/CSRF 계약을 정하고 합성 adapter 테스트로 검증한다. 신뢰 경계를 임의로 넓히지 않는다.
3. **Runtime 주입·DB 준비 설계:** 파일 0600·UID·크기·symlink 거부, 실패 시 값 제외와 불완전 결과 보존을 회귀로 검증한다. 실제 비밀 생성 없이 합성값으로 준비한다. S3 두 bucket credentials 지원 여부도 여기서 확정한다.
4. **배포 구성과 이미지:** 현재 공식 IaC schema, API/Worker target, 검수 띠, health와 종료 유예, 단일 Worker와 mock 모드를 연결한다. remote apply 없이 정적 검증과 승인된 로컬 테스트부터 수행한다.
5. **승인된 새 원격 대상에서만 실행:** 아래 O08/권한 확인 뒤 자원·최소 역할·TLS·로그·비밀·비용·대표 업무·실패/복원과 O16 시험을 한다. 기존 자료·도메인 변경은 포함하지 않는다.
6. **원격 검수 인계:** M07 근거가 모인 뒤 T17/T04B 원격 mock E2E·접근성·성능·고객 화면 검수로 간다. 현재 UI 미검증이나 실제 분석/운영 조건을 대체하지 않는다.

## 4. 실제 원격 실행 전에 필요한 결정·권한

- Railway 계정/workspace 소유자와 사용할 project/environment. 기존 자원 유무와 소유 inventory를 먼저 읽기 전용으로 확인하고, 새 격리 검수 대상만 명시한다.
- API/Worker·DB·파일 리전, 검수 도메인과 소유자, 접근할 검수자/운영담당자. 기존 운영 도메인을 전환하지 않는다.
- 요금제, 총 사용 한도·통화·기간/반복 과금, 중지 기준과 비용 알림. 실제 가격/약관을 확인하기 전에 비용을 확정하거나 결제를 승인된 것으로 간주하지 않는다.
- 새 DB/Buckets/서비스·볼륨·네트워크 및 필요한 role/account/key의 생성 범위. 지속 자격증명 생성·제공, 외부 서비스에 비밀 주입은 해당 동작의 승인을 받은 뒤 수행한다.
- 합성 데이터만 사용하는 대표 업무/업로드·독립 복원 대상을 명시한다. 실제 고객 자료·기존 계정·기존 파일 이전은 포함하지 않는다.
- 실패 시 **새로 만든 소유 자원만 승인 범위에서 정지하고 보존**한다. 불확실한 실행은 상태 확인 전 재실행하지 않으며 기존 자원 삭제·초기화·자동 재생성은 하지 않는다.

참조: [O08/O16](02_DECISIONS.md#아직-확정하지-않은-사항), [M07 실행 범위](plans/2026-10-16-railway-migration.md#m07--railway-검증-환경-배포복원--t18a).

## 5. 이번 검증과 보존

| 직접 실행한 검사 | 결과 |
| --- | --- |
| API auth/composition/container/server/static | 5파일 41건 통과 |
| server-adapters auth config/Postgres pool/S3 signing endpoint | 3파일 10건 통과 |
| Worker config/runner | 2파일 5건 통과 |
| container build input | 3건 통과 |
| 합성 origin 진단 | 위 5조건의 기대 상태 확인 |
| signer/CSP 진단 | virtual-hosted 출처 누락 확인, 외부 통신 없음 |

총 **자동 테스트 59건 통과**이며 진단 6조건은 별도로 센다. workspace별 Vitest를 직접 실행해 API build wrapper를 거치지 않았다. 제품 코드가 바뀌지 않아 이전 전체 2,353건·타입·린트·웹 빌드를 이번에 재실행한 것으로 적지 않는다. 향후 전체 `npm test`는 Git 제외 API 빌드 산출물을 재생성한다.

private 증거: `.local/m07-preflight-2026-11-09/`의 기존 32파일 SHA-256 기준선과 테스트 로그. 최초 점검과 문서 작성 전 32파일 해시·HEAD가 같음을 확인했다. 이번 추가는 이 보고서와 README·작업 목록·잔여 계획의 최신 요약뿐이다. 제품/기존 검수 자료 보존, 원격·Docker 자원 조작·자격증명 생성·커밋·푸시 없음. 기존 커밋 승인을 새 UI/M07 묶음 승인으로 확대하지 않았다.
