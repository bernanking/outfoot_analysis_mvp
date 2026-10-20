# T10A 로컬 실행·검증 절차

## Railway M05와 기존 Supabase 절차 구분

새 Node Worker의 준비/실행/중단/검사는 [M05 문서](33_NODE_WORKER_LOCAL.md)를 따른다. 이 문서 아래 명령은 기존 Supabase 경로의 이력이며 M05에서 호출하거나 cron을 활성화하지 않는다. 새 DB dispatch만 업무0011로 기관 identity SHARE를 추가했고 core·120초 임대·상한·전송 사실은 재사용한다. 두 환경을 동시에 실행해도 된다는 승인이 아니며 M08 최종 동기화에서 단일 실행 주체를 정한다.

T15 보완(2026-10-16): `20261015131000_t15_worker_lock_order.sql`에서 claim/recovery/finish/retry가 상담→작업 순서를 따르도록 변경했습니다. dispatch 직원→상담→작업, SENDING 커밋·임대/lockToken·재시도 상한·내부 HMAC/nonce는 유지합니다. 결과 저장과 최종확정 경합을 직렬화하며 확정 뒤 늦은 종결은 원본을 수정하지 않고 이후 조회를 STALE로 만듭니다. 확정만의 version 증가는 analysis_input_version을 유지합니다. T15 재실행 검사 수치는 [작업 기록](15_TASKS.md), [최종본 절차](22_FINAL_REPORTS_LOCAL.md)를 참고하세요.

2026-10-15. 합성 자료와 mock 업무 흐름용입니다. 실제 분석·임상 승인·원격 배포 절차의 실행을 뜻하지 않습니다. 상세 정책은 P52~P54와 구조·API·보안 문서를 따릅니다.

## 로컬 준비

기존 로컬 Supabase와 Git 제외 `supabase/functions/.env`를 사용합니다. DB를 초기화하지 않습니다. Node는 루트 package.json의 지원 버전을 사용하며 통합 도구는 TypeScript 소스를 읽기 위해 Node의 `--experimental-transform-types`를 사용합니다.

1. `npx supabase migration up --local`로 추가 마이그레이션만 적용합니다. 실행 중인 업무가 있는 환경에서는 먼저 작업 상태를 확인합니다.
2. `.env`의 APP_ENV=local과 기존 인증·전화번호·파일 설정을 준비합니다. `npm run jobs:configure-local`은 로컬 주소를 확인하고 무작위 32바이트 hex 키를 생성/재사용해 Vault와 `.env`에 저장합니다. 파일 권한은0600, mock 명시 활성, cron은 기본 비활성입니다. 키는 출력하지 않습니다.
3. `npm run functions:serve`를 별도 터미널에서 실행합니다. 기존 Storage/Kong 로그 보호를 확인하고 서버 환경을 읽습니다. 키를 바꿨으면 함수를 재시작해야 합니다.
4. 통합 검사는 주기 호출이 비활성이고 진행 중인 다른 발도장 작업이 없을 때 `npm run jobs:check-local`로 실행합니다. 임시 기관/직원/환자/상담/질문지/방문/합성 PNG를 실제 API로 만들고 서버에서 해당 개정을 합성 승인합니다. 직접 DB 검사와 서명한 내부 호출을 수행한 뒤 cron을 잠시 활성화해 실제 주기를 기다립니다. 끝나면 주기를 원래 상태로 되돌리고 자신이 만든 자료만 정리합니다. 다른 DB 검사와 동시에 실행하지 않습니다.
5. 로컬 개발에서 주기 실행을 계속할 때만 `npm run jobs:configure-local -- --enable`을 실행합니다. 중지하려면 옵션 없이 같은 명령을 실행하고 검증용 함수 프로세스를 종료합니다. 마이그레이션/설정만으로 완료가 보장되지 않으며 Edge 실행과 실제 cron 호출이 모두 필요합니다.

Vault 이름은 `outfoot_footprint_runner_key`, `outfoot_footprint_endpoint`입니다. 로컬 endpoint는 해당 프로젝트 Kong 컨테이너의 `/functions/v1/api/v1/internal/footprint-jobs/run`입니다. 환경 키 이름은 `FOOTPRINT_RUNNER_KEY`, `FOOTPRINT_MOCK_ENABLED`입니다. Git·웹 환경변수·로그에 값을 복사하지 않습니다.

## 합성 승인과 화면

`footprint_synthetic_approvals`는 신뢰하는 DB 운영자가 합성임을 확인한 상담에만 등록합니다. 기관·상담·현재 version·5개 fixture 중 하나를 기록하며, 변경 중인 상담과 일관되도록 직원→상담 잠금 순서를 유지합니다. 기존 seed와 이름이 “합성”인 상담을 자동 승인하지 않습니다. 직원/브라우저 요청에는 출처/시나리오 선언 기능이 없습니다. 통합 검사가 만든 승인은 임시 자료와 함께 삭제되므로 일반 상담 화면은 미구성으로 보일 수 있습니다.

local/staging+mock 명시 활성+해당 version 승인 세 조건이 모두 맞아야 MOCK입니다. production은 mockEnabled가 잘못 켜져 있어도 NONE/NOT_CONFIGURED이고 저장된 MOCK 작업도 호출 전에 차단합니다. APP_ENV 누락/알 수 없는 값은 구성 실패입니다. 임상 실행 조건·한쪽 누락·촬영 불가·케어 확정 기준을 이 승인으로 정하지 않습니다.

웹은 최근20개 작업과 조회 시점 현재성을 보여 줍니다. QUEUED/RUNNING만3초마다 갱신하고 조회 실패/종결 뒤에는 사용자가 다시 조회합니다. 생성 응답 유실은 동일 키/내용으로 접수를 확인하며 동일 로그인 안의 화면 재진입에도 메모리에 유지합니다. 전체 페이지 새로고침·다른 탭은 DB 이력을 다시 조회합니다. 임대/중복 키가 외부 중복 과금을 막는다고 안내하지 않습니다.

## 실행·중단 검사 해석

임대120초, 최초 포함3회, 재시도 간격60초·300초입니다. 회수 후 재선점도 횟수에 포함합니다. 선점 함수는 한번에 중단 작업 최대10개를 회수하고 다음 실행할1개를 반환하며 내부 호출은 최대5개의 작업을 순차 실행합니다. 요청 API는 즉시 실행하지 않고 작업을 저장합니다.

| 중단 지점 | 검증 방법·기대 |
| --- | --- |
| NOT_SENT | 선점 뒤 중단, 검증 행 임대 만료/대기 시각 이동, 회수·재선점 후 mock 호출1회 |
| SENDING 커밋 직후 | 전송 단계 저장 뒤 예외 주입, 호출0회, 회수 후 UNKNOWN, 자동 재호출0회 |
| mock 응답 뒤 저장 전 | 완료 저장에 예외 주입, 최초 호출1회, 회수 후 UNKNOWN, 자동 재호출0회·늦은 저장 거부 |

이 검사는 실제 DB 상태와 호출 수를 확인하지만 OS 프로세스를 강제 종료한 검사는 아닙니다. 실제1분 cron 실행은 대기 시간을 줄이지 않고 별도로 확인했습니다. 내부 서명 직접 호출 성공만으로 주기 성공을 기록하지 않습니다. 내부 nonce와 cron 실행 이력 등 운영 메타데이터에는 환자 원문이 없고 nonce는1일 뒤 다음 인증 시 정리됩니다.

## 내부 서명과 원격 후속

서명 내용은 `footprint-run-v1\n<Unix초>\n<UUID nonce>`이며 SHA256 HMAC입니다. 키는 Vault/함수 서버 환경에만 있고 HTTP에는 시각·nonce·서명만 보냅니다. 발급90초·미래5초 범위와 일회 소비를 DB 시각으로 확인합니다. 모든 Origin 요청과 일반 직원 토큰만으로의 호출은 거부합니다. 응답에는 처리 건수만 있고 작업/환자 정보는 없습니다.

[공식 예약 호출 문서](https://supabase.com/docs/guides/functions/schedule-functions), [pg_net 문서](https://supabase.com/docs/guides/database/extensions/pg_net), [큐 헤더 권한 제한](https://supabase.com/docs/guides/troubleshooting/database-roles-can-read-request-headers-queued-by-pg_net-ad6357)을 확인했습니다. pg_net 큐 권한 변경은 지원되지 않아 장기 키를 큐에 넣지 않습니다. 큐 독자가 유효 서명을 먼저 전달하는 경합까지 막지는 못하지만 새 서명을 만들거나 이미 소비된 nonce를 재사용할 수는 없습니다.

T18A의 원격 배포 승인 뒤에만 확장/마이그레이션·함수 배포·HTTPS endpoint·Vault/Edge 키 일치·staging 환경·합성 출처·게이트웨이/플랫폼 로그·시계 오차·실제 주기·회수·관측을 별도로 검증하고 cron을 활성화합니다. 키 교체는 주기 비활성→새 키를 Vault/함수에 주입→함수 반영→인증 검증→활성 순서이며 불일치 동안 실행은403이어야 합니다. 이번 T10A는 원격 설정/배포/호출을 수행하지 않았습니다. 장시간 공급자의 시간 제한·중복 방지·호출 비용은 T12/T14/T17/T18A에 남습니다.

## T13 이후

AI는 [별도 AI 로컬 절차](21_AI_JOBS_LOCAL.md)의 명령·키·승인·cron을 사용합니다. 발도장 cron/키/작업 표는 유지하며 두 통합 도구와 DB seed 검사는 순차 실행합니다. T13에서 발도장 통합101건을 다시 확인한 결과는 작업 기록의 T13 검증을 따릅니다.

## T16 연결 · 2026-10-16

관리자 감사/불변 이력 조회와 논리삭제가 연결됐습니다. 삭제 전 NOT_SENT 작업은 ACCESS_REVOKED로 종결하고 SENDING은 실제 응답/만료 불명 원칙을 보존합니다. 확정 개정과 원본을 삭제/덮어쓰기하지 않으며 일반 조회·인쇄는 차단합니다. T16은 D31 A안의 제한된 실패 수집·실제 Auth/Chrome 검증까지 마쳐 로컬 구현·검증 범위 DONE입니다. 다음 작업은 대기합니다. 이번 종료에서는 기존 실행기/최종확정 경로를 변경하지 않았고 전용 통합·cron/인쇄 재검증은 이전 근거와 구분합니다. [전체 경계와 회귀 기록](23_ADMIN_RECORDS_LOCAL.md).
