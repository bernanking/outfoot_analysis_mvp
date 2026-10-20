# M04B Node 파일 업무 · 2026-10-17

## M05 인계 반영 · 2026-10-17

[Node Worker 구현·검증](33_NODE_WORKER_LOCAL.md)에 현재 권한/삭제·v1/v2 입력·registry 물리 위치와 hash 분리·불변 원본을 연결했다. 실제 업무 업로드 v2와 별도 합성 legacy v1을 Worker가 실행하며 위치 변경 뒤 CURRENT, 방문/품질 변경 뒤 STALE, 공급자 대기 중 파일 교체·삭제·최종확정 경계를 검사한다. 현재 mock은 바이트를 읽지 않아 Worker에 S3 자격증명을 주지 않는다. 아래 M04B 종료 당시 수치·M05 대기 기록은 보존하며 최신 결과는 M05 문서에서 구분한다. M06 전체 흐름/복원·M07 Railway·M08/O16 실제 이전·운영 보호는 남는다.

상태: **M04B DONE, M04 DONE — 로컬 파일 전환 범위**. M04A의 이전 수치와 합산하지 않는다. 실제 Railway·실자료 이전·O16 승인·M05 Worker는 수행하지 않았다. 다음 M05는 대기한다.

## 연결과 보존 경계

| 값/흐름 | 기존 의미 | M04B 구현 | 후속 책임 |
| --- | --- | --- | --- |
| 파일 ID·기관/상담·checksum | 업무 원장, 불변 내용 식별 | 그대로 유지, 브라우저 위치/검증값 주입 거부 | M08 승인된 inventory/mapping |
| 기존 v1 object | SUPABASE_STORAGE + outfoot-media + objectPath, 입력 hash에 포함 | DB/스냅샷/정규화를 치환하지 않고 resolver가 활성 위치 해석 | 실제 legacy 파일 이전은 미수행 |
| 신규 object | v1은 S3 불허 | media-ref-v2, provider S3, **논리** bucket outfoot-media-v2. footprint-input-v2 명시 | M05 두 입력 버전 실행·검증 |
| 위치 | 기존 참조와 물리 bucket이 결합 | file_storage configurations/locations/activations. 검증 위치·개정 추가만 허용 | M08 실제 이전 도구/승인 |
| 준비→전송 | Supabase 서명 PUT | 예약 한 건의 Node JSON/base64 전송, 직접 S3 PUT 권한 미발급 | M06 부하·M07 HTTPS/proxy |
| 검사→최종 객체→READY | DB와 Storage 별도 | 실제 바이트 검증/조건부 final Put → 별도 verifier 증거 → 업무 READY 트랜잭션 | M05 작업 결과 경합·M06 전체 흐름 |
| 원본 조회 | D30 및 링크 한정 | 현재 권한 재확인→registry→최대60초 signed GET | 기발급 URL은 TTL까지 남을 수 있음 |

기존 v1 스냅샷에는 기본값을 추가하지 않는다. 신규 v2는 물리 endpoint/bucket/configuration ID/위치 개정이 아닌 논리 참조만 hash에 포함한다. 동일 바이트의 위치 변경은 파일/상담 version·분석 원본을 갱신하지 않는다. 내용·checksum·품질/슬롯·원답/방문·선택 분석 결과 변화는 기존 전체 입력 비교에 남는다. 알 수 없는 버전·미검증/누락 매핑은 성공/CURRENT로 대체하지 않는다.

과거 최종 개정과 고객 안내 DTO는 저장 당시 내용이다. 합성 legacy 파일의 실제 S3 재배치 후 v1 발도장/AI 전체 snapshot·hash·CURRENT와 인쇄 DTO 불변을 검사했다. 품질 변경은 두 분석을 STALE로 만들고 기존 초안 확정을 거부했다. 시험용 작업의 FAILED는 서버 전용 합성 이력 주입이며 Worker/공급자 실행 성공이 아니다. 보류 별도 종결은 실제 업무 API로 저장·확정·개정했으나 일반 케어 확정 E2E나 임상 승인으로 세지 않는다.

## 업로드 상한과 API

기존 P78의 presigned PUT은 과대 격리 저장을 허용한다. M04B 업무 경로는 이를 사용하지 않는다. 대안인 presigned POST/저장소 정책은 Railway 지원이 미검증이고, Node의 제한된 경로는 현재 로컬에서 정확한 바이트 상한을 검증할 수 있어 채택했다(P79 구현 선택).

- 직원: POST `/api/v1/consultations/:id/media/transfer`, `{mediaId,base64}`.
- 공개 링크: POST `/api/v1/public/questionnaire/media/transfer`, `{token,mediaId,base64}`. 토큰은 기존 JSON body 규칙을 유지한다.
- 기존 예약 응답에 선택 필드 `transport: NODE_JSON`을 추가한다. Node 웹은 이 표시 없는 업로드 grant를 거부하고 자기 API 경로만 구성한다. 기존 Supabase 응답/PUT 소비자는 유지한다. 일반 JSON 상한은 늘리지 않았다.
- 전송 wire JSON은 **14MiB**, 실제 디코딩 바이트는 **10MiB**. 스트림을 읽으며 wire 상한을 적용하고 canonical base64/예약 size/실제 SHA-256·MIME·컨테이너 구조·해상도를 검사한 뒤에만 S3에 쓴다. File.size나 Content-Length만으로 판단하지 않는다.
- 본문 읽기20초, Node 요청30초·헤더10초, 프로세스당 전송 최대2건. S3 adapter의 검사/전송도 최대2건·작업20초. 초과/중단은 스트림·AbortSignal·SDK 자원을 정리한다. 종료는 새 요청 수락 중지→최대5초 HTTP 정리→각 pool/SDK 정리다.
- JSON/base64는 인코딩 약4/3 크기이며 문자열·디코딩 버퍼·검증 버퍼가 겹친다. 무제한 버퍼/임시 디스크는 사용하지 않지만 RSS 정밀 상한·다중 프로세스 전체 제한/장시간 부하는 M06/M07 검증이다. 이 로컬 상한을 운영 DoS 방어 완료로 표시하지 않는다.
- 전송 성공은 PENDING 유지다. 완료 API가 다시 검사한 정확한 바이트를 final에 조건부 저장하며, READY·교체·version·감사까지 커밋한 뒤 등록 완료다. 이미지 검사가 악성파일 전체 탐지·전체 디코딩·실제 분석 정확도를 보장하지 않는다.

예약은 기존30분, Node 전송 권한은 요청마다 현재 세션/링크와 예약 만료로 검사한다. Node에는 별도 S3 업로드 URL TTL이 없다. M04A 저수준 서명 PUT2시간은 별도 harness 검증일 뿐 업무 브라우저에 열지 않는다. 다운로드60초와 예약 만료는 별개다.

## 트랜잭션·권한·부분 실패

Node media 저장소는 기존 직원 잠금 뒤 T15의 기관/환자 identity SHARE 잠금→상담→링크→media 순서를 재사용한다. 공개는 직원 잠금 없이 기관/환자→상담→링크→media다. 저장소 통신 동안 DB 트랜잭션이나 행 잠금을 유지하지 않는다. 앞뒤 트랜잭션에서 현재 직원/기관·담당자·삭제/종결·링크·예약·교체/좌우 슬롯을 확인한다. 이 변경은 Node media 범위이며 다른 기존 업무의 기관 경합 한계를 전부 해결했다는 뜻이 아니다.

`0009_media_locations.sql`과 `0010_storage_configuration_probe.sql`, 역할 `0005_storage_verifier.sql`/`0006_storage_schema.sql`을 추가했다. 원본 Supabase 이력과 적용된0001~0008/역할0001~0004는 변경하지 않았다. 0005 적용 뒤 owner의 schema 생성 권한 부족을 확인해 별도0006에서 schema 소유를 준비했다. 적용 이력과 checksum은 기존 ledger로 검증한다.

- `outfoot_storage_verifier` NOLOGIN + 별도 제한 `outfoot_storage_connection`: 명시 설정/검증 기록 함수만 실행. 업무 API 연결과 비밀값 분리, pool1·connect3초·statement5초·lock1초·종료2초.
- `outfoot_api`: 위치 기록·직접 표 쓰기·relocation·owner/verifier 전환 금지. 기존 서버 검증 증거를 READY 트랜잭션에서만 활성화하고 resolver로 읽는다.
- `outfoot_storage_relocator` NOLOGIN: 합성 이전 검사에서만 사용. 실자료 이전/HTTP 관리자 기능은 없다. 실제 바이트 확인을 수행하는 신뢰 서버 증거와 현재 개정 CAS가 필요하다.
- 위치/활성화/configuration은 RLS·최소 GRANT·immutable trigger, 함수는 고정 owner/빈 search_path/PUBLIC EXECUTE 철회. payload·키·서명 URL·임의 endpoint는 DB에 저장하지 않는다. 물리 bucket/key와 설정 식별자만 저장한다.

S3 final Put과 verifier 증거는 업무 READY와 별도 커밋이다. READY나 감사 실패 시 활성화/교체/version/감사는 롤백되지만 final과 검증 증거는 남을 수 있다. 같은 예약의 완료 재확인으로 동일 원본을 재사용한다. 만료/삭제/권한 상실이면 파일을 강제로 READY로 만들지 않는다. 최종 객체를 삭제하거나 새 예약을 자동 생성하지 않는다. 명시적 새 예약과 서버 운영자의 보존/복구 판단은 별개이며 범용 고아 수집기·파기·Worker는 없다.

HTTP 응답 유실과 PostgreSQL COMMIT 확인 응답 단절을 별도로 재현했다. COMMIT 뒤 오류가 반환돼도 DB READY/감사는1건이며 동일 완료 재전송으로 확인한다. DB 접속 오류를 미저장으로 단정하거나 쓰기를 자동 재실행하지 않는다.

## 설정·준비·재현

기존 Supabase DB/Storage/.env를 읽거나 바꾸지 않는다. Docker CLI는 로컬 도구에만 있고 production 진입점에는 없다. 새 패키지는 도입하지 않았다. SDK3.1152.0·SeaweedFS4.48·Better Auth1.7.10·postgres3.4.9/패치를 유지한다. 기존 버전/라이선스·플랫폼 공식 근거는 [M04A](31_S3_STORAGE_LOCAL.md#기술-선택-p78과-공식-근거)다. 이번에 실제 Railway 지원을 새로 확인한 것은 아니다.

```sh
npm run pg:up
npm run s3:up
npm run pg:prepare-auth
npm run media:prepare-node
npm run build
npm run web:build-node
npm run api:build
npm run media:check-node
npm run media:check-browser
# DB 검사는 순차 실행
npm run pg:test
npm run pg:test-api
npm run auth:check-node
npm run auth:check-accounts-node
npm run auth:check-archive-node
npm run s3:check
npm run s3:check-browser
```

`media:prepare-node`는 두 대상의 container/volume/cluster/marker/동적 포트를 기존 소유 확인 장치로 검증한 뒤 설정 등록과 제한 연결 계정을 준비한다. private `.local/postgres-m02a/storage-config.json`은 재개용0600 파일이며 출력하지 않는다. 시작 시 자동 DDL·bucket 생성·seed·registry 수입은 없다.

production 선택 설정 `OUTFOOT_STORAGE_CONFIG`에 이 private 파일 **경로**를 제공한다. 기존 OUTFOOT_DATABASE_CONFIG·OUTFOOT_AUTH_CONFIG·합성 전화번호 보호 설정과 함께 사용한다. 실제 포트 변경 후 도구로 재개 설정을 새로 확인한다. 운영용 값/TLS를 복사 승인한 것이 아니다. 일반 서버가 Docker나 이전 Supabase 설정으로 fallback하지 않는다.

health의 Storage CONFIGURED는 현재 DB identity/제한 역할·함수·등록 설정과 두 버킷의 제한 GET 접근 확인이다. health는 파일 쓰기/listing을 하지 않으므로 실제 Put 권한/조건부 내구성 보장은 별도 업로드 검사에 있다. 설정 오류/연결 실패는 시작 실패 또는 NOT_CONNECTED다. `/ready`는 Worker가 없으므로503, `businessReady=false`를 유지한다.

웹 signed GET을 Blob으로 읽으므로 최종 버킷은 정확한 웹 origin의 GET CORS가 필요하다. production은 CORS를 자동 변경하지 않는다. CSP connect-src는 신뢰 서버 설정의 S3 origin 하나만 추가하고 브라우저 쿠키/Authorization/질문지 토큰은 S3에 보내지 않는다. 테스트만 자기 CORS를 임시 구성 후 원복한다. CORS는 비브라우저 접근 인증이 아니다.

## 이번 검증과 발견한 문제

| 검사 | 이번 결과/증거 성격 |
| --- | --- |
| 전체 테스트 | **1,216**. API43·웹502·core331·계약113·질문지34·server-adapters23·Auth PoC5·Storage 도구3·script154·DB 도구8. 기존1,208 및 부분 재검사와 합산하지 않음 |
| M04B 실제 Auth/PG/Node HTTP/S3 | **34 시나리오**. 예약/전송/READY/조회·권한/좌우·제출·중복·v2·상한/취소/20초·실패/경합·legacy 해시·최종 개정 |
| M04B Chrome | **16 시나리오**, Chrome155.0.8059.82, production JS+Vue·실제 파일 선택/렌더링·교체/품질/제거·공개 링크·초과/취소/합성 만료·응답 유실·조회 실패·늦은 이미지·로그아웃/직원 비활성화 |
| M04B production 종료 | **2 시나리오**: 진행 중 본문 수신 SIGTERM·잘못된 verifier 설정 시작 실패, 프로세스 종료 |
| M04A 실제 S3/Chrome 회귀 | **27 / 8**. SDK/네트워크 실패 주입과 실제 S3, 실제 CORS·만료/취소를 구분 |
| PostgreSQL | **45** SQL 합성/최소 권한/작업 상태/복구, 실제 Worker 성공 주장이 아님 |
| DB/production | **25 + 기본3**. 실제 Node/Deno SQL projection 비교·DB pool·production 종료 |
| Auth/계정관리/archive | **26 / 29 / 32** 실제 새 PG/Auth/HTTP 회귀. 실계정/과거 사건 이전 아님 |
| 타입·린트·빌드·비밀값·경계·패치·Deno·diff | 모두 통과. 기존/Node Vue 빌드와 실제 production Node JS 시작을 각각 확인. 새 DB를 이전 Supabase Data API 검사로 세지 않음 |

이번에 발견·수정한 문제: 긴 base64의 중첩 정규식 stack overflow(선형 검사와 실제10MiB 경계 테스트), 검증 fixture의 서버 종료 API 오용, 기존 SQL 회귀 fixture의 READY 증거 누락, 공개 브라우저 도구의 사진 단계 이동 누락, 감사 검증 열 이름 오류. 14MiB 초과 후 닫힌 keep-alive를 재사용하던 동시 전송 시험은 독립 소켓으로 수정했다. 테스트를 통과시키려고 운영 상한·검증 조건을 낮추지 않았다.

실패 주입은 자기 자료에만 제한했다. READY/audit 제약 실패는 DB 롤백, 실제 HTTP socket 단절과 PostgreSQL wire COMMIT acknowledgement 단절은 별도 검사다. Chrome Fetch 응답 폐기는 브라우저 오류 처리 시험이며 DB wire 단절과 같은 증거로 세지 않는다. Storage 이후 DB 전 단계에 합성 verifier 대기를 넣어 담당 변경·기관 비활성·삭제·직원 중지·링크 폐기/제출을 경합시켰다. 최종 객체는 남고 READY/활성화는 거부됨을 확인했다. 동일 원본의 동시 교체 완료는 하나만 성공/나머지409이며, 위치 개정 동시 CAS와 다운로드는 내용·hash를 보존했다.

Chrome 만료 검사는 자기 PENDING 예약의 시각만 제한 트랜잭션에서 이동한 합성 시간 주입이다. 원본 보호 trigger는 트랜잭션 안에서 복원하고 운영 제약을 바꾸지 않았다. 전송 중 취소는 Chrome 요청 일시 정지→상담 이동으로 재현했으며 저장소 연결 단절 시험과 구분한다. 마지막 추가 검사는 애플리케이션 코드를 바꾸지 않고 검증 도구만 보강했다. 이전32/Chrome12와 최종34/Chrome16을 합산하지 않는다.

추가 검증 재기동에서 동적 PostgreSQL 포트 변경 뒤 `pg:prepare-auth`를 빠뜨려 fixture 로그인 준비가1회 실패했다. target identity는 일치하고 Auth/API 설정 포트만 불일치함을 비밀값 없이 확인했으며, 문서의 재개 순서대로 설정 갱신 후34/16 검사가 통과했다. 실패한 준비는 통과 수치에 포함하지 않고 자기 자료 자동 정리를 확인했다.

합성 legacy 이력은 직접 준비했고 v1/AI 입력·분석 원본은 재작성하지 않았다. 신규 작업은 요청 API로 만들되 종료 상태는 합성 주입했다. 정상 Worker 실행/분석 결과 저장과 파일 완료·최종확정의 경합은 M05/M06에서 확인해야 한다.

미실행: 기존 Supabase DB의 pgTAP/Data API/reset/seed/실제 Storage 호출, 실제 Railway·원격 HTTPS/proxy·운영 키, 실자료/실계정 이전, 실제 분석/OpenAI/유료 호출, 장시간/복원·다양한 브라우저·물리 인쇄. 기존1,208/이전M03 수치를 재사용하지 않았다. 기존 의존성 공지는 이번 npm audit에서 **5건(high4/moderate1)**이며 신규 패키지 없이 유지, 자동 업그레이드하지 않았다.

## 검수·이후 게이트

| 기준 | 이번 담당 범위 | 남는 범위 |
| --- | --- | --- |
| RM-04, AT-10 | 실제 파일 검증·업로드 상한·기관/링크·정확한 바이트·registry | Railway 실제조건부/checksum/권한 M07, 운영보호 O16 |
| AT-11 | 좌우·품질/슬롯·교체·미제공/상태 분리·v2 원본 | 실제 발도장 측정 T11/T12, M05 작업 통합 |
| AT-23/27 | 현재 직원/기관·D30 읽기/변경·삭제/링크·S3 후 재확인 | 기발급 URL은 잔여 TTL, 원격/다중 환경 M07/T17 |
| AT-26 | 제한 API/verifier/relocator·원본 변조/승격·익명 S3 차단 | 기존 Data API 횟수 재사용 금지, 원격 설정 M07 |
| 분석/AT-15·18·34~37 | legacy snapshot/hash·CURRENT/STALE·품질 변경 확정 거부·고객 DTO 불변 | M05 실행/결과 저장, M06 전체 흐름/복수 페이지 인쇄·복원 |
| M06 | 로컬 전송/메모리 상한 기반 인계 | 전체 업무·복수 프로세스·재시작·DB/객체/키 복원 |
| M07/M08/O16 | 미확인/미승인 상태 유지 | Railway 실제지원·HTTPS/CORS·운영 설정, 실제 파일 이전/최종 동기화/독립 백업·리전·at-rest 승인 |

M05는 registry resolver·D30 현재 권한/삭제 경계·v1/v2 전체 입력 비교·불변 원본을 재사용해야 한다. 위치만 바뀐 것을 새 입력으로 보거나, 실제 입력 변화/미비교 버전을 CURRENT로 간주하면 안 된다. 기존 SENDING/OUTCOME_UNKNOWN·lockToken·임대 규칙은 변경하지 않았다. M05는 이번에 시작하지 않는다.

## 정리

자동 검사는 소유 확인된 두 기관/계정/상담과 HMAC manifest의 개별 객체만 정리한다. SQL 실패 주입 trigger/constraint는 finally에서 제거한다. 서버/S3와 DB의 원래 볼륨은 삭제하지 않는다. interrupted fixture는 `npm run media:check-node -- --recover`가 동일 manifest와 소유 기관을 대조할 때만 정리하며, 임의 버킷 비우기는 하지 않는다.

최종 읽기 전용 `node --experimental-transform-types --no-warnings db/postgres/tools/check-media-clean.ts` 검사에서 자기 합성 기관·locations/activations·AI/발도장 작업·비활성 trigger·실패 constraint/function·runtime 연결 모두0, 두 자체 bucket 객체0/CORS 규칙0, 임시 설정·HMAC manifest·fixture 디렉터리0이었다. 중단 시험에서 남은 임시 Auth 설정1개는 파일 소유/mode·fixture 구조·종료된 loopback endpoint를 확인한 뒤 제거했다. 재개용 DB/API/Auth/Storage 설정은0600 private 파일로 보존했다.

`npm run pg:stop`, `npm run s3:stop` 후 기준 PG와 S3는 중지, Auth PoC도 계속 중지다. PG는 exit0, S3는 기존 도구의10초 stop 뒤 exit137로 종료됐으므로 S3의 정상 종료/쓰기 내구성 검증으로 보고하지 않는다. 정리 전에 자기 객체/진행 연결0을 확인했으며 volume/bucket/설정은 삭제하지 않았다. M06 재시작/복원·M07 실제 서비스 내구성 검증에 이 제한을 넘긴다. 검증 Node API의 진행 요청·SDK/pool 종료는 위 production2건에서 별도로 통과했다.

기존 Supabase 컨테이너와 Vite/함수 프로세스는 유지했다. 기존 Supabase cron은 이번 재조회하지 않았고 새 PG에는 cron/Worker를 연결하지 않았다. 새 PG의 QUEUED/RUNNING은0이다. 원격/실제 자료 변경·기존 DB 초기화·커밋/푸시는 없었다. 정리 실패나 실행 중 검증 프로세스 잔여는 없다. 문서의 로컬 링크 대상350곳과 신규 anchor·`git diff --check`, 원본 Supabase migration 변경 없음도 대조했다.
