# M05 Node Worker · 로컬 실행 기록

## M06A 인계 결과 · 2026-10-17

[Docker 구성/검증](34_DOCKER_LOCAL.md)에서 이 Worker bundle을 별도 UID1000 이미지로 실행하며 새로운 상태 머신/HTTP 실행 endpoint를 만들지 않았다. 전용 TLS PostgreSQL·두Worker 주기·대표 mock·실제 DB단절/복구·시그널/drain을 검사한다. 기존 M05의65/Chrome9·OS A/B/C/임대 증거는 그대로 보존하며 Docker 증거로 복사하지 않는다. M06B 전체/장시간과 M06C 독립 복원·M07 Railway는 별도다. 기존 S3 exit137 기록도 유지하고 새 대상의 정상 종료/바이트 조회 결과를 위 문서에서 구분한다.

상태: **DONE — 로컬 Worker 전환 범위**. M04B의 이전 수치를 재사용하지 않는다. 실제 Railway·분석/OpenAI·임상 승인·운영 보호·실자료 이전은 이 작업의 완료 범위가 아니다. M06은 시작하지 않는다.

## 실행 구조와 권한

`apps/worker`는 API와 별개 Node 프로세스다. Vite의 기존 SSR ESM 빌드로 `.ts` 공용 exports를 production JavaScript에 포함하며, `node apps/worker/dist/index.js`로 실행한다. HTTP 실행 endpoint·Docker/DDL/seed·외부 큐를 추가하지 않는다. 기존 `runFootprintJob`/`runAiJob`과 순수 SQL factory를 그대로 호출한다. Node/process/timer/driver는 실행환경·server-adapters에만 있다. 새 외부 패키지는 도입하지 않았다. SQL factory의 파일 위치는 아직 `supabase/functions/api/{footprint,ai}Database.ts`이며 서버 어댑터가 재수출한다. Deno/Edge 실행·기존 DB 연결 의존을 추가한 것이 아니며 기존 소스를 삭제하지 않는다.

| 경계 | 구현 |
| --- | --- |
| DB 연결 | 별도 `outfoot_worker_connection` LOGIN/NOINHERIT → `outfoot_worker` NOLOGIN만 SET LOCAL ROLE |
| 권한 | claim/dispatch/finish/retry 8개 기존 definer 함수, 대상 표식·migration 원장 읽기. API/Auth/owner/verifier/relocator 전환·DDL·직접 업무/승인/원본/감사 변경 금지 |
| 확인 | PG17·클러스터/대상 표식·migration checksum·연결 역할/상위 역할·함수 권한. SELECT1만으로 준비 판단하지 않음 |
| pool | 최대2, connect3초·statement5초·lock1초·idle transaction5초, idle20초. 각 store 호출은 독립 짧은 트랜잭션 |
| 변경 | role0007, 업무0011. 기존0001~0010/role0001~0006·Supabase 원본과 체크섬은 보존 |
| 잠금 | dispatch의 직원→기관/환자 identity SHARE→상담→작업. 기존 현재 상태·담당·삭제·버전별 합성 승인 재검사 유지. claim/recovery/finish/retry는 상담→작업 |
| 파일 | 현재 mock은 바이트를 읽지 않으므로 Worker에 S3 자격증명·업로드/삭제·registry 증거 권한을 주지 않음. 실제 이미지 분석 검증이 아님 |

0011은 기존 dispatch 두 함수에 T15 `lock_final_identity`를 추가해 기관 비활성화와 전송을 직렬화한다. SECURITY DEFINER의 기존 owner/빈 search_path/최소 EXECUTE는 유지한다. 모든 기존 업무 요청의 기관 경합을 해결하거나 이미 전송된 외부 작업을 취소한다는 뜻은 아니다.

## 주기·종료·전송 사실

P80 기술 선택: 종류별 직렬 lane 1개씩(전체 동시2). 한 공급자 대기는 다른 종류를 막지 않는다. 처리 후100ms 양보, 유휴1→2→4→5초, 오류2→4→8→16→30초 backoff. 중첩 interval이나 무제한 실행을 만들지 않는다. 운영 SLA는 미정이다.

SQL 정책은 임대120초, 최초/자동 재시도/회수 재선점 포함3회, 안전한 전송 전 재시도60/300초, 회수 검사 최대10개·선점1개 그대로다. DB 시각을 기준으로 한다. 재시작은 attempt/runAfter/원본을 초기화하지 않는다.

- claim과 SENDING은 트랜잭션 커밋 뒤에만 다음 단계로 간다. COMMIT 확인이 끊긴 dispatch는 공급자를 부르지 않으며, 임대 만료 후 보수적으로 UNKNOWN으로 회수한다.
- NOT_SENT 중단은 회수→대기→재선점. SENDING 뒤 중단은 OUTCOME_UNKNOWN이며 자동 재호출하지 않는다. 결과 저장이 실제 커밋됐으면 종결 원본을 그대로 둔다.
- 전송 전에 확실히 발생한 `*PreDispatchTransient`만 제한 재시도한다. catch-all 예외는 안전한 전송 전 실패로 재분류하지 않는다.
- 수동 재시도는 기존 API의 새 작업/retryOf/요청자/중복 가능성 확인/감사다. 이전 작업을 덮지 않는다.
- SIGINT/SIGTERM은 새 선점을 중지하고 최대10초 drain, pool 최대2초 정리 후 종료한다. deadline 초과는 exit1이며 실제 dispatch/임대를 보존한다. abort는 외부 미전송 증명이 아니다.

API와 Worker 모두 `APP_ENV` 및 `FOOTPRINT_MOCK_ENABLED`/`AI_MOCK_ENABLED`를 명시적으로 읽는다. 기본값은 비활성이다. production에서는 core가 mock을 거부한다. 요청 때는 합성 승인 없는 입력을 NONE/NOT_CONFIGURED로, 저장된 mock을 현재 설정에서 실행할 수 없으면 CONFIG_BLOCKED로 구분한다. 브라우저 출처/scenario를 승인으로 쓰지 않는다. AI는 SUMMARY_ONLY, 고객 안내는 직원 검토 전 초안이다.

v1 SUPABASE_STORAGE 논리 참조와 기존 hash는 유지한다. v2 S3 안정 참조도 기존 core 검증을 거친다. 물리 위치/개정/조회시각은 hash에 넣지 않는다. 새 발도장 종결 결과 선택은 상담 version을 바꾸지 않아도 AI 전체 hash를 바꿀 수 있다. 확정 시 전체 입력 재검사를 유지한다.

## 재현과 관측

기존 Supabase 명령·DB·cron과 섞지 않는다. 각 준비 도구는 기존 container/volume/cluster/표식/동적 포트 확인을 사용한다.

```sh
npm run pg:up
npm run s3:up
npm run pg:prepare-auth
npm run media:prepare-node
npm run worker:prepare-local
npm run api:build
npm run web:build-node
npm run worker:build
npm run worker:check-local
npm run worker:check-browser
```

`worker:prepare-local`은 후속 역할/업무 migration을 명시적으로 적용하고 `.local/postgres-m02a/worker-config.json`(0600, Git 제외)을 갱신한다. 비밀번호는 migration이나 화면에 쓰지 않는다. 이 파일은 재개용 설정이며 일회 검증 파일과 구분한다. 실제 runtime은 `OUTFOOT_WORKER_DATABASE_CONFIG`에 파일 경로를 받으며 기존 API/Auth/Storage/Supabase 설정으로 fallback하지 않는다. 로컬 HTTP/DB TLS 예외는 APP_ENV=local+loopback에만 허용한다. 원격은 인증서 검증이 켜진 TLS 설정이 필요하며 실제 TLS는 M07에서 검증한다.

`worker_started`는 DB/권한/스키마 검사가 끝난 프로세스 시작이며 realProviderConfigured=false를 표시한다. `poll`/`poll_failed`는 종류·시각·처리/저장 여부만 기록한다. 원답/스냅샷/AI raw/토큰/서명 URL/SQL·매개변수/접속정보는 기록하지 않는다. 시작 로그만으로 주기 실행 성공을 판정하지 않는다. API `/ready`는 별도 Worker의 최신 상태를 집계하지 않으므로 businessReady=false/503을 유지한다. 실제 공급자·전체 운영 readiness와 구분한다.

## 검증 기록

2026-10-17, Node24.15.0·PostgreSQL17.11·Chrome155.0.8059.82·SeaweedFS4.48. 아래는 이번에 직접 실행한 결과이며 서로 겹치는 묶음/부분 검사는 합산하지 않는다. 이전 M04B1,216/34/16 등의 수치를 이번 결과로 사용하지 않는다.

| 이번 검사 | 결과/해석 |
| --- | --- |
| 전체 `npm test` | 1,221 통과. Worker5 포함; 기존1,216에 이번 검증을 임의 덧붙인 집계가 아니라 전체 명령 출력 기준 |
| `worker:check-local` | 최종65 통과. 초기62와 부분 실행은 중복 합산 안 함. actual production 두 프로세스/주기·SIGINT/SIGTERM·진행 결과 drain·시작 실패, 제한 역할·임대/실패/권한/삭제/확정·파일/registry·wire 장애 포함 |
| 실제 Chrome | 9 통과. Node production 웹/API+별도 Worker, mock/초안·중복/응답 유실·UNKNOWN/재시도·STALE/확정 차단·조회 실패·상담 전환/로그아웃/늦은 응답 |
| PostgreSQL `pg:test` | 45 통과. 기존 매핑/최종 함수 본문·권한·불변성/작업 SQL 실제 회귀; Auth/HTTP 성공으로 해석 안 함 |
| DB/production `pg:test-api` | 25+기본3 통과. 제한 연결/실제 production HTTP·정적 제공·단절/종료 회귀; 실제 직원 인증 대역과 구분 |
| M04B `media:check-node` | 34 통과. 실제 Auth/DB/HTTP/S3, 업로드/권한·registry·legacy hash·최종 DTO 회귀 |
| M03 `auth:check-node` | 26 통과. 실제 Better Auth/DB/HTTP 세션·D31·현재 권한 |
| M03 `auth:check-accounts-node` | 29 통과. 실제 관리자 계정/폐기·복구·감사 경계 |
| M03 `auth:check-archive-node` | 32 통과. 합성 과거 기록·현재 관리자 조회·출처·불변성 |
| 타입·린트·양쪽 웹/API/Worker production 빌드 | 통과. 웹 번들 비밀값·import/core 경계·postgres 패치·Deno 호환성 통과 |
| 의존성 보안 | 기존5건(high4/moderate1) 확인. 새 외부 패키지/자동 업그레이드 없음. offline lock 생성의0건을 실제 audit로 사용하지 않음 |

두 종류 각각의 OS 강제 종료와 영구 mock 호출 기록:

| 중단 지점 | 중단 전 호출 | 회수 후 추가 호출 | 최종 DB |
| --- | --- | --- | --- |
| A: claim 뒤 NOT_SENT | 0 | 1 | SUCCEEDED, attempt2, RESPONSE_STORED |
| B: SENDING 커밋 뒤 호출 전 | 0 | 0 | OUTCOME_UNKNOWN, attempt1, SENDING |
| C: mock 응답 뒤 저장 전 | 1 | 0 | OUTCOME_UNKNOWN, attempt1, SENDING |

기본120초 임대와 A의60초 대기는 실제 시간/주기 실행으로 관찰했다. 별도 상한 검사는 명시적 DB 시각 이동으로3회 재선점을 재현한다. SENDING을 되돌리거나 원본을 직접 성공으로 쓰지 않는다. 잘못된 token/만료/늦은 결과는 저장을 거부했다. 두 작업의 dispatch COMMIT 응답을 실제 DB 소켓에서 끊으면 호출0, finish COMMIT 응답을 끊으면 호출1/이미 커밋된 결과 보존이었다. 결과·감사 CHECK 실패 주입은 전체 결과 저장을 롤백하고 UNKNOWN 회수 후 재호출0을 확인했다.

개발 중 추가 drain 검사의 테스트 pool 예약 대기를 발견했다. 별도 소유 확인 연결로 분리하고, 중단한 실행의 HMAC manifest 합성 자료/일회 설정만 복구 정리한 뒤 최종65 전체를 재실행했다. production 결함이나 통과 검사로 숨기지 않는다. 브라우저의 viewport만 담던 증거는 전체 문서 캡처로 보완한 뒤 실제 렌더링을 확인했다. 합성/MOCK·시술자 검토 전 초안·근거/부족 정보·좌우 미제공 표시가 유지됐다.

검증 도구는 첫 합성 관리자·합성 출처 승인만 서버 도구로 만들고 직원/환자/상담/질문지/방문/업로드/요청/재시도/확정·삭제는 업무 API로 준비한다. legacy 파일은 별도 합성 이력 주입이며 실제 Supabase를 읽지 않는다. 상태를 직접 SUCCEEDED로 만드는 검사는 없다.

OS A/B/C 검사에는 production에 포함되지 않는 별도 IPC 진입점이 있다. 공급자 호출을 fsync한 합성 journal로 확인한다. 복구 instrumented 프로세스도 동일 core와 polling을 사용한다. production JavaScript 주기 처리·두 프로세스·SIGINT/SIGTERM은 별도 검사다. 실제 기본120초 임대/60초 대기와 명시적 SQL 시각 이동 검사를 구분한다. 기존 중단 회수의 원래 증거와 합산하지 않는다.

PostgreSQL wire COMMIT acknowledgement를 실제 소켓에서 끊은 검사와 Chrome Fetch 응답 폐기, provider 예외/저장 제약 실패 주입은 서로 다른 증거다. 후자의 성공을 실제 외부 공급자 장애 처리 성공이라고 보고하지 않는다.

## 미실행과 해석 제한

- 기존 Supabase pgTAP/Data API/Edge 실제 cron·통합 검사는 실행하지 않았다. 기존 DB/설정 보존 조건에 따라 단위/계약/Deno로 호환성을 확인했다. 과거 cron 비활성 기록을 현재 상태로 재사용하지 않는다.
- S3 어댑터·서명·CORS·Auth UI를 바꾸지 않아 M04A S327/Chrome8, M04B Chrome16, M03 각 Chrome 묶음을 반복하지 않았다. 이번 실제 파일34·Auth26/계정29/archive 및 Worker Chrome9로 변경 연결을 검사한다. 이를 그 묶음 전체 재실행으로 표시하지 않는다.
- 실제 외부 공급자 호출/품질·중복 과금, 운영 HTTPS/TLS/프록시, 장시간/부하, 독립 DB/파일/키 복원, Railway 실행, 실자료 이전은 미실행이다. 운영 감사·O07/O13/O15/O16 게이트는 유지한다.
- SIGKILL은 별도 test-only IPC 진입점이며 production 환경 변수로 장애를 열지 않는다. 실제 production drain은 DB 저장 잠금을 잠깐 유지한 합성 시험이다. 아직 없는 외부 장기 공급자의 종료/취소를 검증한 것은 아니다.
- 전체적인 보안 보장이 아니며 npm audit의 기존5건은 M06/M07 배포 전 분류·조치/검증 책임으로 남는다.

## AT와 후속 게이트

| 기준 | M05 담당 | 남는 범위 |
| --- | --- | --- |
| RM-05 / AT-16 | 두 종류 선점·요청 키·공정한 주기·실패 정책·화면 중복/유실 | 실제 공급자/비용/품질 T11~T14 |
| AT-28·31 | NOT_SENT OS 중단·실제 임대/대기·회수·상한·늦은 token 거부 | 장시간/다중 환경 M06/M07 |
| AT-29·32·33 | SENDING/응답 후 OS 중단·mock journal·UNKNOWN·DB 응답 단절 | 외부 공급자의 확인/중복 과금 보장 없음 |
| AT-38 | 확인된 새 작업·retryOf·원본·감사, 응답 유실 키 복구 | 실환경 전체 흐름 M07/T17 |
| AT-34·36 | 담당/기관·삭제/파일 변경·결과 저장 대 최종확정 순서, 전체 hash | 전체 업무 권한 경합을 모두 완료한 것으로 확장하지 않음 |
| AT-35·37 | 기존 최종본 중복/롤백 단위 회귀와 이번 작업 결과/감사 실패 | 전체 최종확정 실환경 실패 조합 M06 |
| M04/RM-04 | 실제 v2/합성 legacy v1 Worker·동일 내용 registry 재배치·STALE | 실제 파일 이전·객체/키 복원 M06~M08/O16 |

M06: 전체 합성 업무·애플리케이션 Docker·장시간/복수 프로세스·DB/파일/키 복원. M07: Railway 실제 실행/재시작/종료·TLS/네트워크·운영 관측과 설정. M08: inventory/백업·최종 동기화·단일 실행 주체·도메인/세션·새 쓰기를 포함한 복귀. 임상·동의·보존·O16·실계정 이전 승인은 그대로 미정이다.

기존 Supabase cron/HMAC/nonce/Vault는 보존하며 이번 도구가 호출·활성화·삭제하지 않는다. 그 cron의 현재 활성 상태는 이번에 확인하지 않았으므로 비활성으로 단정하지 않는다. M08 전환에서는 기존 실행기의 새 선점을 중지하고 진행/SENDING 상태를 대조한 뒤 새 DB 실행 권위를 한 곳으로 정해야 한다. 같은 DB fencing이 서로 다른 복제 DB의 외부 중복 실행을 막지는 못한다. 이전 환경과 새 환경의 쓰기를 통합·대조하지 않은 주소 복귀만으로 복구를 완료할 수 없다.

## 종료와 남긴 자료

정리는 자기 manifest/기관/객체 경로만 대상으로 한다. 버킷 전체·기존 볼륨을 지우지 않는다. 작업의 실제 dispatch를 취소/NOT_SENT로 바꾸지 않고 상태 확인 후 자기 합성 자료를 정리한다. 실패 주입 constraint/trigger·세션/연결·timer·임시 환경·CORS와 소유 프로세스를 확인한 뒤 PG/S3를 시작 전 상태로 되돌린다. 이번 종료 확인: 자기 합성 기관/파일 위치/활성화/manifest0, 발도장·AI QUEUED/RUNNING 각각0, API/Auth/Storage/Worker 연결0, 실패 주입 constraint/function/trigger0, 비활성 trigger0, 임시 설정·crash/browser/wire 디렉터리0, 두 버킷 자기 객체 정리/CORS 규칙0. 업무11개·role7개 원장은 보존했다. `node --experimental-transform-types --no-warnings db/postgres/tools/check-worker-clean.ts`는 삭제 없이 이 상태를 대조한다.

기준 PostgreSQL은 exit0으로 중지했다. 로컬 S3는 이번에도 기존10초 stop 뒤exit137로 중지됐으며 정상 종료라고 기록하지 않는다. 재개용 volume/bucket/config와0600 `worker-config.json` 등은 보존했다. S3 graceful shutdown·독립 복원/내구성은 M06/M07 잔여다. 검증 Worker/Chrome은 종료했고 기존 Vite·함수 프로세스와 Supabase 스택, 중지된 Auth PoC는 보존했다. 기존 Supabase cron은 조회/변경하지 않았다. 일회 로그/화면 캡처/복구 스크립트18개는 검토 후 정리했고 원문 비밀값은 문서에 복제하지 않는다. M04B S3 exit137을 정상 종료·내구성 근거로 재사용하지 않는다.

문서 종료 검사: 변경 관련21개 문서의 상대 링크381개에 누락 파일이 없었고 상태/결정/의존성을 대조했다. `git diff --check`를 통과했다. 기존 미커밋 변경을 보존했고 커밋·푸시·원격 변경은 하지 않았다.
