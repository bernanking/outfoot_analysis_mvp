# Task23 독립 UI 검수 준비 도구

> 현재 작업 트리에서 순차 수행. 준비 도구 작성만 승인되었으며 환경 실행·캡처·실기기·원격 작업은 승인되지 않았다. 도구는 Claude 검토 후 별도 실행 승인을 받는다.

**Goal:** 기존 M06 자료를 읽거나 바꾸지 않는 `.local/ui23-review` 전용 prepare/up/serve/status/stop 도구를 작성한다.
**Architecture:** M06 target factory를 확장하지 않고 별도 target 모듈을 둔다. 기존 고정 이미지 digest·SQL migration·Node API/웹 산출물을 재사용한다. PG/S3만 Docker로 실행하고 API는 소유 런처의 직접 자식으로 실행한다. Worker는 구성하지 않는다.
**Tech Stack:** 기존 TypeScript·Node·postgres·AWS SDK·Better Auth. 패키지 추가 없음.
**Spec:** [잔여 계획의 사용자 결정6건 및 명령 계약](2026-11-05-remaining-work-plan.md#4단계-착수-승인-요청안--문서-준비만-미실행).

## 고정 범위와 구현 판단

- prepare는 독립 대상 생성, 새 TLS/비밀값, 소유 PG/S3 시작, 기존 역할/업무 migration, 기관·첫 합성 관리자 bootstrap까지 한다. 환자/상담/링크/A 제출은 별도 업무 API 준비 회차에 남긴다.
- up은 준비 완료한 소유 PG/S3만 재개한다. serve는 기존 빌드한 Node API와 Node 웹만 같은 loopback origin으로 제공한다. status는 소유 검사·실행 상태·만료일·health/ready를 읽고, stop은 소유 API 자식과 PG/S3만 정지한다. 자료·볼륨·설정을 삭제하지 않는다.
- prepare 중단/부분 실패는 자동 초기화·자동 재시도하지 않는다. 부분 대상은 보존하고 단계와 허용된 원인 코드를 private 기록에 남긴다. stop은 인증서 만료와 무관하게 소유 검사 후 가능하다.
- API 런처는 전용 private Unix socket으로 status/stop을 받는다. 저장된 PID에 kill하지 않으며 직접 소유한 자식 프로세스 handle만 종료한다. 기존 서버·브라우저를 조작하지 않는다.
- prepare에서 기존 digest 이미지가 로컬에 있는지 먼저 확인하고 새 대상 고유 태그를 붙인다. pull/build 및 기존 태그 덮어쓰기는 없다. 모든 바인딩은127.0.0.1, 기존 M06 설정을 복사하지 않는다.
- 기준선 archive/npm 설치와 true/false 웹 산출물 보관은 검수 환경 실행 승인 뒤 별도 준비 회차다. 이번 도구 작성 중에는 실행하지 않는다.
- 추가 커밋은 하지 않는다. 이번에는 기존 3단계31파일만 `647396e`로 커밋했다.

## 순차 실행·검증

- [x] 안전 계약 테스트를 먼저 작성하고 실패를 확인한다. 고정 대상/포트, foreign container/image/network/mount 거부, no Worker, 안전한 상태 요약과 명령 분기를 포함한다.
- [x] `tools/ui-review/safety.ts`와 테스트, `target.ts`, `bootstrap.ts`, `launcher.ts`, `cli.ts`를 작성한다. private 파일과 소유 신원을 먼저 확인하며 외부 자원 접근은 실행 함수 안에만 둔다.
- [x] 파일 symlink/권한, 명령 dispatch, 런처 제어 경계의 실패 회귀를 작성·실행한다. Docker/DB/S3는 실행하지 않는다.
- [x] 루트 test:scripts/typecheck에 새 도구를 포함하고 전체 npm test/typecheck/lint와 양쪽 웹 빌드를 실행한다. 이는 실제 환경 동작 증거가 아니다.
- [x] README·작업 목록·잔여 계획에 커밋과 새 도구 검토 대기 상태, 미실행 한계와 검토 요청을 기록한다.

## 검토 초점

1. 다른 대상 신원/포트/마운트/이미지가 들어오면 실행 전 차단한다.
2. manifest/설정/런처 socket의 symlink, 비공개 권한 이탈, 예상 밖 인자가 fail-closed여야 한다.
3. 부분 prepare·이미 실행 중인 serve·중단/만료 상태에서 기존 자료를 덮어쓰거나 정리하지 않는다.
4. Worker/원격 설정/임의 환경변수·설정 경로가 API에 유입되지 않는다. loopback 공개 제한과 외부 송신 차단은 구분하며 bridge는 후자를 보장하지 않는다.
5. health/ready는 실제 응답 상태와 businessReady=false를 보존하고 준비 완료와 운영 준비를 혼동하지 않는다.

## 실행 기록

- 2026-11-08: 기존31파일을 그대로 커밋(`647396e`). 직접 관련474건·웹 typecheck·Node 웹 빌드/번들·diff 검사 통과, 커밋 후 깨끗한 작업 트리 확인. 기존500kB 청크 경고 유지. 아래 신규 도구는 별도 검토 대상으로 미커밋 유지한다.

- P1/P3 검토 전 상태: **도구 구현·자동 검증 완료 / Claude 검토 대기**, 미커밋. 최신 부모 커밋은 `647396e`이며 후속21파일(도구15·문서5·package1) 범위로 제한했다.
- 준비 중 lock과 종료 직전 소유 재확인을 포함한 최종 코드로 전체2,222건(도구19건)·전체 typecheck·lint 경고0·기존/Node 웹 빌드/번들·diff 검사를 재실행해 모두 종료0을 확인했다. 기존500kB 청크 경고는 유지한다. production 서버/계약을 바꾸지 않아 functions:check는 추가하지 않았다.
- 이전 최종 검사는 Mac 연결 중단으로 API50·웹1,315건 뒤 Worker 진입에서 중단됐다. 재연결 후 관련 실행 프로세스가 없음을 먼저 확인하고 새 reconnected-* 로그로 한 번 완주했다. 중단된 test-final.log를 전체 통과 증거로 사용하거나 이전 수치와 합산하지 않는다.
- 증거: `.local/ui-task23/preparation-tool-2026-11-08/reconnected-{test,typecheck,lint,build,web-build-node}.log`. 마지막 mount 보호는 저장소를 바꾸지 않은 임시 복사본에서 이전 tmpfs 필터를 복원하면 실패하고 최종 소스는 통과함을 `mount-red-green.log`에 기록했다.
- 실제 `.local/ui23-review` 미생성, 준비/업무 API/브라우저/실기기/원격 동작 미실행. 실제 Docker/TLS/PG/S3/API·중단/재개와 부분 prepare 복구는 자동 검사로 통과 처리하지 않는다. 코드 검토 뒤 별도 실행 승인·캡처 승인 게이트를 유지한다.

## Claude 검토 P1/P3 보완 · 2026-11-08

사용자는 P1/P3 보완과 P2 복구 선택지 검토를 승인했다. 환경 실행·삭제·커밋·푸시는 하지 않는다. 기존21파일의 SHA256/HEAD를 대조해 기존 변경을 보존한 뒤 진행했다. 기존 Claude CLI는 검토 완료 후 대기 상태이며 동시 파일 변경이 없음을 확인했다.

- [x] P1: 새 도구의 internal:true와 이 Mac의 기존 published port 근거(`docs/34_DOCKER_LOCAL.md:51`, `tools/container-local/target-factory.ts`) 불일치를 독립 확인했다. 새 Compose와 network attestation을 모두 false로 통일하고 loopback/소유 label/name/driver 검사를 유지했다. 실제 Docker 재현은 하지 않았다.
- [x] P3: command/prepare가 숨기던 원인에서 안전한 코드·명령 종류·exit/signal만 보존하고 CLI의 private exclusive 오류 기록을 추가했다. raw secret canary·symlink/권한·원인 깊이·실제 합성 명령 실패 테스트를 포함했다.
- [x] P3: production 고정 launcher wrapper와 테스트 가능한 core를 분리하고 supervisor/child PID 대조, 직접 소유 자식 종료, 잔여 lock/marker 보존과 정리 회귀를 추가했다. 테스트가 정상 SIGTERM 및 시작 직후 stop을 오류로 보던 결함을 재현했으며, 요청한 정상 종료만 성공 처리하도록 보완했다.
- [x] P2: 부분 실패의 보존·진단 후 명시적 재생성, 단계별 재개, 정지 후 인증서 교체를 비교하고 1번을 단기 합성 환경의 기본안으로 권고했다. 구현은 하지 않았으며 실행 전 범위 결정이 남는다. 상세는 `docs/37_UI_REVIEW_LOCAL.md`를 따른다.
- [x] 최종 전체2,240건(도구37건)·전체 typecheck·lint 경고0·양쪽 웹 빌드/번들·diff 검사 종료0. 기존500kB 청크 경고 유지. 기존21파일을 보존한 후 도구4파일을 더한 미커밋25파일 범위이며 HEAD는647396e 그대로다. 실제 대상/진단 디렉터리는 만들지 않았다.
- 첫 전체 검사에서 umask077 때문에 의도적 공개 디렉터리 fixture가0700이 되어1건 실패했다. fixture에 명시적 chmod를 적용하고 정상 종료 테스트 timeout의 부하 여유만 늘린 뒤, 같은 umask로 관련37건과 전체 검사를 새 final-* 로그에서 통과했다. 실행 코드의 보안 검사는 완화하지 않았고 이전 실패 로그를 통과로 세지 않는다.

증거 경로: `.local/ui-task23/preparation-review-2026-11-08/`. `p1-red.log`/`p1-green.log`, `p3-red.log`/`p3-boundary-red.log`/`p3-green.log`를 구분한다. 새 도구는 미커밋·P1/P3 재검토 대기이며 실제 검수 환경의 연결·중단/재개·브라우저 접근성 검증 완료가 아니다.

## 후속 P2 구현 · 2026-11-08

사용자는 상태 진단 → 소유 자원 정지·보존 → 승인 후 새 테스트 환경 재생성을 설계·구현하도록 승인했다. `2026-11-08-ui-review-recovery-plan.md`의 명시적 확인·fresh 지문·private archive·새 UUID 계약을 구현했으며 실제 실행/삭제/커밋/푸시는 하지 않았다. 최종 전체2,259건(도구56건)·전체 타입·lint 경고0·양쪽 웹 빌드/번들·공백 검사 종료0을 확인했다. 증거는 `.local/ui-task23/recovery-implementation-2026-11-08/final-*.log`이며 기존500kB 청크 경고는 유지한다. 위 P2 미구현 문구와2,240건은 이전 회차 이력이다. 실제 복구 검증·code review·실행/캡처 승인 게이트를 유지한다.

## 후속 Docker stop timeout 보완 · 2026-11-08

Claude가 제기한 P3를 사용자 승인으로 독립 확인했다. 무제한 graceful stop에만 CLI timeout을 해제하고 그 외120초 제한은 유지한다. 중단은 결과 불명으로 남기며 다음 컨테이너/자동 재시도/archive/재생성을 막는다. `commands.ts/test`의 가상 시간·합성 자식과 복구 어댑터 회귀를 포함해 최종 전체2,265건(도구62건)·전체 typecheck·lint 경고0·양쪽 웹 빌드/번들·공백 검사를 통과했다. 기존500kB 청크 경고는 유지한다. 실제 Docker 엔진 장시간 정지·브라우저 검증은 하지 않았다. 상세는 복구 계획의 최신 P3 절을 따른다.

## 최종 재검토 완료·실행 전 준비 · 2026-11-08

Claude 최종 재검토는 이전 P3 해소·새 발견 없음이다. 기존36파일 지문을 확인하고 전체2,265건·전체 typecheck·lint 경고0·API/false·true Node 웹 빌드·번들을 새 로그로 재검증했다. 공개 기준선0785c3a의 별도 설치/빌드, 현행/기준선 산출물 보존, 읽기 전용 Docker/고정 이미지 사전 점검도 완료했다. 증거는 `.local/ui-task23/pre-execution-2026-11-08/`. 도구 변경은 별도 로컬 커밋으로 정리하며 이전 ‘미커밋/재검토 대기’는 회차 이력이다. 실제 대상·지속 키·합성 계정 생성은 주요 권한 확인 전 미실행이고 실제 DOM/API 호환성·브라우저/실기기 검수는 완료로 표시하지 않는다. 기존 자료 삭제·푸시·배포는 금지한다.
