# Task23 독립 UI 검수 환경 준비 도구

상태: **도구 구현·자동 검사 범위. Claude 최종 재검토 완료(이전 P3 해소·새 발견 없음). 실제 자원/지속 키·계정 생성 권한 확인 전. 실제 준비/실행/캡처 미실행.** 기존 Task23 3단계는 `647396e`로 별도 로컬 커밋했다. Task23 전체 완료 또는 운영 승인이 아니다.

## 범위와 보존

[사용자 결정6건](plans/2026-11-05-remaining-work-plan.md#4·5단계-착수-전-사용자-결정--2026-11-06)을 구현한다. 새 대상은 저장소 안 `.local/ui23-review`에 고정한다. 경로·origin·포트를 CLI 인자로 받지 않는다. 기존 M06의 target factory/실행/정리 도구를 호출하지 않는다. 원본·복원·history 디렉터리의 private 설정을 읽거나 복사하지 않고 기존 자료·볼륨·이미지 태그를 바꾸지 않는다.

기관/첫 합성 관리자만 bootstrap한다. 환자·상담·링크·합성 A 제출은 이후 승인된 준비 회차에서 **업무 API**로 만든다. B는 미제출 링크로 보존한다. 현재 도구는 환자 자료·합성 A/B·브라우저 프로필을 만들지 않는다. Worker, 실분석, 원격/유료 호출, 운영 자료와 실기기 작업은 범위 밖이다.

## 실행 전 조건

1. 이 코드에 대한 Claude 검토와 필요한 보완, **도구 실행에 대한 사용자 승인**이 필요하다. P2는 아래 명시 확인·보존·재생성 계약을 적용하며, 코드 작성 승인은 실제 실행 승인이 아니다. 아래 명령은 실행 명세이며 지금 실행하라는 지시가 아니다. 이후 캡처도 별도 승인한다.
2. 기존 루트 node_modules와 지원 Node, OpenSSL, Docker CLI/Compose 및 **로컬 Unix socket Docker context**가 필요하다. ssh/tcp context는 차단하며 환경변수의 DOCKER_HOST/원격 접속을 사용하지 않는다. Docker 자체를 켜거나 context를 바꾸는 기능은 없다.
3. `safety.ts`에 고정된 Node/PG/S3 digest 이미지가 이미 로컬에 있어야 한다. 준비 도구는 image pull/build를 하지 않는다. 이미지가 없으면 별도 확인 후 설치한다.
4. `npm run api:build`, `npm run web:build-node`의 정상 산출물이 serve 전에 필요하다. 런처는 이 고정 산출물 경로만 읽으며 빌드하지 않는다. serve가 열린 동안 빌드 산출물을 덮어쓰지 않는다. true/false 환경 띠 산출물 보관·기준선 추출/설치·캡처용 전환은 다음 준비 회차에 별도로 고정한다.

## 명령 계약

저장소 루트에서 `node --experimental-transform-types --no-warnings tools/ui-review/cli.ts <명령>`을 사용한다. 명령은 정확히 한 개만 받는다.

| 명령 | 실제 영향 | 종료/실패 시 |
| --- | --- | --- |
| prepare | 새 directory/state·UUID 소유 표식·서로 다른 loopback 포트, 7일 TLS와 합성 비밀값, 대상별 고유 PG/S3 태그, 전용4볼륨과 전용 bridge, PG/S3 컨테이너를 생성·시작. 기존 역할/업무 migration 적용, 비공개 S3 설정, 기관/첫 합성 관리자, API/Auth/Storage 설정 생성 | 이미 존재하는 대상은 덮어쓰지 않음. 단계·허용된 원인 코드를 private 오류 기록에 남기며 자료/부분 자원을 보존. 자동 정리·자동 재시도 없음 |
| up | 준비 완료한 동일 소유 PG/S3만 시작. PG 준비와 DB UUID/system ID 대조 | 새 대상/역할/계정 생성 없음. S3의 실제 준비 상태는 후속 serve/status와 실행 검수에서 확인 |
| serve | 별도 터미널의 foreground 소유 런처. 기존 API 산출물을 직접 자식으로 실행하고 기존 Node 웹을 같은 loopback origin으로 제공. Worker·자동 로그인 없음 | Ctrl+C/소유 제어 채널로 자식에 SIGTERM. 강제 PID kill 없음. 앱 종료 후 own runtime/socket/lock만 제거, 데이터 보존 |
| status | state/파일 해시, volume/network/container/이미지/포트/mount 소유 대조, 인증서 유효 기간, PG/S3 실행 상태, 소유 런처/API PID와 실제 live/ready 요약 | 인프라 변경 없음. 실패하면 private 진단 기록만 추가한다. 만료를 정상으로 숨기지 않고 ready의 businessReady=false/503도 그대로 기록 |
| stop | 소유 대조 후 private 제어 채널로 소유 API 종료를 기다리고 PG/S3만 정지 | 볼륨·TLS·설정·계정·자료·태그 보존. API 종료 결과 불명이면 PG/S3 정지하지 않음. 인증서 만료만으로 정지를 차단하지 않음 |

모든 CLI 대상 변경 작업은 target 바깥 `.local/ui23-command.lock`으로 겹침을 차단한다. prepare/부수 명령의 기존 대상별 배타 lock도 유지한다. serve는 시작 구간 lock과 전체 수명의 별도 lock을 사용한다. 남은 lock/socket/부분 state를 자동으로 지우지 않는다. 런처가 비정상 종료한 경우 저장된 PID를 kill하지 말고 소유 상태를 별도 검토한다. 부분 prepare는 컨테이너 신원이 모두 기록되기 전이면 기존 status/stop이 차단될 수 있다. 아래 diagnose/recover-stop은 별도로 소유 자원을 대조하지만, 읽을 수 없는 state·알 수 없는 helper·공유 자원·잔여 lock 등은 자동 복구하지 않는다.

## 신원·비밀값·네트워크

- project는 `outfoot-ui23-<token 앞8자리>`, 이미지 태그는 `outfoot-ui23-postgres:<앞8자리>`와 `outfoot-ui23-s3:<앞8자리>`다. 기존 태그나 볼륨 이름이 있으면 중단한다.
- 전용 볼륨은 pgdata/s3data/pgsecrets/s3secrets 네 개다. task/token label, immutable container/image ID, network, 정확한127.0.0.1 포트와 mount 이름/대상/읽기전용 여부를 대조한다. 다른 mount·tmpfs·외부 network·privileged 설정은 거부한다.
- bridge는 이 Mac의 기존 published port 검증(`docs/34_DOCKER_LOCAL.md:51`)과 같은 `internal:false`이며 생성과 소유 검사가 일치한다. PG/S3 공개 바인딩은 여전히127.0.0.1만 허용한다. 이는 외부 송신 차단이나 운영 네트워크 격리를 보장하지 않으며, 새 UI23 대상의 실제 연결 재현은 아직 하지 않았다.
- private 디렉터리는0700·파일은0600이며 symlink/hardlink/소유자·권한 이탈을 거부한다. compose/config/certificate 파일 해시를 검사한다. TLS는 검증을 끄지 않는다. 만료 뒤 up/serve는 실패하며 자동 갱신하지 않는다.
- 모든 SQL 쓰기는 새 DB의 소유 token과 실제 PostgreSQL system ID를 확인한 후 수행한다. 초기 DB가 비어 있지 않으면 bootstrap하지 않는다. 기존 migration은 그대로 재사용하며 Worker 접속 계정은 LOGIN을 활성화하지 않는다.
- API에는 명시한 local 설정과 합성 전화번호 보호 키만 전달한다. 기존 `.env`, NODE_OPTIONS, 원격 키, Worker 설정은 상속하지 않는다. 로그에는 비밀번호/서명 URL/토큰/요청 원문을 남기지 않는다. 합성 관리자 자격증명은 private state에만 보관하며 콘솔에 출력하지 않는다.
- 런처 제어 socket은 private이며 실행별 임의 비밀값으로 인증한다. 저장된 supervisor/child PID를 제어 채널의 응답과 대조하되 PID만으로 종료 권한을 부여하지 않는다. 종료는 직접 생성한 ChildProcess handle만 사용한다.

## 다음 검수와 남은 한계

이 도구의 **실제 Docker/TLS/PG/S3/API 연결·중단/재개는 아직 검증하지 않았다.** 자동 테스트는 안전 계약·파일/소켓·설정 파서·명령 순서를 검사하며, 실제 환경 동작 증거가 아니다. 부분 prepare의 실제 복구 동작·산출물 전환·기준선 호환성·읽기 요청 가로채기·합성 A/B 업무 API 준비는 후속 실행 명세/검수에 남는다.

캡처 전에 true/false Node 웹 산출물과 BASELINE_COMMIT=0785c3a를 분리 보관하고, 기준선 API가 비호환이면 맞추기 위해 수정하지 않고 생략 사유를 기록한다. 로그인과 합성 준비 쓰기는 캡처 전에 마친다. 캡처에서는 기존 계획의 읽기 경로 allowlist와 쓰기 차단을 적용한다. 이 런처 자체가 HTTP 쓰기를 차단하지는 않는다. 5단계 실기기3대/업로드·정리는 4단계 종료 후 별도 승인한다.

## 오류 진단과 소유 런처 검증

CLI 실패는 `.local/ui-review-errors/<임의 ID>.json`에 명령·시각·단계/원인 코드를 저장하고 같은 ID를 콘솔에 남긴다. 디렉터리0700·파일0600, exclusive 생성/동기화이며 기존 기록을 덮어쓰거나 자동 삭제하지 않는다. 실패한 대상 바깥에 기록하므로 prepare의 대상 생성 전 오류도 기록할 수 있다. 상위 `.local`이 없거나 어느 디렉터리든 안전하지 않으면 원래 오류를 콘솔에 유지하고 `UI23_DIAGNOSTIC_WRITE_FAILED`를 함께 표시한다. 로그 디렉터리가 없을 때만 새로 만들며 symlink/공개 권한을 교정하거나 우회하지 않는다.

원인은 고정된 UI23 코드, 허용한 errno/TLS/SQLSTATE, 숫자 exit code, 허용 signal, docker/openssl/other 종류와 일부 고정 오류 분류만 남긴다. 원문 예외·stderr/stdout·실행 인자·SQL·경로·stack·토큰은 보존하지 않는다. 알 수 없는 원인은 `UI23_TOOL_FAILED`로 표시하므로 모든 외부 명령 실패의 상세 원인을 자동 확정하는 기능은 아니다. 원인 연결은 깊이를 제한한다. prepare의 단계 오류가 안쪽 원인을 덮어쓰지 않으며 인증된 stop의 timeout 원인도 기록된다.

런처 계약은 실제 Docker/API 대신 임시 디렉터리·합성 Node 자식·private Unix socket으로 검증한다. supervisor/child PID 불일치, target/control 불일치, 다른 프로세스 보존, 이중 serve, 정상 SIGTERM과 시작 직후 정상 stop, 자식 비정상 종료, 시작 실패 후 own marker 정리, 종료 timeout 중 marker/lock 보존, marker 변조·남은 serve.lock 거부를 포함한다. 테스트용 dependency seam은 CLI의 고정 경로나 소유 검사 우회 옵션이 아니며 production wrapper는 기존 preflight를 그대로 수행한다.

## P2 복구 명령 · 승인된 설계 구현

[복구 설계/검증 계획](plans/2026-11-08-ui-review-recovery-plan.md). 사용자는 ‘상태 진단 → 기존 자원 정지·보존 → 승인 후 테스트 환경 재생성’의 설계·구현을 승인했다. 아래는 구현 계약이며 이번에 실제 명령을 실행한 것은 아니다.

| 명령 | 계약 | 확인·실패 경계 |
| --- | --- | --- |
| diagnose | 고정 대상의 private state·파일 메타데이터/hash, Docker list/inspect, 인증된 runtime 상태만 읽는다. 부분 생성·누락/충돌·만료·잔여 lock을 표시한다. DB/HTTP 연결·lock/로그/설정 쓰기 없음 | 실패 시에도 콘솔의 안전한 오류만 출력한다. 대상이 없으면 UI23_RECOVERY_NO_TARGET, 불명 소유 신원은 차단한다. databaseIdentityChecked:false를 명시하며 DB 내부 신원 검증을 주장하지 않는다 |
| recover-stop | fresh 진단 후 소유 API 종료를 기다리고 검증한 immutable PG/S3 ID만 graceful stop한다. 이미지/컨테이너/네트워크/볼륨/파일 모두 보존 | 별도 대화형 확인 필요. API 종료 불명·foreign/shared 자원·상태 drift는 차단한다. Docker stop은 --time -1이며 이 정확한 단일 ID 호출에만 CLI timeout도0으로 두어 강제 종료하지 않는다. 중단·연결 실패는 결과 불명으로 기록하며 자동 재시도하지 않는다 |
| recreate | 확실히 정지한 대상만 `.local/ui23-review-history/<임의 UUID>/target`로 전체 보존하고 새 UUID/비밀값/7일 TLS/기관·관리자의 기존 prepare를 실행한다. 이전 Docker 자원은 삭제·덮어쓰기하지 않는다 | recover-stop과 별도 확인 필요. 파일/권한/상태 지문을 재대조하고 archive receipt와 보존 후 hash를 확인한다. 새 prepare 실패 시 이전 보존 대상과 새 부분 대상 모두 남기며 자동 rollback/retry/삭제하지 않는다 |

정지 대기에는 인위적인 종료 시한이 없고 완료 또는 실패 응답까지 workspace lock을 유지한다. Docker context·조회·기타 명령의120초 제한은 그대로다. stop CLI의 오류는 `UI23_RECOVERY_STOP_UNCERTAIN`과 안전한 원인으로 기록하며, 현재 회차에서 다음 컨테이너·archive·재생성을 진행하지 않는다. Ctrl+C/외부 신호/연결 단절이 엔진 작업을 취소했는지, 계속 수행 중인지, 이미 종료했는지는 CLI 결과만으로 단정하지 않는다. 먼저 읽기 전용 재진단과 필요한 수동 상태 확인을 하고, 결과가 불명확한 채 stop을 반복하지 않는다. 프로세스 종료 뒤 남은 lock을 자동 삭제하지 않는다.

실제 recover-stop/recreate 호출은 대상·상태 지문·영향을 보여 준 뒤 TTY에서 `STOP <project> <지문 앞12자리>` 또는 `RECREATE <project> <지문 앞12자리>`를 정확히 입력해야 한다. 일반 yes, 비대화형 입력, --yes, 환경변수 우회는 없다. 대기 제한은5분이며 승인 후 전체 지문을 다시 읽는다. 에이전트가 실행한다면 이 명령의 실제 대상과 영향을 먼저 사용자에게 승인받아야 한다. 구현 승인이나 도구의 확인 문구 자체를 사용자의 실행 승인으로 간주하지 않는다.

컨테이너는 state의 기록 ID 외에도 token/project label과 전용 volume 참조로 찾는다. 각 발견 항목의 UUID·project/service·image ID·loopback port·mount와 supporting volume/network를 모두 대조하며 state에 ID를 자동 채택하지 않는다. 별도 network ID와 volume 생성 시각도 승인 지문에 포함한다. helper·다른 서비스·다른 신원·공유 mount·외부 network 연결은 정지하지 않는다. CLI 외부의 동일 사용자 Docker 조작과 완전한 원자성은 보장하지 않으며, 실행 직전 재검사와 fail-closed를 적용한다.

보존은 private 상위 디렉터리 아래의 regular file만 허용한다. symlink/hardlink·다른 소유자·group/other 쓰기·실행 파일은 차단한다. 중간 OpenSSL 출력의 읽기 권한은 private 상위 디렉터리 안에 그대로 보존하며 기존 state의0600 읽기 계약을 완화하지 않는다. runtime/serve/command lock이 불명확하면 자동 정리하지 않는다.

archive/새 prepare 실패의 안전한 오류 기록에는 검증한 상대 보존 경로를 함께 남긴다. receipt의 planned 상태는 이동 완료 증거가 아니므로 양쪽 경로를 확인하기 전 재시도하지 않는다. 새 대상이 아예 생성되지 않았다면 그 사실을 진단한 뒤 별도 승인된 prepare를 고려한다. 새 대상의 로그인 자격증명과 기관은 새로 생성되므로 이전 로그인/합성 A·B 준비를 자동 재사용하지 않는다. 보존 자원의 용량은 누적되며 삭제·archive 복원·인증서 in-place 갱신·오래된 lock 복구는 별도 범위다.

## P2 선택지 검토 이력 · 구현 전

아래는 선택 당시의 비교다. 이후 사용자가1번을 승인했고 위 보존·재생성 방식으로 구현했다. 2번 자동 재개와3번 인증서 교체는 구현하지 않았다.

검토 당시 계약은 부분 prepare에 재실행·자동 정리를 허용하지 않았다. 컨테이너 신원이 덜 기록되면 status/stop도 차단될 수 있다. 인증서는7일이며 만료 후 up/serve를 차단하고 갱신 명령은 없다. P1/P3 보완이 이 제한을 해결한 것은 아니다.

1. **보존 후 진단·명시적 재생성:** 실패 단계/파일·자원 목록과 각 token/label/immutable ID를 읽기 전용으로 대조하고, 소유가 확인된 항목만 별도 승인 후 정지·보존한다. 새로 시작할 경우 보존할 자료와 제거할 독립 합성 자원을 정확히 지정한 재생성 절차를 따로 승인받는다. 단순하지만 다시 합성 준비가 필요하며 현재 코드에 삭제/재생성 명령을 추가하지 않았다.
2. **단계별 재개:** 완료 ledger·실제 자원 대조·migration/기관 bootstrap의 트랜잭션/멱등성·불확실한 명령 결과 복구가 모두 필요하다. 부분 state를 준비 완료로 바꾸거나 DDL/bootstrap을 맹목적으로 재실행해서는 안 된다. 단기 UI 검수용으로는 구현·검증 부담이 크다.
3. **만료 인증서 교체:** 소유 대상과 API/PG/S3의 확실한 정지를 확인한 뒤 새 인증서를 별도 위치에 준비하고, 키/인증서 쌍·CA/SAN/유효 기간을 검증한다. 전용 secret volume·API/Auth/Storage trust 설정·manifest를 함께 전환하고 실패 시 기존 세트로 되돌릴 절차가 필요하다. CA가 만료됐으면 leaf만 교체해서는 안 된다. TLS 검증을 끄거나 원본 hash를 임의 수정하는 방식은 제외한다. 최초 유효 기간 연장은 만료 복구 자체를 해결하지 않는다.

**권고:** 첫 실제 실행 전에 읽기 전용 진단과 소유 확인 후 정지·보존 절차를 먼저 구체화하고, 단기 합성 대상은 1번의 명시적 재생성을 기본 복구안으로 결정한다. 오래 유지해야 한다면 3번의 정지 후 인증서 교체를 별도 작은 작업으로 승인·구현·검증한다. 2번 자동 재개는 우선 도입하지 않는다. 당시에는 선택지와 권고만 작성했다. 후속 승인은 위 명시 확인·보존·재생성 구현이며, 유효 기간 변경·자원 삭제는 여전히 하지 않는다.

## Docker 정지 timeout 보완 · 2026-11-08

사용자 전달 Claude 검토는 소유 확인·승인·자료 보존·실패 경계를 통과했으며 도구56건을 두 권한 환경에서 각각 통과했다고 보고했다. 이는 아래 직접 검사와 합산하지 않는다. 남은 P3는 무제한 engine stop에 공통 execFile120초 timeout이 적용되어 클라이언트가 종료될 수 있다는 점이었다. 실제 Docker 장애로 재현됐다는 뜻은 아니다.

공통 command/docker 전송을 `commands.ts`로 분리하고 기존120초 동작에서 먼저 RED를 확인했다. 복구 어댑터가 소유 검사 후 보내는 정확한 단일64자리 ID의 `container stop --time -1`만 timeout0이며 다른 호출은 제한을 유지한다. stop 실패는 결과 불명으로 명시한다.

가상 시간으로120초를 넘긴 대기, 짧게 조정한 timeout의 실제 합성 Node 자식 종료/대기, 원격 endpoint 차단, pending stop의 lock 유지, 실패 뒤 다음 컨테이너·재시도·archive/prepare 금지를 검사했다. 최종 전체2,265건(도구62건)·전체 typecheck·lint 경고0·양쪽 웹 빌드/번들·공백 검사 모두 종료0을 확인했다. 기존500kB 청크 경고는 유지한다. 증거는 `.local/ui-task23/recovery-stop-timeout-2026-11-08/`에 분리한다. 실제 Docker 엔진의 장시간 stop·신호 수신/취소 동작은 실행하지 않았으며 이 테스트로 검증됐다고 주장하지 않는다.

## P2 직접 자동 검증 · 2026-11-08

최종 전체2,259건(도구56건)·전체 typecheck·lint 경고0·양쪽 웹 빌드/번들·공백 검사 모두 종료0. 기존500kB 청크 경고는 유지한다. `.local/ui-task23/recovery-implementation-2026-11-08/`에 정책/어댑터/누락 inventory의 RED/GREEN과 최종 로그를 분리한다. 임시 파일·가짜 Docker·합성 자식만 사용했으며 실제 Docker/DB/API/브라우저 복구는 검증하지 않았다.

## P1/P3 직접 자동 검증 이력 · 2026-11-08

P1 RED/GREEN과 P3 정상 종료/초기 경합/오류 깊이 제한 RED/GREEN을 남겼다. 최종 전체2,240건(도구37건)·전체 typecheck·lint 경고0·기존/Node 웹 빌드와 번들·공백 검사 모두 종료0을 확인했다. 기존500kB 청크 경고는 유지한다. 첫 전체 검사는 테스트의 의도적 공개 권한 fixture가 umask077에 의해0700으로 생성되어1건 실패했다. fixture에 명시적 chmod를 적용한 뒤 같은 umask로 관련37건과 전체 검사를 새 `final-*` 로그에서 통과했다. 실제 파일 보호 코드를 완화하지 않았고 실패 로그를 통과 증거로 사용하지 않는다. 이번 증거는 `.local/ui-task23/preparation-review-2026-11-08/`에 분리한다. 이전2,222건(도구19건)은 이전 코드의 검사 이력이며 새 코드 통과 수치로 재사용하지 않는다. 실제 검수 대상은 여전히 생성하지 않았다.

## 최종 검토 이후 준비 · 2026-11-08

최종 코드36파일 지문과 전체2,265건·타입/린트·API 빌드·환경 띠 false/true Node 웹 빌드/번들을 재확인했다. Docker29.8.2/Compose5.5.0, local Unix endpoint, 고정 이미지3개의 사전 존재와 UI23 자원0개를 읽기 전용으로 확인했다. 기존30개 컨테이너·24개 볼륨·7개 네트워크·20개 태그 목록을 보존 근거로 기록했으며 상태를 바꾸지 않았다.

현재 false/true·API 산출물은 `.local/ui-task23/pre-execution-2026-11-08/artifacts/`에 각각 보존했고 현재 고정 dist/node는 true 빌드다. 기준선0785c3a는 새 `.local/ui-baseline/0785c3a-20261108-ui23`에 공개 코드만 추출했다. 빈 npm user/global 설정·별도 cache·공개 registry·--ignore-scripts로 설치하고 기준선 Node 웹 빌드/번들을 통과했다. 원래 checkout/lockfile은 바꾸지 않았으며 설치 후속 스크립트나 기준선 서버는 실행하지 않았다. 기존 응답 schema는 그대로이고 consultation queue는 optional 요청 추가임을 정적으로 확인했지만 실제 API 호환성은 smoke 전까지 미검증이다.

다음 주요 권한 범위는 새 전용 PG/S3·4볼륨·bridge와7일 TLS·DB/Storage 접속 키·합성 관리자 계정의 생성·실행이다.127.0.0.1 공개만 허용하고 기존 자료·계정/볼륨은 보존하며 실자료·Worker·외부 배포는 포함하지 않는다. 이 권한 확인 전 prepare를 실행하지 않았다. 일반 후속 작업 승인 질문은 반복하지 않되 필요한 권한/확인 정책은 유지한다.

## 이전 검토 요청(이력)

범위: `647396e` 이후의 미커밋 도구·package 검사 연결·문서만 검토한다. 실제 명령·DB·Docker·브라우저·기준선 설치·자료 생성·커밋/푸시는 하지 않는다. 우선 고정 대상의 소유 증명, symlink/권한/상태 오염, 부분 실패 보존, 원격 context 차단, migration/credential 계약, 소유 API 종료와 순서 경합, 비밀값 출력 여부를 확인한다. 실제 환경 미검증은 자동 검사 통과와 분리한다.
