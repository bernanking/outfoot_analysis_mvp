# M04A 로컬 S3 어댑터 · 2026-10-17

## M04B 후속 연결 완료 · 2026-10-17

[Node 업무 파일 연결](32_NODE_MEDIA_LOCAL.md)에서 registry·현재 권한·공개 링크·READY/감사·웹·v1 hash 보존을 구현·검증했다. M04B/M04는 로컬 파일 범위 DONE이다. M04A에서 확인한 과대 presigned PUT은 그대로 존재하므로 업무에는 제한 Node 수신을 사용한다. 아래 M04A 미연결 설명과1,208/27/8은 당시 기록이다. Railway 실제 지원·O16·실자료 이전은 여전히 후속 게이트다.

M04A는 production 파일 기능을 연결하지 않고 저장소 경계를 검증하는 단계다. **M04A 로컬 검증 완료, M04 IN_PROGRESS**. 위치 registry·DB READY·현재 권한·공개 질문지·웹 연결은 M04B에 남는다. 실제 Railway, 기존 객체/계정 이전, O16 운영 보호는 미검증·미승인이다. M03/D34의 로컬 완료와 후속 게이트는 그대로 유지한다.

## 구현과 기존 동작의 대응

| 기존 구현/의미 | 이번 구현·증거 | M04B 이후 책임 |
| --- | --- | --- |
| `MediaObjectStorage`, Supabase quarantine/final | `server-adapters/src/storage/s3.ts`; 기존 포트와 `verifyMediaImage` 재사용 | production 주입·권한/DB 연결 |
| 업로드 예약30분 / Supabase URL2시간 | S3 URL2시간. 예약과 URL 만료는 별개이며 이번에는 DB 예약 없음 | 예약 만료 재확인·만료 객체 자원 관리 |
| 10MiB·JPEG/PNG/WebP·최대40M픽셀·구조/SHA-256 | 실제 바이트 검사, 스트림10MiB 상한, 검사한 버퍼만 최종 저장 | 파일 품질/슬롯·READY·감사. 전체 이미지 디코딩/악성파일/임상 정확도 보장은 아님 |
| bucket 크기 제한 + 완료 검사 | **presigned PUT은 10MiB 초과 격리 저장을 허용함을 실제 확인**. 초과 객체는 최종 확정 거부 | 기존 ingress 제한은 미충족. M04B/M07에서 요청 제한·격리 용량/정리·업로드 방식 검토; production 사용 전 해결/결정 |
| Supabase final `upsert:false` | 실제 `If-None-Match:*` Put, 동일 ref 쌍/실제 내용 확인, 조건 미지원 시 일반 Put fallback 없음 | Railway 실제 원자성 M07, WORM/운영 보호 O16 |
| 최종 객체 저장 / DB READY | 이번에는 객체 저장만. DB·감사·상태 변경 없음 | S3/DB 부분 완료 복구·현재 권한 재검사 |
| 다운로드 최대60초 | 지정 final ref·1~60초·private/no-store 서명 | D30·링크 범위·삭제/비활성 검사, 기발급 URL 잔여 시간 |
| 제공 상태·품질·분석 상태 | 기존 계약 변경 없음. 저장 성공은 분석 성공이 아님 | 실제 업무/분석/확정 연결 |

핵심 파일은 `packages/server-adapters/src/storage/s3.ts`와 해당 단위 검사, `tools/storage-local/src/{target,fixture,check,faults,browser,cli}.ts`다. SDK는 서버 어댑터에만 있다. core/contracts/웹 및 production의 로컬 harness import를 lint 검사한다. `apps/api` 조립·health/readiness, Supabase 어댑터, 업무 SQL·migration·공용 분석 계약은 이번에 변경하지 않았다. S3 어댑터는 서버 package의 기본 export에도 연결하지 않았다.

## 기술 선택 P78과 공식 근거

아래는 구현 선택이며 사용자 운영 정책 확정이 아니다. 2026-10-17 공식 자료·npm metadata·설치 코드/lockfile을 대조했다.

- `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` **3.1152.0** 고정, Apache-2.0, Node>=20. 현재 Node24.15.0/TypeScript6.0.3에서 검사했다. lockfile의 AWS/Smithy 24개 항목은 Apache-2.0이며 credential-provider 계열도 전이 설치되지만 어댑터는 명시 자격증명만 사용한다. 루트 lockfile 하나, Better Auth1.7.10·postgres3.4.9/보완 checksum 유지. [공식 SDK](https://github.com/aws/aws-sdk-js-v3), [client 배포](https://www.npmjs.com/package/@aws-sdk/client-s3/v/3.1152.0), [presigner 배포](https://www.npmjs.com/package/@aws-sdk/s3-request-presigner/v/3.1152.0).
- **SeaweedFS4.48**, Apache-2.0, 공식 공개 릴리스와 현재 S3 API/조건부 연산 문서를 확인했다. 이미지 `chrislusf/seaweedfs:4.48@sha256:4e61d15fd35994cb1e43e1e553dff106794841fd9a99ade2fc8c8bfce4d7872d`를 고정한다. 자체 소유 단일 컨테이너에서 조건부 Put/서명/CORS를 실제 검사했다. 분산 설치의 원자성·장애 복구·Railway 구현과의 동일성을 증명하지 않는다. [릴리스](https://github.com/seaweedfs/seaweedfs/releases/tag/4.48), [프로젝트·라이선스](https://github.com/seaweedfs/seaweedfs), [API](https://github.com/seaweedfs/seaweedfs/wiki/Amazon-S3-API), [조건부 연산](https://github.com/seaweedfs/seaweedfs/wiki/S3-Conditional-Operations), [정책](https://github.com/seaweedfs/seaweedfs/wiki/S3-Bucket-Policies).
- Railway 공식 문서는 private bucket·presigned URL·일반 객체/multipart API를 안내하고, 현재 virtual-hosted 주소를 요구한다(구 bucket의 path-style 여부는 발급 설정 확인). Object Versioning/Object Lock/Lifecycle/S3 SSE API는 미지원 목록이다. **조건부 Put·checksum의 정확한 지원/원자성은 문서만으로 확정하지 않았다.** 실제 호출 없이 M07 시험으로 남긴다. [Buckets](https://docs.railway.com/storage-buckets), [사용 안내/CORS](https://docs.railway.com/guides/storage-buckets-guide).
- private/SSE API 부재만으로 저장매체의 at-rest 암호화 유무를 단정하지 않는다. 리전·독립 백업/복원·운영 보호는 O16이다. 서비스의 삭제 bucket 복원 안내는 개별 객체 복원이나 독립 백업 보장이 아니다. 별도 암호화·외부 저장소는 추가하지 않았다.

## 소유 확인과 재현

```sh
docker pull chrislusf/seaweedfs:4.48@sha256:4e61d15fd35994cb1e43e1e553dff106794841fd9a99ade2fc8c8bfce4d7872d
npm run s3:up
npm run s3:status
npm run s3:check
npm run s3:check-browser
# 정상 검사는 자기 객체를 정리한다. 중단된 자기 manifest가 있을 때만:
npm run s3:cleanup
npm run s3:stop
```

DB를 켜거나 기존 `.env`를 읽지 않는다. 브라우저 도구는 macOS의 설치된 Chrome을 별도 임시 profile/headless로 실행한다. 일반 사용자 탭에 접속하지 않는다. 명령은 원문 SDK 오류·URL·credential을 출력하지 않는다. 실패는 `LOCAL_S3_*` 분류이며 자동 다른 endpoint fallback이 없다.

- private 설정은 Git 제외 `.local/storage-m04a`(디렉터리0700/파일0600). state의 container ID/image ID/token/config hash와 Docker container/volume label, 실제 loopback 포트, 정확한 read-only config mount, volume 내부 소유 marker를 대조한다. 파일 소유자·symlink·권한도 검사한다. 임의 endpoint나 이름만 맞는 대상은 허용하지 않는다. 서버 어댑터는 Docker를 모른다.
- 기존 Supabase와 별도 container/volume `outfoot-m04a-d42a2002`, 별도 동적 loopback 포트다. 포트는 `s3:up` 출력/실제 매핑에서 확인한다. 서버 내부 포트를 추가 공개하지 않고 Docker 로그 드라이버는 `none`으로 지정해 서명 요청 원문을 보관하지 않는다. 이 로컬 도구는 M06 배포 Docker 산출물이 아니다.
- bootstrap과 app 키를 분리한다. app은 격리/최종 두 bucket의 Read/Write만 가지며 정책으로 DeleteObject/DeleteObjectVersion/PutBucketPolicy/DeleteBucket/ListBucket을 거부한다. control bucket 접근·익명 요청·잘못된 키를 검사했다. 서버 측 개별 기관/파일 권한은 **아직 없음**; M04B가 담당한다.
- bucket 정책이 모든 권한자의 일반 Put까지 금지하는 WORM 설정은 아니다. app 자격증명을 직접 사용한 쓰기는 가능한 권한이며 어댑터와 서명 헤더가 조건부 쓰기를 강제한다. bootstrap/저장소 관리자는 객체를 변경할 수 있다. 운영 credential 최소 권한·Railway 정책 지원은 M07/O16에서 별도 확인한다.
- fixture는 UUID run prefix와 개별 bucket/key를 **쓰기 전에** manifest에 저장한다. private bootstrap 키 HMAC, 대상 token, 경로/소유자를 확인한 manifest만 정리한다. 전체 bucket 비우기·볼륨 삭제는 없다. 위조 manifest 거부와 중단 후 정상 manifest 재개 정리를 실제 확인했다.
- 초기 준비 중 오류는 안전하게 중단한다. private state나 소유 marker를 임의 수정해 우회하지 않는다. 부분 준비가 남으면 Docker의 소유 label/ID와 private 설정을 확인해 자기 자원만 복구한다. 외부 자료를 임의 채택하거나 기존 환경을 reset하지 않는다.

## 바이트·서명·오류 경계

S3UploadGrant는 기존 `url/expiresAt`에 `method:'PUT'`, `headers:{'if-none-match':'*'}`를 추가하는 **서버 전용 하위 타입**이다. 헤더를 실제 서명에 묶는다. endpoint/bucket/key는 서버 설정과 UUID 경로 규칙으로 제한한다. MIME/checksum/최대 크기는 현재 업로드 포트에서 서명하지 않고 완료 시 실제 바이트로 검사한다. **기존 공용 API DTO/웹이 method/headers를 전달하도록 바꾸기 전에는 production에 주입할 수 없다.** M04B의 최소 계약 확장이 필요하다. 브라우저에는 URL과 단일 작업 헤더만 전달하며 별도 자격증명 설정은 전달하지 않는다. 서명 URL query 자체는 민감정보로 취급한다.

검사 하나의 전체 제한시간20초/연결3초, 동시 검사 최대2개다. 스트림 누적은10MiB까지, 초과·취소·오류 시 body를 destroy한다. 작은 header 구조 검사와 SHA-256은 기존 core를 재사용한다. 최대 두 입력 버퍼와 concat 복사 등 제한된 메모리를 사용하고 임시 이미지 파일은 만들지 않는다. Content-Length/metadata/ETag를 실제 검사의 대체로 쓰지 않는다. ETag는 SHA-256이 아니다.

최종 객체가 이미 있으면 서버 ref 쌍의 해시 metadata와 실제 크기·MIME·구조·SHA를 다시 확인한다. metadata만 같다는 이유로 성공하지 않는다. 격리를 읽어 검증한 그 버퍼를 `If-None-Match:*`와 checksum 헤더로 final에 쓴다. 재조회·CopyObject로 격리의 나중 바이트를 확정하지 않는다. SDK 자동 재시도는1회 설정(추가 시도 없음), 조건 실패에 일반 Put fallback 없음. 응답 유실은 read-only 재확인으로 동일 ref/내용이 검증될 때만 성공으로 수렴하고, 확인 불가면 저장소 장애다. 파일 검증 실패(`MISSING/SIZE/MIME/HASH/STRUCTURE/DIMENSIONS`)와 저장소 장애(`media:storage_unavailable`)를 구분한다.

잘못된 인증/권한/네트워크 오류를 MISSING으로 바꾸지 않는다. SDK 원문·서명 URL·본문을 로그/오류로 반환하지 않는다. 명시 server endpoint만 사용하고 redirect를 따라가지 않으며 원격은 HTTPS, 로컬 HTTP는 명시127.0.0.1만 허용한다. 전역 TLS 검증 해제 없음. `close()`는 진행 요청을 취소하고 SDK 연결을 닫는다. 실제 원격 TLS 검증은 하지 않았다.

어댑터는 확정 객체를 삭제하지 않는다. DB 확정 실패 뒤 이미 저장된 객체를 지우는 보상은 하지 않으며 DB/S3의 부분 완료·재확인·고아 자료 관리 책임은 M04B/M06에 있다. 논리제거/로그아웃으로 기존 서명 URL을 즉시 회수할 수 있다고 주장하지 않는다.

## M04B 설계 인계 — 아직 구현하지 않음

현재 `StoredObjectRef`는 S3를 허용하지만 `contracts/footprints.ts`의 footprint object는 SUPABASE_STORAGE만 허용한다. `footprints/input.ts`는 `row.object`를 포함한 snapshot 전체를 canonical JSON SHA-256으로 만든다. `ai/input.ts`의 전체 입력에는 이 footprint input 및 선택 결과가 포함된다. 따라서 **기존 provider/bucket/objectPath를 S3로 치환하면 내용이 같아도 기존 hash가 달라진다.** 이번에는 해당 계약·스냅샷·해시를 수정하지 않았다.

P69의 다음 구현안을 제안한다.

1. 기존 파일 ID와 버전된 논리 참조는 불변으로 보존한다. 물리 위치만 서버 registry로 찾고 snapshot 작성에는 원래 논리 참조를 사용한다. 이전 파일도 먼저 실제 checksum 검증을 통과한 위치만 활성화한다.
2. registry 후보 열: 기관/파일 ID, 논리 참조 버전·원본 ref/내용 checksum, 위치 개정, provider·서버 설정 식별자·bucket/key, 검증 상태/시각·이전 manifest 식별값. URL/credential은 저장하지 않는다. 위치 변경 이력은 덮어쓰지 않고 제한 migration/API 역할로 관리하며 기관/파일/내용 일치·유일 제약을 둔다. 구체 schema/GRANT는 M04B에서 설계·검증한다.
3. 기존 v1 snapshot/hash 계산을 보존한다. 신규 S3 파일은 별도 버전의 안정 ID 참조를 정의하고 v1/v2 생성·비교/선택 규칙을 명시한다. 단순 물리 위치 개정은 분석 입력에 넣지 않는다. 내용/checksum·품질·슬롯·원답/방문·선택한 분석 결과 변경은 기존 STALE 원칙을 유지한다. 기존 분석/AI 결과·최종본은 재작성하지 않는다.
4. 다운로드/완료 시 D30(같은 기관 활성 직원 조회, 관리자/현재 담당자 변경)과 공개 링크의 상담/허용 파일 범위, 직원·기관 상태, 삭제/종결 상태를 확인한다. 안정 ref가 같아도 다른 기관의 위치를 연결하면 거부한다.
5. 기존 직원→상담→링크/media 잠금과 요청 키/버전을 조사·유지한다. 예약 transaction 종료 → S3 검증/조건부 저장 → 새 transaction에서 현재 권한/상태/만료/version 재확인 → READY/품질·슬롯/감사 확정을 분리한다. DB 행 잠금 안에서 저장소 호출하지 않는다. 응답 불명·동시 완료·저장 후 DB 실패·삭제/담당 변경 경합을 실제 HTTP+DB+S3로 재현한다.
6. 합성 legacy ref/파일로 위치 이동 전후 footprint/AI 전체 hash, CURRENT/STALE, 이전 최종 개정/인쇄 내용 불변을 확인한다. 기존 Supabase 객체 export·복사나 실제 이전은 별도 승인 후 M08이다.

## 이번 검증과 미실행

| 구분 | 이번 결과·검증 방법 |
| --- | --- |
| 실제 S3 | `s3:check` **27시나리오**. 실제 익명/키/서명/만료·크기/형식/구조/hash·읽기·정확한 바이트·동시 Put·재시도·실패·정리. 8개 경쟁 Put 중 성공1/412거부7, 어댑터 두 경쟁 완료도 같은 내용 보존 |
| 실제 S3+실패 주입 | 위27에 포함한 proxy6개: GET 후 격리 교체, 실제 Put 저장 뒤 응답 소켓 단절, 저장 전 단절, 읽기503, timeout, close 취소. 각 자기 객체와 전송 횟수 확인. 완료 응답을 코드에서 폐기한 별도 재전송 시험과 실제 응답 연결 단절 시험을 구분 |
| 대상/복구 | 소유 attestation 단위3, 실제 manifest 변조 거부·정상 manifest 재개는27에 포함. 자동 정리/프로세스 종료와 중지·재개 확인. 소유 단위 검사와 실제 Docker/S3 검사는 별도 |
| 실제 Chrome | **155.0.8059.82, 8시나리오**. 허용 출처 PUT/preflight·GET/합성PNG 렌더, 타 출처 GET/PUT·미허용 헤더 거부, 만료 오류, 요청 시작 전 AbortError, DOM/영구 저장소 secret 비노출. screenshot 실제 확인. 진행 중 네트워크 취소는 위 proxy 시험이며 browser abort와 동일 증거 아님 |
| SDK wire 대역 단위 | adapter15: ref/endpoint/TTL·청크 크기/Content-Length·검사 바이트·소유/재시도·오류/redirect·timeout/close·조건 미지원·동시 메모리 상한. 실제 S3 서버 검사를 대체하지 않음 |
| 전체 회귀 | `npm test` **1,208 통과**(아래 구성), 타입·린트·기존/Node 웹 build·Node production build·번들 비밀값·import/core 경계·postgres patch·Deno 호환 검사 통과. production HTTP/미연결 상태/시그널 종료도 전체 API43에 포함 |
| 의존성 보안 | npm audit: 기존5(높음4/보통1: miniflare/sharp/source-map-js/undici/wrangler), 신규 SDK 관련 항목 없음. 자동 upgrade 없음. 모든 취약점 해결/보안 보장은 아님 |

전체 구성: API43 + web499 + core329 + contracts110 + questionnaire34 + server-adapters23 + Auth PoC 단위5 + storage 도구3 + script154 + PG 도구 단위8 =1,208. 개별 재실행·실제 S3/Chrome 수치를 전체에 다시 합산하지 않는다. 이전 M03D1,188 등은 이번 수치로 재사용하지 않았다.

초기 검증에서 Seaweed 자격증명 설정 필드와 bucket policy의 principal 형식 차이를 실제 권한 검사로 발견해 수정했다. SDK proxy의 Host 보존 오류, TypeScript 설정/타입·finally lint·CLI 변환 실행 옵션 누락을 고친 후 재검증했다. import 누락은 실패 테스트 후 보강했다. Deno/npm audit의 sandbox DNS 실패는 허용된 재실행으로 검증했다. 이 중 도구 설정 오류를 제품 분석 실패나 실제 Railway 결함으로 보고하지 않는다.

**미실행:** 기존 Supabase DB/Storage·Auth 실제 통합, PG migration/reset/seed·pgTAP/Data API, M03 Auth26/계정29 및 M02 PG45/DB25+3, cron/작업 SQL, 실제 Railway/TLS/원격 정책·분산 부하·백업/복원·실제 파일/분석. 이번에 공용 Auth/SQL/pool/production 조립을 바꾸지 않아 DB 통합을 반복하지 않았다. 기존 media/core·계약 단위와 production 미연결/종료 및 Deno compile만 회귀했다. 기존 스택의 cron/진행 작업 건수는 조회하지 않았으며 과거0건을 이번 결과로 쓰지 않는다.

## RM/AT 담당 범위와 완료 판정

| 항목 | 이번 확인 | 남은 담당/차단 조건 |
| --- | --- | --- |
| RM-04, AT-10 파일 | 로컬 저장소 격리·검증 바이트·조건부 쓰기·서명/CORS | M04B 직원/공개 링크·READY·실제 기관 권한·예약/삭제 경합 |
| AT-11 좌우/품질/상태 | 기존 계약/단위 회귀; 파일 저장을 분석 성공으로 바꾸지 않음 | M04B 좌우/품질/슬롯·분석 입력 연결 |
| AT-23·27 | 저장소 무서명 접근 거부·짧은 서명; D30 규칙은 유지 | M04B 현재 계정/기관/담당·공개 링크·삭제/기발급 TTL 업무 검사 |
| AT-26 | 실제 제한 저장소 키의 금지 연산, 소유 attestation | DB/Data API 검사 대체 아님. M04B API/DB 경계, M07 Railway 권한 |
| 분석 hash/최종 개정 | 기존 입력/hash·원본 변경 없음, P69 설계 | M04B registry/버전 비교·CURRENT/STALE·과거 인쇄 실제 통합 |
| 전체 업무/복구 | 아직 미실행 | M06 재시작·DB/파일/키 백업/복원 |
| 실제 Railway | 공식 문서 조사만 | M07 조건부/체크섬·URL/CORS·HTTPS·권한/주소 방식 실제 시험 |
| 실제 이전/운영 보호 | 미승인·미실행 | M08/O16 실제 inventory·파일/키/manifest·최종 동기화·복귀·보호 결정 |

M04A의 로컬 저장소/어댑터·동시 쓰기/재시도·브라우저/정리 조건을 충족했다. **M04는 IN_PROGRESS, M04B는 미착수**다. 운영 결정을 로컬 검증의 선행으로 만들지 않았고 후속 게이트도 삭제하지 않았다.

## 종료 보존

자기 fixture만 개별 삭제하고 manifest0·세 bucket 객체0·CORS 원복을 확인했다. 객체 API 기준의 정리이며 보존한 볼륨의 물리 파기·압축 완료를 뜻하지 않는다. Chrome/harness/proxy/시험 프로세스와 임시 profile·검사 screenshot/로그를 정리했다. 로컬 S3는 중지·재개·검사 후 중지했고 bucket/policy·volume·private 재개 설정을 보존했다. private state/credentials/config는 **영구 로컬 재현 설정**으로 남으며 임시 검증 자격증명과 구분한다. 삭제하지 않은 이 설정을 ‘비밀 파일0’으로 보고하지 않는다. 기존 Supabase/Vite와 중지된 기준 PG/Auth PoC·DB/계정/파일/설정은 보존했다. 커밋·원격 변경·기존 볼륨 삭제 없음.
