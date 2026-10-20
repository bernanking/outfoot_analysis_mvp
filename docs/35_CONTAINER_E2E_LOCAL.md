# M06B 컨테이너 전체 합성 업무 검증

## M06C 후속 완료 · 2026-10-18

[독립 DB/Auth/파일/합성 키 복원](36_RESTORE_LOCAL.md)을 완료해 M06C 및 부모 M06을 로컬 범위 DONE으로 닫았다. 원본과 두 복원 대상의 소유 자료0/각5서비스exit0·각6볼륨 보존, 민감 백업 정리를 확인했다. 아래 M06A/B 검사와 수치는 당시 증거이며 이번에 전부 재실행하지 않았다. 원래 M06 조건은 세 단계 증거로 유지하며 M07/M08 원격·운영/실자료 승인과 O13/O16은 남는다.

상태: **DONE — 로컬 컨테이너 전체 합성 검증 범위**(2026-10-18). [실행 원장](plans/2026-10-17-m06b.md)의 필수 구현·실행·정리를 완료했다. 부모 M06은 M06C 독립 복원이 남아 IN_PROGRESS이며 원래 완료 조건을 유지한다. M06A의 이전 1,236/12/8/4/6/3과 아래 이번 결과를 합산하지 않는다.

## 대상과 변경 범위

M06A의 소유 확인된 Compose 프로젝트·5개 서비스·6개 볼륨을 재사용한다. 실제 production API/Vue 이미지와 별도 Worker2개, Better Auth1.7.10·PostgreSQL17.11·SeaweedFS4.48을 연결한다. 기존 Supabase·기준 PG/S3·Auth PoC·Vite에는 쓰지 않는다. 기존 Supabase cron은 미확인이다. 소스 bind mount·가짜 인증·업무 성공 대역은 없다.

변경 중심은 `tools/container-local`의 검증 도구다. 정상 직원/환자/상담/제출/방문/파일/작업/확정/개정/삭제는 업무 API를 사용한다. 최초 합성 관리자와 해당 입력 버전의 합성 승인만 fixture SQL로 준비한다. legacy v1 이력·기관 비활성·시각 이동·trigger/constraint·저장소 이전 근거 등 제한 주입은 별도 증거다. 임상 기준·D30/D31/D33/D34·운영 정책을 바꾸지 않는다.

`fixture.ts`의 소유 HMAC manifest 정리에 registry의 물리 위치도 포함한다. 기관과 파일의 연결·허용 버킷·기관 key prefix를 확인한 위치만 개별 제거하며 버킷 전체 비우기를 하지 않는다. `finish.ts`는 M06B 실패 함수/제약과 Auth 계정/세션/감사 잔여도 검사한다. 이 도구들은 production 이미지에 포함되지 않는다.

## 재현

루트에서 [M06A 준비](34_DOCKER_LOCAL.md)를 따른다. 이미 준비된 대상은 `container:up`→`container:start`, 코드가 바뀌었다면 `container:build`→`container:recreate-apps`로 재개한다. 앱 시작에 migration/seed를 추가하지 않는다. 모든 DB 검사는 순차 실행하며 soak 중 다른 DB 검사·fixture를 실행하지 않는다.

```sh
node --experimental-transform-types --no-warnings tools/container-local/e2e.ts
node --experimental-transform-types --no-warnings tools/container-local/recovery.ts
node --experimental-transform-types --no-warnings tools/container-local/e2e-browser.ts
node --experimental-transform-types --no-warnings tools/container-local/soak.ts
NODE_EXTRA_CA_CERTS=.local/container-m06a/certs/ca.crt node --experimental-transform-types --no-warnings tools/container-local/boundaries.ts
node --experimental-transform-types --no-warnings tools/container-local/worker-boundaries.ts
node --experimental-transform-types --no-warnings tools/container-local/commit-fault.ts
node --experimental-transform-types --no-warnings tools/container-local/browser-boundaries.ts
node --experimental-transform-types --no-warnings tools/container-local/management-browser.ts
npm run container:check
npm run container:check-lifecycle
npm run container:check-config
npm run container:check-browser
npm run container:check-images
npm run container:finish
```

도구는 manifest/Compose checksum·container/image/network/volume label·클러스터 식별·실제 포트를 대조한다. 임의 endpoint 옵션은 없다. private 설정0600/동일UID/O_NOFOLLOW, PG verify-full·S3 전용 CA, UID1000/read-only/cap_drop을 유지한다. Chrome은 별도 임시 profile과 소유 S3 leaf SPKI만 허용하며 사용자 탭/OS 신뢰 저장소를 바꾸지 않는다. 로컬 인증서는 2026-10-24까지 유효함을 시작 시 확인했으며 갱신/검증 우회는 없었다.

## 이번 증거 원장

| 구분 | 이번 결과 | 의미와 한계 |
|---|---|---|
| 실제 전체 업무 API | `e2e.ts` 21 통과 | 계정/세션·D31·공개 파일/제출·발도장/AI·최종/개정·별도 종결·동시 키/충돌·확정/삭제 저장 및 감사 실패 롤백·일반 접근 거부/관리자 보존 이력 |
| 실제 컨테이너 OS 중단 | `recovery.ts` 13 통과 | 두 종류 A/B/C SIGKILL6 + 회복/늦은 저장6 + 실제 기본 임대/주기 관찰1. 이전 M05 호스트 결과와 별도 |
| 실제 Chrome 최종/감사/삭제 | `e2e-browser.ts` 14 통과 | 로그인/복수탭·명시저장/검토/개정·응답 폐기 후 같은 키 재확인·감사상세·삭제취소/성공/이력·로그아웃 뒤 늦은 응답 차단 |
| 실제 Chrome PDF/렌더링 | 현재4페이지·이전4페이지 확인 | Chrome PDF를 PDFKit/CoreGraphics로 전8페이지 렌더링 후 시각 검토. 위 Chrome14에 포함된 생성 검사를 중복 합산하지 않음 |
| 지속 실행 | `soak.ts` 1,803초 통과·fixture 정리 완료 | API1/Worker2·직원세션2·각앱512MiB/CPU1. 업무34회/작업69건/동시 조회68건/자원80표본. 아래 조건과 한계 참조 |
| 파일/registry/확정 경합 | `boundaries.ts` 32 통과·정리 완료 | 실제 수신 상한/중단·공개 링크·동시 예약/완료·READY/감사 실패·완료 중 현재 상태 변화·v1/v2 물리 재배치/해시·삭제/dispatch·결과/확정 두 순서·실제 동시 방문/파일 완료와 확정 |
| Worker 권한/장애/수동 재시도 | `worker-boundaries.ts` 18 통과 | 제한 연결·11/7 checksum·runAfter·60/300초 일정/3회 상한·전송 직전 담당/직원/기관 변경·결과/감사 rollback·종결/명시 재시도 |
| 실제 DB COMMIT 응답 단절 | `commit-fault.ts` 1 통과 | 실제 TLS PostgreSQL wire의 COMMIT 응답을 끊음. READY/감사 commit1건·HTTP500·같은 요청 재확인200/중복0 |
| 추가 Chrome 공개/파일/작업/권한 | `browser-boundaries.ts` 10 통과 | 실제 질문지 폼·공개 사진/제출 응답 유실·폐기 링크·CORS·교체/품질/슬롯/제거·SPA 이동 뒤 늦은 이미지·발도장/AI 결과 불명 재시도·강등/복수탭 로그아웃 |
| 기존 컨테이너 회귀 | 연결12·종료/오류8·설정/TLS거부4 통과 | 이번 새 실행. S3 PID1 정상 stop25,244ms/exit0·재시작 후 읽기 재시도0. 이전 결과와 합산하지 않음 |
| 추가 Chrome 계정/검색/감사 | `management-browser.ts` 5 통과 | UI 직원 생성/실제 로그인·임시 비밀번호 닫기/대상 변경/늦은 초기화 응답 폐기·D31 실패 필터/상세·cursor·조회 실패·삭제 검색/이력 |
| 기존 Chrome/이미지 회귀 | Chrome6·이미지3 통과 | 수정된 검증 도구와 현재 production 이미지의 실제 재실행. 별도 Chrome profile·현재 runtime 의존성/비밀값/설정/PORT 확인 |
| 전체 단위/컴포넌트 | `npm test` 1,236 통과 | 이전 M06A와 같은 수치지만 이번 재실행. 도구 추가는 production 기능 변경이 아님 |
| 공통 검사 | 타입·린트·기존/Node 웹·API/Worker build·Deno·Docker build 통과 | 마지막 추가 도구 이후 전체 타입/lint와 이미지 검사를 다시 통과. 최종 문서의 diff/링크/상태 대조 포함 |

초기 도구 오류는 실패로 보존한다. final 이후 새 작업 요청이409인 정상 동작을 열린 상담으로 검증하도록 분리했고, 접수 키의 실제 SQL 열 이름을 바로잡았다. Chrome은 결과 불명 상태의 복구 버튼 활성화를 기다리도록 했고 감사 dialog의 실제 Escape 동작을 사용했다. 발도장 화면에 없는 영문 CURRENT를 기다리던 추가 Chrome 검사는 실제 결과 영역과 오래됨/미확인 표시를 검사하도록 고쳤다. 관리자 초기화 오류 주입은 실제 password-reset 계약 경로를 사용하도록 바로잡았다. 이를 제품 결함 수정/새 통과 건수로 세지 않는다. sandbox의 HTTP bind/Deno registry 오류는 허용된 실행으로 재검사했고 실제 통과 출력만 위에 기록했다.

추가 파일 검사 첫 실행의 만료 주입은 발급 직후 `expires_at`을 과거로 옮겨 기존 `expires_at > created_at` 제약에 걸렸다. 제약을 해제하지 않고 소유한 링크의 유효기간을300ms 뒤로 단축하고400ms 실제 대기하는 시험으로 수정한 뒤 전체32개를 통과했다. 이것은 운영 TTL 경과 시험이 아닌 명시적 합성 만료 주입이다. 기존 URL을 발급 직후 삭제한 뒤에도 바이트를 읽을 수 있는 것과 새 URL 발급404를 별도로 확인했다.

## 중단·장애 증거의 구분

`recovery-image.ts`는 검증된 production Worker image ID와 로컬 tag 일치를 확인하고 별도 일회 계측 이미지를 만든다. 같은 api-core runner/SQL/poller를 사용하되 A(claim 뒤 NOT_SENT), B(SENDING commit 뒤 호출 전), C(mock 응답 뒤 finish 전)에서 private journal/IPC로 멈춘다. production 환경 옵션이나 HTTP 장애 경로는 없다. journal은 fsync된 합성 호출 식별만 남긴다.

각 종류 A/B/C를 실제 Docker SIGKILL(exit137)로 종료했다. A는 실제120초 임대와60초 runAfter 뒤 attempt2·SUCCEEDED·호출1회로 회복했다. B/C는 OUTCOME_UNKNOWN·attempt1·SENDING 유지, 자동 재호출0회였다. B의 최초 호출0, C의 최초 호출1을 구분했고 이전 lockToken 저장은 거부됐다. 이120/60초 검사는 DB 시각을 조작하지 않았다. 추가 상한/오류 검사에 사용하는 명시적 runAfter/locked_until 이동은 별도로 표시한다.

`worker-boundaries.ts`의 전송 전 SAFE 예외는 별도 검사 이미지에서만 발생시키며 60/300초 일정과3회 상한을 확인한 뒤 runAfter를 명시적으로 앞당겼다. runAfter3초 검사는 합성 일정의 실제 대기, 위120초 검사는 기본 임대의 실제 대기다. 결과/감사 저장 실패 뒤 RUNNING/SENDING·원본/감사 미저장과 호출1을 확인하고 명시적 임대 시각 이동 뒤 production poll이 OUTCOME_UNKNOWN으로 종결했다. 이 주입을 실제시간/외부공급자 장애로 세지 않는다.

`commit-fault.ts`는 동일 production API 이미지의 일회 인스턴스와 검사 전용 TLS 프록시를 사용했다. 양쪽 인증서를 검증하고 READY 쓰기 뒤 COMMIT 응답을 실제 연결에서 끊었다. 응답 프레임은 최대2MiB로 제한하고 SQL/매개변수/인증 프레임 원문을 기록하지 않는다. DB에 READY/감사1건이 남았지만 API는500이었고 정상 경로 재전송은200/감사1건으로 수렴했다. 첫 일회 설정은 API/Auth의 동일 대상 검사를 통과하지 못해 시작 거부됐으며, 검사를 제거하지 않고 두 설정을 같은 소유 프록시/클러스터로 맞췄다. 임시 인증서/serial/volume/container는 검사 종료에 정리했다. production 코드에 프록시/장애 옵션을 넣지 않는다. [Node TLS의 TLSSocket 경계](https://nodejs.org/api/tls.html)를 참고했으며 새 패키지는 없다.

브라우저 응답 단계에서 수신을 폐기한 검사는 실제 DB commit 응답 단절이나 SIGKILL과 같지 않다. 네트워크 장애·DB 저장 실패·공급자 응답 유실·임대 회수의 사실을 서로 바꾸지 않는다. 이미 전송된 작업을 종료 편의로 NOT_SENT/성공/취소로 수정하지 않는다.

## 인쇄 관찰

실제 API로 확정한 개정1/2에 각각 긴 한국어 목록18개씩 요약·방향·주의사항을 넣었다. 현재/이전 각각4페이지에서 전체54개 항목, 세 마지막 표식, 추후 일정 미정 사유, 해당 고객/회차/유형/확정자/시각/개정 정보를 확인했다. 매 페이지 SYNTHETIC/MOCK와 이전 개정 표시는 유지됐고, 빈 페이지·겹침·잘림·누락이나 메뉴/버튼/편집폼/내부 결론/AI raw/감사 출력은 없었다. 문단 일부가 다음 페이지로 이어져도 내용은 보존됐다. 이전 개정에 개정2 안내를 섞지 않았다.

PDFKit 텍스트 추출은 한국어 run 순서가 뒤섞여 전체 문자열 비교의 근거로 쓰지 않았다. 로컬 Vision OCR은54개 항목의 끝 문구·마지막 표식과 페이지별 출처를 보조 확인했지만 문자 오인식이 있어 전체 문자열 동일성을 주장하지 않는다. 전 페이지 실제 렌더링 시각 검토가 판정 근거다. 물리 출력·외부 공유는 없으며 PDF/PNG/OCR/Swift cache/임시 profile은 종료 시 정리했다. 다양한 프린터/브라우저는 T17/T04B다.

이번 PDF SHA-256은 현재 `12b7c697f03fa76d772bfe3342c81b9553646eaf038d2761a01a90fe87fc6c37`, 이전 `9547e09ab9d7ca0f6ce7d8958a806cd236b2d0526d477880d4eee577b45d9c2b`이다. 이전 T15의 각3페이지와 별도 증거다.

## 30분 지속 실행의 조건과 관찰

첫/마지막60초 유휴, 중간에는 두 세션의 동시 환자 조회와 약45초 간격의 실제 상담/질문지/방문/파일→발도장→AI 흐름을 반복했다. 4분 실제 DB 중지10초,8분 S3 중지/정상종료26초·재시작,12분 API 재시작,16분 Worker1 재시작,20분 AI 안전 거부를 포함했다. 각 장애 뒤 정상 처리 재개, API 재시작 뒤 기존 세션 유지, 마지막 QUEUED/RUNNING 각각0을 확인했다.

총1,803초/34업무 흐름/69작업(거부1포함), CREATED/CLAIMED/DISPATCHED/FINISHED 각각69였다. 업무 흐름의 관찰 소요1,261~7,592ms는 환자/파일 준비까지 포함한 값이며 순수 분석 시간이나 운영 응답 SLA가 아니다.80회 표본의 API/Worker1/Worker2 메모리 최대80.96/33.92/34.73MiB, CPU 표본 최대7.99/0.61/0.57%, DB 연결 최대10이었다. 마지막 유휴에서도 진행 작업0, Worker 로그818/808줄이며 빠른 무한 재시도나 이 구간의 연결 누적은 관찰되지 않았다.

표본은 주로 각 업무 사이에 수집하므로 순간 queue/CPU 피크·일반적인 메모리 누수 부재를 보장하지 않는다.2세션 조회·2Worker의 낮은 합성 부하이며 복수 API·서로 다른 DB·운영 처리량·장시간 운영 안정성/SLA를 검증한 것이 아니다. 같은 볼륨 재시작을 독립 복원으로 합산하지 않는다. 이30분 동안 다른 DB 검사는 실행하지 않았다.

## 검수 대조와 후속 게이트

| 기준 | 이번 담당 | 후속/한계 |
|---|---|---|
| RM-01·AT-40 | 실제 Node 이미지·정적/API·종료·기존 Deno 회귀 | Railway architecture/HTTPS/proxy M07, 기존 Edge 실제 스택 미실행 |
| RM-02·AT-19·26·30·34~37 | 제한 역할·11/7 이력·원자성/불변·현재성/경합 | 새 환경에는 Supabase Data API가 없어 과거 차단 건수를 복사하지 않음; 독립 복원 M06C |
| RM-03·AT-01·23~25 | 실제 인증/계정/현재 권한·D31 제한 감사/최근 로그인 | 전체 실패 수집 아님. 기존 M03A~D 증거 유지, O13/운영세션/제한·실계정 이전 별도 |
| RM-04·AT-08~11·27 | 직원/공개 파일·READY·교체/제거·registry·v1/v2·D30 | 파일 파기/기발급 URL 즉시회수 아님; Railway/O16 M07/M08 |
| RM-05·AT-12·14~16·28~29·31~33·38 | 별도2Worker·mock·실제주기/중단·수동재시도·STALE | 실제 이미지 측정/OpenAI/CARE_SUPPORT 없음; 다른 복제 DB fencing 아님 |
| RM-06·AT-17~21 | 최종본/별도종결·개정/인쇄·관리자 삭제와 원본/감사 보존 | AT-18은 의료기관 우선/보류, 인쇄는AT-21. 원격/다양한 환경/고객 피드백 T17/T04B |
| AT-39 | 새 컨테이너 로그/이미지/브라우저 비밀값 경계 | Cloudflare/Supabase/원격 로그 전체 검증으로 확대하지 않음 |
| RM-07 | 같은 볼륨 재시작만 | 독립 DB/Auth/파일/키 복원 M06C, 실제 최종동기화/전환/복귀 M08 |

M06C는 DB 업무 원본/개정·Auth 계정/세션/authVersion·native/archive 감사·registry 위치/활성화·실제 확정 객체·합성 전화번호 암호화/조회 키·Auth 설정을 함께 다뤄야 한다. 버전/11개업무·7개역할 checksum, 파일 manifest(기관/파일/안정참조/물리위치/checksum/바이트), Auth ID↔업무UUID와 archive 출처를 대조한다. 비밀값은 manifest 본문/로그에 넣지 않는다.

원래 대상의 container/volume/cluster와 다른 독립 소유 표식으로 복원 대상을 확인하고 원본을 덮어쓰지 않는다. 누락/다른 checksum 파일, 잘못된 보호 키·조회 키, 다른 Auth 매핑, registry 누락/미검증 위치, migration 불일치를 거부하는 증거가 필요하다. 복원 완료 전 Worker는 중지·자동 시작 금지이며 과거 QUEUED/RUNNING·SENDING을 임의 재호출하지 않는다. 같은 DB fencing이 서로 다른 복원 DB의 중복 실행을 막지 못한다. 이번에는 백업/복원 실행이나 M06C 도구를 만들지 않는다.

M07: 실제 Railway 지원/권한·region·HTTPS/proxy·운영세션/요청제한·O13/O16·보안 조치·별도 배포 승인. M08: 실제 자료 inventory/A·B 계정이전 선택·승인된 export/복원·초기복사/최종동기화·단일 실행 주체·도메인/쿠키/세션·새 계정/비밀번호/감사를 포함한 복귀 또는 전진복구. 주소만 되돌리는 것을 복구로 설명하지 않는다. O07/보존/파기·임상 조건은 미정 그대로다.

## 보안과 종료 원장

이번 npm audit 온라인 조회는 high4/moderate1,5개 패키지다. miniflare/sharp/source-map-js/undici/wrangler이며 자동 업그레이드 없음. Docker Scout 미설치로 OS CVE 스캔은 미실행,0건으로 보고하지 않는다. 이번 실제 runtime 이미지 검사에서도 해당5패키지와 vite/typescript/fixture/설정 소스 부재를 확인했다. build 도구의 취약 패키지 도달 가능성 전체를 검증한 것은 아니며, 기반 Node24.22.0과 내장 fetch는 npm undici 패키지 부재와 별도다. [Node10월21일 예정 보안 릴리스](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases)·[Docker Scout 이미지 분석](https://docs.docker.com/scout/explore/analysis/)을 확인했으며 배포 전 검사/최소 조치/회귀는 M07 게이트다.

`container:finish`를 실제 실행해 organizations/users/Auth user/account/session/native event 모두0, QUEUED/RUNNING 발도장/AI0, 비활성 trigger/주입 함수/제약0, 업무11/역할7 migration checksum 일치를 확인했다. 두 bucket 객체0·fixture manifest0, 대상 container5/재개volume6 확인 후5서비스 모두exit0으로 중지했다. 임시 계측 container/volume/image·TLS 프록시 인증서/serial·Chrome profile·세 묶음의 PDF/PNG/DTO/OCR·Swift cache·스크린샷은 자기 생성 근거로 개별 정리했다. 정리 실패나 남은 일회 자원은 없다.

재개용 private state/Compose/0600 설정·합성 보호 키·로컬 CA/인증서와6볼륨은 보존했다. 검증용 CA의 csr/ext도 기존 재개 구성이고 일회 serial은 없다. 비밀값 없는 검사 로그와 npm audit 결과는 `/private/tmp/outfoot-m06b-*.log`/`outfoot-m06b-audit.json`에 남겼다. 로그 경로는 영구 증거 저장소를 뜻하지 않으며 명령/조건/결과는 이 문서에 기록했다. 이전 M02A PG/Auth PoC의exit0·M04A S3의exit137 중지 상태와 기존 Supabase/Vite 실행을 보존했다. 기존 cron 상태는 미확인 그대로다.

## 미실행과 완료 범위

- 기존 Supabase pgTAP/Data API/Edge 실제 HTTP·cron 검사는 기존 DB/설정을 보존하기 위해 실행하지 않았다. 코어/SQL 계약 단위·Deno 호환으로 회귀를 확인했고 기존 통과 건수를 가져오지 않았다.
- 기존 기준 PG/S3용 `pg:test`, `pg:test-api`, 기능별 M03/M04 도구를 주소만 바꿔 실행하지 않았다. 소유 확인된 M06A fixture에 순수 검사 함수를 재사용하거나 별도 실제 제한 연결/HTTP/Storage/Worker 검사를 추가했다. API/SQL/정책 코드 변경은 없으며 이전 기능별 증거도 유지한다.
- 이전 호스트 loopback·private 설정·shutdown은 전체 단위와 이번 컨테이너 시작/종료 회귀 범위다. 변경 없는 별도 호스트 전체 통합을 반복한 것으로 보고하지 않는다.
- 실제 측정/OpenAI·Railway·복수 API/다른 DB·다양한 브라우저/물리 인쇄·OS CVE scan·독립 백업/복원은 미실행이다. mock이 이미지 바이트를 분석한 증거는 없다.

M06B의 로컬 전체업무·인쇄·현재 권한/경합·중단·명시한30분 조건·정리는 충족했다. 애플리케이션 결함을 확인해 고친 작업이 아니라 검증 도구의 잘못된 기대/경로를 바로잡고 소유 자료 정리를 보완한 작업이다. 부모M06은 **IN_PROGRESS**, M06C는 **TODO**이며 시작하지 않는다. 위 미실행의 담당 단계/승인 게이트를 삭제하거나 운영 완료로 바꾸지 않는다.
