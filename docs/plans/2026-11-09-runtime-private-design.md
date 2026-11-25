# M07 runtime private 설정·DB 준비 설계

2026-11-09. **독립 설계 검토의 P2 두 건과 추가 조건을 반영했다. 설계상 대응이며 제품 결함 해소·실제 TLS 검증 완료 판정은 아니다. 새 제품 구현·원격 실행은 보류**한다. 기존 파일 모드·소유자 전용 권한·TLS verify-full·비밀 로그 금지를 유지한다. 실제 credential 생성/전송, 원격 자원·DB/보안 설정·권한 변경, 배포·커밋·푸시는 이번 범위가 아니다.

## 1. 현재 결론

- Edge의 제한 재검토 결과는 앞선 P3 두 건 및 index 연결 누락 해소, 새 중요 결함 없음으로 전달됐다. 활성화·내부 신뢰/TLS 입증은 여전히 별도다. [Edge 구현 기록](2026-11-09-edge-origin-implementation.md).
- API/Worker는 **이미 준비된 private JSON 파일을 읽는 계약**이다. runtime이 Docker·DDL·역할/키 생성까지 맡게 만들지 않는다.
- 권고안은 **기존 파일 모드 기본 유지 + 명시적 staging bundle 입력을 검증해 실행 시 private 파일로 준비하는 좁은 경로**다. API와 Worker의 비밀 묶음을 분리하고 실패 시 앱을 시작하지 않는다. DB 준비는 별도 읽기 전용 조사/계획과 승인된 일회 실행기로 분리한다.
- 새 private 모드는 ingress와 독립적으로 **DB·Auth·Storage의 필수 설정/identity/probe 성공을 listener 시작 전에 요구**한다. direct/fixed-https 어느 쪽도 진단용 fallback으로 성공 처리하지 않는다. staging private 입력의 DB host는 우선 엄격한 DNS 이름만 허용하며 실제 TLS 이름/CA 양·음성 시험 전 원격 사용하지 않는다. 세부 필수 조건과 최소 후속 범위는 §8이 구체화한다.
- 이번75조건(현행 진단29 + 기존 회귀46)의 통과는 새 보호 기능을 구현했다는 뜻이 아니다. 실제 서비스·계정·DB·S3에 연결하지 않았다.

## 2. 확인한 현행 계약과 제한

### 파일과 runtime

`apps/api/src/composition.ts`의 DB/Auth/Storage loader와 `apps/worker/src/composition.ts`는 마지막 경로의 symlink를 O_NOFOLLOW로 거부하고, 열린 파일의 일반 파일 여부·소유 UID·group/other 권한 없음·최대65,536 bytes를 검사한다. JSON/schema/대상 설정이 맞아야 한다. Worker는 설정/DB probe 실패 시 시작하지 않으며 fixed-https API도 Auth 없는 fallback으로 실행하지 않는다. 반면 **현행 direct API는 DB 누락/실패 때 Auth·업무 서비스를 조립하지 않고 진단용 handler를 반환할 수 있다**(apps/api/src/composition.ts와 composition.test.ts). 이것은 기존 파일 모드의 진단 계약이며 새 private 모드의 성공 조건으로 재사용하지 않는다.

실제 합성 파일로 확인한 사항:

- 0600·0400·0700은 현재 owner-only 조건을 통과한다. 현재 계약을 ‘정확히0600만’이라고 표현하지 않는다. 새 writer의 출력 권한은0600을 권고한다.
- group/other-readable 파일, 마지막 symlink, 초과 크기, 잘못된 JSON, 없는 파일, 디렉터리는 고정 오류로 거부했다. 소유자 불일치는 실제 chown 없이 호출 UID를 대역화하여 거부를 확인했다.
- **부모 디렉터리 symlink·0777 부모·hard link는 현재 reader가 별도로 거부하지 않는다.** 현행 동작을 관찰한 진단이며 새 공격 방어 통과가 아니다. 같은 UID/root가 이미 침해된 상황을 파일 mode만으로 방어한다고 주장하지 않는다.
- 파일의 stat 크기 확인 뒤 전체 readFile을 호출한다. 동시 성장/교체·특수 파일의 open 지연은 이번에 재현하지 않았다. 새 입력 경로를 추가할 때 bounded read와 trusted directory 조건을 설계해야 한다.

Docker API/Worker는 UID1000:1000이다. 현재 local 준비 도구는 별도 준비 단계에서 private volume의 파일을0700/0600·UID1000으로 맞춘 뒤 읽기 전용 mount를 한다. 이것은 로컬 Docker 전용 경로이며 provider 파일 주입 기능의 증거가 아니다. 이미지에는 runtime 설정 작성기가 아직 없다. `.dockerignore`는 `.local`·env·key 등과 테스트를 제외하고 현재 Dockerfile에는 공개 검수 띠 boolean 외 민감 ARG가 없다.

### TLS·대상·역할

- API/Worker/Auth parser는 staging의 local-only TLS와 임의 rejectUnauthorized 옵션을 거부하지만 **IP host도 허용**한다. lazy API/Worker client의 실제 options가 rejectUnauthorized:true임을 확인했을 뿐, 정확한 대상 이름에 대한 verify-full은 증명하지 못했다. 설치된 postgres의 IP servername 생략과 Node의 localhost fallback 가능성, 새 모드 DNS-only 제약은 §8에 기록한다. 실제 handshake는 수행하지 않았다.
- API/Worker probe는 DB 이름·기록된 identity token/system ID·PostgreSQL17·전용 login·role flags/membership과 필요한 schema/function을 검사한다. Auth/Storage도 각 identity/역할 경계를 확인한다.
- API/Worker의 expectedMigrations는 기대 행의 포함/해시를 검사한다. 원격 준비의 **전체 business/role ledger 일치와 소유 inventory**를 이 runtime probe 하나로 대체하지 않는다. 기존 validateHistory는 변경/추가/순서가 다른 이력을 거부한다.
- `db/postgres/role-migrations/0001`, `0002`, `0006`, `0007`에는 `grant connect on database outfoot_m02a`가 있다. 기존 local tool의 connect/attest도 고정 Docker identity/loopback 전용이다. 기존 도구에 임의 remote URL을 넣거나 migration 원문을 조용히 문자열 치환해 실행하지 않는다.
- 현재 Storage 설정과 S3 adapter는 quarantine/final 두 bucket에 credential 한 쌍을 쓴다. 별도 final credential 필드는 현재 schema에서 거부한다. 실제 Railway 한 쌍이 양쪽 bucket에 허용되는지, 기존 delete/list 차단 정책을 지원하는지는 아직 확인하지 않았다. 허용 범위를 넓히는 임시 key로 해결하지 않는다.

## 3. 공식 플랫폼 근거와 배포 방식 비교

2026-11-09 공개 문서만 확인했다. 계정·실제 프로젝트에 로그인하거나 설정을 조회/변경하지 않았다.

- 일반 변수와 sealed 변수는 build/deployment에 제공된다. sealing은 화면/API 재조회 노출을 줄이는 기능이지 build/runtime 분리 보증이 아니다. [Variables](https://docs.railway.com/variables).
- Docker build에서 값을 사용하려면 해당 stage의 ARG 선언이 필요하며 runtime에는 변수들이 주입된다. runtime 비밀을 ARG/ENV나 이미지 파일로 승격하지 않는 공식 경로가 있다. 따라서 **현재 Dockerfile에서 비밀이 유출됐다고 단정하지 않는다.** [Dockerfile 변수](https://docs.railway.com/builds/dockerfiles), [build/runtime 비밀 구분](https://railway.com/guides/build-time-vs-runtime-secrets).
- pre-deploy는 별도 container이고 파일 변경이 앱으로 이어지지 않으며 volume도 mount되지 않는다. private 파일 생성 위치로 쓰지 않는다. 기본 pre-deploy 시간 제한이 없다는 조건도 일회 DB 준비의 시간/불확실 결과 정책에 반영한다. [Pre-deploy](https://docs.railway.com/deployments/pre-deploy-command).
- pre-built image를 서비스 source로 사용하는 경로가 있다. private registry는 별도 플랜/인증이 필요하므로 이번에 만들거나 연결하지 않는다. [Service source](https://docs.railway.com/services).
- 기본 PG의 SSL-enabled image 설명은 정확한 CA·hostname/SAN·verify-full 성공·역할 생성 권한을 증명하지 않는다. private 기본 연결을 유지하고 임의 TCP proxy를 열지 않는다. [PostgreSQL](https://docs.railway.com/databases/postgresql).
- bucket별 credential/변수 제공과 환경별 격리는 문서화돼 있지만 현재 OUTFOOT의 두 bucket/한 credential 및 최소 권한 정책이 성립하는지는 별도 검증이다. [Buckets](https://docs.railway.com/storage-buckets).

| 방식 | 장점 | 조건·판정 |
| --- | --- | --- |
| 검토된 현행 Docker source build + runtime private bundle writer | 기존 구조·플랫폼을 유지하고 새 비밀 관리 서비스를 만들지 않음 | 민감 ARG/ENV·build script 노출 금지와 canary/image 검증, source 변경자 신뢰가 필요. **로컬 구현의 권고 기본안** |
| 비밀 없는 별도 build에서 image를 만들고 digest 확인 후 runtime만 연결 | build 주체에 배포 비밀을 주지 않는 더 명확한 분리 | registry 공개/비공개·게시·인증·비용·실제 digest 지원과 운영 경로를 먼저 확인. 더 강한 build 격리가 필요할 때 선택하는 대안 |
| provider의 private secret-file mount | writer를 줄이고 읽기 전용 파일 계약에 맞출 수 있음 | 해당 provider의 UID1000·0700/0600·symlink·마운트 수명 보증을 아직 확인하지 못함. 지원된다고 가정하지 않음 |

앱의 source/build 주체까지 비신뢰로 보는 요구라면 첫 방식으로 보장하지 못한다. 이 경우 두 번째 방식 또는 검증된 외부 secret 전달 모델의 범위를 다시 정한다. 외부 secret manager나 새 persistent token은 이번 기본안에 추가하지 않는다.

## 4. 제안하는 신뢰·위협 모델

### 신뢰하는 것과 한계

- 승인된 서비스 운영자, 검토한 image/source/dependency, 해당 runtime UID와 OS/provider 보안 경계는 신뢰 기반이다. 파일 권한은 같은 UID/root/provider 운영자를 막는 암호화 경계가 아니다.
- browser/HTTP 입력, 임의 경로·env fallback·배포 추측, 다른 서비스의 비밀, 검증되지 않은 DB/저장소 endpoint는 신뢰하지 않는다.
- 보호 대상은 DB/Auth/Storage/전화번호 키, 기관·계정/불변 자료, deployment/DB identity, migration 이력, 시작/복구 결과다.
- runtime 내부에 필요한 비밀은 메모리에 존재한다. JavaScript 문자열 삭제나 process.env 제거로 OS/메모리의 모든 복사본이 지워졌다고 보장하지 않는다. ephemeral disk를 tmpfs 또는 안전한 삭제와 동일시하지 않는다.

### 주요 위협과 대응 계약

1. **build/image/log/argv 노출:** 민감 ARG/ENV/COPY 금지, runtime 입력 allowlist, 인자/로그에 원문 금지, 비공개 범위의 canary 검증. provider log/메모리/core dump 접근은 별도 운영 통제다.
2. **경로 탈출·link·권한 혼동:** caller가 출력 파일명을 정하지 못하게 하고 승인된 private anchor 아래 고정 파일만 사용한다. 기존 root에 자동 chmod/chown하지 않는다. owner/root가 관리하고 타 사용자에게 쓰기 불가한 조상 경로, symlink 없음, 일반 파일·단일 link·UID·권한·byte 상한을 검증한다. 지원되지 않는 mount/UID면 fallback 대신 중단한다.
3. **부분 파일·동시 시작·다른 세대 혼합:** exclusive 생성·소유 lock·완전한 bundle 검증 후에만 앱에 경로를 전달한다. 기존 파일 덮어쓰기/심볼릭 current 교체를 하지 않는다. 같은 세대 재사용은 완전한 byte/identity 검증을 거쳐야 하며 stale lock·부분 상태·다른 입력은 진단 후 중단한다.
4. **역할/기관·대상 혼동:** API·Worker bundle을 분리하고 서로 다른 역할의 credential을 혼합하지 않는다. DB/Auth/Storage identity와 origin/CORS·예상 migrations를 대조한다. bootstrap/owner/migrator 자격정보는 앱 bundle에 넣지 않는다.
5. **TLS downgrade·잘못된 서버:** staging은 verify-full만, 예상 hostname/CA와 현재 DB identity를 요구한다. self-signed 허용·NODE_TLS_REJECT_UNAUTHORIZED=0·trust-all 옵션·자동 CA 신뢰를 넣지 않는다.
6. **DDL/credential 작업 재실행:** runtime/health는 준비 작업을 하지 않는다. 일회 준비도 read-only 계획과 apply를 분리하고 결과 불명 시 ledger/identity를 먼저 확인한다. 응답 유실을 실패로 단정하고 비밀번호/역할/DDL을 재발급하지 않는다.
7. **credential 없는 fallback 성공:** 새 모드가 명시됐는데 bundle/권한/연결이 불완전하면 앱 시작을 막는다. 기존 기본 파일 모드를 모드 오탈자/실패의 fallback으로 사용하지 않는다.

## 5. 제안하는 로컬 구현 범위

아래는 **미구현 후속안**이다. 새 모드명/파일 포맷은 구현 전에 작은 명세로 고정하고 기존 file mode는 변경하지 않는다.

### R1. 공통 private 입력/순수 bundle 검사

- 기존 scalar schema를 재사용하되 파일 경로/권한·bounded 읽기·상위 경로·link 경계는 별도로 검사한다. 소유자 전용 읽기0400을 필요 없이 깨지 않으며 새 출력은0600으로 만든다.
- version·service kind(api/worker)·비밀 아닌 deployment 식별자와 허용된 설정만 받는 고정 schema. 전체 raw 입력262,144 bytes·각 생성 파일65,536 bytes 이하를 제안하며 명세/시험에서 고정한다. §8의 strict UTF-8·raw 중복 key 검사를 JSON.parse 전에 적용한다. unknown/중복 필드·혼합된 파일/inline source·source 불명확성은 거부한다.
- API에는 필요한 DB/Auth/Storage 묶음, Worker에는 worker DB만 들어간다. 전화번호 키는 API 전용 입력이며 정확한 길이·서로 다른 값 검사를 유지한다. 이를 기존 EnvReader에 메모리로 전달할지 별도 private 파일로 읽을지는 R1 명세에서 확정하며 다른 프로세스 env에 자동 복제하지 않는다.
- origin, DB hostname/port/name/token/system ID, role 종류, migration 목록의 상호 일치를 파일 생성·네트워크 전에 검사한다. 비밀값의 hash도 공개 로그/manifest에 출력하지 않는다.

### R2. opt-in staging 시작 준비

- 기본은 기존 file mode. 명시적 새 staging mode에서만 사전 검증→private 디렉터리/파일 준비→동일 bundle 재검증→private 모드 독립 준비완료 gate→API/Worker 시작 순서다. production·알 수 없는 mode는 거부한다. ingress/AI/mock 모드를 자동으로 켜지 않는다.
- output root는 repo/build context 밖의 검증된 runtime 전용 writable 경로 하나다. rootfs read-only를 풀거나 `/tmp`에 조용히 우회하지 않는다. 실제 provider의 ephemeral/tmpfs/UID 지원을 확인해야 한다.
- 파일은 mode0600·exclusive open·정해진 이름으로 쓰고 완료 전 앱이 열지 않게 한다. writer 실패 시 자신이 만든 미완료 임시 자료만 계약에 따라 다루고 기존 배포 파일·사용자 자료는 건드리지 않는다. 디스크 full/permission·symlink/race·부분 JSON·동시 시작을 실패로 보존한다.
- 입력 env를 시작 후 불필요하게 자식에 넘기지 않되 완전한 메모리 지움은 주장하지 않는다. 상위 전달 주체가 같은 비밀을 계속 저장하는 것은 이 helper가 제어하지 못한다.
- API/Worker signal·종료·health 계약을 보존한다. 새 source/entrypoint 경로까지 합성 양성/음성 회귀를 작성한다. bootstrap 실패 때 로그는 고정 단계/오류 코드만 남긴다.

### R3. 읽기 전용 DB 준비 계획

- 플랫폼/대상 manifest와 PostgreSQL17·TLS·DB 실제 이름/system ID·소유 역할·schema·business/role migration 이력·필수 확장/기능·로그 정책·백업 조건을 **읽기 전용**으로 대조하는 계획기부터 만든다. 이번에는 별도 신뢰된 target manifest와 합성 snapshot만 입력하며 실제 DB 조회는 하지 않는다. §8의 역할 상속/실효 ACL 및 합성 결과와 실제 승인 분리 조건을 따른다.
- 실제 단계는 미조사→대상 증거 수집→계획 검토→별도 승인→실행→재검증으로 분리한다. 합성 결과는 SYNTHETIC_PASS 진단일 뿐 실제 READY/attestation/승인이나 apply 플래그를 발급하지 않는다. 다른 대상·예상 외 schema/이력·불완전 권한은 BLOCKED, 응답 유실은 OUTCOME_UNKNOWN으로 구분한다.
- 기존 `outfoot_m02a` 고정 role SQL은 그대로 원격에 실행하지 않는다. 새 승인 DB 이름을 이 이름으로 둘지, DB별 GRANT를 별도 버전 bootstrap 단계로 둘지 대상이 정해진 후 확정한다. 이미 적용된 원본 migration/checksum을 고치지 않는다.
- 실제 apply는 전용 일회 실행기에서만 하며 API/Worker 이미지/health/pre-deploy에 owner·migrator credential을 추가하지 않는다. 역할 생성·LOGIN/비밀번호·GRANT·migration·검증을 단계별로 구분한다. 고정 경계의 connection/statement/lock 시간 제한과 ledger를 사용하고 임의 SQL/string replace를 입력으로 받지 않는다.
- credential을 포함하는 SQL은 애플리케이션 로그뿐 아니라 DB/provider의 statement/parameter 로그·오류 로그 정책까지 검증해야 한다. 해시/암호화된 verifier라고 로그에 노출해도 되는 것으로 취급하지 않는다.
- 실제 계정/키 생성·지속 접근·DB 권한 변경·원격 데이터 쓰기는 필요한 시점의 명시 승인 후다. 실패한 자원 자동 삭제/재생성·운영 데이터 수입·기존 credential 교체는 포함하지 않는다.

## 6. 후속 실패 테스트와 독립 검토 범위

| 묶음 | 후속 테스트/중단 조건 |
| --- | --- |
| private 파일 | 정상0400/0600, wrong UID/mode, final/ancestor symlink, hard link, nonregular/FIFO, oversized/growth/truncation, 경로 탈출/동시 교체. 실제 OS 시험과 metadata 대역화를 구분 |
| bundle | API/Worker 최소 권한, 누락/unknown/중복/혼합 source, cross-file identity/origin/migration 불일치, phone 키 검사, malformed/byte 상한, 모든 검증 전 write/network0 |
| writer | EEXIST/부분 write/disk full/권한 오류, concurrent start, stale lock, published 세대 혼합, 재시작 재사용, 실패 시 기존 bytes 보존, symlink/chmod fallback 없음 |
| startup/log | 기본 기존 모드, opt-in 양성, 실패 시 listener/Worker poll0, 임의 env 자동 활성화 없음, cause/argv/env/쿠키/원문·secret hash 로그0, 종료/실패 정리 |
| build/provider | sensitive ARG/ENV/COPY 금지, canary/image layer·bundle 검사, UID/rootfs/writable path 검증. 실제 provider는 승인 후 별도 |
| DB 계획 | 새 빈/승인된 부분/다른 대상, PG major/TLS/identity/role/ledger/capability 불일치, 고정 DB 이름, schema drift, ambiguous outcome, plan만으로 생성/GRANT/SQL 쓰기0 |

독립 검토에는 새 private helper/entrypoint와 API/Worker 조립, 위협 모델의 신뢰 주체·파일 원자성/실패 보존·비밀 노출·provider 가정·DB plan/apply 경계를 포함한다. 현재 단계는 이 명세 검토까지이며 제품 코드는 아직 수정하지 않는다.

## 7. 이번에 실제 수행한 검증과 보존

- 현행 진단 **29조건**: 실제 temp 파일/권한·leaf/ancestor link·hard link, 호출 UID 대역, pure TLS/schema/identity/history parser, 연결하지 않은 lazy API/Worker TLS 옵션. 허용되는 약한 조건을 실패 방어로 보고하지 않는다.
- 기존 회귀 **46건**: API 조립/config34, Worker config3, adapter DB/Auth8, migration history1. 모두 이번에 직접 실행했다. 제품 source hash가 같으므로 전체2,473건을 이번에 다시 실행하지 않았고 직전 결과와 중복 합산하지 않는다.
- 진단 코드는 Git 제외 `.local/m07-runtime-design-2026-11-09/`에만 있다. 실제 비밀값·자료·DB/S3·원격 계정·Docker를 읽거나 만들지 않았으며 환경/보안 설정을 바꾸지 않았다. temp fixture는 자신이 만든 것만 정리했다.
- 아직 없음: 새 runtime writer/공통 hardened reader/DB planner 구현, 실제 private filesystem 지원·DB TLS/권한·migration·두 bucket credential 호환·원격 인계 근거. M07 및 Task23 전체 완료가 아니다.

최종 보존 확인: HEAD `20467a7`과 기존48개 미커밋 파일을 유지했다. 이번에는 기존 문서5개만 갱신하고 본 설계1개를 추가하여 총49파일이다. 제품/테스트를 포함한 나머지43파일은 시작 해시와 같고 `git diff --check`를 통과했다. 임시 caffeinate PID75803은 22:57:38 KST에 시작했고 재연결 후 23:09:55 KST에 이미 없음을 확인했다. 이전 실행 세션은 연결 종료로 재개할 수 없어 정확한 종료 시각은 확인하지 못했으며 추가 신호를 보내지 않았다.


## 8. 독립 설계 리뷰 반영 · 2026-11-09

이 절은 §4–6의 후속 구현에 대한 필수 조건을 구체화한다. **문서 대응이지 제품의 P2 해소 판정이 아니다.**

### P2-1. IP 경로의 TLS 이름 검증

- 설치된 postgres/src/connection.js는 IP host이면 servername을 undefined로 두고 기존 socket을 tls.connect에 넘긴다. 현재 Mac Node24.15.0의 internal/tls/wrap은 servername→host→socket._host→localhost 순서로 이름을 선택한다. 정확한 IP가 실제 검증 대상으로 전달되지 않을 가능성이 있다.
- 독립 검토가 보고한 순수 인증서 검사와 별개로 이 두 설치 코드 경로 및 parser를 확인했다. 실제 handshake·공격 재현·Docker Node24.22 동작은 미검증이며 Auth의 별도 pg 경로가 동일하게 취약하다고 단정하지 않는다.
- **새 staging private 모드는 우선 DNS-only**다. API/Worker/Auth 및 Storage의 DB identity는 동일한 엄격한 DNS 이름을 사용한다. label 길이/ASCII 문법을 고정하고 IPv4/IPv6 literal·괄호·축약/숫자/hex IP 표기·URL/userinfo/port·wildcard·제어문자·후행 점·모호한 정규화를 거부한다. 입력을 자동 수정하거나 임의 servername override로 해결하지 않는다.
- 별도 신뢰된 manifest의 expected DNS를 정확히 대조하고, DNS 조회로 얻은 IP를 검증 이름으로 대체하지 않는다. 기존 local file mode의 loopback 계약은 바꾸지 않는다.
- DNS-only는 위험한 IP 경로를 배제하는 최소안이다. 정확한 expected DNS가 실제 adapter에 전달되는지와 SAN 일치/다른 DNS/IP-only·잘못된 CA·만료 인증서의 양·음성 TLS handshake 시험을 선행해야 한다. rejectUnauthorized:true라는 옵션과 순수 checkServerIdentity 검사는 실제 handshake의 대체물이 아니다.
- IP가 실제 필수인 경우 정확한 예상 IP의 SAN 검증을 명시하고 같은 양·음성 시험을 거치는 별도 보완을 검토한다. 이 조건 전 실제 원격 사용은 차단한다.

### P2-2. ingress와 독립적인 private 시작 gate

- 현행 direct API의 DB 누락/실패→진단용 handler 반환은 코드와 기존 composition 회귀에서 확인한 동작이다. private 설정 주입 모드는 ingress와 독립이므로 fixed-https Auth guard에 의존하면 안 된다.
- private 모드 자체가 필수 DB/Auth/Storage 설정·동일 대상 identity·필수 전화번호 키·필수 서비스 구성과 DB CONNECTED/Auth probe true/Storage probe true를 요구한다. listener를 먼저 시작하거나 부재/false/throw/timeout을 기존 기본 파일 모드로 우회하지 않는다.
- direct/fixed-https 각각에서 dependency 누락·false·throw·timeout·대상 불일치를 검사한다. 실패 시 listener0, Worker는 DB 준비완료 전 poll0이다. API-only와 정적 web wrapper, 실제 source entrypoint까지 양성/음성 연결을 확인한다.
- handler 반환·health200·기존 businessReady의 업무 상태를 시작 승인과 혼동하지 않는다. 시작 중 종료/취소 때도 listener/poll을 열지 않고 이미 연 자원만 정확히 닫는다. cleanup 실패가 있어도 원인/credential 원문은 로그로 내보내지 않는다.
- 기존 기본 파일 모드의 진단 계약은 이번 설계에서 없애지 않는다. 새 private 모드임을 명시하는 내부 정책 전달이 누락되면 테스트가 실패해야 한다.

### 추가 필수 조건

1. **실행별 파일 경계:** 검증된 runtime parent 아래 exclusive anchor0700과 고정 이름 파일0600을 생성한다. 조상 경로는 owner/root가 관리하고 비신뢰 사용자 쓰기가 불가해야 한다. 기존 경로 chmod/chown이나 tmp fallback은 하지 않는다.
2. **FD 검증과 유한 읽기:** 실제 열린 FD의 UID/mode/일반 파일/type/nlink=1과 크기를 검사한다. FIFO 등 특수 파일의 open hang을 막기 위해 nonblocking open과 FD type 검증을 조합하고 bounded read로 동시 성장도 제한한다. symlink/ancestor rename 경계를 검토한다. Node의 경로 재검사만으로 모든 TOCTOU를 해결했다고 주장하지 않으며, 비신뢰 writer가 없는 anchor 전제·dev/ino 재검증·지원 가능한 descriptor 기준 동작을 입증하지 못하면 중단한다.
3. **소유 generation과 cleanup:** 실행 generation, service/deployment/target identity와 anchor/파일 dev/ino·UID·nlink를 대조한다. PID 하나만으로 소유를 인정하지 않는다. cleanup은 이번 실행이 만든 미공개 파일이고 같은 generation/identity임을 재확인할 수 있을 때만 한다. 경로 교체·다른 세대·부분/기존 상태·불확실 결과는 보존하고 중단한다. 광범위 recursive rm·stale lock 자동 삭제는 없다.
4. **raw JSON:** raw byte 상한→fatal UTF-8 decode→모든 깊이의 중복 key 검사→JSON/schema 순서다. escape 해제 후 같은 key도 중복으로 취급한다. malformed UTF-8/JSON·byte/depth 초과·unknown/혼합 source를 거부한다. JSON.parse 후 object 검사만으로 중복 key가 없다고 선언하지 않는다.
5. **build와 비밀:** 생성 private 파일은 repo/build context 밖이다. .dockerignore만을 최종 방어로 삼지 않는다. 민감 ARG/ENV/COPY를 금지하고 합성 canary로 builder stage/cache/log·최종 image layer·서버/웹 bundle을 검사한다. 노출 탐지 결과도 canary 원문을 출력하지 않는다. runtime 메모리/env의 완전 삭제는 보장하지 않는다.
6. **독립 target manifest:** 운영자가 별도 신뢰 경로에서 관리하는 expected target/service/environment·DNS/DB name/system ID/identity token·허용 role/schema/ledger/TLS 정책의 출처와 버전을 대조한다. manifest에는 credential을 넣지 않고 snapshot/bundle이 자기 expected 값을 만들어 맞추는 것을 신뢰하지 않는다.
7. **실효 DB 권한:** 직접 role flags뿐 아니라 재귀 membership과 PostgreSQL17 admin/inherit/set 옵션, owner/SET ROLE 경로, 객체 ACL/PUBLIC 권한과 role/schema별 default privileges를 검사한다. API/Worker/Auth/Storage verifier 각각의 허용/금지 capability를 대조한다. ledger 일치만으로 최소 권한을 보증하지 않는다.
8. **합성 결과의 한계:** snapshot 진단은 SYNTHETIC_PASS/BLOCKED/OUTCOME_UNKNOWN 등이며 실제 READY/attestation/승인 token/apply 권한을 만들지 않는다. 실제 증거 수집·사용자 승인과 별개이며 합성 통과를 실제 준비완료로 변환하는 경로는 금지한다.

### 가장 작은 후속 구현과 검증 범위

1. **M1, 순수 입력·정책 검사만:** raw bytes/UTF-8/중복 key parser, API/Worker별 bundle schema, DNS-only·독립 target manifest 대조, private start gate의 순수 결정 함수를 실패 테스트부터 만든다. I/O·DB connector·writer·entrypoint/env 활성화는 추가하지 않는다. 기존 scalar parser의 호환 계약은 조용히 바꾸지 않는다. 누락/불일치/timeout은 고정 오류이며 비밀 canary는 출력하지 않는다.
2. **M2, 파일 경계:** M1 검토 후 anchor/FD·bounded read·FIFO·소유 generation을 합성 temp 파일로 검증한다. runtime writer나 배포 설정은 연결하지 않는다.
3. **M3, 실제 조립 연결:** M1/M2 검토 후 private gate와 writer를 연결한다. direct/fixed-https API 및 Worker entrypoint, 외부 dependency 실패, listener/poll0, 자원 정리와 실제 adapter TLS handshake를 검증한다. Node/Docker 버전 차이도 확인한다. 실제 credential 생성·원격 연결·배포는 별도 범위다.
4. **DB 계획기는 독립 작은 묶음:** 신뢰 manifest + 합성 snapshot의 순수 비교부터 구현한다. SQL/apply·계정 발급·승인/READY 출력은 없다. 실제 인벤토리 수집기와 일회 DDL 실행기는 자동 후속이 아니다.

다음 착수 권고는 **M1에 한정**한다. M1 통과는 입력/정책 검증기의 로컬 완료이지 runtime 주입·DB 준비·TLS·원격 READY가 아니다. 전화번호 키 전달도 M1에서는 순수 값 검증까지만 다루고, process.env에 저장하지 않는 기존 EnvReader 메모리 주입의 연결은 M3에서 검토한다.

### 이번 회차의 확인 범위

제품·테스트 source를 수정하지 않는 문서 보완이다. 앞선 75건을 이번에 재실행/추가 합산하지 않는다. 실제 TLS handshake·DB/Auth/Storage probe·Docker·원격 명령·credential 생성은 하지 않았다. 저장소/설치 코드 확인과 문서 일관성·보존 해시·공백 검사로 검증을 제한한다.

리뷰 반영 최종 보존 확인: HEAD20467a7·미커밋49파일을 유지했다. 이번 회차는 이 설계와 진행 문서4개만 수정했고, 나머지44파일(모든 제품/테스트 포함)은 시작 해시와 같다. 공백 검사 통과. 임시 잠자기 방지·서버·Docker 프로세스를 새로 시작하지 않았다.

## M1 후속 구현 · 2026-11-10

[순수 입력·정책 검사](2026-11-10-runtime-private-m1.md)를 새 180건·전체 2,653건과 함께 로컬 구현했다. 이 문서의 미구현 표기는 11월 9일 설계 시점 기록이며, M2 파일 경계·M3 조립/writer·실제 TLS와 원격 준비는 여전히 미구현/미검증이다. M1은 실제 서버를 차단하도록 연결한 것이 아니라 그 정책의 순수 검증기이며, 기존 direct 진단 동작은 바꾸지 않았다.

## M2 후속 구현 · 2026-11-10

[읽기 전용 파일 경계와 advisory cleanup](2026-11-10-runtime-private-m2.md)을 새66건·전체2,719건으로 검증했다. 기존 파일을 안전하게 읽는 helper일 뿐 runtime writer·실제 삭제·서버 연결은 없다. 같은 UID/root·확장 ACL·provider FS 전제와 M3 실제 조립/TLS 미검증은 유지한다. M1은 독립 정적 검토에서 중요/경미 지적 없음으로 전달됐으며 제품 source는 변경하지 않았다.

## M2 재검토와 M3 후속 설계 · 2026-11-10

M2 정적 검토는 명시된 전제에서 결함 없음이며 추가7건·전체2,726건·타입·린트를 통과했다. 제품은 변경하지 않았다. [M3 최소 연결 설계](2026-11-10-runtime-private-m3-design.md)에 단일 bundle 메모리 준비(M3A)와 실제 writer/서버 조립/권한·TLS 검증을 분리했다. M3A도 아직 구현하지 않았으며 실제 활성화 승인이 아니다.
