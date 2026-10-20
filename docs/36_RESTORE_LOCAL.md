# M06C 독립 합성 백업·복원 검증

상태: **M06C DONE — 로컬 독립 합성 복원 범위**(2026-10-18). 부모 **M06 DONE — 로컬 통합·Docker·독립 복원 검증 범위**. M06A/B의 기존 완료 증거는 보존한다. 이번 작업은 로컬 합성 복원이며 Railway 배포·운영 재해복구·실자료 이전 승인이 아니다. [작은 실행 계획](plans/2026-10-18-m06c.md).

## 범위와 구현

`tools/container-local/target-factory.ts`는 기존 M06A 대상을 보존하면서 `source`, `restore`, `history` 세 고정 대상을 제공한다. 임의 endpoint·dump·디렉터리를 받지 않는다. 기존 `target.ts` 인터페이스는 유지한다. `restore-suite.ts`/`restore-manifest.ts`는 백업·명시적 복원·검증·실행 허용을 나눈다. 별도 HTTP 복원 경로, 앱 자동 DDL/seed/복원, 새 패키지·업무 SQL·migration은 추가하지 않았다.

원본 `.local/container-m06a`와 복원 `.local/restore-m06c`, 보강 복원 `.local/restore-m06c-history`는 각기 다른 project/network/PG system identifier/S3/6 volumes/0600 private 신원을 가진다. 실제 포트는 상태 도구가 확인하며 고정하지 않는다. 소유 token·컨테이너 ID/이미지/label·네트워크·볼륨·compose checksum·실제 PG system identifier를 대조한다. 기존 M02A/M04A/PoC/Supabase의 볼륨·자료는 연결하지 않았다.

| 포함 | 보존/복원 방법 | 실행환경과의 구분 |
|---|---|---|
| 업무·Auth·감사·archive·수입 원장·세션 | custom PG dump의 schema/data/owner/ACL, 39개 테이블의 개수/내용 fingerprint | 원본 `outfoot_control` 신원은 제외. role ledger만 별도 재현 |
| 업무 migration 11개·role migration 7개 | 파일명/순서/SHA-256와 적용 시각 원장 대조 | baseline을 dump 위에 재실행하지 않음 |
| 암호문·조회 해시 | 기관/환자 UUID·AAD와 두 합성 키 유지 | 암호화 키와 조회 키를 각각 검증; 접속 비밀번호와 다름 |
| 업무 UUID/Auth ID·기관·역할·담당 | 원래 관계와 비밀번호 해시를 그대로 복원 | 새 fixture 계정 생성으로 로그인 검사를 대신하지 않음 |
| 원답·방문/파일 개정·snapshot/hash·결과·최종 개정·삭제·감사 | ID/내용/관계와 불변 trigger 보존, 실제 API/브라우저 조회 | 과거 사건을 새 로그인으로 수입하지 않음 |
| S3 quarantine/final 객체·과거/교체/제거/삭제 참조 | 소유 기관 prefix의 실제 바이트·SHA-256·DB registry 대조 | 같은 bucket/key namespace를 독립 endpoint에 재현. snapshot 치환 없음 |
| 합성 보호 키/Auth secret | 별도 0600 artifact, 일반 manifest에는 용도/버전/필요 여부와 파일 checksum만 | 새 PG/S3 접속 자격증명·TLS·클러스터 신원은 대상에서 생성 |

dump에는 합성 비밀번호 해시·세션이 들어 있으므로 민감 산출물이다. Git/이미지/웹/일반 문서에 포함하지 않는다. 이번 백업은 소유 객체를 quarantine까지 포함했지만 미완료 예약·DB 미확정 최종 객체를 READY로 승격하지 않는다. 운영 고아 객체·보존/파기 정책은 정하지 않았다. 복원 대상에 기존 자료가 있으면 `--clean`, DROP, bucket 비우기로 처리하지 않는다.

## 일관성·무결성·재시도

API 쓰기 중지와 Worker 신규 선점 중지/drain 뒤 백업 cutoff를 기록한다. 중단 시험의 NOT_SENT/SENDING 상태는 그대로 둔다. DB dump와 파일 목록은 하나의 트랜잭션이 아니므로 쓰기를 정지한 상태에서 전후 DB inventory가 같은지 비교한다. 서명된 완료 manifest에는 배치·원본 신원·이미지·cutoff/완료시각·migration·상대 경로/크기/SHA-256·파일 위치·키 요구가 연결된다. 모든 artifact를 확인한 뒤에만 COMPLETE가 된다.

manifest HMAC는 이번 도구의 private 소유 근거이며 외부 제공자의 진위나 운영 백업의 안전성을 증명하지 않는다. checksum 역시 내용 일치 근거다. 경로 순회·심볼릭 링크·다른 배치/키·변조·미완료·누락을 거부한다. 고정 PostgreSQL 17.11 이미지/실제 서버 버전과 호스트/대상 가용 공간을 쓰기 전에 확인한다. 용량 확인은 작은 합성 묶음의 사전 검사이며 운영 용량 보장이 아니다.

복원은 소유/독립/빈 대상 확인 → full dump와 필요한 역할 GRANT를 한 DB 트랜잭션으로 적용 → 영구 restore receipt → 조건부 객체 복사 → 전체 검증 → 대상 세션 폐기 → API만 허용 순서다. 파일 복사는 부분 완료가 가능하며 같은 내용의 객체만 재사용한다. 이미 적용된 배치/내용은 receipt로 확인하고 다른 내용은 충돌로 거부한다. COMMIT 결과 불명을 미적용으로 단정하지 않는다. 앱은 복원 도구를 import하지 않는다.

복원 중 발견한 두 작업 이벤트 sequence의 owner 권한 차이를 원본의 SELECT/UPDATE/USAGE와 같게 명시 재현했다. 런타임 권한은 늘리지 않았다. catalog 비교는 NULL ACL의 기본 owner 권한과 명시 ACL, PostgreSQL의 제약식 괄호 정규화를 의미상 동일하게 비교한다. 첫 개발용 M06C-1 묶음은 변경하지 않고 원본 데이터가 cutoff와 같은지 확인한 별도 catalog 증거를 사용했다. 최종 M06C-2 묶음은 정규화한 catalog를 처음부터 포함한다. 현재 도구는 두 형식만 명시적으로 허용한다.

## 키·세션·Worker

복원한 암호문을 합성 AES-GCM 키/AAD로 복호화하고 별도 HMAC 조회 키로 해시를 재계산한다. 키 누락·형식상 유효한 다른 암호화 키·조회 키만 다른 경우를 각각 거부했다. 빈 전화번호나 검색 결과 없음으로 대체하지 않았다.

세션은 원본 그대로 복원됐다는 fingerprint를 먼저 확인한 뒤 **복원 대상에서만** 삭제하고 새 로그인을 요구했다. authVersion/계정 해시는 재생성하지 않았다. 이전 쿠키 거부와 복원 계정의 실제 로그인·현재 권한을 확인했다. 이 절차는 운영 세션 정책이 아니다. snapshot 이후의 초기화/중지/폐기·새 계정·새 감사는 과거 백업에 없을 수 있다.

복원 Worker는 기본 중지다. API 시작·복원만으로 실행되지 않는다. 원본 실행 fence와 복원 `execution.json`의 검증/명시 Worker 허용을 별개로 확인한다. 서비스명을 생략한 Compose start/up/restart도 전체 서비스 시작으로 판단해 차단한다. 명시 재개 검사는 원본 전체 중지를 확인한 뒤 별도 IPC 검증 이미지에서 기존 production runner/polling을 실행했다. 기존 Supabase cron은 호출/변경하지 않았고 현재 상태는 미확인이다.

두 작업 종류마다 원본의 A(NOT_SENT), B(SENDING 커밋 후 호출 전), C(mock 응답 후 저장 전)는 실제 별도 컨테이너 SIGKILL로 준비했다. 복원 전 상태/attempt/lockToken/dispatch와 호출 기록을 보존했다. 복원 A는 재선점 뒤 1회 호출·attempt2, B/C는 OUTCOME_UNKNOWN·추가 호출0, QUEUED는 1회 호출로 수렴했다. 이전 lockToken의 늦은 저장은 거부했다. 복원 대기 중 약62.825초의 실제 retry 시간이 관찰됐고, 임대는 백업/검증 동안 이미 실제 시간으로 만료됐다. 이를 새 120초 임대 경과 시험으로 세지 않는다. 서로 다른 DB 사이의 fencing이나 실제 공급자 중복 과금 방지는 검증하지 않았다.

## 이번 증거와 관찰

| 검사 | 이번 결과 | 증거의 의미 |
|---|---|---|
| 최초 복원 준비/적용 | 실제 pre-COMMIT 실패 시 업무 schema/receipt 전체 rollback, 같은 묶음 재개, 객체 복사 중단/재개, 세션 폐기 전 원본 대조 | 개발 중 부분 재실행을 별도 총건수로 합산하지 않음 |
| 최종 안전 검사 | 7묶음 | 누락/변조/혼합/경로·대상 오인·실제 객체 누락/손상·두 키·버전/권한/원장·전체 서비스 시작 거부 |
| 복원 API | 10묶음 | 실제 Better Auth/제한 역할/전화번호 검색·중복/현재·이전 DTO/삭제 이력/S3/STALE/감사·원본 불변/독립 쓰기 |
| 복원 Worker | 9묶음 | 두 종류 A/B/C/QUEUED와 자동 실행 차단. mock·IPC 호출 기록이며 실제 분석 아님 |
| 보강 독립 복원 | 최종 4묶음 | v1 참조·물리 재배치/hash·교체/제거 이력·cutoff 이후 자료 부재·요청 키·잘못된 registry 거부 |
| Chrome | 9묶음 | 독립 production 웹의 복원 로그인·새로고침·원답/방문·실제 S3 이미지·MOCK/STALE·현재/이전 인쇄 경로·오류/로그아웃·기관 경계 |
| 공통 회귀 | 전체 1,239건, 타입·린트·기존/Node 웹·API/Worker 빌드·Docker 빌드·번들 비밀값/경계/patch·Deno | 신규 대상 도구 단위 3건 포함. 기존 M06B 1,236을 재사용하지 않음 |
| 이미지 | 현재 빌드 이미지 3묶음 | Node24.22.0/arm64, 비root·비밀값 제외·PORT/health·exit0. 다른 아키텍처 미검증 |

첫 묶음은 39테이블/444행/26객체/1,898바이트, 보강 묶음은 39테이블/474행/32객체/2,336바이트다. 행 수는 schema/세션/감사 등 포함 inventory 합계이며 업무 시나리오 수가 아니다. 두 묶음과 부분 검사를 합산하지 않는다.

첫 백업 cutoff는 2026-10-18 01:33:27.688 KST, 보강 cutoff는 21:57:31.359 KST다. 보강 백업은1.5초, 이미 준비된 독립 대상에서 DB/파일/키 검증·세션 폐기·API 시작 명령까지 재개 구간은6.915초였다. 뒤의 readiness/업무/브라우저 검사는 별도다. 최초 인프라 준비·디버깅·검증을 포함한 자동화된 전체 RTO나 단계별 DB/파일 복사 시간은 계측하지 않았다. 첫 백업+원본 전체 중지는27.197초로 관찰했으며 S3 stop 시간을 포함한다. 이 숫자들은 운영 RPO/RTO·무중단 보장이 아니다.

보강 cutoff 1.938초 뒤 업무 API로 만든 별도 합성 환자와 새 로그인 사건은 백업에 없었다. 대상에서 환자 부재를 확인했고, 새 환경의 쓰기는 원본에 반영되지 않았다. 복귀는 새 계정/비밀번호/파일/감사를 대조하고 최종 동기화 또는 전진 복구를 결정해야 하며 주소만 바꾸는 것으로 해결되지 않는다.

초기 도구 실행의 route/DTO/fixture enum 가정과 타입 오류는 수정 후 해당 검사를 재실행했다. S3 재시작 직후 정리 연결 오류는 읽기 준비 확인을 적용해 재개했다. 이전 컨테이너 이미지 ID가 현재 이미지 저장소에서 조회되지 않아 기본 이미지 검사는 실패했고, `--built`로 이번 빌드의 고정 ID를 검사해 통과했다. 기존 컨테이너/볼륨을 제거해서 해결하지 않았다.

M06B의 전체 30분 지속 실행·전체 중단·4+4페이지 PDF 렌더링은 재실행하지 않았다. 업무/인쇄 코드가 바뀌지 않았고 이번에는 복원된 각 개정의 인쇄 경로/데이터 및 오류 시 이전 내용 제거를 확인했다. 기존 Supabase 실스택 DB/seed/cron, 실제 분석/OpenAI, Railway/원격 TLS·원격 복원은 미실행이다.

## 재현 명령과 안전한 재개

아래는 소유가 확인된 빈 검증 대상에서 이번에 실행한 순서다. 기존 source 설정과 볼륨을 유지한다. 일반 앱 명령과 분리하며 임의 dump/접속 인수를 받지 않는다.

```sh
node --experimental-transform-types --no-warnings tools/container-local/restore-source.ts
node --experimental-transform-types --no-warnings tools/container-local/restore-cli.ts backup
node --experimental-transform-types --no-warnings tools/container-local/restore-check.ts
node --experimental-transform-types --no-warnings tools/container-local/restore-api-check.ts
node --experimental-transform-types --no-warnings tools/container-local/restore-worker.ts
node --experimental-transform-types --no-warnings tools/container-local/restore-browser.ts
node --experimental-transform-types --no-warnings tools/container-local/restore-history.ts
# 보강 백업 완료 뒤 준비가 중단됐을 때만, 같은 묶음 확인 후 재개
node --experimental-transform-types --no-warnings tools/container-local/restore-history.ts --resume
node --experimental-transform-types --no-warnings tools/container-local/restore-safety.ts
npm run container:check-images -- --built
node --experimental-transform-types --no-warnings tools/container-local/restore-cleanup.ts
node --experimental-transform-types --no-warnings tools/container-local/restore-finish.ts
```

검사 실패 시 해당 단계에서 중단하고 앱/Worker gate를 유지한다. `restore.sql`은 처리 후 제거하며 DB는 단일 트랜잭션으로 rollback하거나 receipt로 확인한다. 객체 복사 중단은 manifest의 같은 내용만 재사용한다. 완성된 묶음과 다른 배치를 기존 대상에 덮어쓰지 않는다. 정리 완료 후에는 민감 산출물이 없으므로 위 복원 명령을 재실행할 수 없다. 전체 새 검증 회차는 새 소유 세대를 명시적으로 준비해야 하며 보존한 DB/볼륨을 지우는 자동 옵션은 제공하지 않는다.

재개 상태는 `restore-cli.ts status`로 확인한다. 보존 대상의 인프라만 확인할 때 `createContainerTarget`의 고정 slot을 사용하며 `up()`은 PG/S3만 시작한다. `stop()`은 해당 소유 대상만 중지한다. 정리 후 gate는 CLEANED/workerAllowed=false여서 API/Worker의 자동 재개는 거부된다. source의 기존 `container:up/status/stop`은 유지한다. 비밀 파일 내용이나 `compose config`/전체 inspect를 출력하지 않는다.

## 정리·보안·후속 게이트

최종 재확인에서 원본·두 복원 대상 모두 업무/계정/세션/작업/감사/archive/객체/실패 주입0, 업무11·role7 원장/checksum 일치, 각5서비스 exit0·6볼륨 보존을 확인했다. 종료 관찰은 각각25.896초/23.796초/25.843초이며 S3와 PG 중지를 포함한다. 정리 실패는 해결했고 남은 일회 민감 산출물은 없다. 소유 기관 manifest로 개별 객체/행을 정리하며 bucket 전체 삭제·volume 삭제·prune를 사용하지 않는다. 기존 원본6볼륨과 각 독립 대상6볼륨·private 재개 설정·로컬 인증서만 보존한다. 일회 dump/키/해시/세션 사본·시나리오 자격증명·실패 복사본·브라우저 profile/스크린샷·검증 IPC·서명용 일회 키는 정리한다. 일반 삭제는 디스크 안전 삭제/개인정보 완전 파기가 아니다. 재개용 DB/S3 credentials·합성 보호 키는 각각0700/0600 private 경로에 남으며 운영 비밀값이 아니다.

이번 온라인 npm audit는 high4/moderate1(5건)이었다. miniflare/sharp/source-map-js/undici/wrangler 공지와 runtime 제외 경계를 유지하고 범위 밖 업그레이드는 하지 않았다. Docker Scout가 없어 OS 전체 CVE 스캔은 미실행이며 취약점0이 아니다. Node 예정 보안 릴리스·빌드 의존성 및 OS 검사는 M07 배포 전에 판단/조치/회귀가 필요하다.

| 기준 | 이번 증거 | 이전 증거/잔여 |
|---|---|---|
| M06A / RM-01·02 | 이미지3·실제 복원 production/제한 역할·schema/ACL/ledger | Docker/TLS/비특권/대표 연결·종료는 M06A. 호스트 HTTP 회귀는 이번 전체 테스트 |
| RM-03 / AT-01·23~26 | 복원된 해시의 새 로그인·현재 권한·옛 세션 거부·native/archive 보존·제한 역할 | 계정 생성/PENDING/재활성/강등 전체 경합은 M03/M06B. 운영 세션·실계정 A/B 미정 |
| RM-04 / AT-10·11·27 | 실제 파일 바이트/이력·v1/v2·registry·동일 내용 위치/해시·잘못된 연결 거부 | 전체 업로드/권한 경합은 M04/M06B. Railway 조건부/checksum/O16 미확인 |
| RM-05 / AT-28·29·31~33·38 | 복원 A/B/C/QUEUED·호출 기록·fencing·명시 재개 | 복수Worker/120초 기본 임대/컨테이너 중단·지속은 M05/M06B. 실제 공급자 아님 |
| M06B / RM-06 / AT-09·17~21·30·34~37 | 복원 원답/방문·현재/이전 DTO/인쇄 경로·STALE/확정 차단·삭제 이력 | 전체 업무·다중 페이지 렌더링·권한/경합·1,803초 지속은 M06B의 이전 증거 |
| M06C / RM-07 | 원본 중지·별도 클러스터/S3/볼륨·두 키·독립 Auth/파일/이력·누락/오배치·실행 차단 | 최종 동기화·도메인/운영 세션·새 쓰기 복귀는 M07/M08. RM-07 전체 운영 통과 아님 |
| AT-39·40 | 번들/이미지/오류 경계·Node/Deno 회귀 | 원격 플랫폼 로그·다양한 환경 미검증 |

M07/T18A에는 실제 Railway 지원/리전·HTTPS/proxy·DB/Storage 권한·관측·운영 세션/요청 제한·보안 조치·원격 복원과 **대상/비용/작업별 별도 배포 승인**이 필요하다. T17/T04B 원격 전체 흐름/다양한 사용자 환경/고객 중간 검수, 실제 inventory·계정 A/B/매핑/세션 선택, M08/T18B 실제 이전/최종 동기화/단일 실행/새 쓰기를 포함한 복귀·운영 전환 승인은 미완료다. O07/O08/O13/O15/O16 및 임상·동의·보존·파기·실제 분석 검증은 그대로 남는다. 이를 M06C 로컬 검증의 역방향 선행조건으로 만들지 않는다. M07은 시작하지 않는다.

공식 근거: [pg_dump 17](https://www.postgresql.org/docs/17/app-pgdump.html), [pg_restore 17](https://www.postgresql.org/docs/17/app-pgrestore.html), [SQL dump](https://www.postgresql.org/docs/17/backup-dump.html), [PostgreSQL17.11](https://www.postgresql.org/docs/17/release-17-11.html), [PG17 보안](https://www.postgresql.org/support/security/17/), [Node 2026-10 보안 공지](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases). 새 패키지/이미지 버전은 도입하지 않았고 M06A의 고정 이미지·라이선스 기록을 유지한다.
