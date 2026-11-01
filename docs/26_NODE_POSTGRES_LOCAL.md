# M02B Node SQL·동일 출처 웹 로컬 실행

## UI16 DONE — 로컬 SQL 검증 범위·사용자 커밋 승인 (2026-11-01)

실제SQL4/4·소유 정리/잠금 해제·파일0·DB 표식 기관0·최종 정상 정지 기록 대조 후 사용자가 커밋과 다음 작업 요청문을 지시했다. **Task16은 구현·단위/회귀 및 합성 실제 PostgreSQL 검증 범위에서 DONE**으로 기록한다. 새로운 Claude 최종 검토나 DB 재실행은 하지 않았다. 코드/테스트·역할 migration은 검증 시점 그대로 보존하며 Task15와 함께 로컬 커밋한다.

환자 목록 실제 DB 페이지·API/Auth 업무 흐름·화면·동시 경합·5초 초과 유휴·연결 단절은 미검증으로 유지한다. 이 완료 상태는 M07/M08 진행 승인이 아니다. 아래 실행 기록과 이전 검토 대기·중단·실패 기록은 당시 이력으로 보존한다.

## UI16 요청 2 재실행 — 실제 SQL 4/4 통과 (2026-11-01)

**현재 상태: 실제 SQL 4/4 통과·실행 기록 검토 대기.** 기존 M02A A안에서 재개 전 `loadTarget()`을 추가하지 않고 pg:up을 한 번 호출해 exit0/READY·포트32772를 확인했다. pg:status의 PostgreSQL17.11·업무 migration11개, pg:prepare-api 전후 읽기 전용 역할 원장7/7의 이름/순서/SHA256 일치·새 적용0건, 설정5항목 true를 확인한 뒤 실제 UI16 명령을 한 번 실행했다.

실제 검사 exit0·PASS4건: 기관/담당별 집계·제외 조건, queue별 정확한 검색, 상담 마이크로초 커서 페이지 순서/중복 방지·종결 포함, 최신 링크 created_at/id 우선순위·철회/만료 시 과거 링크 배제를 확인했다. 소유 정리/기록 제거·`UI16_LOCK_RELEASED`, 파일 records0/incomplete0, 별도 읽기 전용 DB 표식 기관COUNT0, pg:stop exit0·최종 exited/running=false/exit0도 확인했다. [단계·명령·종료 코드·범위](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안실행-결과-파일-보존-후--2026-11-01-codex).

`/private/tmp/outfoot-ui16-request2-bjvazydi/`에 시작 기록·허용 출력·자식 명령 종료 코드·완료 결과를 보존했다. 완료 결과는 fsync 후 rename하며 도구 응답이 유실돼도 명령을 반복하지 않고 파일로 확인할 수 있게 했다. 이번에는 출력 유실·알 수 없는 출력·재시도 없이15개 단계/하위 단계 결과가 모두 저장됐다. 포트 전후 비교는 NOT_CHECKED다. 승인된 pg:up/pg:prepare-api 내부 state/API 설정 갱신은 포함하며 private 불변이라고 주장하지 않는다. 직접 원문 읽기/출력·수동 변경은 없고 볼륨/자격증명은 보존했다.

코드/테스트·Task15는 보존하고 문서/ledger만 갱신했다. 이번 증거는 합성 상태 표에 대한 제품 SQL 및 소유 정리/잠금에 한정하며, 환자 목록 실제 DB 페이지·API/Auth 업무 흐름·화면·동시 경합/5초 초과 유휴/연결 단절은 미검증이다. 실행 기록 검토 뒤 Task16 완료와 커밋은 사용자가 결정한다. Task16 DONE·Task17/M07/M08·커밋/푸시는 진행하지 않는다. 아래 이전 실패·중단·부분 통과 기록은 보존한다.

## UI16 요청 2 보완 — 재개 호출 결과 미확인으로 중단 (2026-11-01)

**실제 UI16 검사4건 미실행 / 실행 기록 검토 대기.** 승인된 보완 절차대로 `pg:up` 앞의 `loadTarget()`을 제거했다. HEAD9870062·기존41파일·공개725파일 지문, state 존재, 역할 파일7개/변경 없음, 지정 이미지 존재, 기존 M02A exited, UI16 파일 기록0/미완성0을 확인한 뒤 `npm run pg:up`을 한 번 호출했다. 도구 응답이 잘려 완료 출력/종료 코드가 미확인이므로 성공·실패를 추정하거나 pg:up을 재호출하지 않았다. 포트 전후 비교도 NOT_CHECKED이며 private 원문을 읽어 복원하지 않았다.

승인된 중단 절차의 `npm run pg:stop`은 exit0이다. 내부 대상 확인/DB 연결에서 포트32771·PostgreSQL17.11·업무 migration11개를 확인했고, 최종 `docker inspect`는 exited/running=false/exit0이었다. 볼륨·자격증명은 보존했다. 종료 후 UI16 `--status`도 records0/incomplete0/database NOT_CHECKED(exit0)이다. 역할 원장 대조·`pg:prepare-api`·API 설정 비교·UI16 실제 검사·DB 잔여 COUNT는 미실행이다. 이번 소유 정리/잠금 해제 출력은 없으며, 파일0을 DB 잔여0으로 바꾸지 않는다. [명령·종료 코드·제한](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안재개-전-선행-확인-제거-후--2026-11-01-codex).

이번 중단은 Codex의 실행 응답 확보 문제이며 제품 SQL 실패 증거가 아니다. 승인된 pg:up 내부 state 갱신 가능성을 포함하므로 private 설정 불변으로 보고하지 않는다. 직접 원문 읽기/출력·수동 설정 변경은 없고 API 준비도 호출하지 않았다. 코드/테스트·Task15는 보존하고 문서/ledger만 추가한다. 이전 기록은 아래에 유지하며 다음은 실행 기록 검토와 별도 재실행 결정이다. Task16 DONE·Task17/M07/M08는 진행하지 않는다.

## UI16 요청 2 — 재개 전 대상 확인 중단 (2026-11-01)

**실제 DB 검사 미실행 / 실행 절차 Claude 검토 대기.** 요청1은 사용자 전달 Claude 검토에서 요청2 준비 가능(P1/P2 없음)이었다. 이번 승인 대상은 기존 M02A의 A안 한 회차뿐이다. 사전 확인은 HEAD9870062·41파일 보존, state 존재, 변경 없는 역할 파일7개, 지정 이미지 존재, M02A exited, UI16 `--status` records0/incomplete0으로 통과했다.

포트 변화 여부를 원문 없이 비교하려고 Codex가 `npm run pg:up` 호출 전에 기존 `loadTarget()`과 대상 이름 확인을 추가했다. 이 선행 확인에서 `TARGET_MISMATCH`가 발생해 래퍼 exit1, `upAttempted:false`를 출력했다. **pg:up은 호출 전이며, DB 연결/역할 원장/API 준비/설정 대조/UI16 실제 검사도 미실행**이다. 이 실패는 기존 A안의 pg:up이 포트를 갱신한 다음 대조하는 순서보다 앞서 추가한 검사에서 발생했다. 구체적으로 어느 대상 조건이 달랐는지는 추가 진단하지 않았으므로 확정하지 않는다.

0~5단계 불일치 중단 규칙에 따라 재시도·우회·추가 SQL·코드 수정 없이 중단했다. 재개가 없었으므로 9단계 정지와 종료 시 inspect도 실행하지 않았다. 마지막 직접 상태 확인은 0단계 exited이며 이번 DB 잔여0·정리·잠금 해제·exit0 종료 증거는 없다. UI16의 FAIL 줄도 없다(검사 호출 전). [단계별 명령/종료 코드/미실행](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안요청-1-보완-후--2026-11-01-codex).

문서4개와 ledger만 갱신하고 이전 PASS2/4·실패·정리 기록은 보존한다. 제품 SQL·테스트·Task15·migration·의존성은 변경하지 않는다. private 설정은 승인된 기존 loadTarget 내부 확인 외 직접 원문 접근/출력·변경이 없고, pg:up/pg:prepare-api의 설정 갱신도 이번에는 발생하지 않았다. 다음은 Claude의 사전 확인 절차 검토 뒤 별도 재실행 결정이며 Task16 DONE·Task17/M07/M08·커밋/푸시는 하지 않는다.

## UI16 요청 1 — 제품 목록 커서 마이크로초 보존 (2026-11-01)

**세 번째 검사 원인 경로 확인·코드 보완/DB 없는 검증 완료, 실제 DB 미재확인 / Claude 검토 대기.** 설치된 postgres.js3.4.9의 `connection.js`는 `prepare:false`여도 매개변수 Describe 결과의 OID를 Bind serializer에 적용한다. `types.js`의 OID1184는 문자열도 Date로 바꿔 `.123456Z`를 `.123Z`로 줄이고, OID25 text는 원문을 보존한다. `database.ts` 환자/상담 목록의 `${filter.after.createdAt}::timestamptz`가 이 경로를 사용했다. HEAD9870062에도 두 표현식이 있어 Task16 이전부터 있던 제품 SQL 결함이며, 환자·상담 ‘더 보기’에서 기준 행과 같은 밀리초의 뒤쪽 행이 누락될 수 있다.

두 표현식만 `${filter.after.createdAt}::text::timestamptz`로 바꾼다. DB가 만든 `cursorKey`·마이크로초 허용 `listCursor`·계약·정렬·UUID 비교·전역 serializer는 그대로다. Node/Deno가 공유하는 원본 SQL 한 곳을 수정한다. 지정한 제품 코드 전체에서 바인딩 매개변수의 명시적 timestamp/timestamptz 형변환은 이 두 곳(가: DB 마이크로초 문자열)뿐이며, (나: Date/밀리초)·(다: fragment)는 해당 범위에 없다. 도구 fixture의 밀리초/null·괄호 처리된 시각 fragment는 수정하지 않았다. [전체 감사표와 근거](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-요청-1--커서-마이크로초-손실-보완db-실행-없음--2026-11-01-codex).

`workQueueScenarios`는 실제 검사 콜백이 실패하면 `FAIL <고정 검사 이름> <AssertionError|OTHER>` 한 줄만 출력하고 같은 예외를 다시 던진다. 오류 메시지·단언 값·ID·SQL·stack은 출력하지 않는다. PASS 개수, finally 정리, 잠금 종료, CLI의 기존 safeFailure/exit1은 유지한다. `safeFailure`의 SQLSTATE 없음은 예외 종류의 증명이 아니므로 지난 실행을 특정 AssertionError로 소급 확정하지 않는다.

이번 SQL 회귀7건·DB 도구49건, 루트 `npm test` **1,933건(Vitest1,709 + Node224)**, typecheck·lint 경고0·웹 build/번들·Deno2.1.4(`--no-remote --node-modules-dir=manual`) 타입 검사 통과. SQL/진단 출력 RED와 중간 회귀 보완은 계획 기록에 남겼다. 실제 DB/4개 시나리오·Auth/화면·경합·유휴·단절 검증은 실행하지 않았다. DB·Docker·기존 서버·브라우저·원격·private 설정 접근·커밋/푸시는 없고, 요청된 전체 회귀 테스트의 임시 HTTP 대역만 포함한다.

**Claude 검토 뒤 요청2를 별도로 승인받아 기존 A안을 재개한다.** 현재 실제 DB 증거는 PASS2/4 그대로이며 세 번째의 나머지 단언·네 번째는 미검증이다. 실패하면 다음 검사로 진행하지 않고 승인된 정리·잔여 확인·정지만 수행한다. Task17/M07/M08는 시작하지 않는다. 아래 실패/정리/부분 통과 이력은 보존한다.

## UI16 PostgreSQL 재실행(A안·42846 수정 후) — 2026-11-01

**현재 상태: 실제 SQL2건 통과·세 번째 검사 실패, DB 검증 미완료 / Claude 재검토 대기.** 사용자 전달 Claude 검토에서42846 수정이 해소됐고, 이번 실행은 별도로 승인된 A안 범위에서 수행했다. 기존 M02A `outfoot-m02a-ce08ca6e`만 포트32770에 재개(이전32769에서 변경)했다. PostgreSQL17.11·업무 migration11개, 역할 원장과 로컬 파일7개의 이름/순서/SHA256이 준비 전후 모두 일치했다. 기존 `pg:prepare-api`는 exit0(`prepared:true`, 제한 API 역할, 자격정보 미출력)이며 새 역할 migration 적용은0건이다. API 설정/대상5항목도 모두true였다.

대상 확인·제한 API 로그인 이후 합성 준비가 완료돼 **집계와 묶음별 정확한 ID 검색은 각각 PASS**였다. 다음 `queue paging preserves created_at/id order without repeats; unfiltered search retains finalized` 검사에서 `POSTGRES_CHECK_FAILED`(exit1)로 중단했다. SQLSTATE는 출력되지 않았고 실패한 세부 SQL/단언은 미확정이다. 마지막 최신 링크 추가 주입 검사는 시작하지 않았다.42846 준비 실패가 재현되지 않았다는 증거와 SQL4건 전체 통과는 구분한다. 이번에는 한 번만 실행했으며 코드 수정·추가 진단 SQL·재시도는 없다.

실패 후 도구의 소유 자료 정리·기록 제거와 `UI16_LOCK_RELEASED`를 확인했다. 파일 상태는 records0/incomplete0이며, 별도의 소유 확인 bootstrap 읽기 전용 COUNT 결과도 UI16 표식 기관0건이었다. 기록별 상태/정리는 남은 기록이 없어 불필요했다. `pg:stop` exit0·최종 Docker inspect exited/running=false/exit0으로 중지했고 기존 볼륨·자격증명은 보존했다.

역할 원장 사전 대조는 샌드박스에서 안전 오류로 exit1이었고, Docker 소켓 접근 승인 후 **같은 읽기 전용 대조만** 다시 실행해 exit0이었다. 실제 UI16 검사의 재시도가 아니다. [전체 단계·명령·검증 범위](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안42846-수정-후--2026-11-01-codex)에 구분했다. 페이지/커서·최신 링크 전체 검사, API/Auth 업무·화면·실제 동시 경합/5초 초과 유휴/연결 단절은 미검증으로 남긴다. 다음 검토에서 세 번째 검사 실패의 진단·보완 범위를 정한다. 아래 보완/실행 기록은 당시 결과이며 덮어쓰지 않는다.

## UI16 SQLSTATE 42846 원인과 보완 — 2026-11-01

**검사 도구 수정·DB 없는 검사 완료 / Claude 재검토 대기 / 실제 DB 재실행 전**이다. 사용자 전달 Claude 재검토와 코드·생성 SQL 대조로 원인을 확인했다. `work-queue-scenarios.ts`의 SUBMITTED/REVOKED 시각 조각이 괄호 없이 삽입되어 `clock_timestamp()-interval '36 hours'::timestamptz`가 됐다. 형 변환이 interval에 먼저 적용되어42846이 발생하며, 첫 SUBMITTED 링크를 넣는 합성 준비 트랜잭션이 롤백된다. 따라서 직전 A안의 제품 `queueCounts`/`search`는 실행 전이었다. 당시 PASS0·정리/잔여0·중지 결과를 성공으로 고쳐 쓰지 않는다.

두 시각 조각만 `(clock_timestamp()-interval '36 hours')`로 감쌌다. null·UUID 등 값 매개변수의 형 변환, 기록/대상/정리/lock, 제품 SQL·계약은 그대로다. 준비 경로를 실제 함수와 begin/tx 대역으로 실행하는 회귀2건은 수정 전 잘못된 생성 SQL로 AssertionError, 수정 후 통과했다. **이번 도구 전체46건·전체 typecheck·lint(경고0) 통과**이며 SQL 생성 대역이지 PostgreSQL 실행 증거가 아니다. [위치별 점검·RED/GREEN·제한](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-42846-원인과-보완--2026-11-01-codex)을 따른다.

이번에는 DB·Docker·M02A 재개·서버·브라우저·원격을 실행하지 않았다. 사용자가 함께 붙인 2번 A안 요청문은 **수정 재검토 후 전달할 후속 요청**으로 두었으며 실행하지 않았다. 실제 SQL4건·API/Auth 업무·화면·실제 경합의 검증은 남아 있다. 아래는 당시 실행/실패 이력이다.

## UI16 PostgreSQL 재실행(A안) — 2026-10-31

**현행 재개 절차는 사용자 승인 A안**이다. 새 port-only 도구를 만들지 않는다. 기존 대상 state/이미지/중지 상태·역할 migration 파일7개 및 변경 없음을 확인한 뒤 `pg:up` → `pg:status` → 소유 확인 bootstrap의 읽기 전용 역할 원장 대조 → **모두 같은7개인 경우에만** `pg:prepare-api` → 역할 원장7개 재대조 → API 설정/대상 대조 → UI16 검사 → 기록 확인/필요한 자기 정리 → DB 표식 기관 COUNT → `pg:stop`/exited 확인 순이다. 원장 이름·순서·SHA256이 다르면 prepare-api를 실행하지 않고 중지/보고한다. 매 재개 포트를 다시 확인하며 고정 포트로 가정하지 않는다.

이번 실행은 기존 `outfoot-m02a-ce08ca6e`를32769로 재개했다(포트 변경=true). PostgreSQL17.11·업무 migration11개, 역할 원장 준비 전후7개 완전 일치·새 역할 migration 적용0건이다. `pg:prepare-api` exit0의 출력은 `prepared:true, role:outfoot_api_connection, credentials:private local file; not printed`였고 기존 설정의 비밀번호 재사용 경로를 사용했다. 준비 밖의 역할/GRANT 변경, 새 업무 migration/seed는 실행하지 않았다. 이후 host·port·cluster·identity·database 일치가 모두true였다(값 원문 미출력).

UI16 검사는 대상/migration checksum/제한 API 로그인 확인을 통과했으나 **첫 PASS 전 `POSTGRES_CHECK_FAILED (42846)`로 exit1**이었다. 소유 자료 정리·manifest 제거·`UI16_LOCK_RELEASED`는 완료됐다. 파일 `--status`는 records0/incomplete0, 추가 읽기 전용 `select count(*)`에서 `UI16 SYNTHETIC ` 표식 기관0건을 확인했다. 남은 기록이 없어 기록별 `--status`/`--cleanup`은 실행하지 않았다. `pg:stop` exit0 및 최종 inspect의 exited/running=false/exit0, 볼륨·자격증명 보존을 확인했다.

**PASS0건·DB 검사 미완료**를 유지한다. 정리 메시지는 실패 후 소유 행 부재/기록 제거의 증거이며 정상 집계·검색·최신 링크 통과나 커밋된 모든 fixture 생성의 증거가 아니다. 당시에는 안전 출력만으로 원인을 확정하지 못했으나, **2026-11-01 후속 검토에서 합성 준비 시각 조각의 괄호 누락으로 확인**했다(위 보완 기록). 이 A안 실행 회차에는 재실행·코드 수정·추가 진단 DB 질의를 하지 않았다. API/Auth 흐름·화면·실제 동시 실행/5초 유휴/단절 검증도 남아 있다. [실행 기록(A안)](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-실행-기록a안--2026-10-31-codex)의 당시 결과는 그대로 보존한다. 아래는 이전 실패/보완 당시 기록이다.

## UI16 실제 PostgreSQL 검사 시도 — 2026-10-30

사용자가 승인한 기존 M02A 재개/검사/중지 회차다. state 존재·검토 이미지 존재·중지 컨테이너·UI16 파일 기록0/미완성0을 먼저 확인했다. `npm run pg:up`은 기존 `outfoot-m02a-ce08ca6e`를 포트32768로 재개했으며 포트 변경=true다(state 내용 출력 없이 전후 비교). `npm run pg:status`는 PostgreSQL `17.11 (Debian 17.11-1.pgdg12+2)`·migration11개, exit0이었다.

인자 없는 UI16 검사는 **`UI16_LOCK_RELEASED` 다음 `TARGET_MISMATCH`, exit1**로 중단했다. 설정/대상 읽기 전용 비교에서 포트만 불일치, 호스트·systemId·소유 표식·DB명은 일치했다(원문 값/비밀값 출력 없음). target 완료 메시지·PASS·합성 준비 이전이므로 **이번 생성0/PASS0**이며, 후속 파일 상태도 기록0/미완성0이다. `--status <기록>`/`--cleanup <기록>`은 대상 기록이 없어 실행하지 않았다. 실패하면 다음 검사로 가지 않는 지시에 따라 5단계 DB 잔여 COUNT는 **미실행**이며 파일0을 DB 잔여0으로 간주하지 않는다.

`npm run pg:stop` exit0, `M02A container stopped; volume and credentials retained`; 최종 읽기 전용 inspect는 exited/running=false/exit0이었다. 승인된 `pg:up`의 state 포트 갱신 외 설정·역할·migration·기존 업무 자료 변경 없음. 이 회차에는 API 설정을 갱신하거나 `pg:prepare-api`를 실행하지 않았다. 당시 port-only 갱신의 별도 승인을 제안했으나, 이후 사용자가 **기존 `pg:prepare-api`를 포함하는 A안**을 승인했다. 현재는 위 A안 절차(재개→역할 원장 일치 확인→prepare-api→원장/설정 재확인)를 따르며 새 도구는 만들지 않는다. 이 문장 외 당시 중단·잔여 미확인·중지 결과는 그대로 보존한다.

실제 SQL 집계·검색·최신 링크·정리, API/Auth 흐름, 화면, 실제 동시 실행·5초 유휴·단절 재현은 아직 통과 증거가 없다. 이번 잠금 획득/해제와 중단 처리를 그 증거로 확대하지 않는다. [명령·종료 코드·범위](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-실행-기록--2026-10-30-codex)를 따른다. **Task16 DB 검증 대기·Claude 재검토 대기**이며 아래 P3/lock의 ‘이번 미실행’은 보완 당시 기록이다.

## UI Task 16 검사 기록·복구 정리 (2026-10-30 P3 보완)

UI16 전용 명령은 아래와 같다. **이번 회차에는 실제 DB 명령·M02A 시작을 실행하지 않았다.** 실제 검사/DB 잔여 확인/정리는 사용자가 별도 승인한 회차에서, 기존 M02A가 실행 중이고 docs25의 소유·클러스터·포트 검사와 기존 API 설정/제한 계정·migration checksum 확인을 통과할 때만 가능하다. 자동 시작·준비·migration·seed는 없다. 아래 옛 M02B 환경 준비 명령을 UI16 복구의 선행 자동 작업으로 실행하지 않는다.

```sh
# 파일 수만 확인: Docker/DB 접속 및 파일 변경 없음
node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --status

# 아래 RUN_UUID는 .local/ui16-queue/의 실제 기록 파일명으로 바꾼다.
# 같은 고정 M02A 대상에 연결해 잔여만 확인, 삭제/기록 제거 없음
node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --status .local/ui16-queue/RUN_UUID.json

# 같은 대상·소유 행 검사를 통과한 기록의 자기 자료만 정리
node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --cleanup .local/ui16-queue/RUN_UUID.json

# 별도 승인된 실제 검사 회차: 합성 생성→검사→동일 정리 경로
node scripts/patch-postgres.mjs --check
node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts
```

- `.local/ui16-queue/` 디렉터리0700·`<run>.json` 파일0600, 소유 UID·symlink 거부·O_NOFOLLOW를 검사한다. `.gitignore`의 `.local/`과 `.dockerignore`의 기본 제외/`**/.local`로 Git·이미지 빌드 문맥 밖이다(규칙 읽기와 `git check-ignore` 확인; 이번 Docker 빌드는 미실행). 기존 경로의 권한을 자동으로 고치지 않는다.
- 기록은 버전·실행 ID·기관 표식·소유 UUID 목록·대상 컨테이너/이미지/볼륨/systemId/포트/고정 DB명만 허용한다. 비밀번호·소유 토큰·접속 문자열·환경 설정은 복사하지 않는다. JSON/중첩 필드도 strict이며 경로 이탈·symlink·잘못된 파일명/실행 ID·소유 목록 축소·대상 변경을 거부한다.
- 기록은 준비 SQL 전, 준비 트랜잭션 COMMIT 직전, 추가 링크 주입 전에 저장한다. 새0600 파일 쓰기+fsync→rename→디렉터리 fsync로 갱신하여 기존 기록을 중간 truncate하지 않는다. 중단 중 남는 `.pending`은 파일 상태의 `incomplete`로 따로 세고 복구 입력으로 받지 않는다. 임의 자동 삭제/완성 처리는 없다.
- `--status`는 `mode: files`, `records`, `incomplete`, `database: NOT_CHECKED`만 보고한다. 기록0은 DB 잔여0의 증거가 아니다. `--status <기록>`은 검증된 같은 대상에서 SELECT로 잔여만 보고하고 기록도 유지한다. 전체 DB가 아니라 선택한 기록의 자기 자료를 확인한다.
- 정리 전에 모든 기관 표식과 하위 네 테이블의 ID/기관 귀속을 먼저 대조한다. 낯선 행 또는 다른 기관으로 옮겨진 ID가 있으면 첫 DELETE 전에 `TARGET_MISMATCH`로 중단한다. 링크→상담→환자→업무 사용자→기관 순의 조건부 DELETE를 한 트랜잭션으로 처리하며 CASCADE/trigger 해제/역할 변경은 없다. 기존 업무의 원본 파기 도구가 아니다.
- 자기 행이 이미 없으면 재생성/DELETE 없이 성공으로 기록만 제거한다. 잔여0 확인과 COMMIT 성공 뒤에만 기록을 지운다. 실패·COMMIT 결과 불명은 기록을 남기며, 다음 명시적 `--cleanup`에서 다시 검증한다. 기록 자체가 이미 없으면 읽기 단계에서 멈추며 다른 자료를 찾거나 새 fixture를 만들지 않는다.
- UI16 실행/DB 상태 확인/복구끼리는 같은 대상의 advisory lock `(17016,1)`을 사용한다. 실행 중인 준비 트랜잭션을 ‘잔여 없음’으로 보고 기록을 지우지 않도록 겹친 실행을 거부한다. 이는 UI16 도구 간 경계이며 외부 DB 쓰기를 잠그는 운영 정책이 아니다. 실제 동시성/잠금 동작은 아직 DB 미검증이다.
- **2026-10-30 lock 후속 보완(B안):** 기존 `connectTarget`의 소유 확인을 통과한 별도 연결을 `reserve()`로 고정하여 실행/DB 잔여 확인/복구 전체 동안 잠금 전용으로 사용한다. 기존 owner/API 연결의 idle 종료와 분리된다. 설치된 postgres 3.4.9의 `reserve`/`move` 구현에서 예약 중 idle 타이머 취소를 확인했으며 공용 연결 설정·드라이버·의존성은 바꾸지 않았다. 준비·추가 주입·정리의 기존 `attest` 끝에서 같은 backend PID와 `pg_locks`의 정확한 잠금 보유도 검사한다. 획득 실패 또는 보유 상실/확인 실패는 `TARGET_NOT_READY`로 중단하며 자동 재획득하지 않는다. 상실이 확인된 경계 뒤의 주입·정리는 실행하지 않고 소유 기록을 보존한다.
- 종료는 같은 예약 세션에서 unlock 결과를 확인한 뒤 예약과 연결을 해제한다. `UI16_LOCK_RELEASED`는 **잠금 정상 해제만** 의미하며 업무 검사 성공을 뜻하지 않는다. unlock=false·PID 불일치·질의 오류 또는 앞서 확인한 상실은 `UI16_LOCK_GUARANTEE_LOST`와 `TARGET_NOT_READY`로 구분한다(원문 오류/자격정보 없음). 전체 검사/복구 성공 요약은 이 종료 확인 뒤에만 출력한다. 끝에서만 상실을 알게 된 경우 이미 완료된 정리를 되돌리거나 기록을 재생성하지 않는다. 실제 5초 이상 유휴·복수 프로세스·연결 단절·강제 종료 검증은 별도 승인 DB 회차에 남긴다. 상실/중단 뒤에는 위 파일 상태→DB 잔여 확인→명시적 정리 절차를 따르며, 이번에는 이 DB 명령을 실행하지 않았다.
- Ctrl+C·SIGTERM·강제 종료에서 finally 성공을 보장하지 않는다. 기록을 보존한 뒤 파일 상태→DB 잔여 확인→명시적 정리 순으로 복구한다. 가짜 성공/자동 재실행/signal 기반 상태 덮어쓰기는 없다. 컨테이너·클러스터·동적 포트가 기록과 달라지면 자동 치환하지 않고 거부하며 별도 대상 조사가 필요하다. 이전 OS 임시 폴더 형식은 자동 수입하지 않는다.

단위 검사는 임시 파일과 DB 질의/트랜잭션 대역으로만 수행했다. 실제 SQL·권한·신호 종료·advisory lock·잔여 정리 통과 증거가 아니다. [Task16 P3 실행 기록](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-claude-검토-후-p3-보완--2026-10-30-codex)을 따른다. 아래는 기존 M02B 당시 기록이다.

2026-10-16. 범위는 SQL 연결·제한 계정·트랜잭션/pool·health·Vue 정적 제공이다. 실제 인증/계정/세션 M03, 파일 객체 M04, Worker M05, Docker/복원 M06, Railway M07은 미구현이다. 기존 Supabase/Vite·자료·설정·미커밋 변경은 보존한다. 완료 판정과 최종 검사/정리는 아래 실행 기록을 따른다.

## 실행과 복구

[독립 PG 절차](25_POSTGRES_LOCAL.md)를 먼저 읽는다. 기존 DB에 이 경로를 적용하지 않는다.

```sh
npm run pg:up
npm run pg:map
npm run pg:prepare-api
npm run api:build
npm run web:build-node
APP_ENV=local AI_MODE=disabled ALLOWED_ORIGINS=http://127.0.0.1:5181 PORT=5181 OUTFOOT_DATABASE_CONFIG=.local/postgres-m02a/api-config.json OUTFOOT_WEB_ROOT=apps/web/dist/node npm run api:start
```

- localhost:5181로 실행 중인 다른 서비스가 있으면 사용하지 않는 별도 PORT/Origin을 정한다. 기본 bind는127.0.0.1, PORT0은 OS 배정이며 기존 서비스를 종료하지 않는다. 원격 bind·Docker는 M06이다.
- `pg:up`은 소유 표식/컨테이너/볼륨/system identifier를 검증하고 실제 재개 포트를 갱신한다. 이후 `pg:prepare-api`가 같은 대상을 다시 확인해 API 설정의 실제 포트를 반영한다. 과거 포트를 복사하지 않는다.
- `.local/postgres-m02a/api-config.json`은 API 전용 비밀 설정(0600, 소유 사용자)이다. 출력·Git·웹·로그에 넣지 않는다. 기존 `.env`·Supabase/PG* 설정으로 fallback하지 않는다. Node 서버는 Docker CLI를 실행하지 않는다.
- 전화번호 연결은 별도 `OUTFOOT_PHONE_ENCRYPTION_KEY`/`OUTFOOT_PHONE_LOOKUP_KEY`를 명시 주입할 때만 조립한다. 기존 키를 읽거나 교체하지 않았고 이번 검사는 매 실행 생성한 별도 합성 키만 사용한다. 키가 없어도 DB 연결이 가능하나 해당 서비스가 미구성이고 업무 readiness=false다. 실제 자료·키 이전은 별도 단계다.
- `OUTFOOT_WEB_ROOT`가 없으면 API만 제공한다. 지정한 웹 경로가 없거나 Node build marker가 아니면 시작 실패 후 pool을 닫는다. Vue/Supabase 주소로 대신 연결하지 않는다.
- 정상 종료: HTTP 수락 중단→진행 요청 최대5초→미완료 소켓 종료→pool 최대2초. SIGINT/SIGTERM 중복은 한 번 처리한다. 포트 충돌·웹 시작 실패에도 새 pool을 닫는다.
- 재현: `npm run pg:test-api`는 API/Vue Node 산출물이 필요하다. 이어 `npm run pg:test`를 **순차** 실행한다. M02A 검사는 public 업무 행이 비어 있어야 한다. 자기 합성 자료가 정리되지 않으면 임의 reset하지 말고 실패 원장을 확인한다.
- 종료 후 `npm run pg:stop`. 새 기준 DB·볼륨·private 재개 설정·API 계정은 보존하며 기존 Supabase/Vite는 중단하지 않는다. 앱·검사 중단 후 새 환경 사용을 멈추면 기존 업무 환경은 계속 유지된다.

## SQL 원본·역할·pool

`packages/server-adapters/src/postgres/stores.ts`는 기존 `supabase/functions/api/*Database.ts`의 순수 SQL factory를 그대로 재수출한다. Node/Deno가 같은 함수/잠금/DTO 매핑을 사용하며 업무 SQL을 복제하지 않는다. 옛 경로에 공통 소스가 남는 의존은 전환 중 명시적으로 유지한다. api-core에는 Node/driver/process/Buffer를 넣지 않는다. 웹·공용 코드의 server-adapters/driver import는 ESLint 검사로 막는다.

`outfoot_api`는 NOLOGIN을 유지한다. 별도 `outfoot_api_connection`은 NOINHERIT·LOGIN이며 API 역할만 SET LOCAL ROLE 할 수 있다. superuser/BYPASSRLS/CREATEDB/CREATEROLE/replication·owner/Worker/Auth 전환·DDL 권한이 없다. 직접 연결에는 대상 identity/업무 migration ledger 읽기만 추가한다. 앱은 owner/bootstrap/migrator 비밀번호를 사용하지 않는다.

역할 DDL은 `db/postgres/role-migrations/0001_api_connection.sql`, 원장은 `outfoot_control.role_migrations`이다. 역할 생성 권한이 없는 기존 업무 migrator에 권한을 늘리지 않고, 대상 확인을 통과한 bootstrap 준비 도구가 advisory lock(17002,1)·트랜잭션·파일 SHA256으로 처리한다. 재실행은 원장/역할 권한을 확인하고 동일 비밀번호와 현재 포트를 사용한다. 암호는 SQL 파일에 없고 준비 도구가 별도 주입한다. 이미 적용한 업무0001/0002와 원본 Supabase 이력·checksum은 바꾸지 않았다. 준비 중 실패는 역할 DDL/원장을 rollback하며 private 파일이 먼저 생성됐다면 다음 준비가 같은 소유/identity를 확인해 재개한다. 앱 시작은 DDL·seed를 수행하지 않는다.

pool2, prepare=false, connect3초, statement5초, lock1초, idle-in-transaction5초, idle20초가 P73 로컬 구현 기본값이다. 각 업무 트랜잭션의 단일 연결에서 SET LOCAL ROLE을 사용하며 반환/예외/timeout 뒤 역할을 복원한다. 스토리지/Auth/공급자를 트랜잭션에 호출하지 않는다. 연결 끊김/COMMIT 응답 불명을 쓰기 미실행으로 단정하거나 자동 쓰기 재실행하지 않는다. 기존 요청 키로 조회/재전송할 책임은 유지한다.

**드라이버 장애 보완:** postgres3.4.9의 실제 연결 강제 종료에서 null socket 예외를 재현했다. [고정 버전·해시·upstream 근거·적용/제거 절차](../patches/postgres-3.4.9.md)의 작은 Node 보완을 root postinstall로 적용한다. API prebuild는 누락/변형을 거부하며 수정된 드라이버를 production JS에 포함한다. 단절된 트랜잭션의 늦은 query/commit이 새 연결에 실행되지 않도록 거부한다. 별도 드라이버/큐/인증 라이브러리는 도입하지 않았다.

TLS는 local-only+local+명시 loopback에서만 끈다. verify-full은 인증서 검증을 켜고 선택 CA를 허용한다. 전역 TLS 검증 해제 없음. **실제 TLS 서버/인증서·Railway 연결은 이번에 검증하지 않았다.**

## 상태 계약과 production 차단

`GET /api/v1/health`: 유효한 기본 API 설정이면200/ok=true는 생존 응답이다. 기존 integrations는 설정/주입 의미로 유지하고 선택적 `runtimeChecks`를 추가했다. 기존 Supabase/test 응답은 이 필드가 없어도 유효하다.

| 필드 | 의미 |
| --- | --- |
| database.state | NOT_CONFIGURED, CONFIG_INVALID, CONNECTED, UNAVAILABLE, TIMEOUT, PERMISSION_DENIED, SCHEMA_MISSING, TARGET_MISMATCH |
| database.checkedAt | 실제 확인 시각 또는 미구성 null. 과거 CONNECTED를 새 확인처럼 재사용하지 않음 |
| auth / storage | M02B는 NOT_CONNECTED |
| businessReady | M02B는 false. SELECT1/DB 연결 성공과 인증된 업무 준비를 구분 |

DB probe는 PG17/대상 nonce/system identifier/DB/로그인·역할 속성/멤버십, 필요한 migration checksum과 주요 표/열 읽기·helper EXECUTE를 확인한다. 전체 권한/모든 제약/업무 정확도를 health 한 번으로 보장하지 않으며 별도 SQL 통합 검사가 필요하다. 한 번에 probe 하나,3.5초 응답 제한으로 pool 지연을 TIMEOUT으로 표시한다. 초기 검증이 실패하면 업무 store를 조립하지 않으므로 설정/대상 복구 뒤 서버 재시작이 필요하다.

Node 전용 `GET /api/v1/ready`는 같은 확인 DTO, 현재503/no-store다. API 기본 환경 오류는 기존500 CONFIG_INVALID. 상태 응답에 DB URL/호스트/계정/키/SQL은 없다. Node 직원 경로는 실제 인증 주입이 없어500 CONFIG_INVALID, 내부 실행POST는403, 공개 질문지·파일 서비스도 미주입이다. 미구성 거부가 먼저이므로 해당 경로의 본문 검사는 HTTP 어댑터 테스트 전용 조립에서 별도 검증한다. production 설정/헤더로 대역 인증을 켜는 기능은 없다.

## 같은 출처 Vue

`apps/web/vite.node.config.ts`: envDir=false/envPrefix=[]·고정 VITE_PLATFORM=node·API=/api/v1, 별도 `dist/node`, sourcemap/publicDir 없음. UI 재설계 Task 5부터 공개 빌드 입력 `OUTFOOT_SYNTHETIC_ENVIRONMENT` 하나만 더 받아 정확히 `true`일 때만 검수 환경 띠를 켠다(미지정·그 밖의 값은 false, Docker 전달은 [M06A 기록](34_DOCKER_LOCAL.md)). 기존 Supabase `vite.config.ts`/SDK/세션 코드는 보존하지만 Node 모드의 staffAuth는 캐시/SDK 접근 전에 미연결 오류로 거부한다. 로그인 폼 대신 인증 미연결 안내를 표시한다. 기존 `.env`나 프로세스 VITE_*로 Supabase 설정을 끼워 넣지 못한다. 기존 웹 `npm run build`는 dist/node도 정리하므로 두 모드를 함께 검사할 때 기존 웹 빌드 뒤 Node 웹을 빌드한다.

정적 제공은 실제 Vue route allowlist만 SPA fallback한다. /api 및 /api/*의 오류, 없는 자산, 비허용 메서드가 HTML200이 되지 않는다. GET/HEAD, MIME/nosniff, HTML no-store, hash 자산 immutable, 그 밖 자산 재검증 캐시. API는 기존 no-store. raw URL 인코딩/이중 인코딩·dotfile·상위 경로·소스/map·디렉터리·루트 밖 symlink를 차단한다. self CSP/script/connect, 프레임 금지·referrer 비전송. 정적 build directory는 배포자가 소유한 신뢰 파일이며 실행 중 변경/사용자 업로드를 허용하는 저장소가 아니다.

## 저장소별 구현·이번 검증·미연결

| 저장소 | 실제 새 DB의 제한 API 로그인에서 확인 | 미연결/후속 |
| --- | --- | --- |
| StaffDirectory/AccountStore | auth ID mapping·현재 역할/활성·기관별 목록·날짜/null | 실제 토큰/세션, 계정 provision/ban/reset/감사 M03. 목록 성공을 Auth 구현으로 취급하지 않음 |
| PatientStore | 합성 phone bytea 암복호화/조회 hash·기관 분리·중복 후보·비활성 거부 | 실제 보호 키/자료 이전 |
| Consultation/PublicQuestionnaireStore | 회차·동시 같은키·키 충돌·담당 거부·공개 제출 동시 replay·배열/원답 JSON 보존·삭제 회차 비재사용 | production 공개/직원 HTTP 인증 흐름 M03/M06 |
| VisitStore | version 충돌·불변 개정·0/null/배열·원답/확인 분리 | 실제 임상 승인·운영 정책 |
| MediaStore | 좌측 READY **메타데이터 fixture**·품질 개정·우측 촬영불가 슬롯·legacy 안정 참조/기관 범위 | 이미지 바이트 검사·객체 IO/URL/정리 M04. 실제 Storage 성공 아님 |
| Footprint/AiJobStore | 서버 snapshot/해시·MOCK 출처·요청키·NOT_SENT·STALE·명시 재시도/retryOf·원본 변경 거부 | Worker/공급자/예약 M05. FAILED는 제한된 합성 중단 주입, 분석 실행 없음 |
| FinalReportStore | 별도 초안/중복키·최신 입력 변화 거부·감사 실패 전부 rollback·담당만 확정·불변 개정·이전 인쇄 DTO | 실제 AI 성공/일반 케어 임상 승인/새 인증 UI 흐름 아님 |
| AdminRecordsStore | 검색/이력·현재 ADMIN/타기관·삭제키/replay·원본/감사 보존·삭제 뒤 일반 접근 거부 | audit/logins는0A000 AUTH_NOT_CONNECTED, 빈 성공/실패0건으로 대체하지 않음. M03 수집/최근 로그인 |

Node/Deno 실제 동일 SQL projection 비교는 UUID/Date/JSONB/배열/null/phone bytea·파일 참조·AI snapshot을 해시로 대조하며 원문은 출력하지 않는다. Deno는 read-only 제한 계정으로만 실행한다. 이는 새 Auth·Deno Edge 전체 E2E나 Storage 검증이 아니다.

## 검증 기록과 완료 판정

**2026-10-16 M02B DONE, M02 DONE(로컬 전환 기반). 다음 M03은 대기한다.** 아래는 이번에 실행한 결과다. 이전 M02A 전체1,134·M01/T16의 과거 수치를 이번 성공으로 대신하지 않으며 부분 재검사도 중복 합산하지 않는다.

| 이번 검사 | 결과와 증거 범위 |
| --- | --- |
| `npm test` | 1,154건 통과: Node40, 웹492, api-core326, contracts99, questionnaire34, server-adapters4, scripts151, DB 도구 단위8. 실제 DB 검사와 별도 집계 |
| `npm run pg:test` | 새 PG17.11에서 M02A SQL45시나리오 회귀 통과. driver 보완 후 다시 실행했으며 기존 Supabase pgTAP 결과가 아님 |
| `npm run pg:test-api`의 실제 검사 진입점 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-api-local.ts` 최종25시나리오 + 기본 역할/pool/연결 정리3검사 통과. 제한 API 계정의 실제 SQL·코어, 실패 주입, production HTTP/종료를 구분해 출력 |
| 실제 Node/Deno 동일 SQL | Deno2.1.4의 제한 계정 read-only projection과 Node 결과 해시 일치. 해당 검사는 위25개에 포함하며 추가 합산하지 않음 |
| 타입·린트 | `npm run typecheck`, `npm run lint` 통과. api-core/웹의 서버 어댑터·driver import 금지 회귀 포함 |
| production 산출물 | 기존 웹 `npm run build`, 별도 `npm run web:build-node`, `npm run api:build` 및 두 웹 번들 비밀값 검사 통과. Node JS+Vue를 실제 실행해 API/자산/SPA·SIGINT/SIGTERM·포트 충돌/시작 실패·DB 지연/단절/권한/스키마를 검사 |
| Node 웹 설정 격리 | 합성 VITE 플랫폼/API/Auth 값을 외부 환경에 주입해도 Node 설정이 고정되며 산출물에 해당 canary가 없음. 실제 자격증명을 사용한 검사가 아님 |
| 기존 Deno 호환 | `npm run functions:check`와 새 SQL projection helper의 Deno check 통과. 기존 Edge 전체 HTTP 통합은 별도 미실행 |
| 실제 Chrome | production `/login` 안내·로그인 폼 없음, 새로고침, `/patients` 직접 진입 후 로그인 안내로 이동 확인. 이번 탭만 닫음. 실제 로그인/인증 업무 흐름·인쇄·전체 브라우저 검수 아님 |
| 변경 확인 | `git diff --check` 통과, 관련18문서 로컬 링크260개 대상 존재·작업 상태 대조, Supabase 원본 변경 없음. `npm run pg:map` 원본26파일/442문장 매핑 일치 |

초기 실패는 최종 성공과 구분한다. 실제 backend 단절에서 드라이버의 null socket 프로세스 종료를 관찰했고 위 보완 후 production artifact의 단절·재연결과 종료된 transaction의 늦은 query/commit 거부를 재검증했다. 초기 fixture 기대값/형식·타입·린트 문제도 수정 후 해당 검사와 최종 회귀를 통과했다. sandbox가 Docker/프로세스 접근을 막은 경우 승인된 범위에서 재실행했으며 접근 실패를 검사 통과로 집계하지 않았다. 웹의 큰 chunk 경고는 남아 있지만 빌드 실패는 아니다.

**미실행:** 기존 Supabase DB를 변경하는 pgTAP/Data API·Auth/Storage·T15/AI/발도장 Edge 통합은 이번에 실행하지 않았다. 원본 SQL·마이그레이션·기존 진입점은 변경하지 않았고 새 표준 PG/제한 계정에서 해당 코어/SQL 범위를 재검사했다. 실제 인증·세션·Storage 객체·Worker/cron·외부 공급자·TLS·Railway·전체 백업 복원은 해당 후속 단계의 책임이다. 기존 Data API가 없는 것을 접근 차단 통과로 세지 않는다. 합성 principal/메타데이터·실패 주입을 실제 인증·파일 검증·분석 성공으로 보고하지 않는다.

## 종료 상태

- 대상 확인을 거친 새 DB: public 업무표24개의 행 합계0, 업무 migration2·role migration1. API/Deno 검사 연결0, 발도장/AI QUEUED·RUNNING 각각0, 실패 주입 제약0을 확인했다.
- 이번 production 검증 서버는 정상 종료했고 검증용 임시 디렉터리는 남지 않았다. 개별 검사의 임시 설정도 정리됐다. 비밀값 없는 검사 로그는 임시 디렉터리에만 남겼고 문서에는 결과만 기록했다.
- `outfoot-m02a-ce08ca6e`는 중지했다. 기준 스키마·볼륨·API 연결 계정·재개 설정은 후속 사용을 위해 보존했다. private 설정/비밀 파일은0600·symlink 아님을 확인했다. 이번 포트32778은 기록용이며 재개 때 `pg:up`/`pg:prepare-api`로 다시 확인한다.
- 기존 Supabase·Vite 프로세스는 유지했다. 기존 DB의 read-only 종료 집계에서 cron 활성0, 발도장/AI QUEUED·RUNNING 각각0이었다. 기존 자료·계정·파일·설정·원격 자원은 변경하지 않았다. 커밋·푸시는 하지 않았다.

## 남은 책임

M03: 인증 라이브러리/O15·P29·계정 운영/세션·현재 기관/역할 HTTP 증명, AuthAdmin·D31 동등 감사/최근 로그인, Node login UI 연결. 현행 업무 규칙은 바꾸지 않는다. M04: legacy provider/path를 보존하는 실제 객체 resolver/검증/서명 URL. M05: Worker·예약·임대 회수와 SENDING 결과 불명. M06/M07: 실제 TLS·장시간/부하·복원·컨테이너/프록시·운영 종료와 COMMIT 응답 유실 리허설. 기존 기관 상태 경합의 알려진 한계도 그대로 이관한다. 원격 자료/계정/파일 존재는 미확인이며 이번에 조회/이전하지 않았다.

공식 참고: [Postgres.js 연결/트랜잭션/종료](https://github.com/porsager/postgres), [PG17 SET ROLE](https://www.postgresql.org/docs/17/sql-set-role.html), [PG17 CREATE ROLE](https://www.postgresql.org/docs/17/sql-createrole.html), [Vite env/mode](https://vite.dev/guide/env-and-mode), [Vite envDir/envPrefix](https://vite.dev/config/shared-options). 세부 timeout/pool/patch는 사용자 운영 승인과 다른 P73 기술 구현 선택이다.
