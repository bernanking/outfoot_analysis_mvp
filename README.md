# OUTFOOT 족부 상담 분석 MVP 개발 문서

## UI Task 18 검토 보완·로컬 완료 · 2026-11-03

**Task18 DONE — 메뉴·홈 UI 및 로컬 회귀 검증 범위.** 사용자 전달 Claude ‘보완 후 커밋’ 판정에 따라 7개 직접 작성 SVG/이름 툴팁, 휴대폰 메뉴의 신규 접수 첫 초점, 같은 사용자·기관의 `me` 교체 시 중복 조회 방지를 보완했다. 제출 시각과 관리자 빈 카드는 선택 회신이 없어 연결 전 숨김을 구현 기본값으로 적용했다(사용자 확정 정책 아님). [보완·판단·검증 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-18-claude-검토-보완과-완료--2026-11-03-codex).

이번 전체 **2,007건**(웹69파일1,163건 포함), 전체 타입·린트 경고0·기존/Node 웹 빌드와 번들 검사를 통과했다. 첫 전체 검사의 임시 HTTP `EPERM`은 승인 후 재실행으로 구분하고 청크500kB 경고는 유지한다. 기존 Task18 변경과 보완을 한 로컬 커밋에 포함하며 푸시하지 않는다. 별도 Claude 재검토·실제 DB/Auth 업무·브라우저/실기기·접근성은 수행하지 않았다. Task23·Task15 P3-3·Task16 증거 제한·M07/M08는 유지하며 다음은 별도 Task19 요청이다. 아래 검토 대기 표기는 이전 회차 이력이다.

## UI Task 18 메뉴·홈 구현 및 로컬 검증 · 2026-11-02

**Task18 구현·로컬 검증 완료, 검토 대기(DONE 아님).** 기본 진입과 로그인 기본 도착지를 `/home`으로 바꾸고 `+ 신규 접수 → 홈 → 상담 → 환자 → 관리자 전용 관리 3개` 메뉴를 연결했다. 홈은 기존 작업함 집계·상담 검색 API를 사용하며 역할별 기본 범위, 5개 묶음, 단계 이동, 커서 더 보기, 실패/재시도와 늦은 응답 폐기를 제공한다. 환자 검색어는 기존 Pinia 메모리로만 전달한다. [변경·RED/GREEN·검증 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-18-실행-기록--2026-11-02-codex).

이번 루트 `npm test` **2,003건**(웹 69파일 1,159건 포함), 타입·린트 경고0·기존/Node 웹 빌드와 번들 검사를 통과했다. 기존 청크500kB 경고는 유지한다. 계약에 제출 시각이 없어 `제출 시각 정보 없음`으로 표시하고, 관리자 확인 카드는 Task21 연결 전 자리만 둔다. 실제 DB/Auth 업무·브라우저/실기기·접근성은 미검증이며 Task23·Task15 P3-3·Task16 증거 제한·M07/M08 게이트를 유지한다. 커밋/푸시·Task19 이후는 진행하지 않았다. 아래 기록은 이전 회차 이력이다.

## UI Task 17 완료·로컬 커밋 인계 · 2026-11-01

**Task17 DONE — QR 촬영 진입·대상 확인 UI 및 로컬 회귀 검증 범위.** Codex 재검토에서 필수 보완 없음으로 판정한 뒤 사용자가 커밋과 다음 작업 요청문 작성을 지시했다. 기존27파일을 한 로컬 커밋으로 묶는다. 별도 Claude 검토가 있었다고 기록하지 않는다. [완료 범위와 인계](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-17-완료커밋-인계--2026-11-01).

마지막 재검토는 관련209건·공백·공개729파일 지문 보존을 직접 확인했고, 앞선 보완 검증은 웹1,132건·전체 타입/린트·양쪽 빌드/번들 통과다. 커밋 준비에서도 코드 지문이 같아 테스트를 반복하지 않는다. 실제 카메라·QR 스캔·사진첩 잔류·접근성(Task23), Task15 P3-3와 Task16 증거 제한, M07/M08 게이트는 유지한다. 다음 요청은 **Task18 메뉴와 홈(내 작업함)**이며 이번에 구현·푸시는 하지 않는다. 아래 검토 대기/미완료 표기는 당시 이력이다.

## UI Task 17 자체검토·보완 · 2026-11-01

사용자 요청으로 Codex가 Task17을 직접 검토해 **P2 1건(방문 입력 잠금이 촬영 QR까지 비활성화함)**을 재현·수정했다. 방문 입력만 구역별 fieldset으로 잠그고 촬영 요약은 그 밖에 두어 QR 안내를 열 수 있게 했다. 실제 촬영 권한과 방문 입력 변경 차단은 유지한다. 이번 웹 전체 **68파일 1,132건**, 타입·린트 경고0·기존/Node 웹 빌드·번들 검사 통과. 관련209건·이전 루트1,975건은 합산하지 않는다. [자체검토·RED/GREEN·남은 제한](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-17-codex-자체검토와-p2-보완--2026-11-01).

자체검토 범위의 필수 보완은 해소했고 별도 Claude 검토·실제 환경 검수는 수행하지 않았다. Task17 DONE·커밋/푸시·Task18 이후·M07/M08는 진행하지 않는다. 아래 구현 당시 검토 대기와 검증 수치는 각 회차 이력이다.

## UI Task 17 촬영 진입·확인 구현 · 2026-11-01

**구현·로컬 검증 완료 / Claude 검토 대기.** PC의 토큰 없는 상담 촬영 QR, 로그인 후 복귀하는 `/capture/:consultationId`, 촬영 전 환자·칸 확인과 선택 파일 수명을 구현했다. 터치 ④는 확인 후 전송하고 PC ④의 기존 즉시 업로드는 유지한다. 서버 파일 권한과 같은 File·요청 본문으로 재확인하는 기존 절차를 재사용한다. Node 정적 경로에도 촬영 주소만 추가했다. [Task17 변경·RED/GREEN·검증 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-17-실행-기록--2026-11-01-codex).

이번 루트 테스트 **1,975건**(웹 68파일 1,131건 포함), 전체 typecheck·lint 경고0·기존/Node 웹 빌드·번들 검사 통과. 최초 샌드박스 실행의 임시 HTTP EPERM은 승인 후 재실행으로 구분한다. 실제 DB/Auth/S3·기존 서버·Docker·브라우저·카메라/QR 스캔·사진첩 저장은 미검증이며 Task23에서 별도 확인한다. Task17 DONE·커밋/푸시·Task18 이후·M07/M08는 진행하지 않았다. 아래 Task15·16 등의 문장은 각 회차 이력으로 보존한다.

## UI Task 15·16 완료와 커밋 승인 · 2026-11-01

**Task15 DONE — 최종결과 UI·로컬 회귀 범위. Task16 DONE — 작업함 API·단위/회귀 및 합성 실제 PostgreSQL4/4 검증 범위.** 사용자의 커밋·다음 작업 요청에 따라 완료 상태를 기록하고 기존41파일을 한 로컬 커밋에 포함한다. Task15의 사용자 전달 Claude ‘다음 묶음 진행’ 판정과 Task16 요청1 검토·실제4/4·실행 기록 대조를 근거로 하며, 별도의 Claude 최종 실행 기록 검토가 있었다고 주장하지 않는다.

커밋 준비에서는 검증 시점의 공개725파일 지문과 대조해 문서 외 변경0을 확인했다. 코드/테스트는 고치지 않고 테스트·DB 검사는 반복하지 않는다. 환자 목록 실제 DB 페이지·API/Auth 업무 흐름·화면·동시 경합/5초 초과 유휴/단절은 미검증이며 Task15 P3-3 모달 Tab 후보 공통화는 Task23 후속으로 유지한다. 다음 작업 요청은 **Task17 QR 촬영 진입과 촬영 화면**이며 이번에는 구현·설치·푸시·Task17/M07/M08 실행을 하지 않는다. 아래 검토 대기·실패·부분 통과 기록은 각 회차 이력이다.

## UI Task 16 요청 2 재실행 — 실제 SQL 4/4 통과 · 2026-11-01

**현재 상태: 실제 SQL 4/4 통과·실행 기록 검토 대기.** 승인된 기존 M02A A안을 한 회차 실행했다. 재개 전 `loadTarget()` 없이 포트32772에 재개했고, PostgreSQL17.11·업무 migration11개, API 준비 전후 역할 원장7/7·이름/순서/SHA256 일치·새 적용0건, 설정5항목 true를 확인했다. 실제 UI16 명령은 한 번만 실행해 exit0·PASS4건으로 완료했다.

합성 상태 표의 기관/담당별 집계, queue 검색, **상담 마이크로초 커서 페이지·종결 포함 검색, 최신 링크 규칙**을 실제 DB에서 확인했다. 소유 자료 정리·기록 제거·`UI16_LOCK_RELEASED`, 파일 records0/incomplete0, 별도 읽기 전용 DB COUNT의 표식 기관0, 최종 exited/running=false/exit0도 확인했다. 볼륨·자격증명을 보존했다. [단계별 명령·검사별 결과·증거 범위](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안실행-결과-파일-보존-후--2026-11-01-codex).

단계별 안전한 출력·종료 코드는 `/private/tmp/outfoot-ui16-request2-bjvazydi/`에 보존했다. 인프라 권한 재시도·실제 검사 재시도는0이다. 코드/테스트·Task15는 보존하고 문서4개·ledger만 추가했다. 테스트/typecheck/lint/build/Deno는 반복하지 않는다. 환자 목록 실제 DB 페이지·API/Auth 업무 흐름·화면·실제 동시 경합·5초 초과 유휴·단절은 미검증이다. **실행 기록 검토 후 Task16 완료와 Task15/16 커밋 여부는 사용자 결정**이며 Task16 DONE·커밋/푸시·Task17/M07/M08는 진행하지 않는다. 아래 실패·중단·부분 통과 기록은 각 회차 이력으로 보존하며 이번4/4와 합산하지 않는다.

## UI Task 16 요청 2 보완 — 재개 호출 결과 미확인으로 중단 · 2026-11-01

**현재 상태: 실제 UI16 검사4건 미실행 / 실행 기록 검토 대기.** 승인된 보완 절차에 따라 재개 전 `loadTarget()`을 제거하고 사전 확인을 통과한 뒤 `npm run pg:up`을 한 번 호출했다. 그러나 Codex의 도구 응답이 잘려 완료 출력·종료 코드를 확보하지 못했다. 결과를 추정하거나 명령을 반복하지 않고 승인된 중단 절차로 전환했다. 제품 SQL 실패 또는 `pg:up` 실패 판정은 아니다.

`npm run pg:stop` exit0과 최종 `docker inspect`의 **exited / running=false / exit0**을 확인했다. 정지 명령 내부 대상 확인/DB 연결에서는 포트32771·PostgreSQL17.11·업무 migration11개가 확인됐다. 종료 후 UI16 파일 기록0·미완성0이며, 이번 UI16 실행/소유 정리/잠금 획득·해제·DB 잔여 COUNT는 미실행이다. 파일0을 DB 잔여0으로 해석하지 않는다. [단계별 실행·미실행 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안재개-전-선행-확인-제거-후--2026-11-01-codex).

코드/테스트·Task15를 보존하고 문서4개와 ledger만 덧붙였다. 이전 실제 PASS2/4·요청1 검증·앞선 사전 확인 실패 기록은 아래에 보존한다. 테스트/typecheck/lint/build는 반복하지 않는다. 실제 DB 재확인은 여전히 필요하며, 실행 기록 검토와 별도 재실행 결정 뒤 진행한다. Task16 DONE·Task17/M07/M08·커밋/푸시는 진행하지 않는다.

## UI Task 16 요청 2 — 재개 전 대상 확인 실패로 중단 · 2026-11-01

**현재 상태: 실제 UI16 검사 미실행 / 실행 절차 Claude 검토 대기.** 사용자 전달 요청1 검토는 ‘요청2 준비 가능(P1/P2 없음)’이었다. 기존 A안 재실행을 승인받아 HEAD9870062·기존41파일·공개725파일 지문, state 존재·역할 파일7개/변경 없음·지정 이미지·M02A exited·UI16 파일 기록0/미완성0을 확인했다.

포트 전후 비교를 위해 Codex가 `pg:up` 앞에 둔 `loadTarget()`/기존 대상 이름 확인 단계에서 `TARGET_MISMATCH`가 발생했다. 실행 래퍼 exit1, `upAttempted:false`이며 **`npm run pg:up` 자체와 실제 DB 검사는 호출하지 않았다.** 이 선행 확인은 기존 A안의 pg:up이 포트를 갱신한 뒤 확인하는 순서보다 앞서 추가한 부분이다. 이번 결과를 제품 SQL 실패로 해석하지 않는다. 지시에 따라 재시도·추가 진단 없이 중단했다. [단계별 실행/미실행 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안요청-1-보완-후--2026-11-01-codex).

이번 네 검사는 모두 미실행이며 과거 PASS2/4를 합산하지 않는다. DB 잔여·잠금·정리·종료 시 inspect는 이번에 미검증이고, 0단계 exited 확인 뒤 재개 작업이 없었다. 문서4개와 ledger만 추가하며 코드/테스트·Task15·역할/의존성은 보존한다. 테스트·typecheck·lint·build는 반복하지 않는다. Task16 DONE·커밋/푸시·Task17/M07/M08는 진행하지 않는다. 다음은 Claude의 사전 확인 절차 검토와 별도 재실행 결정이다. 아래는 이전 회차 기록이다.

## UI Task 16 요청 1 — 커서 마이크로초 보존 보완 · 2026-11-01

**제품 SQL 원인 경로 확인·최소 보완·DB 없는 검증 완료 / Claude 검토 대기 / 실제 DB 미재확인.** 설치된 postgres.js3.4.9의 timestamptz 직렬화가 커서 `.123456Z`를 `.123Z`로 줄이는 것을 확인했다. 환자·상담 목록의 커서 두 곳을 `::text::timestamptz`로 바꿔 문자열 정밀도를 보존한다. Task16 이전부터 있던 환자 목록의 ‘더 보기’ 누락 가능성도 같은 수정에 포함한다. 검사 콜백 실패는 고정 검사 이름과 `AssertionError`/`OTHER`만 추가 출력하며 fixture·기대값·계약·전역 serializer는 유지한다.

이번 SQL 회귀7건·DB 도구49건, 루트 `npm test` **1,933건(Vitest1,709 + Node224)**, 전체 typecheck·lint(경고0)·웹 build/번들 검사·설치된 Deno2.1.4의 로컬 의존성 타입 검사 통과. 웹 JS1,041.88kB(gzip274.57kB) 크기 경고는 남는다. 부분 검사 수치는 전체에 포함하며 이전 수치를 합산하지 않는다. [원인 대조·형변환 감사표·RED/GREEN·검증 명령](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-요청-1--커서-마이크로초-손실-보완db-실행-없음--2026-11-01-codex).

SQLSTATE 없음만으로 과거 예외가 AssertionError였다고 확정하지 않는다. 실제 DB 결과는 여전히 아래 **PASS2/4**, 세 번째 나머지 단언과 네 번째는 미검증이다. DB·Docker·기존 서버·브라우저·원격·private 설정 접근·커밋/푸시 없이 기존41파일과 Task15 변경을 보존했다(요청한 전체 테스트의 임시 HTTP 대역은 포함). **Claude 검토 → 별도 요청2 승인 → 기존 A안 검사4건 재확인** 순서이며, 실패하면 검사 진행을 즉시 중단하고 승인된 정리·잔여 확인·정지만 수행한다. Task17/M07/M08는 시작하지 않는다. 아래 실패·부분 통과 기록은 당시 이력으로 보존한다.

## UI Task 16 PostgreSQL 재실행(A안·42846 수정 후) · 2026-11-01

**현재 상태: 코드/42846 보완 Claude 검토 통과 · 실제 SQL 2건 통과, DB 검증 미완료.** 승인된 A안으로 기존 M02A를 포트32770에 재개했습니다. PostgreSQL17.11·업무 migration11개, 역할 원장 준비 전후7/7 일치·새 적용0건, API 설정5항목 일치를 확인했습니다.

합성 준비 후 **기관/담당별 집계와 묶음별 정확한 ID 검색 2건은 통과**했습니다. 세 번째 페이지/커서·기존 검색 검사에서 `POSTGRES_CHECK_FAILED`(exit1, SQLSTATE 미출력)로 중단했고, 네 번째 최신 링크 추가 주입 검사는 실행하지 않았습니다. 이전42846은 재현되지 않았지만 이번 실패의 세부 원인은 안전 출력만으로 확정하지 않았습니다. 검사를 재시도하거나 코드를 변경하지 않았습니다.

소유 자료 정리·기록 제거·`UI16_LOCK_RELEASED`, 파일 기록/미완성0건, 읽기 전용 DB COUNT의 UI16 표식 기관0건을 확인했습니다. M02A는 **exited·running=false·exit0**으로 중지했고 볼륨·자격증명을 보존했습니다. [명령·종료 코드·증거 범위](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-재실행-기록a안42846-수정-후--2026-11-01-codex).

페이지/커서와 최신 링크 전체 검사, API/Auth 업무·화면·동시 경합/5초 초과 유휴/단절 재현은 미검증입니다. 다음 검토에서는 세 번째 검사의 실패 지점과 진단·보완 범위를 정해야 합니다. **Claude 재검토 대기**, Task17/M07/M08·커밋/푸시는 진행하지 않습니다. 아래 기록은 당시 회차의 결과이며 이번 PASS2와 이전 수치를 합산하지 않습니다.

## UI Task 16 PostgreSQL 재실행(A안) · 2026-10-31

**현재 상태: 코드 검토 통과 / 실제 SQL 오류로 DB 검증 미완료.** 승인된 A안(`pg:up` → 역할 원장 확인 → `pg:prepare-api` → 원장/설정 재확인)으로 포트 불일치는 해소했습니다. 재개 포트32769, PostgreSQL17.11·업무 migration11개, 역할 원장은 준비 전후 같은7개와 일치해 새 적용0건입니다.

UI16은 대상 확인 후 **`POSTGRES_CHECK_FAILED (42846)`·exit1, PASS0건**으로 끝났습니다. 실패 후 소유 자료 정리·기록 제거·잠금 해제는 성공했고, 파일 기록/미완성0건 및 읽기 전용 DB COUNT로 UI16 표식 기관0건을 확인했습니다. M02A는 **exited·exit0**으로 중지하고 볼륨·자격증명을 보존했습니다. [단계별 실행 기록(A안)](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-실행-기록a안--2026-10-31-codex).

집계·검색·최신 링크의4개 검사 통과, API/Auth 업무 흐름·화면·동시 실행 경합은 아직 증거가 없습니다. 오류의 정확한 SQL 위치는 현재 안전 출력만으로 확정하지 못했으며, 다음에는 허용된 범위의 원인 조사·필요시 최소 보완·재실행 결정이 필요합니다. 이번에는 코드/테스트를 고치거나 검사를 반복하지 않았습니다. Claude 재검토를 기다리며 Task17 이후·커밋/푸시는 하지 않습니다. 아래 port만 갱신 제안과 이전 결과는 당시 이력이고, 현재 재개 방식은 사용자 승인 A안입니다.

## UI Task 16 실제 PostgreSQL 검사 시도 · 2026-10-30

**코드 검토 통과 / 실제 DB 검사 대상 불일치로 중단 / DB 검증 대기.** 승인된 기존 M02A만 재개했고 포트가 `32768`로 바뀌었습니다. PostgreSQL17.11·적용 migration11개를 확인했으나, UI16 검사에서 기존 API 설정의 포트 불일치로 `TARGET_MISMATCH`(exit1)가 발생했습니다. **PASS 0건**, 합성 자료 준비 전 중단이며 파일 기록/미완성 기록은0건입니다. 실패 후 중단 지시에 따라 DB 잔여 COUNT는 미실행이므로 DB 잔여0으로 보고하지 않습니다.

M02A는 다시 **exited·exit0**이며 볼륨·자격증명을 보존했습니다. 코드/테스트·API 설정·migration·역할은 변경하지 않았습니다. 재실행 전에는 소유 확인 후 기존 API 설정의 **port만** 새 재개 포트로 맞추는 제한 작업의 별도 승인이 필요합니다. `pg:prepare-api`는 실행하지 않았습니다. [단계별 명령·종료 코드·후속 결정](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실제-postgresql-검사-실행-기록--2026-10-30-codex).

실제 SQL 집계·검색·최신 링크·정리는 통과 증거가 없고, API/Auth 흐름·화면·동시 실행 경합도 미검증입니다. 이번에는 문서/기록만 갱신했으며 Claude 재검토를 기다립니다. Task17 이후·커밋/푸시는 하지 않았습니다. 아래 검사 수치와 미실행 문장은 이전 회차 이력입니다.

## UI Task 16 작업함 API · 2026-10-30

**코드·단위/회귀 검사 완료 / 실제 DB 검증 미실행 / Claude 검토 대기.** 5개 작업함 묶음의 건수 API와 검색 `queue` 조건, 웹 조회 서비스만 추가했습니다. 요청자 기관·MINE 담당 범위, 종결/삭제 제외와 기존 정렬·커서를 유지합니다. 홈/메뉴 연결(Task18)은 하지 않았습니다. [실행·DB 재검사 인계](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실행-기록--2026-10-30-codex).

이번 전체 `npm test` **1,890건(Vitest1,707 + Node183)**, 전체 typecheck·lint(경고0) 통과. 웹66파일1,089건은 전체의 부분입니다. API 빌드와 테스트 소유 임시 HTTP 대역은 포함하지만 실제 DB/Auth/S3 통합은 아닙니다. M02A가 중지돼 있고 시작은 허용 범위 밖이라 대상 사전 검사에서 멈췄습니다. SQL 통합/정리 코드는 작성했으나 통과로 기록하지 않습니다.

Task15/P3는 사용자 전달 Claude 재검토에서 ‘다음 묶음 진행’이며 미커밋 변경을 보존했습니다. Task17 이후·커밋/푸시는 하지 않았습니다. P3-3 모달 Tab 공통화는 Task23 전 후속, M07/M08는 별도 게이트입니다. 아래 상태·검사 수치는 이전 회차 이력입니다.

## UI Task 15 Claude 검토 후 P3 보완 · 2026-10-30

**본 구현은 Claude ‘다음 묶음 진행(P1/P2 없음)’ 판정, 이번 P3 보완은 구현·로컬 검증 완료 / 재검토 대기.** 일반 결론에 남은 종결 사유를 명시적으로 지우도록 안내하고, 결과 확인이 필요한 상태의 하단 바는 같은 요청 확인 하나만 제공합니다. 조회 전용에서도 보관 요청은 화면 안에서 확인할 수 있습니다. [보완 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-15-claude-검토-후-p3-보완--2026-10-30-codex).

이번 웹 전체 **65파일 1,085건**, 전체 typecheck·lint(경고 0) 통과. 관련 440건은 부분 검사이며 합산하지 않습니다. 빌드·실제 환경은 이번에 실행하지 않았습니다. 공통 모달 Tab 후보 정리는 Task23에 남기고 Task16 이후·커밋/푸시는 진행하지 않습니다. 아래 상태와 검사 수치는 앞선 회차 이력입니다.

## UI Task 15 최종결과 · 2026-10-30

**현재 상태: 구현·로컬 검증 완료 / Claude 검토 대기.** 기준 `9870062` 위에서 ⑥의 결론별 작성 칸·고객 미리보기·확정 검토·명시적 새 개정을 연결했습니다. 기존 권한/요청·원본/개정·인쇄 계약은 유지하며 pending/CAS 대상과 저장 초안을 분리합니다. [실행 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-15-실행-기록--2026-10-30-codex).

이번 웹 전체 **65파일 1,077건**, 전체 타입·린트 경고0·기존/Node 웹 빌드와 번들 검사 통과. 이전/부분 검사와 합산하지 않습니다. 실제 DB/서버/브라우저/인쇄·원격은 미실행이며 높이·태블릿·초점 검수는 Task23에 남습니다. Task14의 초안 없는 결과 문구도 보완했습니다. Task16 이후·커밋/푸시는 하지 않았습니다. 아래 상태는 이전 회차 이력이며 M07/M08 게이트는 유지합니다.

## UI Task 14 Claude 검토 완료 · 2026-10-30

**커밋 전 재검증:** 사용자 요청에 따라 전체 `npm test` **1,802건(Vitest1,619 + Node183)**, 전체 타입·린트·diff/신규 파일 공백 검사를 통과했습니다. 웹63파일1,032건은 그 부분입니다. 첫 샌드박스 loopback EPERM 실패와 승인된 재실행을 [기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-14-커밋-전-검증--2026-10-30)으로 구분합니다. Task15 구현·푸시는 하지 않으며 아래 커밋 미실행 문장은 앞선 회차 상태입니다.

**최신 상태: Claude 검토 완료 — 다음 묶음(Task 15) 진행 가능.** 사용자 전달 결과는 필수 보완·새 회귀 없음입니다. [검토 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-14-claude-최종-검토-완료--2026-10-30). 중복 전달 회차에서 테스트를 다시 실행한 것으로 세지 않으며, Claude가 직전 검토에서 확인한 웹 전체63파일1,032건·타입·린트 결과는 Codex 검사와 분리합니다.

초안 없는 결과에도 초안 안내가 보이는 선택 P3는 Task15 인계로 남겼습니다. 이번에는 제품 코드를 변경하거나 테스트를 재실행하지 않고 문서/진행 기록만 갱신했습니다. Task15 이후·커밋·푸시는 미실행이며 실제 화면 검수(Task23)와 M07/M08 게이트는 그대로입니다. 아래 검토 대기는 당시 이력입니다.


## UI Task 14 분석 단계 · 2026-10-30

**현재 상태: 구현·로컬 검증 완료, Claude 검토 대기.** 기준 `6299c77` 위에 ⑤를 요청 전 확인 → 발도장 분석 → AI 검토 초안으로 연결했습니다. 저장값 기반 안내, 상태·현재성·조회 성공의 구분, 최근 5건/이전 이력과 기술 정보 접기를 적용하고 기존 권한·요청/재확인·폴링을 유지했습니다. [실행 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-14-실행-기록--2026-10-30-codex). 실제 공급자 연결 업무 T14가 아닙니다.

이번 웹 전체 **63파일 1,032건**, 전체 typecheck·lint(경고 0)·기존/Node 웹 빌드와 번들 비밀값 검사 통과. 이전/부분/Claude 검사와 합산하지 않습니다. 500kB 청크 경고는 유지합니다. 실제 DB/Auth/S3/Worker·브라우저/실기기·원격은 미실행이며 실제 배치·초점·화면 낭독기는 Task 23에 남습니다. Task 15 이후·커밋·푸시를 진행하지 않았습니다. 아래 Task 13 등의 현재/대기 표기는 당시 이력입니다.


## UI Task 13 최종 검토 완료 · 2026-10-30

**커밋 전 재검증:** 사용자 커밋 요청에 따라 현재 작업 트리에서 전체 `npm test` **1,722건(Vitest 1,539 + Node 183)**, 전체 typecheck·lint·diff/신규 파일 공백 검사를 통과했습니다. 웹 **60파일 952건**은 전체 검사의 부분입니다. 첫 샌드박스 실행의 loopback `listen EPERM` 실패는 기록에 보존하고, 승인된 재실행에서 통과했습니다. 실제 DB/기존 서버/브라우저/원격은 사용하지 않았습니다. [상세](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-13-커밋-전-검증--2026-10-30). Task 14는 아직 시작하지 않았으며 아래 커밋 미실행 문장은 앞선 회차 상태입니다.

**현재 상태: P2·P3 보완까지 Claude 재검토 완료, 다음 묶음(Task 14) 진행 가능.** [최종 검토 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-13-최종-검토-완료--2026-10-30)은 사용자 전달 결과입니다. Claude의 웹 전체 **60파일 952건** 기본 병렬 통과는 앞선 Codex 검사와 분리하며 합산하지 않습니다. 이전 타임아웃 원인은 미확정입니다. 같은 유형·같은 쪽 사진의 버튼 이름 중복은 Task 23 접근성 검수의 선택 보완으로 남겼습니다. 이번에는 문서만 갱신하며 Task 14 착수·커밋·푸시는 하지 않았습니다. 아래 검토 대기 상태와 수치는 당시 이력입니다.

## UI Task 13 검토 후 보완 · 2026-10-30

**최신: P2·P3 보완 구현/로컬 검증 완료, Claude 재검토 대기.** ② 제출 사진의 원본 변경은 막고 기존 별도 품질 기록 기능을 복구했습니다. 일반 readonlyIds는 유지하고 ②만 명시 연결·서버 canEdit을 확인합니다. 카드/좌우 보기 접근성 이름과 출처 표시도 보완했습니다. [보완 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-13-claude-검토-후-p2p3-보완--2026-10-30-codex).

웹 전체 첫 병렬 실행은 타임아웃으로 실패했고, timeout 변경 없이 Worker2개 재실행에서 **60파일952건** 통과했습니다. 전체 타입·린트·양쪽 웹/번들 검사 통과, 기존 500kB 경고 유지. 실제 환경·Task14 이후·커밋/푸시는 미실행입니다. 아래935건과 상태는 보완 전 이력입니다.


## UI Task 13 파일 카드·좌우 보기 · 2026-10-30

**최신 상태: 구현/로컬 검증 완료·Claude 검토 대기.** `28a66cc` 위에 ④ 카드·터치 입력 분기·좌우 보기·환자 사진 ② 분리를 연결했습니다. 기존 요청/재확인·버전·삭제 대상·권한을 유지합니다. [Task 13 실행 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-13-실행-기록--2026-10-30-codex). 이번 웹 전체 **60파일 935건**, 전체 타입·린트·기존/Node 웹 빌드·번들 검사 통과. 이전/부분 수치와 합산하지 않습니다. 실제 서버/DB/브라우저 미실행, 500kB chunk 경고 유지. Task 17 QR/업로드 전 확인과 Task 23 실검수는 남아 있습니다. Task 14 이후·커밋/푸시는 진행하지 않았습니다. 아래 Task 12 등의 상태는 당시 이력입니다.


## UI Task 12 방문상담 재구성 · 2026-10-30

**최신 상태:** Task 12 본 구현·선택 P3·키 순서 회귀 보완까지 Claude 재검토 완료, **다음 묶음(Task 13) 진행 가능**입니다. [최종 검토 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-12-최종-검토-완료--2026-10-30)은 사용자 전달 결과입니다. 이후 사용자 커밋 요청에 따라 웹 전체를 다시 실행해 **58파일 887건 통과**를 확인했습니다. 이전 879건·부분/Claude 검사와 합산하지 않습니다. Task 13 이후와 원격 푸시는 진행하지 않습니다. 아래 커밋/검토 대기 표기는 당시 이력입니다.

**P3 보완 당시 상태:** 본 구현은 Claude ‘다음 묶음 진행’ 판정을 받았고, 선택 P3(정정 입력 임시 보존·배열 원소 오류 연결)를 추가 보완했습니다. 보완 후 웹 전체 **58파일 879건**, 타입·린트·기존/Node 웹 빌드·번들 검사 통과. [P3 보완 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-12-claude-검토-후-p3-보완--2026-10-30-codex)은 재검토 대기이며 Task 13 이후는 미착수입니다. 아래 869건과 검토 대기는 본 구현 당시 이력입니다.

③ 방문상담을 다섯 구역·접힌 나머지 항목·세 확인 모드·라벨 오류 요약·촬영 상태 요약으로 구성했습니다. 원답/방문 개정, 권한·409·결과 불명·이탈 보호는 기존 계약을 유지합니다. [변경·차이·검증·인계](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-12-실행-기록--2026-10-30-codex).

이번 **웹 전체 58파일 869건**, 전체 타입·린트(경고 0)·기존/Node 웹 빌드·번들 검사 통과. 실제 서버/DB/브라우저는 미실행이며 chunk 500kB 경고는 유지합니다. **Task 12 구현/로컬 검증 완료·Claude 검토 대기, Task 13 이후 미착수**입니다. 기준은 Task 1~11 및 검토 보완을 포함한 `5d6c871`이고 이번 커밋/푸시는 없습니다. 아래 이전 검사 수치와 당시 대기 상태는 이력입니다. Task 23 실제 검수와 M07/M08 게이트는 유지합니다.

## UI Task 11 접수·사전답변 재구성 · 2026-10-27

Claude의 N1~N4 해소 판정 뒤 Task11을 구현했습니다. 접수 링크의 상태별 대표 행동·더보기·별도 담당 변경 카드와 사전답변의 원답 주의 후보·접힌 답변 묶음을 연결했습니다. 원답/저장된 확인 이력과 제출 사진 읽기 권한을 보존하고 첫 렌더 조회 중 표시도 보완했습니다. [실행·차이·검증](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-11-실행-기록--2026-10-27-codex).

이번 전체 **1,591건 통과**, 타입·린트(경고0)·기존/Node 웹 및 API production 빌드·번들/경계/패치 검사 통과. 실제 DB/브라우저 등은 미실행입니다. **Task11은 구현/로컬 검증 완료·Claude 검토 대기, Task12 이후 미착수**입니다. 아래 이전 회차 수치와 미착수 표기는 당시 기록이며 합산하지 않습니다. Task23 실제 렌더/기준선 캡처와 M07/M08 게이트는 유지합니다.


## UI Task 8~10 후속 보완 · 2026-10-27

Claude가 F1~F8을 모두 해소로 판정한 뒤 남긴 N1~N4를 보완했습니다. 초기 접수 조회 중 표시, 재조회 이름, Task 15 문서와 고정 로그 분류를 정리하고 F3의 추가 조회 중 변경 테스트를 보강했습니다. 이번 전체 테스트 **1,575건**, 타입·린트·기존/Node 웹 및 API 빌드 통과. [후속 보완 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-810-후속-n1n4-보완-기록--2026-10-27-codex). 실제 브라우저/DB 검증은 미실행이며 Task 11 본문은 미착수입니다. 아래 1,564건은 앞선 F1~F8 보완 회차 기록입니다.

## UI 재설계 Task 8~10 검토 보완 · 2026-10-27

Claude 검토의 P3 F1~F8을 보완했습니다. 접수의 독립 조회·재조회 실패 복구·변경 알림 대기, 넓은 화면 주의 목록 초점, 촬영 불가·확정본 최신성·로딩 표시와 요약 API의 전체 실패 처리를 정리했습니다. 이번 전체 테스트 **1,564건**, 타입·린트·기존/Node 웹 및 API 빌드가 통과했습니다. 실제 브라우저/DB 검증은 미실행이며 Task 11은 아직 시작하지 않았습니다. [구현·검증·후속 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md#검토-f1f8-보완-기록--2026-10-27-codex).

## UI 재설계 Task 8~10 · 2026-10-26

기존 Task 1~7 변경을 보존하고, Claude가 완료한 단계 모델(Task 8)·요약 계약(Task 9 일부)에 이어 단계 요약 API와 상담 작업 공간 틀(Task 10)을 연결했습니다. 공통 정보 줄·6단계 이동·요약 패널·하단 행동 바를 추가하고 방문 편집기의 409·결과 불명·세션/이탈 보호를 그대로 옮겼습니다. [계획의 Task 9·10 실행 기록](docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md)에 변경점과 검증을 남깁니다.

Task 11 이후 화면 재구성은 미착수입니다. 실제 브라우저·태블릿 배치와 보류한 기준선 캡처(`0785c3a`)는 Task 23에 남아 있으며 UI 전체 완료·고객 검수 완료가 아닙니다. 기존 M06 로컬 완료와 M07/M08 승인 게이트는 유지합니다.

## M06C 완료 · 2026-10-18

**M06C DONE, M06 DONE — 로컬 통합·Docker·독립 복원 검증 범위.** 원본을 중지한 상태에서 별도 PG/S3/볼륨으로 합성 DB/Auth/파일/키를 복원하고 실제 로그인·업무/이력·브라우저와 Worker 실행 차단/명시 재개를 확인했습니다. [복원 절차·이번 증거·시간/제한·정리](docs/36_RESTORE_LOCAL.md), [실행 계획](docs/plans/2026-10-18-m06c.md)을 따릅니다.

이번 결과는 전체1,239·복원 API10·Worker9·Chrome9·보강 이력/cutoff4·안전7·현재 이미지3으로 구분하며 부분/이전 검사와 합산하지 않습니다. 타입·린트·양쪽 웹/API/Worker/Docker 빌드·비밀값/경계/patch·Deno·diff를 확인했습니다. 보강 백업1.5초, 준비된 독립 대상의 복원 재개 구간6.915초는 운영 RPO/RTO가 아닙니다. 소유 자료/객체/실패 주입0, 세 대상의 각5서비스 exit0·각6볼륨/private 재개 설정 보존, 민감 백업 사본 정리 완료입니다.

M07/T18A 원격 환경·보안/운영 설정·원격 복원/배포 승인, T17/T04B 원격/고객 검수, 실제 inventory·계정 A/B/매핑/세션 결정과 M08 전환 승인은 남습니다. O07/O08/O13/O15/O16·실제 분석/임상 정책을 확정하지 않았습니다. **M07은 시작하지 않고 대기합니다.** 아래 단계별 상태/수치는 당시 이력입니다.

## M06B 전체 합성 업무 검증 완료 · 2026-10-18

**M06B DONE — 로컬 컨테이너 전체 합성 검증 범위**입니다. 실제 업무 API로 질문지/파일→mock 발도장·AI→최종확정/개정→과거 인쇄→관리자 삭제/감사를 확인했습니다. [검사별 증거·재현·제한](docs/35_CONTAINER_E2E_LOCAL.md)과 [실행 원장](docs/plans/2026-10-17-m06b.md)을 따릅니다. 제품 업무 코드·계약·migration·의존성은 이번에 변경하지 않고 검증/소유 자료 정리 도구를 보완했습니다.

이번 전체1,236·업무21·파일/경합32·Worker18·컨테이너 중단13·실제 COMMIT 응답 단절1, Chrome14/10/5와 기존 연결Chrome6을 각각 통과했습니다. 현재/이전 PDF 각4페이지를 전부 렌더링해 확인했고, 실제1,803초/API1·Worker2·세션2 조건에서34업무/69작업을 처리했습니다. 기존 컨테이너 연결12·종료8·설정거부4·이미지3 및 타입/린트/빌드/비밀값/경계/patch/Deno/diff도 통과했습니다. 묶음·반복·이전 수치는 합산하지 않습니다.

합성 자료·세션·진행 작업·실패 주입·임시 PDF/자격증명/계측 자원을 정리했고5서비스exit0·6재개volume/private설정을 보존했습니다. **M06은 IN_PROGRESS, 다음 M06C는 TODO·대기**입니다. 독립 DB/Auth/파일/합성 키 복원, M07 원격/보안/운영 설정, M08 실자료/전환·O13/O16 승인은 남습니다. 아래 단계별 상태·수치는 당시 이력입니다.

## M06A Docker 실행 기반 완료

**M06A DONE — 로컬 Docker 실행 기반 범위**입니다. 전체1,236·컨테이너12·종료8·설정거부4·Chrome6·이미지3 검사를 통과했습니다. 웹/API와 별도 Worker production 이미지, 새 격리 Compose PostgreSQL/S3·TLS·UID1000/0600 설정 주입을 추가했습니다. 기존 환경과 업무 규칙은 보존합니다. [명령·검사·알려진 제한](docs/34_DOCKER_LOCAL.md), [실행 계획](docs/plans/2026-10-17-m06a.md)을 따릅니다. M06은 IN_PROGRESS이며 M06B 전체 업무/장시간·M06C 독립 복원은 TODO입니다. 아래 M05의 다음 단계 대기는 당시 기록입니다.

`npm run container:build` → `container:up` → `container:prepare` → `container:start` 순서입니다. 준비는 명시적이며 앱 시작은 DDL/seed를 실행하지 않습니다. `container:status`는 비밀값 없이 실제 포트·프로세스·마지막 poll을 표시하고, `container:stop`은 볼륨을 보존합니다. 최초 고정 기반 이미지 pull·권한·TLS·검증/정리는 위 문서를 먼저 확인합니다. 원격 배포 설정이 아닙니다.

## M05 완료 · 다음 M06 대기

**M05 DONE — 로컬 Worker 전환 범위**입니다. 별도 Node Worker가 기존 발도장/AI 실행기와 SQL을 재사용하고 요청 종료 후 주기 실행·선점·임대 회수·전송 상태·중단 복구를 처리합니다. 제한 Worker 역할, 기관 상태와 dispatch 잠금, 명시적 합성 mock 설정을 연결했습니다. 기존 소스/미커밋 변경은 보존했습니다. [실행·검증·한계](docs/33_NODE_WORKER_LOCAL.md), [계획](docs/plans/2026-10-17-m05.md).

이번 검사: 전체1,221, Worker 실제 통합65, Chrome9, PG45·DB/production25+기본3, 파일34·Auth26·계정29·archive32. 타입·린트·양쪽 웹/API/Worker production 빌드·비밀값·경계·패치·Deno·diff도 통과했습니다. 각 묶음과 이전/부분 수치는 중복 합산하지 않습니다.

```sh
npm run worker:prepare-local
npm run worker:build
npm run worker:check-local
npm run worker:check-browser
```

먼저 위 실행 문서대로 소유 확인된 PG/S3와 API/Auth/Storage 재개 설정을 준비합니다. 일반 Worker는 APP_ENV·0600 `OUTFOOT_WORKER_DATABASE_CONFIG`·명시적 mock 설정을 받고 `npm run worker:start`로 실행합니다. 시작 시 migration/fixture를 만들지 않습니다.

자기 합성 자료/진행 작업/연결/실패 주입/임시 설정은 정리했습니다. PG는 exit0, S3는 기존10초 stop 뒤 **exit137 강제 종료**로 중지됐고 볼륨/재개 설정은 보존했습니다. S3 정상 종료·내구성/복원 검증으로 해석하지 않습니다. 기존 Supabase cron 현재 상태는 미확인입니다.

M06 전체 업무/Docker/장시간/복원, M07 Railway/TLS/운영 설정, M08 실자료/단일 실행 주체/복귀와 O16 등 승인은 미완료입니다. 실제 분석/AI/임상 승인이 아니며 businessReady=false를 유지합니다. **M06은 시작하지 않고 대기합니다.** 아래 M04B와 이전 기록의 수치·당시 대기 상태는 이력입니다.

## M04B 로컬 파일 전환 완료 · 당시 기록

M04B와 M04를 **DONE — 로컬 파일 전환 범위**로 정리했습니다. 실제 Node/Better Auth/PostgreSQL/S3에 직원·공개 질문지 파일 업무와 검증 위치 registry를 연결했습니다. Node 전송 경로는 실제10MiB 상한을 S3 저장 전에 적용하며, 과거 v1 참조·분석 hash·확정 개정은 보존합니다. [실행·검증·게이트](docs/32_NODE_MEDIA_LOCAL.md), [계획](docs/plans/2026-10-17-m04b.md).

이번 결과: 전체1,216, 실제 파일 통합34, Chrome16+production 종료2, S3 회귀27/Chrome8, PG45·DB/production25+기본3, Auth26·계정29·archive32. 각 묶음은 서로 합산하지 않습니다. `npm run media:prepare-node`, `media:check-node`, `media:check-browser`를 추가했으며 DB 검사는 순차 실행합니다.

Worker·실제 Railway·실자료 이전·O16 운영 보호는 미완료 게이트입니다. `/ready`는503, businessReady=false를 유지합니다. M05는 시작하지 않고 대기합니다. 아래 M04A와 이전 단계의 미연결 설명·수치는 **그 단계 종료 당시 이력**입니다.

## M04A 로컬 S3 검증 완료 · M04 진행 중

서버 전용 S3 어댑터와 소유 확인된 SeaweedFS4.48 검증 환경을 추가했습니다. 검사한 정확한 바이트의 조건부 저장·동시 쓰기·응답 유실·서명/CORS·정리를 확인했습니다. **M04A DONE, M04 IN_PROGRESS**이며 production Storage는 미연결입니다. [실행·검증·제한·M04B 설계](docs/31_S3_STORAGE_LOCAL.md)를 따릅니다.

```sh
npm run s3:up
npm run s3:check
npm run s3:check-browser
npm run s3:stop
```

최초 이미지 준비·중단 fixture 정리는 위 문서의 명령을 사용합니다. 이번 전체1,208·실제 S3 27·Chrome8 및 타입/린트/빌드/비밀값/경계/patch/Deno 검사를 통과했습니다. 과거 검사 수치와 중복 합산하지 않습니다. 로컬 S3는 중지하고 bucket/volume/private 재개 설정을 보존했습니다. 기존 DB/계정/파일은 변경하지 않았습니다.

서명 PUT의 업로드 전 크기 제한, 실제 Railway 조건부 쓰기·운영 보호(O16)는 미충족/미검증입니다. 최대10MiB 완료 검사를 ingress 제한으로 설명하지 않습니다. 다음 M04B는 위치 registry·DB READY/권한·공개 링크/웹·기존 분석 hash 보존을 담당하며 **시작하지 않고 대기**합니다. 아래 M03 기록의 “다음 M04 대기”와 수치는 당시 기록입니다.

## M03D 완료 · M03 로컬 인증 전환 완료 (당시 기록)

합성 과거 Auth 감사의 불변 보존·중복 없는 수입·제한 관리자 조회와 계정 이전 매핑 계약, 전환/복귀 계획을 추가했습니다. **M03D DONE, M03 DONE — 로컬 인증 전환 범위**입니다(D34). 실제 계정/과거 감사는 읽거나 이전하지 않았고 Railway는 미배포입니다. [실행·검증·미실행·승인 게이트](docs/30_AUTH_ARCHIVE_LOCAL.md)를 따릅니다.

```sh
npm run pg:up
npm run pg:prepare-auth
npm run api:build
npm run web:build-node
npm run auth:check-archive-node
npm run auth:check-archive-browser
npm run pg:stop
```

이번 전체1,188·실제 archive/Auth/HTTP32·계정29/인증26·PG45·DB/production25+3·Chrome 신규7/기존7·production3과 타입/린트/빌드/비밀값/경계/patch/Deno 검사를 통과했습니다. DB 검사는 순차 실행하며 도구가 자기 합성 자료만 생성·정리합니다. 기준 DB는 중지하고 스키마·볼륨·재개 설정을 보존했습니다.

M06/M07 운영 세션·요청 제한·HTTPS/proxy·전체 업무/복원, M07/M08 전 실제 inventory·A/B 이전 방식·mapping/세션 선택, M08 실제 이전/전환과 O13/O07은 별도 미완료 게이트입니다. 다음 M04 파일 전환은 시작하지 않고 대기합니다. 아래 M03C/B/A 설명과 검증 수치는 당시 기록입니다.

## M03C 관리자 계정·감사 로컬 연결 완료 (당시 기록)

새 Node 환경에 직원 생성/PENDING 복구, 비밀번호 초기화·중지·재활성·역할 변경, 최근 로그인과 업무/D31 감사 조회를 연결했습니다. [계약·실행·이번 검사·한계](docs/29_NODE_ACCOUNTS_LOCAL.md)를 따릅니다. M03C는 로컬 DONE, 부모 M03은 과거 감사 archive·이전 mapping 기록과 운영/이전 게이트가 남아 IN_PROGRESS입니다. 실제 계정·과거 감사 이전, Railway 배포는 하지 않았습니다.

```sh
npm run pg:up
npm run pg:prepare-auth
npm run api:build
npm run web:build-node
npm run auth:check-accounts-node
npm run auth:check-accounts-browser
npm run pg:stop
```

DB 검사는 순차 실행합니다. 처음 합성 관리자만 서버 fixture로 준비하고 이후 관리 흐름은 업무 API로 검사합니다. 일회 비밀번호를 잃은 완료 요청은 같은 키로 결과만 확인하며, 새 초기화는 다시 명시해야 합니다. 아래 M03B/A의 미연결 설명은 당시 기록입니다. M04는 시작하지 않고 대기합니다.

## M03B 로컬 연결·검증 완료 · D33 (당시 기록)

사용자가 Better Auth 1.7.10·DB 세션·폐기·감사 장애 정책을 채택했습니다. 새 Node 환경에 정식 로그인·세션·현재 권한·D31 제한 감사를 연결했고, [실행·이번 검증·미연결 범위](docs/28_NODE_AUTH_LOCAL.md)를 따릅니다. 아래 M03A의 미승인/미연결 설명은 당시 기록입니다. 전체 M03(계정관리·감사 관리자 조회·실제 이전)은 계속 IN_PROGRESS이고 Railway 미배포입니다.

```sh
npm run pg:up
npm run pg:prepare-auth
npm run api:build
npm run web:build-node
npm run auth:check-node
npm run auth:check-browser
npm run pg:stop
```

검사 도구는 합성 계정만 준비하고 자체 정리합니다. 실제 계정 발급/초기화 도구로 쓰지 않습니다. 기존 Supabase·PoC DB에는 적용하지 않습니다. 일반 Node 시작은 `OUTFOOT_DATABASE_CONFIG`와 별도0600 `OUTFOOT_AUTH_CONFIG`, 같은 출처 `ALLOWED_ORIGINS`·`PORT`, `OUTFOOT_WEB_ROOT`를 명시합니다. 비밀값을 터미널에 출력하거나 기존 `.env`를 재사용하지 않습니다. 설정/계정 없는 기본 실행은 계속 업무 미연결이고 `businessReady=false`입니다.


## D32~D34 초기 전환 기록 · 당시 상태

T16은 D31 제한 범위의 로컬 구현·검증 DONE으로 확인했습니다(기준 커밋 `a94d35d`). Railway 전환은 **M00·M01·M02A·M02B 로컬 구현·검증 완료(M02 DONE), M03A~M03D 로컬 인증·계정/감사·합성 archive 검증 완료(M03 DONE — 로컬 인증 전환 범위)**입니다. 업무 연결은 기존 Cloudflare/Supabase 구현을 유지하며 Node SQL·같은 출처 정적 웹은 연결했고 Auth 로그인·현재 권한·제한 감사는 M03B에서 연결했고 관리자 계정관리·감사 조회까지 연결했고 Storage·Worker와 Railway 배포는 미완료입니다. 로컬에는 기존 계정·업무 자료가 있고 원격 자료는 미확인입니다.

- [전환 영향·인증 후보·파일/키 보존·공식 제약](docs/24_RAILWAY_TRANSITION.md)
- [M01~M08 실행 계획과 바로 사용할 첫 작업 요청](docs/plans/2026-10-16-railway-migration.md)
- [작업표·기존 작업과의 선후관계](docs/15_TASKS.md#railway-전환-작업--d32)

M02는 로컬 범위 DONE입니다. **M03A 인증 후보 PoC·O15/P29 결정 준비를 완료**했고, M03 전체는 D34의 로컬 인증 범위 DONE입니다. [후보 결과·결정안·정확한 완료 판정](docs/27_AUTH_POC_LOCAL.md)을 따릅니다. 이후 D33 승인으로 M03B 로컬 연결·검증을 완료했습니다. 이후 M03C에서 계정관리/감사 조회를 연결했습니다. [M02B 실행·검증·제한](docs/26_NODE_POSTGRES_LOCAL.md)을 따릅니다. M03의 운영/실제 이전 게이트는 [M03D 기록](docs/30_AUTH_ARCHIVE_LOCAL.md)을 따르며 파일은 M04에서 연결합니다. 실제 계정 이전(O15), 파일 보호/복원(O16), 원격 계정/리전/예산/배포(O08), 운영(O07·O13)은 각각 필요한 단계 전 확인합니다.

문서 버전: 1.2 · 작성일: 2026-09-22 · 갱신: 2026-10-17 · 상태: T01·T01A·T04·T04A 완료·T02 로컬 구현·검증 완료·T03 로컬 구현 범위 완료(2026-10-05, 원격 검증·운영 승인 아님, 남은 검수는 후속 작업으로 이관)·T05 환자 관리 로컬 구현 범위 완료(2026-10-05, 원격 검증·운영 승인 아님, 남은 항목은 후속 작업으로 이관)·T04B 통합 테스트 단계로 연기(D27)·실제 발도장·AI 분석 후순위(D28)·원격 중간 검수 우선(D29 유지)·Railway 전환 M00·M01·M02 로컬 완료/M03A~M03D·M03 로컬 인증 DONE(D32~D34)·T06 상담 접수·질문지 링크 로컬 구현 범위 완료(2026-10-07, 원격 검증·운영 승인 아님, 남은 항목은 T07·T08·T16·T17·T18A·T18B로 이관)·T07 공개 질문지 로컬 구현 범위 완료(2026-10-08, 원격 검증·AT 전체 통과·운영 승인 아님)·T08 방문상담 로컬 구현 범위 완료(2026-10-13)·T09 비공개 파일 로컬 구현 범위 완료(2026-10-13, D30 A안 유지·AT-27 정의 정합성 반영, 원격 검증·AT 전체 통과·운영 승인 아님)·T10 분석 계약·mock 로컬 구현 범위 완료(2026-10-14, 실제 분석은 미구현)·T10A 지속 실행기 로컬 구현 범위 완료(2026-10-15, 합성·mock 검증)·T13 AI 검토 초안 로컬 구현 범위 완료(2026-10-15, SUMMARY_ONLY mock)·T15 로컬 구현·검증 완료(DONE, 2026-10-16, 실제 Chrome 다중 페이지 PDF 확인 포함)·T16 로컬 구현·검증 DONE(2026-10-16, D31 A안의 제한된 로그인 실패 수집 포함·전환 M02 완료/M03A PoC)

이 저장소는 지금까지의 대화와 클라이언트 질문지 원문을 정리한 개발 문서와 TypeScript·Vue 3 웹, Supabase Edge Function 구현과 정식 인증을 선택 설정할 수 있는 Node SQL/정적 웹 진입점을 포함합니다. 원격 Cloudflare·Supabase·Railway 자원/자료의 실제 존재는 이번에 확인하지 않았습니다. 승인된 임상 분석 기준은 포함하지 않습니다. Codex와 Claude Code가 같은 요구사항을 읽고 단계별로 개발하도록 작성했습니다.

## M03A 인증 후보 실험 (당시 기록)

별도 PG·합성 계정에만 Better Auth1.7.10을 연결했습니다. M03A 당시 Node 로그인·readiness는 미연결이었고 승인 전 실험이었습니다. 현재 채택/연결 범위는 위 D33/M03B를 따릅니다.

```sh
npm run auth:poc:up
npm run auth:poc:prepare
npm run auth:poc:check
npm run auth:poc:browser
# 출력된 전용 주소에서 확인하고 Enter로 fixture 정리/자동 종료
npm run auth:poc:stop
```

기존 `.env`·DB·계정은 사용하지 않습니다. [소유 대상 검증·제한 역할·DDL·수집 장애·정리](docs/27_AUTH_POC_LOCAL.md), [실행 계획](docs/plans/2026-10-16-m03a.md)을 먼저 확인합니다. 설치는 루트 lockfile을 사용하며 기존 postgres3.4.9 패치 확인을 유지합니다.

## Node API 실행 (M01)

아래는 DB/정적 웹 설정을 주입하지 않은 API 단독 모드와 M01 당시 검증 기록입니다. 현재 M02B 모드는 다음 절을 따릅니다.

기존 Supabase·Vite를 중단하지 않고 별도 loopback 포트로 실행합니다. 기존 `.env` 파일을 읽지 않으며 아래 값은 비밀값이 없는 로컬 예시입니다.

```sh
npm run api:build
APP_ENV=local AI_MODE=disabled ALLOWED_ORIGINS=http://localhost:5173 PORT=5181 npm run api:start
```

`http://127.0.0.1:5181/api/v1/health`는 `runtime:node`와 Auth·DB·Storage **NOT_CONNECTED**를 반환합니다. HTTP 200/`ok:true`와 시작 로그는 업무 준비 완료를 뜻하지 않습니다. 설정 누락/형식 오류는 500 CONFIG_INVALID이며 직원·공개 질문지 업무도 미연결로 거부합니다. 내부 작업 실행은 403이고 기존 Supabase로 대신 전달하지 않습니다. `PORT=0`은 OS가 빈 검사용 포트를 고르게 합니다. 이미 사용 중인 포트는 명시적으로 실패하며 기존 프로세스를 종료하지 않습니다.

`npm run api:build`는 기존 Vite를 재사용해 `apps/api/dist/index.js`를 생성합니다. TypeScript 런타임 실행에 의존하지 않으며 직접 `node apps/api/dist/index.js`로도 같은 환경변수를 주입해 실행할 수 있습니다. Ctrl+C/SIGINT·SIGTERM에 진행 요청을 기다린 뒤 종료하며 최대 5초 후 미완료 HTTP 연결을 끊습니다. Railway 공개 bind/배포·Docker는 아직 준비하지 않았습니다.

```sh
npm run api:test       # Node 31: 실제 HTTP19 + 설정 단위7 + production 프로세스5
npm test              # 기존 전체 검사와 위 Node 검사 포함
npm run typecheck
npm run lint
npm run build         # 기존 Vue 웹 빌드 + 웹 번들 비밀값 검사
npm run functions:check
```

M01 이번 전체 **1,126건**과 타입·린트·웹/Node 빌드·비밀값·Deno 검사가 통과했습니다. Node24.15.0에서 production JS를 실제 실행했고 DB migration/seed/통합 자료 생성은 하지 않았습니다. [검증·의존성·제한·정리와 M02 책임](docs/24_RAILWAY_TRANSITION.md#m01-node-진입점-구현검증--2026-10-16)을 참고하세요. 아래 기존 업무 실행 안내는 Supabase 환경용입니다.

## 별도 PostgreSQL 적용 (M02A)

`npm run pg:up` → `pg:map` → `pg:migrate` → `pg:test`로 기존 Supabase와 다른 PG17 인스턴스에서만 검사합니다. Docker 이미지 준비·대상 확인·권한·복구·중지/재개는 [로컬 절차](docs/25_POSTGRES_LOCAL.md), 원본26개/442문장 대응은 [매핑](db/postgres/legacy-map.md)을 따릅니다. `.local/postgres-m02a`는 비밀값을 포함하는 Git 제외 설정이며 출력하지 않습니다.

M02A 종료 당시 결과는 실제 PG45시나리오, 전체1,134건(새 도구8 포함), 타입·린트·웹/Node 빌드·비밀값·Deno 검사입니다. 기존 M01/T16 결과와 구분합니다. 당시 Node 업무 API는 DB/Auth/Storage 미연결이었으며 새 DB는 합성 SQL 검증 기반이었습니다. 당시 **M02A DONE/M02 IN_PROGRESS**였으며 현재 M02B 완료 기록은 아래와 같습니다.

## Node SQL + 같은 출처 웹 (M02B)

```sh
npm run pg:up
npm run pg:prepare-api
npm run api:build
npm run web:build-node
APP_ENV=local AI_MODE=disabled ALLOWED_ORIGINS=http://127.0.0.1:5181 PORT=5181 OUTFOOT_DATABASE_CONFIG=.local/postgres-m02a/api-config.json OUTFOOT_WEB_ROOT=apps/web/dist/node npm run api:start
```

DB는 제한 API 연결 계정이며 앱 시작 DDL/seed·기존 환경 fallback이 없습니다. `/api/v1/health`의 `runtimeChecks.database`는 실제 확인 결과, `/api/v1/ready`는 Auth/Storage 미연결로503입니다. Auth 설정 없이 시작한 경우 Node 로그인 요청은 미연결로 거부됩니다. 정식 인증 설정은 위 M03B 절을 따릅니다. 현재 DB/정적 제공을 실제 로그인·전체 업무 준비로 취급하지 않습니다.

이번 전체1,154건(Node40 포함), 새 DB/production25시나리오와 기본 역할/pool3검사, M02A SQL45회귀·타입/린트·양쪽 웹/Node 빌드/비밀값·Deno·Chrome 확인을 수행했습니다. [명령·결과·미실행·정리](docs/26_NODE_POSTGRES_LOCAL.md), [드라이버 단절 보완](patches/postgres-3.4.9.md)을 읽으세요. M02B 당시 실제 Auth/Storage/Worker·TLS·Railway는 미검증이었습니다. 현재 Auth의 제한된 연결 결과는 M03B에 별도로 기록합니다.

## 먼저 알아둘 결정

- 핵심 흐름: 상담 접수 → 환자 사전질문 → 대면 상담 → 좌우 발도장 등록·분석 → 시술자 보완 → AI 종합분석 → 시술자 최종확정 → 회차별 조회.
- 사용자: 시술자, 환자, 관리자. AI는 시술자 업무지원 기능입니다.
- 사전질문: `NAIL`, `PAIN_INSOLE`, 두 유형 함께. 두 유형 함께는 세 번째 독립 유형이 아닙니다.
- 발도장 분석: **OpenCV / OpenAI API / 병행 방식 및 자동 산출 항목 모두 실제 샘플 검증 후 결정**합니다. 일반 A4 네 점 사진과 실제 접촉 발도장은 구분합니다.
- 플랫폼 방향(2026-10-16 D32): **현재 구현**은 Cloudflare 정적 웹 + Supabase DB/Auth/Storage/Edge Functions입니다. **전환 목표**는 Railway + PostgreSQL이며 Vue 정적+Node API 같은 출처·Worker·비공개 S3 Buckets를 기본안으로 검증합니다. 인증 도구는 미정입니다. TypeScript·단일 저장소·루트 lockfile·api-core 중립성을 유지합니다. Railway 운영 뒤 AWS 여부/시점을 검토하며 현재 AWS 구축은 하지 않습니다. D25·D29의 플랫폼 부분만 대체하고 업무/임상 결정은 유지합니다.
- 디자인: PrimeVue에 OUTFOOT 자체 테마를 적용하고 토스의 명료한 정보계층과 입력 원칙을 참고합니다. 공식 TDS 자산을 직접 이식하지 않습니다.
- 초기 데이터: 합성 데이터와 mock AI만 사용합니다. 실제 환자정보와 유료 AI 호출은 별도 승인·운영 기준 확정 후 연결합니다.
- 개발 우선순위(2026-10-06 D28): 실제 발도장 분석(T11·T12)과 실제 AI API 연동·분석(T14)은 후순위로 미룹니다. 먼저 상담·질문지·파일·결과·관리 기능을 연결하고, 필요한 합성 더미 데이터와 mock 분석 응답을 생성해 테스트합니다. T10·T10A·T13의 계약·작업 실행·실패 처리는 mock으로 검증하며, 더미 결과를 실제 분석 성공이나 임상 검증으로 기록하지 않습니다. [작업 순서와 테스트 방식](docs/15_TASKS.md#권장-구현-순서)을 따릅니다.
- 원격 중간 검수 우선(2026-10-06 D29): ① T06~T09 → ② T10·T10A·T13·T15·T16(mock 분석) → ③ Railway 로컬 전환(M01~M05)·배포 전 검증(M06) → ④ Railway 원격 중간 검수 환경 배포(M07/T18A) → ⑤ 원격 전체 흐름·고객 중간 검수(T17 + T04B, 합성 데이터·mock 분석) → ⑥ 실제 분석(T11·T12·T14, 중간 검수 뒤 같은 스테이징을 실제 공급자 검증용으로 확장해 원격 재검증, 구현 제안 P36) → ⑦ 운영 전환·인계(T18B). 중간 검수 완료는 "원격 업무 흐름 중간 검수 완료(mock 분석 기준)"이며 실제 분석 정확도·AI 품질·임상 검증·실제 환자 운영 승인이 아닙니다. 실제 환자 정보는 O07 충족과 운영 전환 뒤에만 다룹니다([검수](docs/14_ACCEPTANCE_TESTS.md#원격-업무-흐름-중간-검수-mock-분석-기준)).
- 파일 권한(2026-10-13 D30, A안): 같은 기관의 현재 사용 중 직원은 조회 가능한 원본을 열람·다운로드하고, 파일 변경은 관리자·현재 담당자만 합니다. 종결은 조회 전용, 삭제 상담·사용 중지 계정은 새 URL 발급을 거부합니다. 공개 링크 범위·제출 원본 보호와 기발급 URL의 잔여 유효시간 제한은 유지합니다.
- 기술구조·상태값·문항 세부 선택지는 본 문서의 구현 제안입니다. 확정된 고객 요구사항과 혼동하지 않습니다.
- T01 개발환경, T04 공통 레이아웃·로그인·오류 화면, T04A 전체 정적 화면과 페이지 연결, T01A 기술 전환 기반 정리(Supabase 골격·Cloudflare 정적 설정), T02 로컬 DB 기본 구조(마이그레이션·RLS 기본 차단·Data API 역할 권한 회수·합성 seed·DB 검사, 로컬 구현·검증 범위)를 완료했습니다. 원격 배포·호스팅 확인은 T18A에 남아 있으며, 실제 연결 기능의 업무 권한은 아래 T03 이후 구현 범위를 따릅니다. T03 1단계(2026-10-03)로 직원 로그인(Supabase Auth, 아이디→내부 인증 이메일 매핑 P20·P24), 함수의 토큰 검증과 업무 DB 현재 값 확인(`GET /me`), 서버 DB 직접 연결·전용 역할(P23), 웹 로그인·로그아웃·세션 복원·라우터 가드를 로컬에서 구현·검증했습니다. T03 후속(2026-10-03~05)으로 관리자 계정관리(목록·등록·사용 중지·다시 사용·역할 변경·비밀번호 초기화, 실제 `/admin/users` 화면)와 계정 차단(ban)·세션·토큰 효과를 로컬에서 구현·검증했고, Codex 검토·재검토 반영과 최종 통합 확인을 마쳐 2026-10-05 T03을 로컬 구현 범위 완료로 닫았습니다. 원격 확인(T18)·파일 URL 거부(T09)·담당 업무 허용(T05·T06·T08)·E2E(T17) 등은 해당 작업으로 이관했고 O13·P29 결정은 대기입니다. T04B 클라이언트 화면 피드백은 2026-10-02 결정(D27)으로 주요 기능 개발 뒤 통합 테스트 단계에서 받아 반영합니다. 그때까지 현재 화면은 고객 확정본이 아닌 구현 제안 상태로 두고 기능을 연결합니다. T05(2026-10-05)로 환자 검색·등록·수정·전화번호 중복 후보·상세·상담 회차 조회를 실제 API·DB에 연결했고(전화번호 암호화·조회 해시, 구현 제안 P31~P34), 검토 보완을 거쳐 로컬 구현 범위 완료로 닫았습니다. 상담 연결·감사 조회·실제 서버 미재현 경로·원격·키 운영은 T06~T08·T16·T17·T18로 이관했습니다. 직원 화면은 실제 로그인이 필요합니다. 환자 관리·사용자 관리·상담 접수·링크 관리·실제 상담의 사전답변·방문상담은 실제 연결이며, 사진은 T09, 발도장 작업 요청·조회는 T10A에서, AI 검토 초안 요청·조회는 T13에서 연결했고 최종결과·고객 안내 인쇄는 T15에서, 관리자 기록·감사·논리삭제는 T16에서 연결했습니다. 별도 합성 상담 ID의 화면은 시안으로 표시합니다. 공개 질문지는 직원 로그인 없이 아래 T07 경로로 연결됩니다. T06(2026-10-06)으로 상담 접수·기관 내 목록·접수 상세·담당자 지정·변경·회차·질문지 링크 발급·재발급·폐기를 실제 API·DB·화면에 연결했습니다(구현 제안 P37~P39, 2026-10-07 로컬 구현 범위 완료로 종료 · 커밋 `0b2c65f`). T07(2026-10-07)로 버전된 고정 질문지 v1(공유 정의 패키지)·분기·서버 재검증·공개 질문지 조회·원자적 제출·같은 제출 키 재전송·동시 제출·재발급 경합·모바일 작성 화면을 실제 API·DB·화면에 연결했습니다(구현 제안 P40~P42, 2026-10-08 로컬 구현 범위 완료). T06 검토 보완(2026-10-06): 상담 배정과 계정관리의 직원 행 잠금 순서 통일, 접수 요청 키 재전송을 최초 접수 정보로 판정(후속 마이그레이션), 결과를 모르는 접수 요청 고정, 담당자 목록 실패·빈 목록 구분. 재검토 보완(2026-10-07): 접수 처리 중 환자 변경 확인과 늦은 결과의 대상 분리, 잠금 순서 검사의 실패 경로 종료 보장, 잠금 검사의 실행별 연결 격리, 키 조회 전 거부(400·403·404)의 문서 설명 정정, 질문지 링크 상태 화면 테스트의 시각 고정(날짜 의존 제거). 발급한 링크에서는 공개 질문지 작성·제출이 가능합니다(합성 정보만 사용). T07은 검토 보완·재검토를 거쳐 2026-10-08 로컬 구현 범위 완료로 닫았습니다. 남은 항목은 T08·T09·T16·T17·T18A·T18B와 결정 항목에 연결했고, T08은 원답·방문 확인·개정 저장·충돌·주의 후보·목록 필터를 구현하고 최종 화면 보완 후 2026-10-13 로컬 구현 범위 완료로 종료했습니다. 원격 검증·AT 전체 통과·운영 승인은 아닙니다. 자세한 상태는 [작업 목록](docs/15_TASKS.md)을 따릅니다.

T10(2026-10-14)은 발도장 분석 공통 계약·입력 스냅샷/해시·mock/미구성 공급자·출력 검증·원본과 별도 보완 계약·현재성 비교를 구현했습니다. T10A(2026-10-14~15)는 실제 로컬 API·DB 작업 저장·선점·임대 회수·재시도·서명된 주기 호출과 분석 탭을 연결했습니다. 승인된 합성 상담 개정만 mock으로 실행하며 그 밖에는 미구성입니다. 실제 발도장·AI 분석은 후순위입니다. [로컬 실행 절차](docs/20_FOOTPRINT_JOBS_LOCAL.md)를 참고하세요. mock 정상 사례도 실제 측정 수치를 만들지 않습니다. 자세한 계약과 제한은 [발도장 분석](docs/11_FOOTPRINT_ANALYSIS.md#t10-구현-범위와-검증-경계-2026-10-14)을 따릅니다.

## 로컬 실행

Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`이 필요합니다(jsdom 30.1.1 기준). 현재 검증 환경은 Node.js 24.15.0입니다.

```bash
npm install
npm run dev
```

기본 주소는 `http://localhost:5173`입니다. 직원 화면은 로그인(아래 로컬 Supabase와 `apps/web/.env.local`)이 필요하고, 로그인 뒤 환자 관리(`/patients…`, T05), 상담 목록·접수·접수 상세(`/consultations`·`/consultations/new`·`/consultations/:id/intake`, T06)와 사용자 관리(`/admin/users`, 관리자)는 실제 API에 연결되어 있고, 실제 상담의 사전답변·방문상담(`/consultations/:id/questionnaire`·`/visit`, T08)도 실제 API에 연결됩니다. 사진(`/consultations/:id/media`), 발도장·AI 작업, 최종결과·고객 안내 인쇄와 관리자 기록(`/admin/records/*`)은 실제 API에 연결했습니다. 승인된 합성 상담만 mock 분석을 사용하며 별도 합성 상담·`/preview/admin/records/*`는 시안으로 구분합니다. 화면이 부르는 업무 API는 `/me`, 환자 `/patients…`, 상담 `/consultations…`·`/consultation-assignees`, 관리자 계정관리 `/admin/users…`, 파일 `/consultations/:id/media…`·`/media/:id…`입니다. 환자·상담 화면에는 합성 정보만 입력합니다. 환자 질문지 시안(`/q/preview-…`)은 로그인 없이 열리고, 발급한 실제 링크(`/q#…`)는 T07(2026-10-07)부터 공개 질문지 API(`/public/questionnaire/open`·`/submit`, 토큰은 본문)에 연결된 작성·제출 화면이며 T09의 `/public/questionnaire/media/*`로 N14 사진을 첨부합니다(합성 정보만 입력, 동의 안내는 O07 전이라 없음).

서버 골격과 정적 호스팅은 다음으로 확인합니다. 원격 자원을 만들거나 바꾸지 않습니다.

```bash
npm run functions:check   # Edge Function을 Deno로 타입 검사(npx로 deno 2.1.4 실행, 프로젝트 의존성 아님. 고정된 Supabase CLI 2.119.0의 Edge Runtime v1.77.1이 쓰는 Deno 버전)
npm run cf:preview        # 웹 빌드 후 Cloudflare 정적 제공을 로컬(wrangler dev --local)로 실행
```

로컬 Supabase(DB·Auth·Storage·함수)는 컨테이너 런타임이 필요합니다. Supabase 공식 문서는 macOS에서 OrbStack을 권장하고 Docker Desktop·Rancher Desktop·Podman·Colima도 지원합니다(상업적 사용 시 각 도구의 라이선스 조건 확인). 설치 후 다음 순서로 실행합니다.

```bash
# 터미널 1: 준비와 로컬 Supabase 기동
docker info > /dev/null && echo "컨테이너 런타임 준비됨"
cp -n supabase/functions/.env.example supabase/functions/.env   # 없을 때만 복사(합성 값, Git 제외)
npx supabase start          # 첫 실행 시 여러 이미지를 내려받습니다. 성공 출력에 로컬 자격증명이 표시됩니다(아래 주의)

# 터미널 2: 함수 실행(끝낼 때 이 터미널에서 Ctrl+C)
npm run functions:serve

# 터미널 3: 상태 확인 요청
curl -i http://127.0.0.1:54321/functions/v1/api/v1/health

# 정리(터미널 1): 기본 stop은 컨테이너를 멈추고 로컬 DB 데이터는 보존합니다
npx supabase stop
```

**출력 주의:** `npx supabase start`의 성공 출력과 `npx supabase status` 출력에는 로컬 자격증명(publishable·secret 키, DB 접속 문자열 등)이 표시됩니다. 원문 출력을 화면 공유·로그·작업 보고·Git에 그대로 남기지 않고, 검증 보고에는 기동 여부·HTTP 상태 코드·응답의 연결 상태 값처럼 필요한 정보만 적습니다. 키나 토큰을 확인하려고 따로 출력하지 않습니다.

**데이터 보존:** 기본 `npx supabase stop`은 로컬 데이터를 보존합니다. `npx supabase stop --no-backup`과 `npx supabase db reset`은 로컬 데이터를 지우므로 필요할 때 따로 판단해 실행합니다.

웹이 함수를 부를 때는 `.env.example`을 참고해 `apps/web/.env.local`에 `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`(publishable 공개 키만), `VITE_AUTH_EMAIL_DOMAIN`을 넣습니다. 함수 비밀값 `supabase/functions/.env`에는 `AUTH_JWT_ISSUER`와 관리자 계정관리용 `AUTH_EMAIL_DOMAIN`(웹 `VITE_AUTH_EMAIL_DOMAIN`과 같은 값), 환자 전화번호 보호 키 `PATIENT_PHONE_ENCRYPTION_KEY`·`PATIENT_PHONE_LOOKUP_KEY`(서로 다른 무작위 32바이트 base64, 예: 각각 `openssl rand -base64 32`로 만들어 이 파일에만 적음, 없으면 환자 경로는 `CONFIG_INVALID`)가 있어야 합니다(`.env.example` 참고). Auth Admin API용 서버 키는 Supabase가 함수에 자동 주입하며 웹에 넣지 않습니다. 비밀값은 Git에 넣지 않습니다.

로컬 직원 로그인(T03, 합성 계정만)은 다음 순서로 준비·확인합니다. 비밀번호는 실제로 쓰는 값을 재사용하지 말고, 명령 출력·작업 보고에 남기지 않습니다.

```bash
# 합성 직원 4명(admin.park, practitioner.kim·lee, 비활성 practitioner.choi)의 Auth 사용자를 만들거나 갱신해 업무 사용자와 연결(재실행 가능)
LOCAL_STAFF_PASSWORD='<10자 이상 영문+숫자 합성 비밀번호>' npm run auth:setup-local
# 함수 실행 중(npm run functions:serve)에 실제 로그인 토큰으로 /me·토큰 변조·역할/상태 변경 반영·가입 차단·메일 미발송을 검사
LOCAL_STAFF_PASSWORD='<같은 값>' npm run auth:check-local
# 관리자 계정관리·ban·세션 효과 검사(임시 합성 기관·관리자를 스스로 만들고 끝나면 지움, seed 비밀번호 불필요)
npm run auth:check-admin-local
# 선택: 인증 서버 컨테이너를 잠시 멈춰 부분 실패·재시도까지 확인(끝나면 재개)
npm run auth:check-admin-local -- --with-auth-outage
# 환자 검색·등록·수정·중복 후보·버전 충돌·기관 경계·역할 변경 후 조회 검사(임시 합성 기관을 만들고 끝나면 지움)
npm run patients:check-local
# 선택: functions serve 출력을 파일로 남긴 경우 그 로그에 합성 이름·전화번호가 없는지도 확인
npm run patients:check-local -- --functions-log <함수 로그 파일>
# 상담 접수·회차·담당자·권한·질문지 링크 수명주기 검사(임시 합성 기관을 만들고 끝나면 지움, 같은 로그 옵션 사용 가능)
npm run consultations:check-local
# 상담 배정과 계정관리의 직원 행 잠금 순서 검사(16경우, 교착 여부. 함수 서버 불필요, 임시 합성 기관만 쓰고 지움. 중단되면 이 실행의 검사 연결만 정리한 뒤 지우고 미완료로 끝남, 연결 이름에 실행 식별자 포함)
npm run consultations:check-locks
# 공개 질문지 열기·제출·재전송·동시 제출·재발급 경합·만료·폐기·게이트웨이 로그 토큰 검사(T07, 임시 합성 기관만 쓰고 지움, 같은 로그 옵션 사용 가능)
npm run questionnaires:check-local
npm run dev   # http://localhost:5173/login 에서 아이디(예: practitioner.kim)와 위 비밀번호로 로그인
```

```bash
npm run typecheck
npm run lint
npm test
npm run build   # 빌드 후 웹 번들 비밀값 검사 포함
```

로컬 Supabase가 실행 중일 때 DB를 검사합니다. 마이그레이션은 `supabase/migrations`, 합성 seed는 `supabase/seed.sql`입니다.

```bash
npx supabase migration up   # 아직 적용하지 않은 마이그레이션만 로컬 DB에 적용(데이터 유지)
npm run db:test             # pgTAP: RLS·권한·제약 검사
npm run db:check-access     # Data API로 업무 테이블 직접 조회·변경이 거부되는지 확인(키는 출력하지 않음)
# npx supabase db reset     # 로컬 DB를 지우고 마이그레이션·seed를 처음부터 적용(로컬 데이터 삭제, 필요할 때만)
```

## 파일을 넣는 방법

1. PC의 문서 폴더 안에 `outfoot_analysis_mvp` 폴더를 준비합니다.
2. ZIP 안의 `outfoot_analysis_mvp` **내부 파일과 폴더**를 그 안에 넣습니다. 같은 이름의 폴더가 두 번 중첩되지 않게 합니다.
3. 기존 파일이 있다면 덮어쓰기 전에 비교하거나 별도 사본을 남깁니다.
4. VS Code에서 `outfoot_analysis_mvp` 폴더 자체를 엽니다.
5. `npm install` 후 위 로컬 실행 명령으로 개발 화면을 확인합니다.

## 문서 읽기 순서

| 순서 | 문서 | 용도 |
| --- | --- | --- |
| 1 | [확정 사항과 보류 사항](docs/02_DECISIONS.md) | 과거 요구와 최신 합의의 충돌 해소 |
| 2 | [PRD](docs/01_PRD.md) | 목적, MVP 범위, 기능 요구 |
| 3 | [업무 흐름과 권한](docs/03_FLOWS_PERMISSIONS.md) | 상태 전이, 역할별 허용 동작 |
| 4 | [화면 명세](docs/04_SCREENS.md) | 메뉴, 화면, 입력·오류 상태 |
| 5 | [사전질문지](docs/05_QUESTIONNAIRES.md), [대면 상담](docs/06_VISIT_FIELDS.md) | 문항, 분기, 원문 매핑 |
| 6 | [디자인](docs/07_DESIGN_SYSTEM.md), [구조](docs/08_ARCHITECTURE.md) | UI 원칙과 기술 제안 |
| 7 | [데이터](docs/09_DATA_MODEL.md), [API](docs/10_API_CONTRACT.md) | 저장 구조와 인터페이스 |
| 8 | [발도장](docs/11_FOOTPRINT_ANALYSIS.md), [AI](docs/12_AI_ANALYSIS.md) | 미정 기술의 경계와 분석 규약 |
| 9 | [보안·운영](docs/13_SECURITY_OPERATIONS.md), [검수](docs/14_ACCEPTANCE_TESTS.md) | 실제 운영 전 충족 조건 |
| 10 | [개발 작업](docs/15_TASKS.md), [폴더 구조](docs/16_PROJECT_STRUCTURE.md), [에이전트 협업](docs/17_AGENT_WORKFLOW.md) | 구현 순서와 작업 방식 |
| 11 | [프론트 화면별 내용 구성](docs/18_FRONTEND_SCREEN_CONTENT_PLAN.md) | 정적 화면의 내용·행동·상태와 클라이언트 검토 항목 |
| 12 | [플랫폼 이전 경계](docs/19_PLATFORM_MIGRATION.md) | Supabase 전용 기능 기록, 운영비 항목, Supabase→AWS 교체 관계·인증 이전 쟁점(참고 자료, 현재 이전 계획 없음 D29) |

전체 문서를 매 작업마다 다시 읽을 필요는 없습니다. 처음에는 핵심 문서를 읽고 이후에는 해당 작업과 관련된 문서만 읽습니다.

## 다음 작업 요청 예시

```text
AGENTS.md, README.md, docs/02_DECISIONS.md, docs/01_PRD.md,
docs/08_ARCHITECTURE.md, docs/15_TASKS.md, docs/16_PROJECT_STRUCTURE.md를 읽어줘.
현재 T10·T10A·T13·T15 변경을 보존하고 docs/15_TASKS.md의 T15 완료·이관 기록을 확인해줘. 다음 T16 관리자 논리삭제·감사 조회를 진행하되 최종본/원본/개정 이력을 보존하고 관리자 확정 권한을 확대하지 마. 실제 AI/발도장 분석과 미정 보존·임상 기준은 확정하지 마. 이 문단은 다음 요청 예시이며 T16 착수 승인은 아니야.
화면은 구현 제안 상태이며 클라이언트 피드백은 통합 테스트 단계(T04B, D27)에서 받아.
합성 상담 사례는 기존 seed·fixture를 재사용해 부족한 것만 추가하고, 원격 중간 검수(T18A·T17, D29)에서도 쓸 수 있게 로컬 주소 고정 같은 가정을 두지 마.
실제 환자정보, 유료 API 호출, Cloudflare·Supabase 원격 자원 생성·배포는 이번 작업에 포함하지 않아.
발도장 분석은 구현체 미정 상태를 유지하고 실제 측정값처럼 보이는 가짜 수치는 만들지 마.
완료 후 변경 파일, 실행 방법, 검증 결과, 남은 문제를 정리해줘.
```

## 문서와 원본의 관리

원본 자료는 [참고자료 안내](references/README.md)에 따라 넣습니다. 최신 사용자 지시가 본 문서와 충돌하면 해당 지시와 영향받는 문서를 먼저 갱신합니다. 원본 자료 속 예시 점수·의학적 표현을 곧바로 구현 기준으로 삼지 않습니다.

공식 계약 산출물은 화면설계서, 시스템 소스코드, 데이터베이스 설계서 3종입니다. 이 문서 세트는 개발을 위한 작업 기준이며 최종 산출물 완료를 의미하지 않습니다.

## T08 로컬 방문 상담 (2026-10-13, 로컬 구현 범위 완료)

T07 종료 커밋은 `e374d9c`입니다(로컬, 푸시 없음). T08은 직원 원답 조회·방문 확인값·시술자 확인 유형·명시적 개정 저장·충돌 처리·주의신호 후보·목록 필터를 연결했습니다(P43~P45 구현 제안). 질문지 원답과 방문 기록은 별개이며, 처음 저장할 때 제출을 확인한 뒤 방문상담으로만 전이합니다. 실제 발도장·AI 분석은 착수하지 않았습니다. `npm run visits:check-local`은 실행 중인 로컬 Supabase·Edge Runtime에 합성 임시 기관만 만들어 검사하고 정리합니다. 마이그레이션은 기존 데이터를 보존하며 순서대로 적용합니다. 검증 범위·미검증·후속 항목은 [T08 기록](docs/15_TASKS.md#t08-상담-작업방문-기록--2026-10-08)을 따릅니다.

## T09 로컬 파일 (2026-10-13, 로컬 구현 범위 완료)

T08 종료 커밋은 `b49b8c9`, T09 구현·검토 보완 커밋은 `2f69498`입니다(로컬). T09는 private Storage 업로드·완료 검증·사진/좌우 발도장·수동 품질/미제공 기록, N14 사진 첨부와 제출 원본 조회를 연결했습니다. D30으로 A안을 유지하고 S08/AT-27 정합성을 맞춰 로컬 구현 범위 완료로 닫았습니다. P46의 직원 조회/변경 권한 외 세부사항과 P47~P48은 제안이며 기존 결정 대기는 유지합니다. 실제 분석·AI는 연결하지 않았습니다.

기존 데이터를 보존한 로컬 마이그레이션 적용 후 `npm run functions:serve`와 웹을 실행합니다. 이 함수 명령은 로컬 Kong proxy access/error 로그 비수집을 준비·검사한 뒤 그 실행에만 파일 설정을 넣습니다(기존 로그 삭제 없음). Kong 재생성/reload 뒤에는 함수를 다시 기동해야 합니다. 원격에 이 설정을 검증 없이 적용하거나 파일 기능을 켜지 않습니다. `npm run storage:check-logging`은 읽기 검사, `npm run media:check-local`은 생성한 합성 데이터/객체만 쓰고 정리하는 실제 통합 검사입니다. 임시 env는 정상 종료·기동 오류 때 제거되며 강제 SIGKILL/시스템 종료 뒤 남은 임시 파일은 운영 비밀값 취급 절차로 확인해야 합니다.

서명 업로드2시간·완료 예약30분·다운로드60초의 차이, 원본 보존·고아 정리 후보·메모리 재시도 한계와 직접 실행 결과는 [T09 기록](docs/15_TASKS.md#t09-비공개-파일n14pv09-연결--2026-10-13)을 따릅니다. 남은 통합·실제 장애/경합·브라우저 검증은 T17, 원격 설정은 T18A, 보존·삭제·운영은 O07·T16·T18B로 이관했습니다([종료와 이관](docs/15_TASKS.md#t09-a안-결정종료와-이관--2026-10-13)). AT 전체 통과·원격 검증·운영 승인은 아닙니다. 후속 T10의 계약·mock 구현 상태는 위 T10 설명과 작업 기록을 따릅니다.

## T13 로컬 연결 (2026-10-15)

AI 공유 계약·원답/방문/발도장 전체 입력 해시·근거 검증·버전된 합성 프롬프트/지식·mock과 AI 전용 영구 작업/원본/응답 저장, 지속 실행·조회·STALE·직원 검토 화면을 연결했습니다. 실제 OpenAI 호출은 없습니다. [AI 실행 절차](docs/21_AI_JOBS_LOCAL.md)와 [검증·후속 작업](docs/15_TASKS.md#t13-ai-상담-검토-초안--2026-10-15)을 참고하세요. T13 다음 작업인 T15도 아래 범위로 완료했습니다. 미커밋 T10/T10A/T13/T15 변경을 보존해야 합니다.

## T15 로컬 연결 (2026-10-16)

시술자 초안 저장·원자적 확정·불변 개정·이력·고객 전용 인쇄 DTO와 화면을 연결했습니다. 합성/mock 자동 검증과 실제 Chrome 개정/확정/고객 안내 화면 확인을 수행했습니다. 후속 검증에서 실제 Chrome의 현재·이전 개정 PDF 각 3페이지를 렌더링해 반복 합성/MOCK 표시·긴 목록·내부 정보 제외를 확인했고 T15를 로컬 구현·검증 범위 DONE으로 닫았습니다. 다음 작업은 T16입니다. [최종본 절차](docs/22_FINAL_REPORTS_LOCAL.md), [검증·제한·T16 이관](docs/15_TASKS.md#t15-시술자-최종본고객-안내--2026-10-16)을 참고하세요. 기존 미커밋 변경과 로컬 스택을 보존하며 실제 분석/임상/운영 승인은 아닙니다.

## T16 관리자 기록·논리삭제 · 2026-10-16

**DONE(로컬 구현·검증 범위, D31 A안). 당시 다음 작업은 대기했고, 현재 M03C까지 로컬 완료했고 부모 M03의 남은 게이트를 추적합니다.** 관리자 검색·감사·사유/version/요청 키를 검사하는 원자적 논리삭제와 불변 이력, Auth 성공 근거 최근 로그인에 공식 비밀번호 검증 훅의 제한된 실패 수집을 연결했습니다. Auth가 확인한 대상 계정과 미확인 시도 행위자를 분리합니다. 미등록·차단·속도 제한·네트워크 불확실성은 전체 실패 감사로 보고하지 않으며, 훅 오류는 Auth 기본 동작대로 로그인 요청 실패로 전파됩니다.

이번 전체 테스트1,091·pgTAP674·Data API/RPC924 차단·실제 로그인 감사35·T16 통합116·계정관리46 및 타입/린트/빌드/번들/Deno가 통과했습니다. 실제 Chrome에서 실패 감사·제한 범위·최근 로그인·권한 상실·로그아웃과 두 fixture의 생성→확인→Enter 정리→자동 종료를 확인했습니다. 이전 검증 수치와 합산하지 않습니다.

`npm run auth:check-audit-local`은 기존 DB·Edge와 같은 설치 버전의 임시 Auth에서 실제 요청을 검증하고 자기 자료만 정리합니다. 기존 실행 중 Auth는 보존했고 **추가한 훅 설정은 다음 Supabase 재기동 때 적용**됩니다. 조회 화면은 현재 연속 수집 여부를 미확인으로 표시합니다. [재현·범위·이번 검사·정리](docs/23_ADMIN_RECORDS_LOCAL.md#d31-결정-후-종료-검증--2026-10-16)를 참고하세요. 후속 D29 로컬 배포 전 검증/T18A에는 O08·원격 훅 플랜/설정·로그 정책·배포 승인 확인이 남습니다. 원격 변경·실제 분석·임상/운영 승인은 없으며 기존 미커밋 변경을 보존했습니다.
