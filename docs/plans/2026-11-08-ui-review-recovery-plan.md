# Task23 P2 독립 검수 대상 복구 구현 계획

> 현재 작업 트리에서 `superpowers:executing-plans` 방식으로 순차 수행한다. 사용자 승인 범위는 설계·구현·합성 검증이며 실제 Docker/DB/API 조작·삭제·커밋·푸시는 하지 않는다.

**Goal:** 읽기 전용 진단 → 소유 자원 정지·보존 → 명시적 확인 후 새 합성 대상 재생성을 제공한다.
**Architecture:** 기존 고정 `.local/ui23-review`와 소유 신원을 유지한다. Docker list/inspect와 private 파일 메타데이터를 읽어 부분 생성/만료 상태를 진단하고, 상태 지문에 묶인 별도 확인 뒤 exact container ID만 정지한다. 재생성은 정지 확인 후 기존 디렉터리를 새 private history 디렉터리로 보존하고 기존 prepare로 새 UUID 대상을 생성하며 기존 컨테이너/볼륨/태그를 삭제하지 않는다.
**Tech Stack:** 기존 TypeScript·Node와 Docker CLI. 새 패키지 없음.
**Spec:** `docs/37_UI_REVIEW_LOCAL.md`의 P2 선택지1과 사용자 승인 ‘상태 진단 → 기존 자원 정지·보존 → 승인 후 테스트 환경 재생성’.

## 설계와 선택

- 사용자가 선택한 보존·명시적 재생성을 구현한다. 단계별 자동 재개/DDL 재실행과 인증서 자동 교체는 도입하지 않는다. 인증서 만료도 기존 TLS 검증을 끄지 않고 새 대상의 새 TLS로 해결한다.
- `diagnose`는 읽기 전용이며 성공·실패 모두 파일/로그/lock을 생성하지 않고 DB·HTTP에 연결하지 않는다. 불완전 state, 누락/충돌 자원, 만료, runtime/잔여 lock, Docker 연결 실패를 구분하며 불명 상태를 안전으로 바꾸지 않는다.
- `recover-stop`과 `recreate`는 별도 명령이다. 실행 시 대상/상태 지문/영향을 보여 주고 대화형 TTY에서 정확한 확인 문구를 요구한다. 비대화형·`--yes`·환경변수 우회는 없다. 에이전트는 실제 실행 전에 사용자에게 해당 대상과 영향의 승인을 받아야 하며 코드 작성 승인을 실제 동작 승인으로 취급하지 않는다.
- 확인 후 fresh 지문을 다시 대조한다. 변경되면 승인 범위가 달라진 것으로 중단한다. 정지는 소유 API 제어 채널 후 exact PG/S3 ID만 대상으로 하며 강제 PID kill·Docker 강제 kill·자료 삭제는 없다. Docker stop은 무제한 graceful timeout을 사용하며 정확한 단일 ID 호출의 CLI timeout도0으로 둔다. 나머지 명령은120초를 유지한다. 중단·연결 실패는 결과 불명으로 보고 재진단한다.
- partial prepare는 누락 자원을 허용하되 발견된 컨테이너는 token/project/service/image/port/mount를 모두 검증한다. state에 기록되지 않은 ID는 진단 대상일 뿐 state에 자동 채택하지 않는다. 알 수 없는 helper/공유 mount/외부 network 연결/다른 신원은 차단한다.
- 파일 drift/누락 인증서는 진단에 남기되 재실행에 사용하지 않는다. private state를 읽을 수 없거나 symlink/hardlink/소유자/쓰기 권한이 불명확하면 자동 복구하지 않는다. 부분 OpenSSL 출력의 읽기 권한은 private 상위 디렉터리 아래 그대로 보존하며 권한을 자동 교정하지 않는다.
- 재생성은 API/모든 발견된 컨테이너가 확실히 정지하고 잔여 runtime/serve/command lock이 없을 때만 허용한다. `.local/ui23-review-history/<임의 ID>/target`로 디렉터리 전체를 옮기고 archive receipt를 남긴다. 기존 볼륨·네트워크·태그·컨테이너는 그대로 보존한다. 보존 공간은 누적되며 정리는 별도 승인 범위다.
- archive 이후 prepare 실패 시 보존 대상과 새 부분 대상을 모두 남기며 자동 rollback/retry/삭제하지 않는다. 새 대상이 없으면 그 사실을 진단하고 이후 새 prepare를 별도로 승인한다. 불명 rename 결과나 읽을 수 없는 신원은 수동 확인으로 넘긴다.
- 고정 workspace lock을 target 바깥에 두어 archive 시 경로가 사라져도 모든 CLI 대상 변경 작업을 직렬화한다. 기존 command/serve lock은 보존하고 오래된 lock을 자동 제거하지 않는다. CLI 외부에서 임의로 Docker를 바꾸는 동일 사용자와의 완전한 원자성은 보장하지 않는다.

## 파일과 검증 단위

1. `recovery-policy.ts`/테스트: 안전 inventory 판단·공개 진단 요약·상태/신원 지문. secret canary, partial state, foreign ID/label/mount/network, 부족한 inventory, 만료를 테스트한다.
2. `recovery.ts`/테스트: 진단/정지/보존·재생성 순서, 확인 거절·비대화형·확인 후 drift, API 종료 실패·결과 불명, stopped precondition, archive/prepare 실패 보존을 fake backend로 검증한다.
3. `recovery-target.ts`/테스트: production read-only Docker list/inspect와 파일 snapshot, 정확한 ID 정지, private archive. 임시 파일과 fake Docker만 사용한다.
4. `approval.ts`, `workspace.ts` 및 기존 CLI/lifecycle/launcher 연결: 정확한 대화형 확인과 고정 operation lock. 고정 경로만 사용하고 기존 명령 계약을 유지한다.
5. 기존 문서5개와 이번 계획: 명령/승인/실패 보존·미검증 한계를 갱신한다. 전체 test/typecheck/lint/양쪽 웹 빌드/번들/diff를 확인하고 파일 hash/HEAD/실제 대상 미생성을 기록한다.

## 실행 체크리스트

- [x] 승인 경계·소유 신원·부분 실패의 RED 테스트 작성/확인.
- [x] 순수 정책·오케스트레이션·명시 확인 구현과 GREEN.
- [x] 실제 어댑터·archive·workspace lock 연결과 합성 회귀.
- [x] 전체 검사·문서·변경 범위/대상 미생성 최종 확인.

검토 초점: 알 수 없는 외부 자원에는 어떤 중단도 하지 않기, 확인 이후 drift 중단, runtime 종료 불명 시 저장소를 먼저 멈추지 않기, archive의 덮어쓰기/자료 손실 금지, 재생성 실패를 자동 재시도로 숨기지 않기.

관련 검증: 도구56건·typecheck·lint 경고0. 최초 lint의 finally 직접 throw는 release 함수로 분리해 의미를 유지했고 재검사했다. 재생성된 network ID/volume 생성 시각과 supporting resource 누락 회귀를 RED/GREEN으로 확인했다. archive/prepare 실패는 검증된 보존 상대 경로와 안전한 원인을 오류 기록에 남긴다.

최종 검증: 전체2,259건(도구56건)·전체 typecheck·lint 경고0·기존/Node 웹 빌드와 번들·diff 검사 종료0. 기존500kB 청크 경고 유지. `.local/ui-task23/recovery-implementation-2026-11-08/final-*.log`에 기록했다. 기존25파일을 보존하고 도구8파일·계획1파일을 추가한 미커밋34파일 범위다. HEAD647396e 유지, 실제 target/history/workspace lock 미생성, Docker 연결/DB/API/브라우저 조작·자료 삭제·새 커밋/푸시 없음. 독립 코드 검토와 실제 실행 승인을 다음 단계로 남긴다.

## Claude P3: Docker stop과 CLI timeout 보완 · 2026-11-08

사용자 승인으로 별도 보완했다. stop의 --time -1과 공통 execFile120초 timeout 불일치는 코드와 합성 자식으로 확인했지만 실제 엔진 장애로 재현하지 않았다. 명령 전송을 분리하고 승인·소유 검사를 거친 정확한 단일 ID graceful stop에만 timeout0을 적용한다. 다른 명령과 context 검사는120초를 유지하며 timeout 옵션을 CLI/환경변수로 받지 않는다.

- [x] 기존34파일/HEAD 지문 보존 후 이전120초 정책을 유지한 전송 분리와 RED 확인.
- [x] 제한적 timeout0, stop 오류의 UI23_RECOVERY_STOP_UNCERTAIN, 원인 비밀값 보호와 GREEN.
- [x]120초 초과 가상 시간·실제 합성 Node 자식(짧은 시간으로 조정)·pending lock·후속 컨테이너 무동작/자동 재시도 금지 회귀. 도구62건·도구 타입/린트 통과.
- [x] 최종 전체2,265건(도구62건)·전체 typecheck·lint 경고0·양쪽 웹 빌드/번들·diff 검사 종료0. 기존500kB 청크 경고 유지. 기존34파일 보존 후 명령 전송/테스트2파일을 더한 미커밋36파일, HEAD647396e 유지, 실제 target/history/lock 미생성. 새 커밋/푸시 없음.

증거: `.local/ui-task23/recovery-stop-timeout-2026-11-08/`. Engine의120초 초과 stop, CLI 신호로 인한 실제 취소/지속 여부는 별도 승인된 실환경 검증에 남긴다. 무제한 대기 중 target 변경 lock은 유지되며 CLI가 중단되면 실제 엔진 결과를 추정해 후속 동작하지 않는다.

## 최종 재검토 완료·실행 전 준비 · 2026-11-08

Claude 최종 재검토는 이전 P3 해소·새 발견 없음이다. 기존36파일 지문을 확인하고 전체2,265건·전체 typecheck·lint 경고0·API/false·true Node 웹 빌드·번들을 새 로그로 재검증했다. 공개 기준선0785c3a의 별도 설치/빌드, 현행/기준선 산출물 보존, 읽기 전용 Docker/고정 이미지 사전 점검도 완료했다. 증거는 `.local/ui-task23/pre-execution-2026-11-08/`. 도구 변경은 별도 로컬 커밋으로 정리하며 이전 ‘미커밋/재검토 대기’는 회차 이력이다. 실제 대상·지속 키·합성 계정 생성은 주요 권한 확인 전 미실행이고 실제 DOM/API 호환성·브라우저/실기기 검수는 완료로 표시하지 않는다. 기존 자료 삭제·푸시·배포는 금지한다.
