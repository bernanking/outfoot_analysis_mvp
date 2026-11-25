# 요청별 로그인 최종 결과 감사 보정

<a id="mvp04-ui-paused-20261118"></a>

## MVP-04 검수 보류·현재 UI 정상 정지 확인 · 2026-11-18

사용자가 `stopped:true` 출력을 전달했다. Codex는 문서 E-1 MATCH·종료0 후 기존 `cli.ts diagnose`를 정식 권한으로 실행해 종료0을 확인했다. 현재 대상 `outfoot-ui23-e0f3229a`는 runtime null·PostgreSQL/S3 각각 running false·소유 볼륨4개/네트워크 보존·warnings/issues 없음·dataPreserved true다. 종료 확인만 수행했고 재기동·재생성·재감사·DB 쓰기는 하지 않았다.

업무 증거 run `ac7242b3-0257-4e14-a868-b38e4b81c1c9`에 비밀 없는 `pause-stop-*.json`과 변경 전 체크리스트를0600으로 저장했다. 현재 체크리스트는 PAUSED·currentRuntimeStopped true이며 업무11항목과 검수 완료 후 finalStop은 NOT_RUN으로 유지한다. 이번 정지는 검수 보류를 위한 정지이고 전체 검수 완료가 아니다. 사용자 자격정보는 기록에 복사하지 않았다. Claude 인계 시 아래 서버 실행 중 기록은 과거 관찰이며 재개 전 실제 상태/유효기간·E-1을 확인하고 기존 사용자 담당 재기동 절차로 이어간다. 기존 승인과 Task23 IN_PROGRESS·M07/M08 미착수 상태를 유지한다.

<a id="mvp04-ui-running-20261117"></a>

## MVP-04 새 UI 기동·준비 상태 확인 / 사용자 로그인 검수 인계 · 2026-11-17

사용자가 새 UI supervisor 기동 결과를 전달했다(`USER_REPORTED`). Codex는 10:48 KST 문서 E-1 MATCH·종료0·stderr0, 승인된 빌드 manifest와 현재 dist11파일 일치를 확인한 뒤 기존 `cli.ts status`를 정식 권한으로 실행했다. 종료0이며 `outfoot-ui23-e0f3229a`·systemId `7708949009125310506`, supervisor PID3615/API PID3672·listening true가 전달 결과와 일치했다. origin은 **`http://127.0.0.1:56295`**다.

실제 상태 응답은 **live200/alive true, ready200/businessReady true, database CONNECTED, auth/storage CONFIGURED**다. PG/S3 실행·CA/PG/S3 인증서 valid·Worker false를 확인했다. 이 결과는 현재 기동/준비 검사이며 관리자 로그인·업무 왕복·기관 격리 통과가 아니다. A 재감사·추가 빌드·DB 직접 쓰기·서버 재기동은 하지 않았다.

기존 업무 증거 run `ac7242b3-0257-4e14-a868-b38e4b81c1c9`에 비밀 없는 `startup-verified.json`(CODEX_DIRECT)과 `checklist-before-startup.json`을0600으로 저장했다. `checklist.json`은 serverStarted true·AWAITING_USER_CHECKS이며 LOGIN/FLOW/CONFLICT/PERMISSION/LOG·ORG-01~06은 모두 NOT_RUN, 최종 정지도 NOT_RUN이다. 사용자 메시지의 자격정보는 작업 로그·문서·증거에 복사하지 않았다. 이번 임시 검증 근거는 `/private/tmp/outfoot-mvp04-running-yzrkpw1j/`에 있다.

**다음 사용자 작업:** 기동 터미널을 유지하고 새 origin에 접속해 본인 터미널에서 확인한 A 관리자 계정으로 로그인한다. 로그인 성공/오류와 새로고침 후 로그인 유지 여부부터 전달받아 LOGIN의 일부 관찰로 기록한다. 계정 관리 전체나 다른 미실행 항목을 함께 PASS로 바꾸지 않는다. 비밀번호·쿠키·질문지 토큰은 전달받지 않는다. 기존 승인과 Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시를 유지한다.

<a id="mvp04-ui-ready-20261117"></a>

## MVP-04 새 UI·최종 빌드·B 준비 완료 / 사용자 기동 인계 · 2026-11-17

**완료:** 5단계 UI 보관/재생성, 6단계 기존 dist 보관·최종 API/웹 빌드·번들 검사, 7단계의 고정 B 준비. **현재:** API 서버와 사용자 브라우저 검수는 미실행이며 사용자 전용 터미널로 인계한다. **다음:** A 관리자 정보 표시→serve→상태 확인→사용자 업무/기관 경계 검수→최종 정지·자료 보존. **추가 결정:** 없음. 기존 7항목 승인·D40 순서를 유지하고 A 감사는 재실행하지 않았다. Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시이며 MVP-04 전체 완료가 아니다.

### 보관·새 대상 직접 확인

사용자 전달 recreate 성공은 `USER_REPORTED`다. Codex는 `.local/ui23-review-history/1e72ed4e-0fa4-4991-ab15-10856990d57f/archive.json`의 phase archived·옛 project/지문/정지 컨테이너/볼륨 일치와 target 디렉터리0700을 직접 확인했다. receipt SHA-256은 `99c34fe048eee80154dabd73f57325bfae41c2bc794b750c062926dcbb648a64`다. 옛 UI 컨테이너2개 정지, 볼륨4개와 네트워크 존재도 메타데이터로 확인했다. 첫 볼륨 조회의 Compose project label 필터로는 전체가 확인되지 않아 보조 검사 assert가 종료1이었다. 정확한 기존 이름으로 다시 조회해 모두 종료0·존재를 확인했으며 자료를 변경하지 않았다. 보관된 private 파일 전체 바이트를 수동으로 다시 열어 검사한 것은 아니다.

새 UI는 **`outfoot-ui23-e0f3229a`**, API/PG/S3 **56295/56296/56297**, systemId **7708949009125310506**이다. 기존 diagnose/status가 모두 종료0이고 PG/S3 실행·runtime null·health null·Worker false·warnings/issues 없음이었다. CA/PG/S3 실제 인증서 유효기간은 **2026-11-17 10:39:16 ~ 2026-11-24 10:39:16 KST**다. generation 표식0600·공유/command/serve/runtime 표식 부재·고정 launchd unloaded를 확인했다. B 준비 명령은 내부에서 generation과 state 파일 해시 및 실제 TLS/DB 신원을 대조한다.

### 기본 산출물 보관·빌드 결과

서버 미기동과 E-1 MATCH 확인 뒤 문서의 보존 명령을 실행했다. 기존 API/웹 **10파일 전체**를 `.local/ui23-dist-before-8i20qqgx/`에 복사하고 `manifest.json`의 파일별 SHA-256을 시작 기준·원본·사본과 대조했다. 이 사본은 빌드 후에도 그대로다. Worker dist는 수정하지 않았다.

| 실제 명령 | 결과 |
| --- | --- |
| `env -u NODE_OPTIONS -u OUTFOOT_API_BUILD_DIR npm run api:build` | 종료0; 기존 postgres 패치 검사·API noEmit 타입 검사·Vite 빌드 통과. 출력 경로 override를 제거해 승인된 기본 dist에 빌드 |
| `env -u NODE_OPTIONS OUTFOOT_SYNTHETIC_ENVIRONMENT=true npm run web:build-node` | 종료0; 웹 noEmit 타입 검사·Node 웹 빌드·내장 번들 검사 통과 |
| `env -u NODE_OPTIONS node scripts/check-web-bundle.mjs apps/web/dist/node` | 종료0; 4파일 검사 통과, Node 웹 marker 일치 |

웹 JS 번들 약1.10MB(압축 약296.81kB)로 Vite의 500kB 초과 경고가 남았다. 빌드 실패가 아니며 실제 화면 성능은 아직 검수하지 않았다. 승인된 API/Node 웹 dist만 교체했고 기존 다른 웹 산출물과 Worker는 보존했다. 전체 회귀·Worker 빌드·Docker 이미지 빌드를 재실행한 것은 아니다.

### B 준비·결과 저장과 사용자 인계

새 E-1 MATCH 후 `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts prepare-second-org`를 **1회** 실행해 종료0·`prepared:true`·organization B를 확인했다. `.local/ui23-review/second-org-result.json`의 준비 결과/새 systemId·생성 시각, 결과/자격정보 파일0600·잠금 해제를 직접 확인했다. 자격정보 파일 내용은 열거나 출력하지 않았다. B의 환자·상담·사진 등 업무 자료는 만들지 않았으며 사용자가 B 관리자로 로그인하여 UI에서 만든다.

영구 로컬 업무 증거 위치는 `.local/ui23-review/mvp04-business-evidence/ac7242b3-0257-4e14-a868-b38e4b81c1c9/`(0700, 파일0600)다. 빌드 로그·전후 산출물 해시·보관 요약·B 성공 근거를 저장했고 `checklist.json`의 LOGIN/FLOW/CONFLICT/PERMISSION/LOG·ORG-01~06 **11항목은 모두 NOT_RUN**이다. 수행자 USER·기록자 CODEX·관찰 출처 USER_REPORTED로 준비했으며 브라우저 통과를 미리 기록하지 않았다. 이번 전체 임시 근거는 `/private/tmp/outfoot-mvp04-ui-build-k5326u86/`에 있다.

사용자는 Node/E-1 확인 후 아래 기존 A 관리자 표시 명령을 본인 TTY에서만 실행하고, 새 E-1 MATCH 후 같은 터미널에서 기존 `cli.ts serve`를 실행한다. 인계 명령은 문서의 E-1/A 표시 블록을 `bash -c`로 실행해 TTY를 유지하며 비밀번호를 캡처·저장하지 않는다. 아이디/비밀번호 출력은 대화에 붙이지 않고 서버 기동 결과만 전달한다. 예상 새 origin은 `http://127.0.0.1:56295`이며 실제 supervisor 출력과 상태 확인 후 접속한다. 기존 62550에 접속하지 않는다. B 정보는 다른 기관 검사 시 기존 사용자 전용 표시 명령으로 확인한다. 같은 범위 추가 승인은 요청하지 않는다.

<a id="mvp04-ui-stop-20261117"></a>

## MVP-04 UI 정지 완료·보관/재생성 인계 · 2026-11-17

사용자가 UI recover-stop의 `stopped:true`·`dataPreserved:true` 결과를 전달했다(`USER_REPORTED`, 실행 시각은 미확인). Codex는 10:36~10:37 KST 문서 E-1 MATCH·종료0·stderr0 후 정식 권한으로 기존 UI diagnose 종료0을 직접 확인했다. 대상 `outfoot-ui23-5991dbcf`, 지문 **`fe5baeddb2fb4f0754ce3eaab87b03b015002f3d6efc4cfb1c6fec75dd922924`**가 전달 결과와 같고 PG/S3 정지·runtime null·볼륨4개/네트워크/이미지 보존·warnings/issues 없음·stopAllowed/recreateAllowed true였다. 인증서는 expired다. 고정 launchd는 종료113·해당 서비스 부재로 unloaded이며 공유/UI command/serve 잠금도 없다. 이미 정지한 PG/S3를 다시 기동하거나 정지하지 않았다.

**4단계 정지 확인 완료 → 5단계 사용자 UI recreate 인계.** 사용자 macOS 터미널에서 Node v24.15.0·문서 E-1 MATCH 확인 후 `tools/ui-review/cli.ts recreate`를 실행하고, 화면의 대상/지문이 같을 때 **`RECREATE outfoot-ui23-5991dbcf fe5baeddb2fb`**를 직접 타이핑한다. 기존 디렉터리/자원은 보존하고 새 신원·키·7일 인증서의 UI를 생성하는 이미 승인된 범위다. 성공 결과의 archive/새 대상과 후속 진단을 확인한 뒤 dist 보존·빌드로 이어간다. 부분 실패 시 자동 재시도/삭제/원복하지 않는다. UI 재생성 뒤 재감사 필요 시 D40대로 STOP·사용자 결정이며 기존 A 감사는 재실행하지 않는다.

이번에는 읽기 전용 진단과 기록만 수행했고 UI recreate·DB 접속·기본 dist 빌드·B 준비·브라우저 검수는 미실행이다. 추가 사용자 결정은 없고 Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시를 유지한다. 비밀 없는 결과와 이번 회차867파일/dist11파일 시작 기준은 `/private/tmp/outfoot-mvp04-ui-recreate-gcpne24c/`에 저장했다. 아래 이전 인계/차단 기록은 당시 이력으로 보존한다.

<a id="mvp04-resume-20261116"></a>

## MVP-04 오전 재개 — 임시 경로 소실·Docker 연결 대기 · 2026-11-16

사용자 전달(`USER_REPORTED`) UI 정지 확인에서는 요구된 `ec8c7d7e1aef`의 숫자 `1` 대신 소문자 `l`을 입력해 `UI23_RECOVERY_APPROVAL_REQUIRED`로 끝났다(기록 ID `c4d9831f-10cf-4b3d-b302-50d551dc1629`). 이후 오전 명령은 Node v24.15.0까지 확인했으나 임시 E-1 스크립트 부재로 실패했다. `&&` 연결이므로 이 오전 시도의 recover-stop은 실행되지 않았다. UI 정지 성공·재생성 완료로 기록하지 않는다.

Codex는 `/private/tmp/outfoot-mvp04-execution-1y6w47cx/` 자체가 없음을 확인했다. 소실 원인은 미확인이고 옛 임시 증거를 복원했다고 주장하지 않는다. 저장소 문서의 E-1 원문을 직접 실행한 결과는 **MATCH·종료0·stderr0**(10:51 KST)이었다. `.local/admin-access-integration/`의 아래 실제 감사 원본4개는 남아 있고, 각각 종료0·failure null·정리 통과·lockRetained false·자원 MATCH·r5의 소스/HEAD/status/Node 일치를 다시 확인했다. 실제 DB 감사를 재실행한 것은 아니다.

정식 권한 절차로 현재 UI diagnose를 실행했지만 종료1·`UI23_COMMAND_FAILED`/docker/`UI23_TOOL_FAILED`였다. 최소 추가 조회에서 Docker context는 종료0·로컬 Unix 주소, 알려진 UI 프로젝트만 조회한 `docker ps`는 종료1·`SOCKET_NOT_FOUND`, `pgrep -x OrbStack`은 종료1·일치 프로세스 없음이었다. 따라서 **현재 환경 조회는 Docker 연결 부재로 차단**됐다. 컨테이너의 현재 상태·UI 대상 지문·실제 인증서 상태·고정 launchd 상태는 아직 재확인하지 못했다. UI의 기록상 만료 시각 08:47:58 KST가 지났으므로 이전 지문/확인 문구를 그대로 재사용하지 않는다. 인증서를 연장하지 않으며 연결 후 기존 diagnose로 정지/보관/재생성 조건을 판단한다.

**다음 행동:** 기존 1번 승인에 따라 사용자 직접 `open -a OrbStack` → Codex의 E-1·UI/잠금·고정 launchd 상태 재확인 → 사용자 직접 UI recover-stop 한 명령 인계. 성공 확인 뒤 UI recreate로 이어간다. 추가 결정은 없고 감사 완료 사실과 D40 순서는 유지한다. 이번에는 환경 기동/정지·재생성·DB 실행·빌드·브라우저를 수행하지 않았다.

임시 스크립트가 없어도 다음 명령으로 저장소에 있는 검토된 E-1을 그대로 실행할 수 있다. 저장소 루트에서 실행하고 종료0·MATCH일 때만 해당 단계 명령으로 이어간다. E-1 본문이나 도구를 변경하지 않으며 사용자 직접 실행 전 `which node`와 `env -u NODE_OPTIONS node --version` 확인 조건도 유지한다.

```sh
python3 -c 'from pathlib import Path; import subprocess,sys; s=Path("docs/plans/2026-11-10-request-login-audit.md").read_text(); a="<a id=\"r5-e1-20261115\"></a>"; assert s.count(a)==1; c=s.split(a,1)[1].split("```sh\n",1)[1].split("\n```",1)[0]+"\n"; sys.exit(subprocess.run(["bash"],input=c,text=True).returncode)'
```

이번 재개 기준은 `/private/tmp/outfoot-mvp04-resume-vx_huvqu/`에 저장한867파일·dist11파일의 현재 해시다. 소실된 전날 기준을 대신해 과거 보존까지 독립적으로 입증하는 자료는 아니다.

### 사용자 기동 후 연결 복구·UI 정지 인계 · 2026-11-16 18:37 KST

사용자가 기동 완료를 전달했다(`USER_REPORTED`). Codex가 문서 E-1을 직접 실행해 MATCH·종료0·stderr0을 확인한 뒤 정식 권한으로 기존 UI diagnose를 실행했다. 종료0이며 대상은 `outfoot-ui23-5991dbcf`, 현재 지문은 **`fe5baeddb2fb4f0754ce3eaab87b03b015002f3d6efc4cfb1c6fec75dd922924`**다. PG/S3 정지·runtime null·소유 볼륨4개/네트워크/이미지 보존·warnings/issues 없음·stopAllowed/recreateAllowed true를 확인했다. 실제 인증서 상태는 `expired`이며 기존 `ec8c7d7e1aef` 확인 문구를 재사용하지 않는다. 갱신하거나 만료를 무시해 기동하지 않고, 승인된 기존 대상 보관·새 UI 생성 경로로 진행한다.

고정 `launchctl list com.outfoot.ui23.local-user-test-20261110`은 종료113·해당 서비스 부재로 unloaded였고, 공유/해당 UI command/serve 잠금은 없었다. 현재 Docker 조회 차단은 해소됐으나 DB 접속·UI 정지/재생성·빌드·브라우저 검증은 이번에 수행하지 않았다. 다음은 사용자 macOS 터미널에서 Node v24.15.0·문서 E-1 MATCH를 확인한 후 `tools/ui-review/cli.ts recover-stop`만 실행하고 **`STOP outfoot-ui23-5991dbcf fe5baeddb2fb`**를 직접 타이핑하는 단계다. 표시 대상/지문이 다르면 입력을 진행하지 않고 결과를 확인한다. 정지 성공 확인 후에만 recreate로 넘어가며 기존 승인 범위를 다시 묻지 않는다. 비밀 없는 진단 결과는 위 임시 경로의 `post-start-ui-diagnose.json`, `post-start-launchd.json`, `e1-post-start.*`에 저장했다.

<a id="mvp04-audit-passed-20261116"></a>

## MVP-04 새 A 생성·실제 감사 통과 / UI 종료 인계 · 2026-11-16

**완료한 결과:** 승인된 A 보관·재생성·보호 추출과 ledger/check/races/isolation 실제 PostgreSQL 검사가 완료됐다. **현재 단계:** 사용자 직접 기존 UI 종료 확인(4단계) 인계. **다음 행동:** UI recover-stop 성공 확인 → UI recreate → dist 보존/빌드 → B 준비·사용자 업무 검수·종료. **사용자 결정:** 기존 7항목 승인 유지, 같은 범위 재승인 없음. MVP-04 전체/브라우저/배포 완료 판정이 아니며 Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시를 유지한다. 아래 11월15일의 각 중단·인계는 당시 이력이다.

### 대상 보관·신원·인증서·보호 추출

사용자 전달 recreate 결과의 `.local/admin-access-management-evidence/4e40fe12-7638-4b59-b67a-c025b267183d.json`을 Codex가 직접 확인했다. `READY/COMPLETE`, ARCHIVING→ARCHIVED→PREPARING→PREPARED→COMPLETE, 기존 A·보호 UI 자원 전후 MATCH다. 옛 A `outfoot-ui23-65312a31`은 `.local/admin-access-integration-history/22d9c271-1c67-4469-a9c5-44da30e86a73/target`에 보관됐다. 같은 UUID의 `archive.json`은 phase archived·기존 지문 `ab2ecc6861bde5918793c936b7341f2e6176da62deb66bd2cd48980d43738955`·정지 확인 때의 컨테이너/볼륨과 일치했고 보관 디렉터리0700·공유 잠금 부재를 확인했다. 보관 전후 private 파일 지문 대조는 검토된 recreate 코드가 수행한 성공 근거이며, Codex가 보관된 비밀 파일 전체를 수동으로 다시 열어 대조한 것은 아니다.

새 A는 **`outfoot-ui23-5ed3e737`**, API/PG/S3 포트 **50916/50917/50918**, systemId **7708413792643993642**다. 기존 status·diagnose로 소유/파일·PG/S3 실행·runtime null·warnings/issues 없음을 확인했다. CA/PostgreSQL/S3 인증서 모두 실제 유효기간은 **2026-11-16 00:02:21 ~ 2026-11-23 00:02:21 KST**, 확인 시점 valid였다. 이 새 기간을 옛 UI/A 인증서 연장으로 취급하지 않는다.

새 E-1 MATCH 후 승인된 `admin-access-protected-manifest.ts`를 1회 실행해 종료0·`ADMIN_ACCESS_MANIFEST_CREATED`, SHA-256 **`b570955c180109ee5a63a92e90e6afae463eda8c1e1529ac458e0fc15885416f`**를 얻었다. 보호 UI의 고정 식별4항목은 기존 도구 내부에서만 읽었고 원문을 보고에 출력하지 않았다. 보호 UI diagnose의 지문은 기존 `ec8c7d7e1aefdc426648c6a1fa3925b11b4b209966e190960862e5ebcaa22471` 그대로다.

### Codex 직접 실제 DB 감사 결과

각 명령 직전 문서 E-1 MATCH·종료0을 확인했고 Node는 `env -u NODE_OPTIONS`·v24.15.0이다. 알려진 Docker/로컬 DB 샌드박스 제한은 정식 권한 절차로 처리했으며 다른 도구/소켓으로 우회하지 않았다. 아래 증거는 모두 `.local/admin-access-integration/`에 있으며 각 원본0600·종료0·failure null·정리 전 항목 통과·중단 신호 없음·공유/command 잠금 부재를 직접 확인했다.

| 검사 | 통과 항목 | 결과 | 원본 증거 파일 |
| --- | --- | --- | --- |
| ledger | 21 | READY, DB 신원 일치, 업무/역할 마이그레이션 누락0, 함수/감사 객체/권한·실제/기본 READ COMMITTED 일치 | `ledger-evidence-19c7e962-2ea6-4dd8-9104-c1fb6ebc29b4.json` |
| check | 39 | 로그인 성공/실패·세션 발급/거절·최종 조회 오류·역할 변경·감사 원장 권한/불변성 확인 | `check-evidence-cf356c38-fed2-4a17-9b0e-74401bebc4ce.json` |
| races | 9 | 발급/거절 트랜잭션 경합·늦은 발급 거절·세션 정리 확인 | `races-evidence-68af682f-450b-45b7-afea-d4db04948f60.json` |
| isolation | 4 | 두 REPEATABLE READ 스냅샷 사례 모두 25000/ISOLATION_GUARD로 삽입 차단·롤백 | `isolation-evidence-0f773735-d049-49f9-8b4a-ec23c0d8974f.json` |

위 수는 각 도구의 공통 준비 검사도 포함한 개별 판정 수이며 이전 자동 회귀 수와 합산하지 않는다. 실제 PostgreSQL은 **17.11 (Debian 17.11-1.pgdg12+2)**였다. 각 증거의 HEAD/status/88개 소스 해시/Node가 r5와 일치하고 동일 보호 manifest 해시를 사용했다. 새 A·보호 UI·고정 launchd의 각 검사 전후 자원 비교는 MATCH였다. 계정 역할/상태 복원·검사 세션 제거·기존 세션 보존·트랜잭션 롤백·연결 종료를 확인했으며 합성 감사 기록과 증거는 보존한다. 새 A PG/S3도 현재 실행 상태로 보존하고 임의 정지/삭제하지 않았다.

과거 A의 RESOURCE_BEFORE STOP은 당시 이력으로 유지한다. 현재 승인된 새 대상에서는 RESOURCE_BEFORE·사전점검·실제 DB 검사가 완료됐다는 결과이며, 과거 실패 원인을 하나로 소급 확정하거나 원래 기록을 통과로 바꾸지 않는다.

### 4단계 UI 종료 인계 및 제한

감사 완료 후 새 E-1을 대조하고 기존 UI diagnose를 다시 실행해 종료0, 프로젝트 `outfoot-ui23-5991dbcf`, 지문 **`ec8c7d7e1aefdc426648c6a1fa3925b11b4b209966e190960862e5ebcaa22471`**, PG/S3 정지·runtime null·warnings/issues 없음·stopAllowed/recreateAllowed true를 확인했다. 고정 `launchctl list com.outfoot.ui23.local-user-test-20261110`은 종료113·해당 서비스 부재로 **unloaded**를 직접 확인했다. PID/상태 외 launchd 설정/환경 원문은 출력·저장하지 않았다. 이미 미등록이므로 remove를 반복하지 않는다.

다음은 사용자 macOS 터미널에서 Node/E-1을 확인하고 **`tools/ui-review/cli.ts recover-stop` 한 명령만** 실행하는 것이다. 대상/지문 일치 시 STOP 문구를 직접 타이핑한다. 성공 확인 뒤에만 UI recreate를 안내한다. UI 재생성 후 재감사 필요 시 D40대로 STOP·사용자 결정이며 옛 manifest를 새 UI에 재사용하지 않는다. 현재 UI 정지 명령/재생성·기본 dist 빌드·B 준비·업무 브라우저·원격/실자료 작업은 미실행이다.

직접 요약·검사 대조·단계별 E-1은 `/private/tmp/outfoot-mvp04-execution-1y6w47cx/`의 `recreate-success-summary.json`, `new-a-preparation-verification.json`, `audit-execution-results.json`, `ledger-success-verified.json`, `check-success-verified.json`, `races-success-verified.json`, `isolation-success-verified.json`, `ui-pre-stop-diagnose.json`, `ui-launchd-pre-stop.json`에 저장했다. 제품/도구/테스트/SQL/r1~r5·기본 dist를 수정하지 않았다. 문서 기록은 허용된 기존3개만 갱신한다.

<a id="mvp04-execution-approved-20261115"></a>

## MVP-04 실제 실행 7항목 승인 · 2026-11-15 사용자 직접 결정

사용자가 이 대화에서 아래 항목을 하나씩 설명받고 각각 **승인**했다. 이는 r5 Claude 검수 통과와 별개의 실제 실행 승인이다. 기존 D40 순서와 [7단계 실행 표](#d40-second-org-execution-20261114)·[r5 실행 조건](#r5-execution-gates-20261115)을 적용하며, 승인된 같은 범위를 다시 묻지 않는다.

1. 필요 시 사용자 직접 OrbStack 기동(기존 Supabase 11개 자동 재개 가능성 포함), Codex의 연결·A/UI 잠금 선진단.
2. 사용자 직접 기존 A 정지·전체 보관·새 A/키/7일 인증서/DB 생성. 기존 62550 UI는 보호하고 Codex가 보호 식별정보를 추출·대조한다. 기존 자료·볼륨 보존, 부분 실패 시 자동 원복/재시도 없음.
3. Codex가 새 A에서 ledger → READY인 경우 check/races/isolation 실행, 검사용 합성 계정·세션 등 생성/변경/정리와 결과 저장. 감사·정리 완료 전 4~7단계 금지.
4. 감사 통과 후 사용자 직접 고정 launchd 등록 해제와 기존 62550 UI/API·소유 DB/S3 정지. 기존 자료·볼륨 보존, 새 화면 준비 전 사용 중단 영향 승인.
5. 사용자 직접 기존 UI 전체 보관·새 UI/DB/저장소/키/7일 인증서 생성. A/B/C·M06·기존 자료 보존. UI 재생성 이후 재감사가 필요하면 STOP하고 방법은 사용자 결정.
6. 서버 종료 및 기존 dist 전체 사본·파일별 지문 보존 확인 후 Codex가 r5 코드로 API/웹 빌드·번들 검사·기본 dist 교체. 보존/빌드/검사 실패 시 기동 금지.
7. Codex가 새 UI에서 고정 B 기관·관리자 1명 준비를 1회 실행. 사용자 전용 터미널에서 로그인 정보 확인·서버 기동, 사용자 브라우저에서 합성 업무/다른 기관 권한 검수, Codex의 USER_REPORTED 결과 기록, 사용자 직접 최종 정지·자료/증거 보존. 실패 시 반복 생성하지 않고 STOP.

**완료 조건:** 대상 준비 → 실제 감사/업무 검사 → 결과 저장·종료/보존까지 연결한다. 각 단계 직전 E-1 MATCH, 사용자 직접 명령 전 Node 전체 버전 일치, TTY 확인과 잠금/소유/정지/보존 조건을 유지한다. 기존 도구 내부의 승인된 대상 확인과 수동 비밀 파일 열람을 구분하며 비밀값 원문을 출력하지 않는다. 원격/Railway·실자료·코드 수정·r5 해시 변경·커밋/푸시는 이번 실행에 포함하지 않는다.

이번 실행 증거는 `/private/tmp/outfoot-mvp04-execution-1y6w47cx/`와 기존 도구의 지정 private 증거 경로에 저장한다. 시작 E-1은 Codex 직접 `MATCH`·종료0·stderr0바이트다. **현재는 1단계 선진단 착수이며 실제 DB 감사/업무 검수 완료가 아니다.** Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시·과거 A STOP·r1~r4를 유지한다. 아래 승인 대기·미실행 문구는 당시 기록이며 실제 진행은 이 절의 후속 결과를 따른다.

### 1단계 직접 관찰 — OrbStack 사용자 기동 인계

승인 기록 후에도 문서 E-1은 `MATCH`·종료0·stderr0바이트였다. `docker context inspect --format '{{.Endpoints.docker.Host}}'`는 종료0이며 현재 주소가 OrbStack의 로컬 Unix socket임을 확인했다. 이 명령은 context 설정 조회이므로 Docker 엔진 연결 성공을 뜻하지 않는다. `pgrep -x OrbStack`은 제한된 셸에서 종료3(PROCESS_LIST_UNAVAILABLE)으로 실패했고, 다른 도구로 우회하지 않고 같은 명령을 정식 권한 요청 후 재실행했다. 재실행은 종료1·출력0으로 일치하는 OrbStack 앱 프로세스가 없었다. 이 결과만으로 엔진·PG/S3 종료나 원래 A 중단 원인을 확정하지 않는다.

**현재 대기:** 사용자 직접 `open -a OrbStack` 실행. 과거 Supabase 11개 자동 재개 가능성은 1번 승인에 포함됐다. 기동 후 새 E-1을 대조하고 승인된 A/UI diagnose로 연결·소유·잠금/runtime·인증서 상태를 확인한다. 현재 A/UI diagnose, 2~7단계, 실제 DB/브라우저 검사, 환경 시작/정지/재생성, 빌드는 미실행이다. 추가 실행 승인 질문이 아니라 이미 승인된 사용자 담당 작업의 인계다. 비밀 없는 명령·종료 코드·관찰 결과는 이번 증거 경로의 `stage1-connection.json`에 기록했다.

### 1단계 후속 결과 — 사용자 기동 후 대상 진단 통과·2단계 인계

사용자가 OrbStack 기동 완료·터미널 Node `v24.15.0`을 전달했다(`USER_REPORTED`). Codex는 문서 E-1을 다시 실행해 MATCH·종료0·stderr0을 직접 확인했다. A/UI의 고정 diagnose 명령은 제한된 셸에서 모두 종료1·`UI23_COMMAND_FAILED`/docker/`PERMISSION_DENIED`였다. 동일 명령을 정식 권한 요청 후 재실행했고 **둘 다 종료0**으로 완료했다. 다른 소켓/도구로 우회하지 않았다.

| 직접 진단 항목 | 기존 A | 보호 UI |
| --- | --- | --- |
| project | `outfoot-ui23-65312a31` | `outfoot-ui23-5991dbcf` |
| PG·S3 | 각각 정지(`running:false`) | 각각 정지(`running:false`) |
| 보존 자원 | 소유 볼륨4개·네트워크·이미지2종 확인 | 소유 볼륨4개·네트워크·이미지2종 확인 |
| runtime / 인증서 | `null` / 진단 시점 `valid` | `null` / 진단 시점 `valid` |
| warnings / issues | `[]` / `[]` | `[]` / `[]` |
| stopAllowed / recreateAllowed | `true` / `true` | `true` / `true` |
| DB 내부 신원 검사 | `databaseIdentityChecked:false` | `databaseIdentityChecked:false` |

기존 A의 진단 지문은 `ab2ecc6861bde5918793c936b7341f2e6176da62deb66bd2cd48980d43738955`, 보호 UI는 `ec8c7d7e1aefdc426648c6a1fa3925b11b4b209966e190960862e5ebcaa22471`이다. 도구가 검사하는 소유·파일·인증서·잠금/runtime 조건을 통과했고 Docker 조회 연결이 실제로 가능했다. 이를 과거 RESOURCE_BEFORE 원인의 단독 확정, DB 내부 검증 성공, launchd 해제 확인 또는 실제 감사 완료로 확대하지 않는다. 고정 label의 전후 보존 비교는 기존 A 관리/감사 도구가 해당 단계에서 수행한다.

**다음 사용자 담당 작업:** 새 E-1과 Node 전체 버전을 각 명령 직전 확인하고, `admin-access-cli.ts recover-stop` → 종료0인 경우에만 새 E-1 후 `admin-access-cli.ts recreate`를 macOS 터미널에서 실행한다. 확인 대상은 기존 A `outfoot-ui23-65312a31`이며 표시되는 지문이 위 최신 값과 다르면 STOP한다. 화면의 확인 문구는 사용자가 직접 입력한다. 두 명령의 정상 종료·archive 결과를 확인한 뒤 Codex가 전후 진단·보관 증거·보호 식별정보 추출로 이어간다. 기존 UI에 recover-stop/recreate를 실행하지 않는다. 이미 승인된 범위의 실행 인계이며 재승인을 요청하지 않는다.

직접 결과는 `stage1-target-diagnostics.json`, 사용자 전달은 `user-start-report.json`, 직전 E-1은 `e1-after-user-start.*`에 구분해 저장했다(모두 위 임시 증거 경로). 현재 A/UI 정지·재생성·추출·DB 감사·브라우저·빌드는 Codex가 실행하지 않았으며 2~7단계는 미완료다. 제품/도구/SQL/지문/기본 dist를 변경하지 않았다.

### 2단계 확인 입력 실패·재생성 취소 — 변경 전 중단 및 잠금 해제 확인

사용자는 `recover-stop`의 `UI23_RECOVERY_APPROVAL_REQUIRED` 실패 뒤 별도로 `recreate`를 실행해 확인 입력 대기까지 진행한 출력을 전달했다. 정지 성공 전 재생성으로 넘어가지 않는 순서에 따라 확인을 취소하도록 안내했다. 최초 Ctrl+C 안내는 정상 종료·잠금 해제를 위해 **빈 확인 입력에서 Enter로 취소**하도록 바로 정정했다. 이후 사용자가 재생성도 같은 오류 코드로 종료하고 터미널로 돌아온 결과를 전달했다. 실패를 성공으로 취급하거나 재생성 확인 문구를 제공하지 않았다.

Codex가 이번 두 실패 기록과 시간으로 특정된 관리 증거 두 파일만 읽어 안전한 필드를 직접 대조했다. `.local/ui-review-errors/8aea0a4f-cda2-4136-8c92-e92648db935b.json`은 recover-stop(2026-11-15 23:44:21 KST), `827da485-1a71-4c5d-b7d3-97e4b839caef.json`은 recreate(23:46:03 KST)이며 모두 확인 거절 코드다. 각각의 관리 증거 `c5f0659f-6580-44eb-9264-7690498870e1.json`, `fa49c604-3c0f-47ae-b853-532f17f626ce.json`은 `.local/admin-access-management-evidence/`에 있고, 둘 다 `decision:STOP`, `failedStage:BEFORE`, `stages:[BEFORE,STOP]`, `lockRetained:false`, `archive:null`, 자원 전후 `MATCH`·차이0이다. 정지/보관/새 대상 생성 단계에는 도달하지 않았다.

취소 후 정식 권한의 기존 A/UI diagnose도 각각 종료0이었다. A 지문 `ab2ecc6861bde5918793c936b7341f2e6176da62deb66bd2cd48980d43738955`와 보호 UI 지문 `ec8c7d7e1aefdc426648c6a1fa3925b11b4b209966e190960862e5ebcaa22471`이 이전과 같고, PG/S3 정지·runtime null·warnings/issues 없음·stopAllowed/recreateAllowed true를 확인했다. 잠금 강제 해제나 대상 변경 없이 원래 상태를 확인했다. E-1도 MATCH·종료0이다.

**원인 구분:** `approval.ts`는 TTY 확인 후 문구의 완전 일치를 요구하고 `300000ms`(5분) 제한/입력 예외도 false로 반환한다. 첫 실패에서 문구 불일치·시간 초과·입력 취소 중 어느 것이었는지는 기록되지 않아 미확인이다. 확인 질문이 실제 표시된 점으로 비TTY 거절과는 구분한다. 제품/도구 결함이나 DB 실패로 단정하지 않는다.

**다음 행동:** 자동 재시도하지 않고 사용자 직접 `recover-stop` 한 명령만 새 E-1/Node 확인 뒤 실행하도록 인계한다. 확인 창이 나타나면 빈 Enter를 먼저 누르지 말고 5분 안에 표시된 문구 한 줄을 입력한다. 성공 결과를 확인한 다음에만 recreate를 별도로 안내한다. 동일 범위 추가 승인이나 코드/r5 변경은 필요하지 않다. 이번 직접 근거는 임시 증거 경로의 `approval-failure-record.json`, `cancel-failure-records.json`, `cancel-management-evidence-summary.json`, `diagnostics-after-cancel.json`에 저장했다. 실제 DB 감사·업무 검수는 계속 미실행이다.

### 2단계 재시도 확인 실패 — 붙여넣기 시 즉시 제출 관찰

사용자가 정지 명령을 다시 실행했으나 확인 단계에서 실패했다. Codex는 `.local/ui-review-errors/2d1a86e4-5611-4f8b-83ea-c2eeb4bde392.json`(2026-11-15 23:51:29 KST)과 시간으로 특정한 `.local/admin-access-management-evidence/03546156-c13a-4f7f-9f0e-133eeb55c75c.json`만 직접 대조했다. 결과는 `UI23_RECOVERY_APPROVAL_REQUIRED`, `failedStage:BEFORE`, `stages:[BEFORE,STOP]`, `lockRetained:false`, `archive:null`, 자원 전후 MATCH·차이0이며 `.local/ui23-command.lock` 부재도 메타데이터로 확인했다. E-1은 MATCH·종료0·stderr0이다. 정지/보관/재생성·DB 감사 단계로 넘어가지 않았다.

**사용자 추가 관찰(`USER_REPORTED`):** 확인 문구를 복사·붙여넣자 바로 오류가 발생했으며 Enter는 누르지 않았다. 5분 만료보다 붙여넣기에 포함된 줄바꿈/제어문자로 입력이 제출되거나 문구가 불일치했을 가능성을 우선한다. 실제 클립보드·입력 바이트·질문 시작 시각은 수집하지 않아 원인은 아직 추론이며, 클립보드를 읽거나 임의로 수정하지 않았다.

**다음 최소 확인:** 같은 승인 범위에서 사용자 터미널의 정지 명령만 다시 인계하되, 확인 문구는 붙여넣기 없이 직접 타이핑하고 마지막에 Enter 한 번을 누른다. 명령 자체는 복사할 수 있다. 실제 확인 문구/대상 지문이 달라지거나 수동 입력에서도 실패하면 다시 실행하지 않고 결과를 보고한다. 확인을 자동 주입하거나 입력 검사를 완화하지 않으며 도구/테스트/지문 코드는 바꾸지 않는다. 재생성은 정지 성공 확인 전까지 진행하지 않는다. 직접 증거는 `second-stop-approval-failure.json`에 남겼다.

### 2단계 정지 확인 성공 — A 재생성 인계

사용자가 확인 문구를 입력한 뒤 `stopped:true`와 관리 증거 경로를 전달했다. Codex가 해당 `.local/admin-access-management-evidence/69e598a3-7799-42d4-9323-848af3d9b71a.json`을 직접 읽어 recover-stop의 2026-11-15 23:56:19 KST `READY/COMPLETE`, 단계 BEFORE→STOPPING→STOPPED→COMPLETE, 자원 전후 MATCH·차이0, `archive:null`, `stopped:true`, `dataPreserved:true`를 확인했다. 실제 공유 잠금도 없었다. 이미 정지 상태였던 PG/S3의 정상 정지 확인 절차를 완료한 것이며 새 대상 생성은 아직 하지 않았다.

추가 A diagnose 종료0으로 현재 대상 `outfoot-ui23-65312a31`·지문 `ab2ecc6861bde5918793c936b7341f2e6176da62deb66bd2cd48980d43738955`, PG/S3 정지·runtime null·warnings/issues 없음·recreateAllowed true를 직접 확인했다. E-1도 MATCH·종료0·stderr0이다. 원래 실패는 확인 입력 전달 단계로 좁혀졌지만 실제 붙여넣기 바이트 원인은 확정하지 않는다. 코드/확인 정책을 바꾸지 않았다.

**다음:** 사용자 터미널에서 Node/E-1을 다시 확인하고 A 전용 `recreate` 한 명령만 실행한다. 대상·지문이 같을 때 화면의 RECREATE 문구를 직접 타이핑하며 실패/변경 시 반복하지 않는다. 성공 후 새 A의 실제 신원·인증서·archive 보존 결과 확인 및 보호 식별정보 추출로 이어간다. 증거는 이번 임시 경로의 `recover-stop-success-summary.json`, `a-diagnose-after-stop-success.json`에 기록했다. 기존 UI 교체·DB 감사·업무 검수는 미실행이다.

<a id="r5-review-passed-20261115"></a>

## r5 Claude 검수 통과 반영 · 2026-11-15

**사용자 전달 Claude 판정: r5 후보 통과, P1/P2 없음.** 1층88파일·2층785파일·status135항목·867파일 전체 집계, 문서3개 추가/신규r5 외 863파일 및 dist11개 보존, 정적 의존140/55/85, 문서 E-1의 reviewState 단독 MISMATCH·종료1·stderr0을 Claude가 독립 확인했다는 전달 결과다. 이 검수·정적 의존 재분석을 이번 Codex의 직접 수행으로 표현하지 않는다.

Codex는 갱신 전 867파일 집계 `1600b8359d55274832d1fa125766b0cc1c568188556918c4551840d428fd166a`, status135항목 해시 `b95902e5391b172f6bfdae1709f7c42f487fabca41a79ce42acbbd96ad1c8453`, HEAD 및 dist11개가 검토 기준과 같음을 직접 대조했다. r5의 **reviewState/reviewedAt/reviewEvidence 세 필드만** 갱신한다. reviewedAt은 사용자 전달 통과를 반영한 시각이며 Claude의 실제 검수 완료 시각은 전달되지 않았다. 다른 필드·고정 해시는 보존한다. 비차단 P3는 아래 [실행 조건](#r5-execution-gates-20261115)에 기록 허용 문서3개를 명시해 반영한다.

갱신 후 문서의 [새 E-1](#r5-e1-20261115)을 그대로 직접 실행한 결과 **`{"result":"MATCH","differences":[]}`·종료0·stderr0바이트**였다. 최종 기록 뒤에도 같은 대조를 수행한다. 이번 변경은 r5의 검토 필드3개와 이 감사 계획뿐이며, 다른 고정 지문·제품/도구/SQL/테스트·r1~r4·기본 dist는 보존한다. 이번 증거 경로는 `/private/tmp/outfoot-r5-approval-mkejnxq1/`이며 `baseline.json`, 변경 전 두 파일 사본, 문서의 E-1 명령·출력·종료 코드, 최종 `verification.json`에 직접 대조 근거를 남긴다. 테스트/빌드·실제 환경/DB/브라우저/원격 접근·커밋/푸시는 하지 않았다.

이 통과는 **실제 환경 실행 승인이 아니다.** 다음은 기존 실행 승인 묶음의 사용자 판단이며 환경 진단·기동/정지·재생성·DB/브라우저 검증을 자동 시작하지 않는다. MVP-02·MVP-03 IN_PROGRESS, MVP-04 실제 검증 미실행, Task23 IN_PROGRESS, M07 원격 미착수·M08 운영 미개시, A STOP·r1~r4를 유지한다. 아래 후보 작성·검토 대기 기록은 당시 이력이다.

<a id="r5-candidate-20261115"></a>

## r5 검토 후보·2층 코드 봉인 · 2026-11-15

두 번째 기관 준비·실행 승인안 보완의 **Claude 재검토 통과는 사용자 전달 결과**다. 이번 Codex가 해당 재검토를 직접 수행한 것으로 기록하지 않는다. 비차단 P3 두 건(B 로그인 표시 명령의 잠금 확인 부재·표시 명령의 실제 미검증)은 요청대로 고치지 않는다. 표시 명령은 기존 7단계의 명령 종료0·잠금 해제·B 결과 확인 뒤 사용자 전용 터미널에서만 실행하며, 이 절로 실제 표시 동작을 검증했다고 주장하지 않는다.

[r5 JSON](2026-11-15-admin-access-review-fingerprint-r5.json)은 **CLAUDE_REVIEW_PENDING 후보**다. reviewedAt/reviewEvidence는 빈 문자열이고 previousFingerprint는 r4다. 검토 통과 표시나 실제 실행 승인이 아니다. 시작 시 HEAD `20467a716032009b1f226e59522e080607adb80c`, status134·SHA `c75b8c0dd96d454f29244fe7d46393a3a753e1f8d9e91ab18e5ec184b41a7444`, 866파일 집계 `0fa27bbd888549e71344249d2e4c079a25d4d53a861a81eeb2956a6e561caca9`, Node `v24.15.0` 및 Claude pre-r5의 파일별 해시가 모두 일치했다. 코드 수정 없이 검토된 상태를 봉인했다.

- **1층:** 현재 `evidenceSourcePaths`의 88파일과 r4의 `sourceHashesJson` 알고리즘을 그대로 사용한다. sourceHashesSha256은 `8fd833f129eb7f50bc134b3bf2e2c9726e7fa5c9c63ae89a6f2fca62369e69f0`이다. sourcePaths는 r4처럼 경로 수이고 hashes의 키가 경로 목록이다.
- **2층:** Git 추적 + 무시되지 않은 미추적 파일에서 `docs/`만 제외한 785파일이다. 정렬된 `경로 + NUL + 내용 SHA-256 16진 + LF` 바이트를 SHA-256으로 집계했다. codeTree aggregate는 `a2fac1918c6b00a98a185d6e0583f657d043080e4e3ada099dfa67e9ab533822`이다. root README/AGENTS/설정·lockfile·웹 소스도 포함한다.
- r5를 먼저 빈 파일로 배타 생성한 뒤 문서 갱신과 함께 최종 status를 계산하고 r5 내용을 채웠다. 이 순서가 신규 파일 한 줄을 status 해시에 포함한다. 같은 상태 항목의 내용 수정은 status 원문을 바꾸지 않지만, 상태 코드 변경·파일 추가/삭제·index 변화는 바꾼다. r5 작성 후 다시 대조한다.

<a id="r5-e1-20261115"></a>

### 새 E-1 — 각 실행 단계 직전, 저장소 루트에서

아래 명령은 저장소 파일과 Git만 읽는다. 경로/링크 검사를 통과한 Git 표시 파일만 읽고 `.local`·DB·Docker·실행 진입점에 접근하지 않는다. 2층이 다르면 저장소 helper도 import하지 않고 MISMATCH로 종료한다. 2층이 같을 때만 기존 순수 `evidenceSourcePaths`/`sourceHashesJson`으로 1층을 재계산한다. 아래의 예전 r4 E-1은 이력이며 실제 후속 실행에는 이 r5 명령을 쓴다.

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings --input-type=module <<'NODE'
import {readFile,readdir,lstat,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve,isAbsolute} from 'node:path';
const sha=value=>createHash('sha256').update(value).digest('hex');
const git=args=>execFileSync('git',['--no-optional-locks',...args],{stdio:['ignore','pipe','pipe']});
const differences=[];
try {
  const visible=new Set(git(['ls-files','--cached','--others','--exclude-standard','-z']).toString('utf8').split('\0').filter(Boolean));
  const root=process.cwd();
  const readRepo=async path=>{
    if(!visible.has(path)||isAbsolute(path)||path.split('/').includes('..')||path.startsWith('.local/'))throw Error('REPOSITORY_PATH');
    if(!(await lstat(path)).isFile()||await realpath(path)!==resolve(root,path))throw Error('REPOSITORY_FILE');
    return readFile(path);
  };
  const fp=JSON.parse((await readRepo('docs/plans/2026-11-15-admin-access-review-fingerprint-r5.json')).toString('utf8'));
  if(fp.schema!=='OUTFOOT_ADMIN_ACCESS_REVIEW_FINGERPRINT_V3')differences.push('schema');
  if(fp.reviewState!=='CLAUDE_REVIEW_PASSED'||!fp.reviewedAt||!fp.reviewEvidence)differences.push('reviewState');
  const statusCommand=['git','--no-optional-locks','status','--porcelain=v1'];
  if(JSON.stringify(fp.statusCommand)!==JSON.stringify(statusCommand))differences.push('statusCommand');
  if(git(['rev-parse','HEAD']).toString('utf8').trim()!==fp.head)differences.push('HEAD');
  if(sha(git(['status','--porcelain=v1']))!==fp.statusSha256)differences.push('statusSha256');
  if(process.version!==fp.nodeVersion)differences.push('nodeVersion');
  const codePaths=[...visible].filter(path=>!path.startsWith('docs/')).sort();
  const codeHashes={},tree=createHash('sha256');
  for(const path of codePaths){
    codeHashes[path]=sha(await readRepo(path));
    tree.update(path+'\0'+codeHashes[path]+'\n','utf8');
  }
  const treeSha=tree.digest('hex');
  if(fp.codeTree?.rule!=='git-visible files excluding docs/**')differences.push('codeTree.rule');
  if(fp.codeTree?.count!==codePaths.length)differences.push('codeTree.count');
  if(fp.codeTree?.aggregateSha256!==treeSha)differences.push('codeTree.aggregateSha256');
  // Never import repository helpers after a code-tree mismatch.
  if(fp.codeTree?.rule==='git-visible files excluding docs/**'&&fp.codeTree?.count===codePaths.length&&fp.codeTree?.aggregateSha256===treeSha){
    const {evidenceSourcePaths,sourceHashesJson}=await import('./tools/ui-review/admin-access-support.ts');
    const migrations=(await readdir('db/postgres/migrations')).filter(path=>path.endsWith('.sql'));
    const roles=(await readdir('db/postgres/role-migrations')).filter(path=>path.endsWith('.sql'));
    const paths=evidenceSourcePaths(migrations,roles),hashes={};
    if(paths.length!==fp.sourcePaths)differences.push('sourcePaths');
    for(const path of paths){
      hashes[path]=codeHashes[path]??sha(await readRepo(path));
      if(hashes[path]!==fp.hashes[path])differences.push(path);
    }
    for(const path of Object.keys(fp.hashes))if(!paths.includes(path))differences.push(path);
    if(sha(sourceHashesJson(hashes))!==fp.sourceHashesSha256)differences.push('sourceHashesSha256');
  }
} catch { differences.push('FINGERPRINT_READ'); }
console.log(JSON.stringify({result:differences.length?'MISMATCH':'MATCH',differences:[...new Set(differences)]}));
process.exitCode=differences.length?1:0;
NODE
```

후보의 정상 차단 출력은 `{"result":"MISMATCH","differences":["reviewState"]}`·종료1이다. 다른 차이가 있으면 승인/지문을 자동 변경하지 않고 STOP한다. MATCH·종료0이어도 별도 실행 승인을 대신하지 않는다. 지문은 설치된 node_modules 전체 바이트, Node 실행 파일 자체, ignored dist/private 설정·실제 DB 상태를 보증하지 않는다.

<a id="r5-execution-gates-20261115"></a>

### 기존 7단계 승인 표에 추가하는 실행 조건

아래는 [D40 최신 실행 표](#d40-second-org-execution-20261114)에 추가되는 필수 조건이다. 기존 담당·정확한 명령·보존/STOP·TTY·브라우저 조건은 유지한다. 새 E-1이 MATCH가 되기 전에는 1단계 진단도 시작하지 않는다.

| 단계 | 새 E-1 대조 시점 | 사용자 macOS 터미널 확인 |
| --- | --- | --- |
| 1. 연결·잠금 선진단 | OrbStack/Docker/launchd 및 A/UI diagnose 등 실제 환경 진단 **전** MATCH | 실제 시작은 이후 실행 승인 범위 안에서만 |
| 2. A 교체·추출 | 단계 직전, 사용자 recover-stop/recreate와 보호 식별값 추출을 각각 시작하기 전 MATCH | 각 직접 실행 전 `which node`, `node --version`; 버전이 r5와 같을 때만 기존 TTY 확인 명령 실행 |
| 3. A 감사 | 단계 직전 및 ledger/check/races/isolation을 각각 시작하기 전 MATCH | Codex가 실행할 Node도 E-1의 완전 일치 조건 적용 |
| 4. 기존 UI 종료 | 단계 직전 MATCH. 중간 대기/세션 전환 뒤 명령을 재개할 때 다시 확인 | UI recover-stop 전에 `which node`, `node --version` |
| 5. UI recreate | 단계 직전 MATCH | recreate 전에 `which node`, `node --version` |
| 6. dist 보존·최종 빌드 | 단계 직전 MATCH, 빌드 결과/보존 manifest는 별도 확인 | 기존 종료·보존 조건 유지. 기본 dist는 Git 무시 대상이므로 E-1 대신 증거 manifest로 관리 |
| 7. B 준비·업무·종료 | 단계 직전과 **prepare-second-org 직전** MATCH. 사용자 기동/로그인 표시·최종 정지로 인계하기 전 재확인 | serve, A/B 로그인 정보 표시, 최종 recover-stop 각각 직전 `which node`, `node --version` |

`node --version`의 **전체 값**이 r5의 `v24.15.0`과 일치해야 한다. `which node`는 사용한 경로를 확인·기록하기 위한 것이며 경로 문자열을 버전과 비교하지 않는다. 다른 버전이면 사용자 터미널에서 자동 대체 실행하거나 major만 같다고 진행하지 않고 STOP한다. 모든 실제 Node 명령은 기존처럼 `env -u NODE_OPTIONS`로 실행한다.

실행 기간에는 **Git에 표시되는 `docs/` 밖 저장소 파일을 만들거나 고치지 않는다.** 증거는 기존 지정 `.local` 또는 OS 임시 경로에만 저장하고, Git이 무시하는 기본 dist는 승인된 6단계에서만 보존 후 빌드한다. **실행 중 문서 기록은 r5 status에 이미 `??`인 이 감사 계획(`docs/plans/2026-11-10-request-login-audit.md`), 이미 ` M`인 `docs/15_TASKS.md`와 `docs/plans/2026-11-05-remaining-work-plan.md` 세 문서에만 추가한다.** 미수정 추적 문서에 덧붙이면 새 ` M` 항목이 생겨 status 해시가 달라지므로 다른 문서에 기록하지 않는다. 새 문서도 status 해시를 바꾸므로 실행 중 만들지 않는다. 허용 문서라도 내용 추가로 파일 상태가 바뀌는 경우 역시 E-1에서 중단한다. tracked/untracked 추가·삭제, staging/commit, 패키지 설치로 봉인을 맞추려 하지 않는다.

코드 변경이 필요하면 그 단계에서 STOP하고 코드 수정 범위를 먼저 처리·검토한 뒤 r6 작성과 Claude 재검토를 거친다. 기존 r5 고정 해시를 현재 코드에 맞춰 덮어쓰지 않는다. **UI recreate 후 재감사 필요는 D40 3번에 따라 사용자 결정 사항**이다.

<a id="r5-static-coverage-20261115"></a>

### 정적 의존 범위 점검 — 1층 밖 85파일, 모두 2층 포함

지정 진입점 10개(A 관리·추출·ledger/check/races/isolation, UI CLI와 launcher, API index, Worker index)에서 TypeScript AST의 정적 import/export/import-equals를 추적했다. type-only와 재수출도 포함하고 workspace package는 실제 저장소 경로로 해석했다. UI CLI의 diagnose/recover-stop/recreate/prepare-second-org/serve/status는 같은 진입점으로 분석한다. 도달 파일140개 중 1층 포함55개·1층 밖85개이며, 내부 미해결 import0·동적 import0이다. 외부 패키지와 Node 내장 모듈의 내부는 추적하지 않았다.

1층 밖 파일 목록은 아래와 같다. 모두 codeTree785파일에 포함됨을 기계적으로 대조했다. 이 결과 때문에 evidenceSourcePaths를 수정하지 않는다. 런처가 실행하는 경로 문자열·웹 정적 파일은 정적 import 그래프 자체로 완전히 설명하지 못하지만, 웹 소스/빌드 설정을 포함한 Git 표시 파일 전체를 2층이 별도로 봉인한다.

```text
apps/api/src/server.ts
apps/api/src/static.ts
apps/worker/src/runner.ts
db/postgres/tools/migrate.ts
db/postgres/tools/target.ts
packages/api-core/src/app.ts
packages/api-core/src/config.ts
packages/api-core/src/errors.ts
packages/api-core/src/mediaPorts.ts
packages/api-core/src/modules/admin/accounts.ts
packages/api-core/src/modules/admin/routes.ts
packages/api-core/src/modules/admin/temporaryPassword.ts
packages/api-core/src/modules/admin/transactionalAccounts.ts
packages/api-core/src/modules/adminRecords/records.ts
packages/api-core/src/modules/adminRecords/routes.ts
packages/api-core/src/modules/ai/fixtures.ts
packages/api-core/src/modules/ai/input.ts
packages/api-core/src/modules/ai/jobPorts.ts
packages/api-core/src/modules/ai/jobs.ts
packages/api-core/src/modules/ai/providers.ts
packages/api-core/src/modules/ai/routes.ts
packages/api-core/src/modules/ai/worker.ts
packages/api-core/src/modules/consultations/access.ts
packages/api-core/src/modules/consultations/consultations.ts
packages/api-core/src/modules/consultations/questionnaireToken.ts
packages/api-core/src/modules/consultations/routes.ts
packages/api-core/src/modules/finalReports/ports.ts
packages/api-core/src/modules/finalReports/reports.ts
packages/api-core/src/modules/finalReports/routes.ts
packages/api-core/src/modules/footprints/fixtures.ts
packages/api-core/src/modules/footprints/index.ts
packages/api-core/src/modules/footprints/input.ts
packages/api-core/src/modules/footprints/jobPorts.ts
packages/api-core/src/modules/footprints/jobs.ts
packages/api-core/src/modules/footprints/providers.ts
packages/api-core/src/modules/footprints/routes.ts
packages/api-core/src/modules/footprints/worker.ts
packages/api-core/src/modules/media/image.ts
packages/api-core/src/modules/media/media.ts
packages/api-core/src/modules/media/routes.ts
packages/api-core/src/modules/patients/patients.ts
packages/api-core/src/modules/patients/phoneProtection.ts
packages/api-core/src/modules/patients/routes.ts
packages/api-core/src/modules/questionnaires/publicQuestionnaire.ts
packages/api-core/src/modules/questionnaires/routes.ts
packages/api-core/src/modules/shared/boundedJson.ts
packages/api-core/src/modules/shared/listCursor.ts
packages/api-core/src/modules/shared/requestBody.ts
packages/api-core/src/modules/visits/routes.ts
packages/api-core/src/modules/visits/visits.ts
packages/api-core/src/modules/workspace/attention.ts
packages/api-core/src/modules/workspace/routes.ts
packages/api-core/src/modules/workspace/steps.ts
packages/api-core/src/ports.ts
packages/contracts/src/adminAttention.ts
packages/contracts/src/adminRecords.ts
packages/contracts/src/ai.ts
packages/contracts/src/authArchive.ts
packages/contracts/src/finalReports.ts
packages/contracts/src/footprintJobs.ts
packages/contracts/src/footprints.ts
packages/contracts/src/media.ts
packages/contracts/src/workQueue.ts
packages/contracts/src/workSteps.ts
packages/questionnaire-definitions/src/engine.ts
packages/questionnaire-definitions/src/index.ts
packages/questionnaire-definitions/src/types.ts
packages/questionnaire-definitions/src/v1.ts
packages/questionnaire-definitions/src/visit.ts
packages/server-adapters/src/auth/accounts.ts
packages/server-adapters/src/postgres/worker.ts
packages/server-adapters/src/runtime-private/json.ts
packages/server-adapters/src/storage/mediaStore.ts
packages/server-adapters/src/storage/registry.ts
packages/server-adapters/src/storage/s3.ts
supabase/functions/api/adminRecordsDatabase.ts
supabase/functions/api/aiDatabase.ts
supabase/functions/api/finalReportDatabase.ts
supabase/functions/api/footprintDatabase.ts
supabase/functions/api/mediaDatabase.ts
tools/ui-review/control.ts
tools/ui-review/launcher-core.ts
tools/ui-review/launcher.ts
tools/ui-review/lifecycle.ts
tools/ui-review/status.ts
```

기계적 결과와 import edge는 `/private/tmp/outfoot-r5-f5fsqpi9/coverage.json`에 보관한다. 분석은 소스를 파싱했으며 실행 진입점을 import/실행하거나 현재 환경·DB를 조회하지 않았다.

### 후보 검사·후속 통과 표시·상태

이번 회차는 후보까지만 작성했다. **문서의 새 E-1을 그대로 실행한 결과 `{"result":"MISMATCH","differences":["reviewState"]}`, 종료1·stderr0바이트**다. 후보 검토 대기만으로 차단됐으며 나머지 차이는 없었다. r5 빈 파일을 포함한 최종 status135항목의 SHA-256은 `b95902e5391b172f6bfdae1709f7c42f487fabca41a79ce42acbbd96ad1c8453`이고, JSON 내용을 채운 전후 status 바이트가 같았다. 문서 결과 기록 뒤에도 같은 대조를 확인한다.

증거는 `/private/tmp/outfoot-r5-f5fsqpi9/`의 `baseline.json`, `layer1.json`, `code-tree.json`, `coverage.json`, `status-order.json`, 문서에서 추출한 `e1-from-document.sh`와 `e1.stdout.log`·`e1.stderr.log`·`e1.exit`, 최종 `preservation.json`이다. 제품/도구/테스트/SQL·evidenceSourcePaths·r1~r4를 바꾸지 않았고 기존 세 문서의 이전 본문을 보존했다. 새 파일은 r5 한 개뿐이다.

Claude가 모든 해시·2층 집계·시작 기준·범위 보고·E-1을 독립 재계산하여 통과를 전달하면, r5의 reviewState/reviewedAt/reviewEvidence 세 필드만 갱신하고 새 E-1 MATCH·종료0을 확인한다. 고정 지문을 재계산해 덮어쓰지 않는다. 통과 전달은 기존 감사 계획의 새 검토 기록 앵커로 남기고 그 앵커를 reviewEvidence에 넣는다.

MVP-02·MVP-03 IN_PROGRESS, MVP-04 실제 검증 미실행, Task23 IN_PROGRESS, M07 원격 미착수·M08 운영 미개시, A STOP·r1~r4 보존. r5 통과 뒤 다음 단계는 사용자 실행 승인 묶음 판단이다. 이번에는 테스트/빌드·코드 수정·기존 환경/DB/브라우저/원격·커밋/푸시를 하지 않는다.


<a id="d40-second-org-20261114"></a>

## D40 추가 결정·다른 기관 권한 검사 준비 · 2026-11-14

**다른 기관 권한 검사는 지금 MVP-04에서 수행한다(사용자 전달 결정 2026-11-14).** 연기안은 채택하지 않았다. D41을 추가하지 않고 D39·D40을 유지한다. 직전 D40 구현의 Claude 재검토 통과와 보존 대조 결과는 사용자 전달 결과이며 이번 Codex의 직접 검사가 아니다. 아래 이전 구현·승인 표는 당시 기록이고 실제 실행은 이 절의 갱신 표를 따른다. 기본 웹 dist 덮어쓰기 사고·복구의 독립 확인 한계·시각/서비스 영향 미확인 기록도 그대로 보존한다.

### 고정 B 기관 준비와 보존 조건

`cli.ts prepare-second-org` 하나를 추가했다. CLI는 추가 인자·임의 경로/SQL/대상을 받지 않는다. `second-org.ts`는 고정 `.local/ui23-review`의 load·attest와 workspace → command 잠금을 사용한다. 새 UI bootstrap에서만 생성하는 `mvp04-ui-generation.json`의 token/project/systemId/최초 기관을 state의 파일 해시와 대조하며, 옛 UI와 A 대상·runtime/serve 표식은 거부한다. 새 UI 생성이 아닌 기존 대상에 표식을 소급 작성하지 않는다. 기존 connect의 TLS·DB token/systemId 확인 뒤 생성 표식을 다시 대조한다.

`synthetic-administrator.ts`로 기존 관리자 생성 방식을 공유한다. 원래 첫 관리자는 빈 기관 목록만 허용하고, B는 현재 기관이 정확히 한 곳이며 최초 관리자의 기관/업무 신원이 일치할 때만 허용한다. 기존 bootstrap 역할에서 advisory transaction lock·Better Auth 해시·organizations/app_users/auth user/account 네 INSERT를 사용한다. 환자·상담·방문·사진·링크·시술자는 이 SQL로 만들지 않는다.

생성 전 `second-org-admin.json`을 0600·배타 생성해 B 자격정보와 대상 신원을 보존한다. 기존 파일/결과 또는 DB의 추가 기관이 있으면 STOP한다. 성공/실패 증거는 비밀 없는 `second-org-result.json`(0600)에 남긴다. DB transaction의 정상적인 원자성은 유지하되, 실패 후 삭제/보상 SQL·재실행·자동 복구는 하지 않는다. 불명확한 commit·종료·증거 실패에서도 예약 파일과 결과를 보존하고 공유 workspace 잠금을 유지한다. 잠금 해제나 재시도는 이번 도구에 넣지 않았다. 이 실패는 이후 4~7단계도 막으며 사용자에게 보고한다.

대상 command 잠금 해제까지 성공해야 공유 잠금을 정상 해제한다. DB 준비 후 command 잠금 해제만 실패하면 `second-org-result.json`의 `prepared:true`는 이미 끝난 DB 준비 증거로 보존하며 **명령 전체 성공이 아니다**. 이 경우 CLI 비정상 종료·별도 실패 기록을 우선하고 공유 잠금을 유지한다. 7단계는 명령 종료0·정상 잠금 해제·결과가 모두 확인돼야 serve로 넘어간다. 자격정보 파일이나 성공 결과 파일의 존재만으로 진행하지 않는다.

**실행 위치는 UI recreate·최종 dist 빌드 후, serve 전이다.** 아직 사용자 세션이나 업무 쓰기가 없고 runtime 표식이 없어야 하므로 대상 확인과 한 번만 준비하는 조건이 명확하다. B 생성 성공 뒤 사용자가 B 관리자로 로그인하여 업무 자료를 UI/API로 만든다. Worker 기동은 필요하지 않다.

후속 r5 소스 목록에 새 `second-org.ts`, `synthetic-administrator.ts`, `second-org.test.ts`와 변경 CLI/bootstrap/target/safety/errors·시작 코드 및 관련 테스트를 포함했다. `evidenceSourcePaths`에 반영했지만 **r5는 생성하지 않았다**.

### P3 보완과 확인한 해석

- 정적 웹 처리기 실패는 `WEB_ROOT_INVALID`, ingress Auth probe 실패는 `AUTH_NOT_READY`로 구분한다. ingress 설정 자체의 오류는 `INGRESS_CONFIG_INVALID`를 유지한다. public mapper는 고정 코드만 허용하고 cause/원문은 출력하지 않는다.
- `recover-stop`/`recreate`는 stdin·stderr TTY와 정확한 확인 문구가 필요하므로 **사용자가 macOS 터미널에서 직접 실행**한다. 에이전트 셸에서 확인을 주입하거나 TTY 요구를 우회하지 않는다.
- 소스에서 `serve` 자체의 TTY 검사/확인 문구는 확인되지 않았다. 요청문의 기술 설명과 이 점은 다르지만, **실행 담당은 요청대로 사용자**이며 전용 터미널에서 기동·수명을 관리한다. TTY 기능을 새로 추가하지 않았다.
- 브라우저 검수도 사용자가 수행한다. Codex는 승인 범위의 비밀 없는 전후 진단·검사 결과 정리와 체크리스트 기록을 담당하며 브라우저에 자동 접속했다고 보고하지 않는다.

<a id="d40-second-org-execution-20261114"></a>

### 갱신 실행 승인 표 — 이번에는 전 단계 미실행

Claude 검토 통과 → r5 작성·대조 → 실제 실행 범위 일괄 승인 이후에만 사용한다. 사용자는 macOS 터미널에서 `cd /Users/bernanking/Documents/outfoot_analysis_mvp`를 먼저 실행한다. 표의 모든 `.ts` 명령 앞에 **`env -u NODE_OPTIONS node --experimental-transform-types --no-warnings`**를 붙인다. Codex 확인란도 실행 승인을 받은 뒤의 범위이며 현재 환경을 확인한 결과가 아니다.

| 단계 | 사용자가 터미널에서 직접 실행할 명령 | Codex가 승인 후 확인할 항목 | 대상·영향 / STOP·증거 |
| --- | --- | --- | --- |
| 1. 연결·잠금 선진단 | 필요 시 승인된 `open -a OrbStack`만 실행 | `pgrep -x OrbStack`; `docker context inspect --format '{{.Endpoints.docker.Host}}'`; 연결 직후 `tools/ui-review/admin-access-cli.ts diagnose`와 `tools/ui-review/cli.ts diagnose` | 고정 대상의 메타데이터·잠금/runtime 상태를 읽는다. 과거 Supabase 11개 자동 재개 영향 포함. `UI23_RECOVERY_LOCK`, runtime 불명/오래된 serve.lock, workspace/command 잠금이면 **2단계 전 STOP**. 잠금 강제 삭제 없음. 종료 코드·안전한 진단 결과 저장 |
| 2. A 교체 | `tools/ui-review/admin-access-cli.ts recover-stop` → `tools/ui-review/admin-access-cli.ts recreate`; 각 명령의 실제 대상·지문 확인 문구 직접 입력 | 실행 전후 A diagnose·소유/보호 상태·archive receipt/hash. 새 A 생성 성공 후 `tools/ui-review/admin-access-protected-manifest.ts` 별도 승인 범위로 실행·추출 hash 확인 | A state/certs·자기 PG/S3 정지·전체 history 보관·새 A/키/7일 TLS/DB 생성. 보호 UI state의 네 식별 필드는 추출에만 사용. 자동 원복 없음. 잠금·소유/보호 변화·만료 외 경고·부분 실패면 STOP |
| 3. A 감사 | 사용자 터미널 입력 없음 | `tools/ui-review/admin-access-ledger.ts` → READY일 때 `tools/ui-review/admin-access-check.ts`, `tools/ui-review/admin-access-races.ts`, `tools/ui-review/admin-access-isolation.ts` | 새 A에서만 합성 감사/계정·세션 쓰기·정리. UI 관찰. 각 evidence와 전후/정리 결과 확인. 변이 후 실패로 workspace 잠금이 남으면 **4~7도 금지**. 필요한 감사 전부 완료해야 4 진행 |
| 4. 기존 UI 종료 | `launchctl remove com.outfoot.ui23.local-user-test-20261110` → `launchctl list com.outfoot.ui23.local-user-test-20261110` → `tools/ui-review/cli.ts recover-stop` | 전후 `tools/ui-review/cli.ts diagnose`; 고정 label 해제·runtime 제거·소유 PG/S3 종료 확인 | 기존 62550 사용 중단. 자료·볼륨 보존. 미등록 종료 코드와 실제 부재 구분. 오래된 잠금·runtime/정지 불명이면 STOP. 종료 증거 저장 |
| 5. 새 UI | `tools/ui-review/cli.ts recreate` | 새 UI 신원·실제 유효기간·generation 표식·archive receipt/hash 확인 | 옛 UI 전체 보관, 새 합성 UI/키/DB. 자동 원복 없음. 실패 시 부분 대상 보존. **이후 재감사 필요 시 STOP·사용자 결정** |
| 6. dist 보존·빌드 | 사용자 터미널 입력 없음 | 아래 이전 절의 dist 보존 명령과 파일 해시 대조 후 `env -u NODE_OPTIONS npm run api:build`; `env -u NODE_OPTIONS OUTFOOT_SYNTHETIC_ENVIRONMENT=true npm run web:build-node`; `env -u NODE_OPTIONS node scripts/check-web-bundle.mjs apps/web/dist/node` | **서버 종료와 산출물 전체 보관 확인 뒤에만** 기본 dist 교체. 소스/r5·보존 해시·빌드/번들 불일치면 기동 금지. 보존 manifest·새 빌드 로그/해시 저장. 이번 개발 회차에는 이 기본 빌드 명령을 실행하지 않음 |
| 7. B 준비·업무·종료 | 아래 A/B 로그인 표시 명령 직접 실행; 전용 터미널에서 `tools/ui-review/cli.ts serve`; 검수 종료 뒤 다른 터미널에서 `tools/ui-review/cli.ts recover-stop` | serve 전 `tools/ui-review/cli.ts prepare-second-org` 1회. 성공 결과 확인 후 기동 인계. 기동 후 `tools/ui-review/cli.ts status`, 종료 뒤 `tools/ui-review/cli.ts diagnose`; 사용자 결과를 체크리스트에 기록 | 새 UI의 B 기관/관리자만 SQL 준비. credentials/result 0600, 실패하면 잠금·자료 보존 및 STOP. 사용자가 브라우저에서 업무 자료 생성/검수. 7일·실제 유효기간 초과, 권한/원답/개정 불일치, r5 소스 변경 필요 시 중단. 업무 증거·종료 상태 보존 |

1단계 diagnose의 `issues`·`runtime`·`stopAllowed`를 두 대상 모두 확인한다. 정상 실행 중인 UI의 serve 표식과 일치하는 인증된 runtime은 오래된 잠금으로 단정하지 않는다. 표식만 남거나 runtime 조회가 불명확하면 2단계로 넘어가지 않는다. 현재 진단 출력이 잠금별 세부 이름을 모두 공개하지 않으므로 `UI23_RECOVERY_LOCK`을 임의 해석해 해제하지 않는다.

### 로그인 정보 표시 — 사용자 전용, 지금 실행하지 않음

아래 두 명령은 새 UI와 B 준비 성공 후 사용자가 직접 실행한다. stdin/stdout/stderr가 TTY일 때만 ID·비밀번호 두 필드를 표시한다. `tee`, 리다이렉션, `script`, 클립보드, 화면 녹화/터미널 세션 로깅을 사용하지 않는다. 출력·스크린샷을 Codex/Claude에 붙이지 않는다. shell history에는 비밀번호 값을 입력하지 않는다. 자격정보의 기존 private 저장 파일과 터미널 표시를 구분하며 별도 전달 파일을 만들지 않는다.

A 기관 관리자:

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings --input-type=module -e '
import {createReviewTarget} from "./tools/ui-review/target.ts";
import {privateRead} from "./tools/ui-review/files.ts";
try {
 if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) throw Error();
 const s=await createReviewTarget("ui23").load();
 const g=JSON.parse(await privateRead(".local/ui23-review/mvp04-ui-generation.json"));
 if (!s.prepared || g.token!==s.token || g.systemId!==s.systemId || g.primaryOrganizationId!==s.admin.organizationId) throw Error();
 console.log(JSON.stringify({loginId:s.admin.loginId,password:s.admin.password}));
} catch { console.error("UI23_CREDENTIAL_DISPLAY_BLOCKED"); process.exitCode=1; }
'
```

B 기관 관리자:

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings --input-type=module -e '
import {createReviewTarget} from "./tools/ui-review/target.ts";
import {privateRead} from "./tools/ui-review/files.ts";
try {
 if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) throw Error();
 const s=await createReviewTarget("ui23").load();
 const c=JSON.parse(await privateRead(".local/ui23-review/second-org-admin.json"));
 const r=JSON.parse(await privateRead(".local/ui23-review/second-org-result.json"));
 if (!r.prepared || c.token!==s.token || c.systemId!==s.systemId || r.token!==s.token || r.systemId!==s.systemId || c.schema!=="OUTFOOT_SECOND_ORG_ADMIN_V1") throw Error();
 if (c.admin.loginId!=="ui23b"+s.token.slice(0,8) || !/^[a-f0-9]{64}$/.test(c.admin.password)) throw Error();
 console.log(JSON.stringify({loginId:c.admin.loginId,password:c.admin.password}));
} catch { console.error("UI23_CREDENTIAL_DISPLAY_BLOCKED"); process.exitCode=1; }
'
```

### 사용자 브라우저 검수·다른 기관의 구체 요청

사용자는 새 UI supervisor가 보고한 origin으로 접속한다. A 관리자, A 시술자, B 관리자는 분리된 브라우저 프로필/세션을 사용하거나 로그아웃·재로그인과 `/api/v1/me`의 역할을 확인한다. 비밀번호·쿠키를 내보내지 않는다. B 관리자로 UI/API에서 합성 환자·상담·방문·사진·질문지 링크를 만들고 자기 자료의 정상 읽기·수정을 먼저 확인한다. A 시술자는 A 관리자 UI에서 만들며, B 업무 자료를 SQL로 직접 넣지 않는다.

아래 경로는 `/api/v1` 접두사다. 변경 요청은 해당 화면이 생성한 **유효한 본문·version·요청 키와 같은 출처·현재 세션**을 사용해 대상 ID만 바꿔 확인한다. 사용자가 브라우저 개발자 도구의 Network/Console에서 실행하며, 원문 요청/응답·토큰을 보고서로 복사하지 않는다. 401, validation400, ORIGIN_NOT_ALLOWED403, version409만 나온 검사는 기관 경계 통과로 세지 않는다. 같은 역할의 자기 기관 대조 요청 성공이 필수다.

| 검사 ID | 요청·역할 | 예상 결과·대조 |
| --- | --- | --- |
| ORG-01 | A 관리자·시술자: `GET /patients/{B환자}`, `GET /patients/{B환자}/consultations`, `GET /consultations/{B상담}`, `GET /consultations/{B상담}/work` | 404 또는 계약의 권한403, B 자료 비노출. B 관리자 자신의 조회는200 |
| ORG-02 | A 관리자·허용 역할 시술자: `PATCH /patients/{B환자}`, `PUT /consultations/{B상담}/visit`; A 관리자: `PATCH /consultations/{B상담}` | 기관/권한 거부, B 원본·version 불변. 역할 자체가 거부된 요청만으로 기관 격리를 입증하지 않음 |
| ORG-03 | A 사용자: `GET /consultations/{B상담}/media`, `GET /media/{B파일}/download`, `PATCH /media/{B파일}/assessment` | 거부, 파일/서명 URL 비노출·파일 개정 불변. B 관리자 자기 파일 조회·허용 수정 정상 |
| ORG-04 | A 사용자: `POST /consultations/{B상담}/questionnaire-links`, `POST /consultations/{B상담}/questionnaire-links/{B링크}/revoke` | 거부·B 링크 상태 불변. B 관리자의 자기 상담 링크 발급/폐기 정상 |
| ORG-05 | B 질문지 토큰: `POST /public/questionnaire/open`, `/public/questionnaire/media/list`; 같은 B 토큰과 A 파일 ID로 `/public/questionnaire/media/download` | 유효 B 링크 자체의 공개 접근은 허용되며 B 링크 허용 자료만 반환. A 파일 서명은 거부. 토큰 보유자의 공개 질문지 접근을 기관 로그인 권한과 혼동하지 않음 |
| ORG-06 | A/B 각각 `POST /patients/search`, `POST /consultations/search` | 다른 기관 자료가 검색 결과/건수에 섞이지 않음. B의 생성→재조회→수정 정상 흐름 확인 |

사용자는 화면/결과를 확인하고 검사 ID·역할·HTTP 상태·안전한 오류 코드·자료 노출 여부·version 불변 여부만 전달한다. Codex는 승인된 새 UI의 `mvp04-business-evidence/<run-id>/checklist.json`에 기록한다(디렉터리0700·파일0600·기존 실행 덮어쓰기 금지). 브라우저 수행자는 USER, 기록자는 CODEX, 사용자 전달 관찰은 `USER_REPORTED`로 표시한다. 직접 확인하지 않은 검사는 PASS로 바꾸지 않는다. 기존 업무 묶음 LOGIN/FLOW/CONFLICT/PERMISSION/LOG와 ORG-01~06을 모두 포함한다.

기록 형식 예시(토큰·쿠키·비밀번호·전체 전화번호·서명 URL·원문 응답 제외):

```json
{"runId":"실행별 고유값","targetIdentitySha256":"확인된 대상 해시","r5Sha256":"확인된 r5 해시","browserExecutor":"USER","recorder":"CODEX","checks":[{"id":"ORG-01","actor":"A_ADMIN","operation":"GET_PATIENT","expected":"DENY_FOREIGN","httpStatus":404,"errorCode":"NOT_FOUND","foreignDataExposed":false,"ownOrganizationControl":"PASS","result":"PASS","observationSource":"USER_REPORTED","at":"실제 확인 시각"}]}
```

실제 결과가 없으면 `httpStatus:null`, `result:"NOT_RUN"`으로 남긴다. 실패·정리 불명은 STOP이며, 증거·생성 자료·볼륨과 private 자격 파일을 보존한다. 지금은 체크리스트 파일이나 실제 B 기관을 만들지 않았다.

### 이번 보완의 검사·보존 결과

신규 동작의 첫 실패는 `org-red.log`(기능 모듈 미구현), `startup-red.log`·`mapper-red.log`(실패 코드), `close-red.log`(종료 중복 시도)로 구분했다. 기존 ingress 회귀는 코드 기대값 두 건을 갱신했고, 샌드박스 안 기동 검사 실패는 정식 권한의 합성 회귀에서 통과했다. 독립 읽기 전용 코드 검토는 command 잠금 해제 실패 시 공유 잠금까지 해제되는 P2 한 건을 제시했다. `unlock-red.log`→`unlock-green.log`로 수정한 뒤 전체 **3,036건**(Vitest2628·Node408), 전체 타입 검사, 경고0 린트를 다시 통과했다. 기본 API 빌드는 임시 경로만 사용했고 웹/Worker 재빌드는 하지 않았다. 실제 SQL·환경·브라우저의 통과가 아니다.

증거 루트는 `/private/tmp/outfoot-second-org-h7005ifc/`이며 최종 로그는 `full-final.log`, `typecheck-final.log`(UTC 2026-11-14T14:55:30Z~14:55:46Z), `lint-final.log`(14:55:30Z~14:55:36Z)다. 보존 대조는 최초863파일 중 수정15·동일848, 신규3·삭제0, 세 문서의 이전 본문 동일, Claude 독립 기준의 기본 dist11파일 동일이다. 첫 실패/부분 통과와 최종 전체 결과는 중복 합산하지 않는다. 현재 작업의 실제 환경/DB/브라우저·r5는 미실행이다.

<a id="d40-implementation-20261114"></a>

## D40 순차 검증 도구 구현 · 2026-11-14

[D40](../02_DECISIONS.md#d40-sequential-local-20261114)이 아래 D38의 하위안 대기와 업무 기동 경로 미해결을 대체한다. (가-1) **새 A 감사 완료 → 기존 UI 종료·UI recreate → 새 UI의 기존 기동기로 업무 검증**이다. (가-2), A용 새 런처는 제외한다. 최신 MVP-03 Claude 검토 통과·P3 네 건은 사용자 전달 결과이며 Codex가 Claude 검토를 직접 수행한 것이 아니다.

### 구현 계약과 선택 근거

- A CLI에 고정 `diagnose/recover-stop/recreate`를 연결했다. 임의 경로·serve/up은 없다. UI/A 두 경로와 두 history만 허용하며 scope/manifest를 변이 직전에 검사한다. 기존 history 이동·receipt planned→archived·전체 트리 해시·TTY/지문 재대조를 재사용한다. runtime.json/control.sock/serve.lock가 있으면 A는 소유 API라고 추정하지 않고 STOP한다.
- **잠금 선택:** 기존 `.local/ui23-command.lock`을 공유하고 workspace → 대상 command 순서를 지킨다. A 실행·추출·보관과 UI 기동 시작/재생성의 동시 실행을 차단한다. 감사 동안 UI의 새 기동 시도가 차단되는 영향을 받아들인다. 이미 실행 중인 UI를 정지·재시작하지 않는다. 감사 정리/증거 실패로 command 잠금이 남으면 외부 잠금도 보존한다. 관리 변이 뒤 실패/불명 또는 증거 저장 실패도 잠금을 보존하고 수동 조사 없이 제거하지 않는다.
- **경고 선택:** A 관리에는 만료 외 경고를 허용하지 않는다. `recovery-policy.ts`의 strictWarnings를 A에서만 사용한다. 인증서 3종이 읽히고 단순 만료된 경우는 허용하지만 파일 드리프트·리소스 누락·인증서 읽기 실패 등 경고는 STOP이다. UI 기존 경고 동작은 유지한다. 이 파일도 후속 r5에 포함한다.
- 보호/옛 A의 token/project/교차 포트 충돌을 새 state/디렉터리 쓰기 전에 차단한다. 새 PG systemId는 실제 획득 후, 마이그레이션 전과 prepared 저장 전에 다시 대조한다. 생성 예약에는 신원 네 필드만 저장하며 비밀값이나 옛 manifest를 복사하지 않는다.
- 새 A의 `generation-reservations.json`과 별도 승인된 UI state 추출값을 대조하고 `protected-target.json`을 exclusive 생성한다. 기존 목적지·원본 변경·신원 차이면 STOP한다. 옛 `prepare` 진입점은 예약 입력이 없으면 쓰기 전에 거부하며, 기존/부분 대상의 in-place 재개에 사용하지 않는다. 이번 승인안은 `recreate` 경로만 사용한다.
- 관리 전후 보호 그룹·고정 launchd를 비교한다. 정지 시 A의 승인된 상태 변경만 허용하고, archive/새 생성 동안에는 옛 A 자원까지 불변을 요구한다. 새 A는 prepare 후 자기 소유 attest를 수행한다. 관리 증거는 `.local/admin-access-management-evidence/<UUID>.json`(0600)에 단계·비밀 없는 관찰·결과/STOP·archive를 저장한다. 진입/진단 실패는 안전한 코드로 보고하며 비읽기 명령의 실패 기록은 기존 ui-review-errors에 남긴다. 준비/증거 실패 뒤 옛 archive·새 부분 대상은 함께 보존하고 자동 rollback/retry를 하지 않는다.
- r1~r4·감사 SQL은 그대로다. `evidenceSourcePaths`에는 관리/생성/잠금/복구·정책·승인·bootstrap과 최신 배포 연결/마이그레이션 계약을 추가했다. **r5는 이번에 생성하지 않는다.** 최종 검토 후 변경 목록과 함께 실제 생성 범위를 확정한다.

### 기존 기동기·dist·Worker

`launcher-core.ts`는 `apps/api/dist/index.js`·`apps/web/dist/node`를 사용한다. `safety.ts:apiEnvironment`는 local·loopback·scalar 설정·mock false이며 ingress 미설정은 direct다. 기존 구성 생성기의 parser 검사와 최신 API 조립의 local scalar/direct 합성 회귀를 함께 확인한다. 실제 DB·기동 결과는 아직 아니다.

기본 dist는 UI 기동기의 직접 실행 입력이다. M06은 호스트 dist mount가 없는 이미지 기반이며 r1~r4 소스 목록에는 기본 dist가 없다. 현재 private 증거 파일은 열지 않았으므로 모든 과거 증거가 dist를 참조하지 않는다고 단정하지 않는다. **62550 종료 확인 뒤 기존 API/web dist 전체를 별도 보관하고 파일별 해시 대조 후** 최종 소스로 다시 빌드한다. API/Worker 빌드는 임시 경로를 사용했다. 웹 빌드 중 기본 dist를 덮어쓴 실행 실수와 정확한 내용 복구는 아래 검사·보존 기록을 따른다.

로컬 업무 항목은 API/DB/Storage의 동기 작업이다. 로그인·계정, 환자·상담·질문지·방문·사진의 중복/충돌/링크 만료/업로드 재시도·권한은 Worker를 요구하지 않는다. 분석 job 생성·polling/재시도·최종본은 이번 업무 검사에 넣지 않는다. **Worker 실동작은 MVP-05의 원격 가짜 자료 단계에서 확인**하고 로컬 업무 통과를 Worker 통과로 확대하지 않는다. Worker 계정 활성화·새 런처는 추가하지 않는다.

<a id="d40-execution-approval-20261114"></a>

### 실제 실행 승인 목록 — 문서만, 전 단계 미실행

전제: 이번 구현의 Claude 검토 통과 → r5 별도 작성·대조 → 아래 실행 범위를 한 번에 사용자 판단에 올린다. 각 명령 직전에 대상/소유·최종 소스/지문·잠금을 재대조하며 오래된 잠금·불명 상태는 STOP이다. 표의 Node 명령 접두사는 모두 `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings`다. 현재 포트/컨테이너 ID·프로세스 상태는 조회하지 않았으므로 실행 시 확인한다.

| 단계 | 정확한 명령·대상 | 영향·되돌릴 수 없는 점 | STOP 조건·증거 |
| --- | --- | --- | --- |
| 1. 연결 확인 | `pgrep -x OrbStack`; `docker context inspect --format '{{.Endpoints.docker.Host}}'`; 필요하고 승인된 경우 `open -a OrbStack` | 엔진 시작은 과거 Supabase 11개 자동 재개에 영향. 고정 검수·보호 범위의 상태만 후속 조회 | 연결/소유 불명·승인 밖 영향이면 STOP. 명령/종료 코드·연결 여부와 고정 대상 상태 기록. 원문 설정 출력 금지 |
| 2. A 교체 | `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-cli.ts diagnose` → `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-cli.ts recover-stop` → `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-cli.ts recreate` → `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-protected-manifest.ts` | A state/scope/manifest/certs 읽기, 자기 PG/S3 정지, A 전체 history 이동, 새 UUID/키/7일 TLS·DB 생성. UI state는 마지막 추출에서 승인된 네 신원 필드만 읽음. 기존 위치로 자동 복귀 없음 | TTY 거부·잠금·소유/보호 변화·만료 외 경고·충돌·준비/증거 실패면 STOP. 관리 증거·archive receipt/hash·추출 hash. 새 A를 실제 유효기간 내 검사 |
| 3. 감사 | `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-ledger.ts` → READY일 때 같은 접두사로 `tools/ui-review/admin-access-check.ts`, `tools/ui-review/admin-access-races.ts`, `tools/ui-review/admin-access-isolation.ts` | 새 A의 DB 읽기/합성 감사·계정/세션 쓰기와 기존 도구의 복구·정리. 기존 UI는 관찰만. 감사 이벤트는 검사 증거로 보존 | 원장 누락/드리프트·STOP·복구 불명·자료 차이면 다음 단계 금지. A 디렉터리의 각 evidence JSON, 종료코드·권한/격리/전후·정리 근거. **모든 필요한 감사 종료 후에만 4로 이동** |
| 4. 기존 UI 종료 | `launchctl remove com.outfoot.ui23.local-user-test-20261110`; `launchctl list com.outfoot.ui23.local-user-test-20261110`; `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts diagnose`; 같은 접두사 `tools/ui-review/cli.ts recover-stop` → `diagnose` | 기존 62550 이용 불가. launchd 관리 해제·자기 runtime 종료 확인·소유 PG/S3 graceful 정지. 자료/볼륨 보존. 인증서 만료를 허용하는 recovery 경로 사용 | launchd 등록/실행 표식 잔존·소유 불명·정지 결과 불명이면 STOP. [39 절차](../39_LOCAL_USER_TEST.md)의 종료 확인과 recovery 지문·상태 기록. 미등록은 정상 종료 코드와 실제 부재를 구분 |
| 5. UI 교체 | `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts recreate` | 기존 UI 전체 history와 Docker 자원 보존, 새 UI·합성 관리자·키/TLS/DB 생성. 새 UI는 옛 A 보호 범위 밖이며 이전 경로의 신원이 변경됨 | 준비/receipt/hash 실패면 부분 대상 보존·STOP. 새 UI 신원·실제 유효기간·archive 저장. **이후 재감사 필요 시 사용자 결정 전 중단** |
| 6. 기본 dist 보존·빌드 | 아래 보존 명령 성공 후 `env -u NODE_OPTIONS npm run api:build`; `env -u NODE_OPTIONS OUTFOOT_SYNTHETIC_ENVIRONMENT=true npm run web:build-node` | 4단계의 서버 종료가 필수. 기존 API/web dist를 보관한 뒤 기본 dist 덮어씀. 과거 산출물과 새 산출물은 구분 | 보존 해시·소스/r5 불일치·빌드/번들 검사 실패면 기동 금지. 보존 manifest·빌드 로그·새 산출물 해시. `env -u NODE_OPTIONS node scripts/check-web-bundle.mjs apps/web/dist/node` |
| 7. 업무·종료 | `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts serve` (전용 터미널); 다른 터미널에서 `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts status`; 아래 업무 절차 후 `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts recover-stop` → `env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/cli.ts diagnose` | 새 UI의 loopback API/PG/S3와 새 합성 업무 자료만 사용. 기존 62550 주소를 새 주소로 가정하지 않음. Worker 없음. 검사 후 자료·증거 보존 | 실제 응답/권한/원답/개정 불일치·비밀 출력·7일 초과·r5 코드 수정 필요면 STOP. 업무 결과/브라우저 캡처·최종 종료/보존 기록 |

`recover-stop`/`recreate`는 대상·지문을 보여 준 뒤 정확한 TTY 문구를 요구한다. 사전에 승인된 범위 안에서 실행하되, 대상/지문이 달라지면 자동으로 새 대상으로 진행하지 않는다.

6단계 보존 명령(이번에는 실행하지 않음; 기본 dist가 없거나 링크/권한 등 상태가 예상과 다르면 STOP):

```sh
python3 - <<'PYCODE'
from pathlib import Path
import hashlib, json, shutil, tempfile
roots = [Path('apps/api/dist'), Path('apps/web/dist')]
files = []
for root in roots:
    if not root.is_dir() or root.is_symlink(): raise SystemExit('DIST_NOT_REGULAR')
    for p in root.rglob('*'):
        if p.is_symlink() or (not p.is_file() and not p.is_dir()): raise SystemExit('DIST_NOT_REGULAR')
        if p.is_file(): files.append(p)
archive = Path(tempfile.mkdtemp(prefix='ui23-dist-before-', dir='.local'))
expected = {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
for p in files:
    out = archive / p
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(p, out)
    if hashlib.sha256(out.read_bytes()).hexdigest() != expected[str(p)]: raise SystemExit('DIST_ARCHIVE_MISMATCH')
    if hashlib.sha256(p.read_bytes()).hexdigest() != expected[str(p)]: raise SystemExit('DIST_SOURCE_CHANGED')
(archive / 'manifest.json').write_text(json.dumps(expected, sort_keys=True, indent=2))
print(str(archive))
PYCODE
```

### 새 UI 업무 검증 절차와 증거

새 UI의 public state로 대상·origin만 확인하고, 승인된 private 계정 전달 경로로 합성 관리자에 로그인한다. 계정/쿠키/링크 토큰·전화번호 원문은 로그·보고서에 넣지 않는다. 기존 A/B/C를 재사용하지 않는다.

| 확인 묶음 | 실제 검사 | 브라우저 필요 |
| --- | --- | --- |
| 로그인·계정 | 관리자/시술자 로그인·로그아웃, 발급·초기화, 중지/재활성·기존 세션 거부, 현재 역할 검사 | 로그인·계정 화면·임시 비밀번호 전달 문구 |
| 정상 업무 | 별도 합성 환자 등록→상담/담당→질문지 발급/제출→원답과 방문 확인값 분리 저장·재조회→사진 업로드·서명 조회 | 핵심 화면 이동·저장/새로고침·파일 선택/다운로드 |
| 실패/경합 | 같은 요청 키 재전송·다른 요청의 키 재사용·오래된 version 충돌, 링크 만료/폐기 후 거부, 연결 실패 후 재시도·중복 생성 부재 | 두 탭 충돌/오류·재시도 안내 |
| 권한·보존 | 관리자/담당/비담당 시술자·다른 기관·공개 링크의 허용/거부, D30 원본 조회와 변경 구분, 원답/방문/파일 개정 보존 | 화면 허용 행동과 API 결과 대조 |
| 범위·로그 | 공급자 NOT_CONFIGURED·mock false, 키/비밀번호/토큰 로그 비노출, 실제 분석/최종본 검증 아님 | 미구성·오류 안내 |

다른 기관/다른 담당 검사용 합성 fixture가 UI만으로 준비되지 않으면 기존 검토된 준비 기능과 명시 대상 SQL/쓰기 범위를 실행 전에 특정한다. 현재 실행 가능한 명령이 없는 항목은 미실행으로 남기고 포괄적인 임의 DB 쓰기로 대체하지 않는다. 브라우저 토큰·비밀번호 원문 수집 없이 검사 ID/역할/예상/실제 HTTP 상태·PASS/FAIL·시간·대상 신원 해시·r5·소스/산출물 해시를 JSON/Markdown에 저장한다. 증거 위치는 새 UI 디렉터리의 `mvp04-business-evidence/<run-id>/`(0700, 파일0600)이며 합성 화면 캡처에서 자격정보/질문지 토큰을 제외한다. 검사 완료 뒤 recover-stop으로 정지하고 새 업무 자료·볼륨·증거를 보존한다. 모바일/태블릿 원격 접속은 이번 loopback 검증에 포함하지 않으며 MVP-05/06에서 확인한다.

### 이번 검사·보존 결과와 제한

- 최종 전체 자동 회귀 **3,023건 통과**: API275·web1398·Worker9·api-core393·contracts147·definitions34·server-adapters366·storage-local3, Node auth5·scripts156·DB 도구58·container 도구16·UI 도구163. 합성 파일·로컬 소켓만 사용하며 실제 검수 대상·DB·Docker를 대신 검증한 결과가 아니다. 전체 타입 검사, 최종 도구 타입 검사, 경고0 린트도 통과했다.
- 첫 실패와 최종 결과를 구분한다. 신규 동작의 `generation-red.log`, `recovery-red.log`, `management-red.log`, `migrations-red.log`, `startup-red.log`, `password-red.log`와, 초기 전체 회귀의 기존 예상 코드/문구·private 경계 실패 `full-first.log`를 보관했다. 합성 소켓의 샌드박스 차단은 정식 권한 절차 후 `tools-authorized.log`로 확인했다. 독립 코드 검토에서 Docker context에 새 검사기/SQL 입력이 빠진 문제와 `valid:false`가 만료·미래 시작을 구분하지 못하는 문제를 확인했고, `review-docker-red.log`→`review-docker-green.log`(4건), `review-cert-red.log`→`review-cert-green.log`(9건)로 보완했다. A의 인증서 3종이 모두 유효기간 정보를 갖고, 유효하지 않은 인증서는 종료 시각까지 지난 경우에만 만료로 허용한다. 최종 전체 결과는 **`full-final.log`**이며 앞선 부분/전체 회귀와 중복 합산하지 않는다. 이번 사용자 전달 Claude 검토와 이 독립 코드 검토는 별개다.
- API/Worker 빌드는 임시 경로에서 통과했다. 웹 빌드는 `npm run web:build-node -- --outDir ...`의 인자가 내부 Vite에 전달되지 않아 **금지된 기본 `apps/web/dist/node` 덮어쓰기 실수**가 발생했다. 즉시 추가 기본 빌드를 중단하고, 작업 전 소스·공개 설정으로 임시 경로에서 이전 산출물을 재현했다. 작업 전 해시와 정확히 일치하는 사본으로 복구하고 이번에 추가된 JS만 제거했다. 기존 API/web/Worker dist **11파일 경로 집합과 내용 SHA-256이 모두 일치**한다. 수정 시각 보존이나 일시적인 서비스 영향 부재는 주장하지 않는다. 실제 서비스에는 접속하지 않았다. 현재 소스 웹 산출물은 임시 `web-node/`로 옮겼고 번들 검사 4파일도 통과했다. 후속 격리 빌드는 Vite를 직접 호출해 `--outDir`가 실제 빌드에 전달되는지 확인한다.
- 증거 루트: `/private/tmp/outfoot-mvp04-_hlcz85f/`. `baseline.json`·`before/`, `dist-baseline.json`·`dist-recovery.json`, 최종 `preservation.json`, 위 로그 및 `typecheck-final.log`·`tools-types-final.log`·`lint-reviewed.log`·`worker-build.log`·`web-build.log`·`web-scan.log`를 보관한다. 최초853파일 중 수정36·동일817, 신규10·삭제0이다. SQL·r1~r4·패키지/lockfile 및 이전 문서 본문은 동일하다. `.local`을 읽지 않아 private 자료의 내용 일치까지 검사했다고 주장하지 않는다.
- 실제 엔진/launchd 조회·시작·정지, 62550·DB·SQL·A/추출/감사 실행, 대상 보관/recreate/기존 인증서 작업, 원격 계정·자원, 설치·커밋·푸시는 하지 않았다. r5도 만들지 않았다. 다른 기관 fixture의 구체적인 준비 경로는 실행 전 확인 조건이며, 이를 포함한 실제 업무 검증 준비가 모두 끝났다고 확대하지 않는다.

**현재 상태:** 실제 모든 승인 단계는 미실행이다. MVP-02·03 IN_PROGRESS, MVP-04 실제 검증 미실행, Task23 IN_PROGRESS, M07 원격 미착수·M08 운영 미개시. 기존 A STOP을 통과로 바꾸지 않는다.

<a id="mvp04-method-a-design-20261113"></a>

## D38 반영·MVP-04 기존 도구 최소 수정 설계 · 2026-11-13

**설계안 / 구현·환경 실행 미승인.** [D38](../02_DECISIONS.md#d38-mvp04-method-a-20261113)로 최종 실제 DB 감사 검증의 (가) 채택과 **(다) 미채택(2026-11-13 사용자 결정)**을 기록했다. 하위안·실행 시점은 사용자 미결정이다. 이 절은 아래의 방법 선택 대기·시간 재산정 대기 상태를 갱신하며 기존 MVP-02 절과 A STOP·r1~r4는 이력으로 보존한다.

사용자 전달 Claude의 22:07~22:08 재검토 결과는 **통과**다. P2·P3 세 건과 파일/절 밖 보존 확인, 옛 manifest 호출 가능성과 r4 변경/도구 수정의 구분이 타당하다는 전달 결과이며 이번 Codex의 직접 검토와 구분한다. 아래 (다) 비교표의 UI 인증서 11-16 08:47:58 조건은 **A의 코드상 필수 조건이 아니었다**. A는 자기 대상의 CA·PG를 검사한다. (다)를 채택하지 않았으므로 이번 선택에 영향은 없다. 자원 오류 치환 위치는 `admin-access-resources.ts:49`이며 :47은 함수 시작 줄이다.

### 직접 확인한 조건과 미확인

| 확인 항목 | 소스 근거·판정 |
| --- | --- |
| 보호 컨테이너가 정지돼도 관찰 가능한가 | `tools/ui-review/admin-access-resources.ts:19`는 created/running/paused/restarting/removing/exited/dead를 모두 허용한다. :62-64는 대상과 보호 그룹을 각각 조회하며 보호 그룹의 running을 요구하지 않는다. 상태 변경을 허용한다는 뜻은 아니며 :68-73의 전후 비교에서 차이/조회 불가는 STOP이다. |
| 보호 launchd가 해제돼도 되는가 | 같은 파일 :29-40은 고정 label 미등록을 unloaded로 표현한다. 전후 모두 unloaded이면 비교 가능하다. running→unloaded 또는 PID/상태 변화는 :72에서 차이로 처리하므로 이번 설계가 UI 서비스 종료를 승인하는 것은 아니다. |
| 보호 UI 인증서 만료가 A를 막는가 | `admin-access-run.ts:56,68-75,128`은 admin-access target의 state·컨테이너·certificates를 사용한다. `admin-access-preflight.ts:16,19-22,33-35`는 그 대상의 CA/PG 유효성과 PG running을 요구한다. S3 인증서도 관찰하지만 유효성은 필수 판정이 아니며 UI 인증서는 읽지 않는다. |
| 신원 계약이 유지되는가 | `admin-access-support.ts:20-24`와 `admin-access-protected.ts:15-16`은 고정 UI 신원/포트를 검증하고 A와 token/project/systemId/어느 포트도 겹치지 않게 한다. 보호 대상의 running이나 인증서 날짜를 요구하지 않는다. 따라서 유효한 보호 manifest와 전후 일치 관찰이 있으면 UI 만료·정지·unloaded만으로 기존 계약이 깨지지 않는다. |
| 지금 생성 로직만 재사용하면 충분한가 | `target.ts:43-48`은 새 UUID와 빈 포트를 고르지만 보호 대상과의 비중첩 검사는 하지 않고 먼저 state를 쓴다. 보호 PG/S3가 정지돼 있으면 포트가 비어 보일 수 있어 **생성 전 예약 신원/포트 차단**이 추가로 필요하다. `assertProtectedTarget`의 실행 직전 검사만으로 생성 단계 충돌 방지를 대신할 수 없다. |
| 기존 보관·승인 로직은 어디까지 재사용 가능한가 | `recovery-target.ts:42,74-84`는 UI 경로만 허용하며 history 이동·receipt·hash 확인을 구현했다. `recovery.ts:15-26`은 잠금 안 TTY 확인·전체 지문 재대조·정지 확인·이전/새 신원 차이를 검사한다. A 전용 경로 허용과 보호 겹침/동시 실행 차단을 추가해야 한다. |
| 이동 중 다른 A/추출이 시작할 수 있는가 | recovery는 `workspace.ts:5-12`의 이동해도 남는 workspace 잠금을 쓰지만, A는 `admin-access-lifecycle.ts:71-74`의 대상 내부 command.lock, 추출기는 `admin-access-protected-manifest.ts:15`의 대상 내부 잠금만 쓴다. 단순 recovery 연결로는 검사 후 이동 사이 경쟁을 막는 공통 잠금 계약이 부족하므로 같은 순서의 외부 잠금을 추가해야 한다. |

**정적 결론:** (가-1)은 보호 신원 고정 계약을 그대로 유지할 수 있는 더 작은 안이다. 현재 UI/A 소유·잠금·컨테이너/launchd 상태·manifest 출처/해시·실제 인증서·포트·저장 공간은 확인하지 않았다. 기존 A 관련 11-17 18:22 KST는 추정일 뿐이다. 이 회차에는 그 전에 할 A 실행/추출·정지·보관·인증서 작업이 없으며 만료 때문에 서두르지 않는다.

### 하위안 비교·권고

| 하위안 | 주요 변경·재사용 | 보호·자료 영향 | D37 관계·별도 승인 | 추가 도구 준비 / MVP-04 합계 | 판단 |
| --- | --- | --- | --- | --- | --- |
| (가-1) A 전용 대상 보관·재생성 | A 전용 CLI에 고정 경로의 diagnose/recover-stop/recreate 연결. recovery의 보관·receipt/hash·TTY/지문 재대조 재사용. 보호 신원 고정값은 유지하고 생성 전 비중첩 검사·이동과 감사/추출 간 잠금·실패 증거를 보완 | 기존 UI state·62550/62551/62552·launchd·A/B/C는 변경하지 않는 설계. 옛 A 디렉터리 전체와 Docker 자료를 보존하고 새 A에 새 UUID/키/7일 TLS 생성. 보호 UI의 정지·만료 상태 자체는 차단 이유가 아니나 전후 변경/조회 불가는 STOP | D37의 UI recreate와 대상이 다르므로 A 전용 보관·재생성 추가를 별도 승인해야 함. 기존 인증서 연장/교체가 아니라 새 독립 대상 생성. 구현 승인과 실제 읽기·정지·보관·생성·추출·DB 실행 승인은 구분 | **6~10시간 / 10~16시간**. 구현 3~5 + 단위/합성 회귀 2~3 + 최종 지문/검토 보완 1~2. 실제 대상 준비·검증 4~6을 더함 | **Codex 권고.** 보호 신원·실행 대상 계약 변경이 적음. 현재 소유/잠금/manifest·포트 비중첩·새 대상의 업무 검증 기동 경로는 실행 전 확인 필요 |
| (가-2) 보호 신원 가변화·UI recreate | 승인 manifest의 보호 대상 목록, 고정된 실행 profile 선택, 자원 관찰/비교·추출 출처 계약 변경. UI recovery는 재사용하고 target 생성 충돌 검사·잠금·증거/지문 범위 보완 | 기존 UI 서비스는 별도 승인된 종료가 필요하고 UI 전체를 history에 보관. 새 UI를 검증 대상으로, 이전 UI와 기존 A를 보호 대상으로 명시. 기존 A를 새 UI에 묶거나 manifest를 복사해 우회하지 않음 | D37 원안의 UI 재생성 대상에 맞지만 보호 신원/실행 profile 변경은 별도 설계·구현 승인이 필요. UI 종료·재생성·보호 입력 생성 및 새 대상 실행은 별도 승인. 인증서 연장은 없음 | **10~16시간 / 14~22시간**. 구현 6~9 + 단위/합성 회귀 3~5 + 최종 지문/검토 보완 1~2. 실제 대상 준비·검증 4~6을 더함 | 대안. 보호 입력·출처·실행 profile·다중 보호 관찰이 함께 바뀌어 검토와 부정 사례가 많음. 더 작은 변경이 필요한 현재 목적에는 우선 권고하지 않음 |

**권고는 (가-1), 결정은 사용자 몫이다.** 보호 신원 고정값·A 실행 경로를 유지하면서 필요한 대상 수명 관리만 추가할 수 있기 때문이다. 다만 아래의 생성 전 차단·잠금/실패 증거는 생략 가능한 편의 기능이 아니라 새 변이 경로에 필요한 최소 보호다. (가-1)을 이미 채택한 것처럼 D37 또는 제품 계약을 변경하지 않는다.

### (가-1) 변경 범위·재사용과 실행 계약 — Codex 제안

1. **고정된 A 전용 진입점:** `admin-access-cli.ts`에 diagnose/recover-stop/recreate만 추가하는 안이다. prepare/status와 A 대상 고정은 유지하고 serve/up/임의 경로/임의 endpoint는 받지 않는다. 새 관리 진입점에도 기존 NODE_OPTIONS 존재 거부를 적용하고, 후속 Node 검사/실행은 `env -u NODE_OPTIONS` 조건을 따른다. `createRecoveryTarget`의 경로·history 선택을 승인된 두 종류(UI/A)로만 한정한다. 제안 보관 경로는 `.local/admin-access-integration-history/<UUID>/target`이며 UI의 기존 `.local/ui23-review-history` 동작은 유지한다. `target-scope.ts:validateAdminAccessMarker`를 inspect·변이 직전에도 적용하고, old manifest의 `assertProtectedTarget` 대조 없이 A 대상에 정지/보관하지 않는다.
2. **기존 보관 구현 재사용:** `recovery-target.ts:createRecoveryTarget.inspect/stopContainers/archive`의 소유·mount/network/volume 확인, private tree fingerprint, rename, receipt planned→archived, 이동 후 hash를 재사용한다. `recovery.ts:runRecovery`의 STOP/RECREATE TTY 문구·지문 재대조·전체 보존·새 token/project 검사도 재사용한다. `approval.ts:confirmRecovery`의 안내는 A 전용일 때 “A PG/S3만, UI/API/Worker/launchd 조작 없음”을 명확히 하는 범위에서 보완한다. `errors.ts:recoveryFailure`의 보관 경로 허용식을 두 고정 history 종류로만 확장한다. 임의 archive 경로를 허용하지 않는다.
3. **runtime·잠금 차단:** A 전용 관리에는 UI `launcher.ts`를 연결하지 않는다. A 경로의 runtime.json/control.sock/serve.lock가 발견되면 소유 API라고 추정하지 말고 STOP한다. recovery의 기존 tree fingerprint가 이 표식 일부를 제외하므로 A 경로에서는 별도 존재 검사를 해야 한다. 오래된 workspace/command 잠금이나 불명확한 표식도 STOP이며 자동 삭제·해제 절차는 만들지 않는다. A 실행(`admin-access-run.ts`), 추출(`admin-access-protected-manifest.ts`), 관리 CLI가 **workspace → 대상 command** 순서를 공유하도록 최소 보완한다. 이동 작업은 대상 command.lock 부재를 외부 잠금 안에서 확인하고 이동 중에는 새 A/추출이 시작하지 못하게 한다. 남겨야 하는 command.lock은 보존하고 잠금 실패·미종료 작업 상태에서 다음 단계로 넘어가지 않는다. UI의 별도 서비스는 재시작하거나 제어하지 않는다.
4. **새 대상의 비중첩 검사:** `target.ts:createState`와 `bootstrap.ts:createReviewBootstrap.prepare`의 최소 주입 계약을 추가해 admin-access 생성에서 보호/이전 A 신원을 반드시 제공하게 한다. UUID/project·세 포트가 보호 manifest와 이전 A의 token/project/모든 포트와 겹치면 **디렉터리/state·볼륨·컨테이너 생성 전에 STOP**한다. 무작위 충돌 확률이나 freePort 결과만 믿지 않고 누락된 보호 입력도 거부한다. systemId는 새 PG에서 실제로 얻은 뒤 보호/이전 A와 비중첩을 다시 확인하고 `bootstrap.prepare`의 prepared=true 저장 전에 통과해야 전체 준비 완료로 인정한다. 초기 빈 systemId로 이 검사를 완료했다고 보지 않는다. TOCTOU로 포트 점유가 달라지면 부분 실패를 남기고 자동 재시도하지 않는다.
5. **보호 식별값 승인·추출:** 보관 전 A 전용 state/scope/protected-target의 신원·출처·해시를 승인된 읽기 범위에서 확인해 생성 차단용으로 메모리에 유지한다. 옛 디렉터리의 state·manifest·인증서·감사/복구 증거는 통째로 보관하고 새 대상에 복사하지 않는다. 새 A prepare 후에는 **별도 승인된 기존 추출기**로 변경하지 않은 `.local/ui23-review/state.json`에서 새 `.local/admin-access-integration/protected-target.json`을 exclusive 생성한다. 이 읽기는 source의 소유/0600·비링크·크기/변경 검사와 token/project/systemId/ports 추출에 한정하고 보고에는 결과 코드·해시만 남긴다. 원문 파일은 비밀값도 포함하므로 UI state를 읽는 실행 자체의 승인이 필요하다. 기존 CA 만료 여부와 관계없이 JSON 식별값만 읽고 UI DB·API·인증서 키는 조회하지 않는다. 새 추출 결과가 승인된 고정 보호 신원/보관 전 입력과 다르거나 파일이 이미 있으면 STOP, 덮어쓰기·과거 manifest 복사는 금지한다. 추출/대조 전에는 A를 실행하지 않는다.
6. **보호 관찰과 실패 처리:** 관리 동작 전후 고정 보호 project·launchd의 이름/ID/상태·presence를 비교하고 조회 불가/차이는 STOP한다. A 전용 정지는 승인된 자기 컨테이너 상태만 달라질 수 있으므로 전체 자원 비교를 무조건 MATCH로 만들지 않는다. 관리 단계의 보호 그룹 비교를 명시하고 기존 A 실행의 `compareResources` 전체 비교는 유지한다. 새 A 생성 전후에는 보관된 옛 A 자원이 그대로인지도 같은 옛 scope로 확인한다. 새 자원은 의도된 생성 결과로 따로 소유를 확인한다. 관찰은 서비스 내용 불변이나 두 관찰 사이의 일시 변경까지 보증하지 않는다. 실제 mutation 결과·archive 위치/receipt hash·단계/종료·보존 결과는 정제된 증거로 남기며 증거 저장/관찰 실패 시 다음 생성/검증을 진행하지 않는다. 보관 뒤 실패하면 옛 archive와 새 부분 대상을 함께 남기고 삭제·rollback·자동 prepare를 하지 않는다.

**(가-1) 수정 후보 요약:** `admin-access-cli.ts`, `recovery-target.ts`, `target.ts`, `bootstrap.ts`, `admin-access-run.ts`, `admin-access-protected-manifest.ts`, `admin-access-support.ts:evidenceSourcePaths`, `errors.ts:recoveryFailure`, `approval.ts:confirmRecovery` 및 관련 회귀. `recovery.ts/recovery-policy.ts/workspace.ts/files.ts/target-scope.ts/admin-access-resources.ts`는 재사용 기본이며 필요한 좁은 주입·관찰 helper 변경이 생기면 diff·r5에 포함한다. 고정 보호 신원 parser/assert와 감사 SQL·업무 규칙은 바꾸지 않는다. 제안된 함수/인자 배치는 설계 검토 대상이며 이번에 구현하지 않았다.

### (가-2) 변경 범위·재사용과 보호 계약 — 대안 설계

- **실행/보호 신원 분리:** `admin-access-run.ts:runAdminAccess`와 네 감사 진입점은 승인된 **새 UI profile**을 고를 수 있도록 최소 변경한다. `safeEvidenceCommand`·사용법·소유 검사까지 검토하고 임의 경로/환경변수로 대상을 우회하게 하지 않는다. `target.ts`의 UI/A scope 검사는 유지하며 UI state를 A state로 복사하거나 scope 표식을 임의 채택하지 않는다.
- **가변 보호 입력:** `admin-access-protected.ts:protectedManifest/parseProtectedManifest`, `admin-access-support.ts:assertProtectedTarget`, `admin-access-resources.ts:captureResources/compareResources`를 승인된 보호 목록에 맞춰 변경한다. 보호 대상은 **보관된 이전 UI와 기존 A**이며 새 UI 자신을 보호 입력으로 넣지 않는다. 승인 때 확인한 출처/신원·보관 receipt에 묶인 제한된 추출 입력을 사용하고, 임의 JSON을 신뢰 근거로 간주하지 않는다. 목록의 token/project/systemId/세 포트와 새 실행 대상이 모두 비중첩이어야 한다. 각 보호 그룹의 관찰·presence와 기존 고정 launchd label을 증거에 남기고 차이/불가는 STOP한다. 보호 목록의 누락·중복·자기 참조를 거부한다.
- **추출 출처 변경:** 기존 추출기는 새 UI state를 읽으면 새 실행 대상을 보호 대상으로 오인한다. 따라서 `admin-access-protected-manifest.ts`의 출처/목적지 계약을 별도 검토한다. 기존 UI 보관 receipt와 승인된 이전 UI·A 신원에서 제한된 필드만 새로 추출해 새 UI용 보호 입력을 exclusive 생성하는 경로가 필요하다. 전체 state/기존 manifest 복사·보호값 강제 변경은 하지 않는다. archive UUID와 출처 해시/소유가 승인 대상과 다르면 STOP한다.
- **보관 재사용·영향:** 기존 UI `cli.ts`·`recovery-target.ts`·`recovery.ts`의 history·receipt/hash·TTY·잠금 로직은 재사용한다. 실행 중인 62550 환경은 [기존 종료 절차](../39_LOCAL_USER_TEST.md)에 따른 별도 승인 후 launchd 재시작 관리 해제·종료 확인과 소유 PG/S3 정지를 거쳐야 한다. UI·A/B/C 자료는 이전 UI history와 Docker 자원으로 보존한다. 기존 A 대상은 건드리지 않고 보호 목록으로 관찰한다. 새 UI의 `target.connect`가 요구하는 S3 포함 UI 인증서 검증도 완화하지 않는다. 새 UI 생성 전 비중첩·이동/추출 경쟁 차단과 부분 실패 보존은 (가-1)과 같은 수준으로 보완한다. 고정 보호값을 풀기만 하는 구현은 허용하지 않는다.
- **승인·회귀·r5:** D37의 UI recreate 대상에는 맞지만 가변 보호 목록·실행 profile·추출 출처·자원 증거 형식까지 새 검토가 필요하다. 위 파일 및 `cli.ts`의 연결 변경, 관련 tests·최종 MVP-03 소스를 r5에 포함한다. 잘못된 profile·임의 경로·manifest 자기 참조·이전 UI/A 한쪽 누락·포트/신원 충돌·목록 교체·archive 출처 불일치·launchd 상태 변경을 부정 사례로 추가한다. UI 원래 경로 회귀와 (가-1)의 보관/잠금/실패 사례도 유지한다. 관리자 IP나 범용 B/C 기능을 함께 구현하지 않는다.

### 회귀·실제 검증·r5 범위

**구현 승인 후 단위/합성 검사 계획 — 이번에는 미실행:** 기존 `recovery.test.ts/recovery-target.test.ts/recovery-policy.test.ts`에 A/UI 경로 분리, 만료 대상의 정지/보관 가능, UI 잘못 지정 거부, TTY 거부·승인 사이 지문 변경·소유 불일치·symlink/hardlink/권한·archive hash/receipt 오류·prepare 실패 후 자료 보존을 추가한다. `target-scope.test.ts/bootstrap.test.ts/safety.test.ts`에는 보호/옛 A token/project/교차 포트 충돌 및 보호 입력 누락 시 쓰기 전 STOP, systemId 후검사, 새 UUID/키/TLS·기존 데이터 비복사를 추가한다. `admin-access-run.test.ts/admin-access-lifecycle.test.ts/admin-access-protected.test.ts`에는 외부 잠금 순서·A/추출/보관 동시 시도 차단·남은 lock 보존·신원 추출 변화·중복 목적지를 추가한다. `admin-access-resources.test.ts/admin-access-preflight.test.ts`에는 보호 UI exited/unloaded·UI 인증서 미조회, A CA/PG 만료·A PG 정지·보호 상태 변경/조회 실패를 구분한다. `errors.test.ts`는 A history 오류 경로의 제한된 공개와 비밀 비노출을 확인한다. A용 runtime 표식은 소유 판정 없이 무조건 중단하는 사례를 포함한다.

fake Docker/launchd transport와 임시 합성 파일로 위 로직·순서·부정 사례를 검사할 수 있다. **실제 Docker 연결·권한·소유·정지 결과·mount/volume·TLS·추출·원장/감사/경합·보존은 단위 검사로 통과 처리할 수 없다.** 검토된 최종 소스가 준비된 뒤 별도 승인된 새 대상에서 ledger와 필요한 check/races/isolation을 수행한다. 새 ledger에 누락/드리프트가 보이면 임의 C·원장 수동 보충으로 통과시키지 않고 STOP한다.

**MVP-04 업무 검증 경계:** 이 설계는 감사 도구의 대상 준비를 해결한다. 환자/질문지/방문/사진·실제 HTTP/브라우저·파일 권한 검증까지 A 결과만으로 완료하지 않는다. (가-1)의 새 A에는 api/auth/storage 설정이 생성되지만 전용 관리 CLI는 API/Worker를 시작하지 않는다. MVP-03의 검토된 최종 기동 경로가 이 새 대상에 연결될 수 있는지 확인하고 업무 검증 기동/종료 범위를 별도 실행안에 둔다. 기존 62550 launcher를 새 A용으로 돌려 쓰지 않는다. 추가 런처 개발이 필요하면 자동 범위 확장하지 말고 미해결 항목·시간을 재산정한다.

**r5 제안 범위:** r1~r4는 보존하고, 최종 MVP-03 소스와 도구가 모두 검토된 뒤 r5를 새로 준비한다. 기존 r4 59파일과 최종 SQL/역할 migration 목록, 수정/의존한 `admin-access-cli.ts`, `bootstrap.ts`, `recovery.ts`, `recovery-target.ts`, `recovery-policy.ts`, `approval.ts`, `workspace.ts`, bootstrap이 실제 호출하는 `db/postgres/tools/migrate.ts` 및 위 관리/추출/생성 파일과 관련 회귀를 포함한다. MVP-03의 실제 변경·실행 의존 파일(설정 loader·API/Worker entry/composition·ingress·빌드 정의·계약/lockfile 등)도 빠짐없이 포함하고 목록을 리뷰 시 확정한다. `evidenceSourcePaths`는 현재 관리 CLI/보관 모듈을 포함하지 않으므로 실제 증거 해시와 r5가 같은 범위를 고정하도록 최소 보완한다. private state/manifest·비밀값 자체는 Git 지문에 넣지 않고 실행 대상/manifest hash·승인 지문으로 별도 연결한다. 소스·Node 버전·실행 경로가 바뀌면 과거 MATCH를 재사용하지 않는다.

### 작업 순서·Docker 시점·승인

| 순서안 | 장점·조건 | 제안 |
| --- | --- | --- |
| 순차 | MVP-03 구현/검토 → 승인된 하위안 구현·단위/합성 회귀/검토 → 최종 결합 검토·r5 → Docker 연결 확인/필요 복구 → 실제 대상 소유/잠금 확인 → 승인된 정지·전체 보관·새 대상 준비/추출 → 실제 유효기간 내 MVP-04. 감사 계약 변경을 최종 제품 소스에 맞춰 한 번 고정 | **권고.** 문서 검토·하위안 승인 및 각 구현 요청이 먼저 필요. 지금 순차 구현까지 승인된 것은 아님 |
| 병행 | 변경 파일이 다르다는 사실만으로 충분하지 않음. 공통 설정/Auth 계약·lockfile·SQL·target의 소유 담당을 정하고 독립 작업 사본에서 변경한 뒤 결합 회귀·검토해야 함. 같은 파일 동시 수정 금지, r5는 양쪽 확정 뒤 생성 | 선택 가능성만 제시. 작업 조정/통합 비용이 있어 현재 시간 추정에서 기간 단축을 약속하지 않음. 이번에는 병행/하위 에이전트 실행 없음 |

**Docker는 실제 검증 준비 시점까지 미룰 수 있다.** 순수 로직/주입 transport의 단위·합성 검사에는 실제 Docker가 필요 없고, (다)는 하지 않으므로 11-17 추정 만료 전에 A를 살려 둘 이유도 없다. 다만 MVP-03의 승인된 검사가 실제 Docker 이미지 기동·연결을 요구하면 그 검사 전에 연결 작업을 앞당겨야 하며, Docker가 필요한 검사를 생략하거나 통과로 표시하지 않는다. 연결을 미루면 환경 문제 발견도 늦어지는 비용이 있다. 실제 생성 직전에는 연결 정상·소유·공간·잠금·승인을 먼저 끝내고, r5 고정/검토 대기 중에는 새 7일 대상을 만들지 않는다.

**만료된 옛 A 보관 시점:** 소스·도구 검토 및 r5 후, Docker 연결을 확인하고 실제 검증이 가능한 때다. 만료만으로 미리 정지/보관하지 않는다. 승인된 A 전용 소유 진단에서 만료가 유일한 경고이며 소유/잠금/보존 조건이 맞으면 기존 recovery처럼 DB 접속 없이 정지/보관할 수 있게 설계한다. 다른 warning/불일치는 자동 허용하지 않는다. 켜져 있는 A PG/S3의 graceful 정지는 별도 승인, 이미 정지했으면 정지 명령을 생략한다. 보관·새 대상 생성/최신 migration·합성 bootstrap 쓰기·보호 UI state 재추출·새 대상 감사/업무 실행은 각각 구체 범위로 승인받고 정확한 TTY/전체 지문을 다시 대조한다. 엔진 시작이 필요하면 과거 OrbStack 시작 때 Supabase 11개가 자동 재개된 영향까지 승인안에 포함한다. (가-1)은 UI/launchd 정지를 요청하지 않는다.

**사용자 승인 대기:** (가-1)/(가-2), D37 대비 대상 범위, 구현 파일/회귀·r5 범위, 순차/병행 및 Docker 시점의 설계 승인이다. 그 뒤 구현은 별도 요청이고, 실제 파일/환경/DB 읽기·쓰기·정지·생성은 실행 직전 대상과 지문을 갖춘 별도 승인이다. 새 대상은 기존 인증서의 연장/갱신이 아니라 별도 UUID·키·7일 TLS로 생성하며 옛 인증서·자료는 그대로 보존한다. 범용 B/C·N-6·D-4·관리자 IP·새 제품 기능·인증서 갱신 기능은 제외한다.

시간은 [최신 재산정](2026-11-05-remaining-work-plan.md#mvp04-method-a-plan-20261113)의 (가-1) MVP-04 **10~16시간**, 전체 기본 **28~47시간**, 예비 포함 **34~57시간(6시간/일 기준 약 6~10작업일)**을 조건부 권고 기준으로 삼는다. 하위안 미결정·환경/업무 기동 경로 미확인 상태의 추정이며 확정 납기가 아니다. MVP-02는 방법 선택 완료와 별개로 실제 접근/소유·실행 조건이 남아 IN_PROGRESS, MVP-04는 설계만 작성·구현/실제 검증 미실행이다. Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시를 유지한다.

**이번 정적 검사·보존 확인:** 요청문 기준 HEAD `20467a716032009b1f226e59522e080607adb80c`, status 98항목·SHA-256 `ba349148450031b3ef00c9e3d2084ef97fb478d2d4ff21fb855a9919552ca23d`, 849파일 중 네 문서 제외 845파일 집계 `ad303ba734440f363995c59c4a34d165cded7a4f460b5aaf64e6128dd8e6ef1b` 및 네 문서 개별 시작 해시가 일치한 뒤 수정했다. 작업 후 같은 HEAD/status/파일 수/845파일 집계와 네 문서의 기존 전체 내용 해시가 일치했다. 추적 문서 3개의 `git diff --check` 종료0, 미추적 감사 문서 포함 줄 끝 공백0건·링크/앵커 오류0건, 스테이징0을 확인했다. 집계는 요청문의 `경로 + NUL + 파일 SHA-256 16진 + LF` 방식이다. 이번에는 최신 절만 추가했으며 코드·SQL·도구·r1~r4·새 파일·환경/진단/실행·Node·테스트/빌드·커밋/푸시 작업은 하지 않았다.

<a id="mvp02-resource-diagnosis-20261113"></a>

## MVP-02 자원 조회 진단·조건부 검증 경로 · 2026-11-13

**읽기 전용 진단·경로 권고 기록 / 실제 검증 대상의 접근·소유 조건은 미확인 / A STOP 유지.** MVP-01 재검토는 사용자 전달 결과로 통과(P2-1·P3-1~3 해소, 새 발견 없음)라고 기록한다. 이번 에이전트가 그 재검토나 당시 검사를 직접 수행한 것은 아니다. 아래 기존 A 실행 기록은 그대로 보존하며 이번에 A를 재실행하지 않았다.

**문서 보완 회차:** Claude의 “필수 보완 후 재검토”(P2·P3 세 건)는 사용자 전달 결과다. 아래 진단 관찰·명령 표는 직전 회차 기록을 보존하며 이번에는 다시 실행하지 않았다. 이번 직접 확인은 소스·문서·Git 정적 대조뿐이다. 검증 방법은 사용자가 정하며 Codex는 아래 선택지를 비교하고 구현·선택하지 않는다.

### 관찰 사실·추론·미확인

- **소스 확인:** `admin-access-run.ts`는 A 전용 `.local/admin-access-integration`의 state/보호 manifest 확인 후 `RESOURCE_BEFORE`에 들어간다. `admin-access-resources.ts`의 순서는 검수 project 컨테이너(label, 기록 ID) → network → volume → 보호 project 같은 항목 → 고정 launchd label이다. `commands.ts`의 각 Docker 호출은 먼저 `docker context inspect --format '{{.Endpoints.docker.Host}}'`로 주소를 얻고, `localDockerEndpoint`로 로컬 Unix 소켓만 허용한 뒤 `docker --host <확인된 로컬 소켓> ...`를 실행한다. 자식 환경은 PATH/HOME만 전달한다.
- **오류 변환:** 하위 명령 오류는 `commandFailure`에서 `UI23_COMMAND_FAILED`와 제한된 원인 코드로 변환되지만, 자원 조회의 `query`가 이를 원인 없이 `ADMIN_ACCESS_RESOURCE_QUERY_FAILED`로 다시 치환한다. 주소 검증 실패도 이 catch를 지난다. 행 파싱 오류는 별도의 `ADMIN_ACCESS_RESOURCE_INVALID`다. 따라서 과거 STOP의 오류만으로 context 조회·실제 Docker 조회·launchd 중 어느 명령이 실패했는지 복원할 수 없다.
- **이번 직접 관찰:** context 주소 조회는 성공했고 로컬 Unix 형식을 통과했다. 문서로 식별된 보호 project `outfoot-ui23-5991dbcf`의 제한된 컨테이너 조회는 샌드박스 안과 정식 권한 절차로 실행한 밖에서 모두 종료1이었다. 오류 분류는 `CONNECT_FAILED / SOCKET_ENOENT`였고, 밖에서 해당 소켓 경로의 존재 확인도 `ENOENT`였다. 현재 설정된 경로로 Docker에 연결할 수 없음을 확인했다. 원문 주소·stderr·환경·inspect·자격정보는 출력하지 않았다.
- **추론:** 현재 실패는 컨테이너 유무/상태를 반환하기 전의 Docker 연결 단계에 있다. 현재 오류를 샌드박스 권한만의 문제나 SQL/0014 문제로 설명할 근거는 없다. A와 같은 command transport이므로 A 또는 새 대상 생성도 이 연결 조건이 해결되기 전에는 진행할 수 없다.
- **미확인:** 소켓 부재의 상위 원인(엔진 중지, 오래된 로컬 context/경로 등), 과거 A 실행 당시의 정확한 하위 명령·원인, A 전용 project/컨테이너 식별값과 상태, 보호 PG/S3·launchd 상태, 실제 인증서 유효기간, 원장·0014 적용 여부는 확인하지 않았다. 이번의 연결 실패를 과거 A의 정확한 원인이나 엔진 중지 확정으로 소급하지 않는다. 소켓 부재는 대상 컨테이너/네트워크/볼륨 부재의 증거도 아니다.

### 수행한 최소 진단

아래 Docker 자식 명령은 코드와 같은 PATH/HOME 환경으로 실행했다. Python 표준 라이브러리의 일회 인라인 호출로 stdout/stderr를 메모리에서 제한된 필드로 분류했고 파일을 만들지 않았다. 각 자식 명령 제한은 15초였으며 시간 초과는 없었다. Node 명령은 실행하지 않았다. 표의 종료 코드는 Docker 자식 기준이고, 보고용 Python 호출은 모두 종료0이다.

| 명령·범위 | 실행 위치/횟수 | 종료 코드 | 비밀값을 제외한 결과 |
| --- | --- | --- | --- |
| `docker context inspect --format '{{.Endpoints.docker.Host}}'` | 샌드박스 안 2회, 밖 1회 | 모두 0 | 로컬 Unix 소켓 형식. 주소는 출력하지 않음 |
| `docker --host <위 로컬 주소> container ls --all --no-trunc --filter label=com.docker.compose.project=outfoot-ui23-5991dbcf --format <id/name/state/project만>` | 샌드박스 안 2회 | 모두 1 | 최초 COMMAND_FAILED 분류 후 동일 범위에서 오류 분류만 세분화: CONNECT_FAILED / SOCKET_ENOENT |
| 위와 같은 보호 project 컨테이너 조회 | 정식 `require_escalated` 절차로 밖 1회 | 1 | CONNECT_FAILED / SOCKET_ENOENT. 권한 밖에서도 실패 |
| 위 주소가 가리키는 소켓의 `stat` | 위 권한 절차 안 1회 | 시스템 호출 ENOENT | 해당 경로 없음. 내용 읽기 없음 |

**분류명 출처·기준 보완:** `COMMAND_FAILED`, `CONNECT_FAILED`, `SOCKET_ENOENT`는 직전 회차 일회성 Python 호출이 붙인 임시 보고 이름이며 저장소 도구의 코드가 아니다. 대화에 남은 실행문을 정적으로 확인했다. 첫 호출의 `COMMAND_FAILED`는 종료 코드가 0이 아니면서 소문자 stderr에 `permission denied`/`operation not permitted`, `connection refused`, `cannot connect`/`is the docker daemon running` 중 어느 분류 조건도 맞지 않을 때의 나머지 분류였다. 후속 호출은 소문자 stderr에 `failed to connect`가 있으면 `CONNECT_FAILED`, `no such file or directory`가 있으면 `SOCKET_ENOENT`를 각각 붙였으며 두 표시는 함께 나올 수 있다. 별도 소켓 `stat`의 `ENOENT`는 `OSError.errno == 2`로 분류했으므로 stderr 문자열 분류와 구분한다. 저장소 `tools/ui-review/errors.ts:33-37`의 category는 COMMAND_TERMINATED·DOCKER_UNAVAILABLE·DOCKER_IMAGE_MISSING·PORT_IN_USE·PERMISSION_DENIED이고, :34는 `cannot connect to the docker daemon` 또는 `is the docker daemon running`을 DOCKER_UNAVAILABLE로 분류한다. `admin-access-resources.ts:49`에서 이 정보가 공통 오류로 치환된다. 원문 stdout/stderr 증거 파일을 남기지 않았으므로 저장소에 남긴 진단 결과는 위 문서 표뿐이며, 문서만으로 원문을 독립 재검증할 수 없다. 이번에 분류 기준 확인을 위해 명령을 재실행하지 않았다.

A 전용 project는 공개된 기존 문서에서 식별하지 못했으므로 추정하거나 전체 project 목록을 조회하지 않았다. 이번 조회는 **보호 project를 이용한 공통 연결 경로 진단**이며 A의 원래 대상 조회 재현이나 전체 자원 snapshot이 아니다. 공통 소켓이 없어서 network/volume·launchd 조회는 추가하지 않았다. API/DB/S3 연결도 하지 않았다.

### 권고 경로와 다음 실행 조건

**최신 기준: 기존 recreate는 새 UI 대상을 만드는 기능이고, 그 새 대상에서 감사 검증을 실행할 기존 진입점은 없다.** 이전의 “새 대상 직접 검증” 권고를 실행 가능한 경로 선택으로 확정하지 않는다. D37 17번의 연장 금지·보존 원칙은 유지하고, Docker 연결 해결 다음에 **검증 방법 사용자 결정**을 둔다. 범용 B/C 도구 고도화는 후속으로 유지한다. MVP-04 실행에 필요한 최소 변경 또는 수동 절차는 사용자가 정할 사항이다.

**직접 확인한 네 사실(줄 번호는 수정하지 않은 소스 기준):**

| 사실 | 소스 근거·한계 |
| --- | --- |
| a. 보호 대상과 추출 출처가 고정됨 | `tools/ui-review/admin-access-protected.ts:15-16`은 project `outfoot-ui23-5991dbcf`와 62550/62551/62552를 고정 검사한다. `admin-access-support.ts:23`도 같은 신원 계약이며 `admin-access-resources.ts:8`은 보호 project·launchd label을 고정한다. 추출기 `admin-access-protected-manifest.ts:15`는 `.local/ui23-review/state.json`만 읽는다. `recovery-target.ts:42,80`의 경로 제한/이동과 `recovery.ts:21`의 새 project 요구 때문에 recreate 뒤 그 경로에서 재추출하면 새 project는 고정 검사와 맞지 않는다. destination manifest가 이미 있으면 `admin-access-protected.ts:40`에서 EXISTS로 더 먼저 차단된다. |
| b. 네 감사 도구는 A 전용 경로로만 실행됨 | `admin-access-ledger.ts:15`, `admin-access-check.ts:16`, `admin-access-races.ts:10`, `admin-access-isolation.ts:9` 모두 `runAdminAccess`를 호출한다. `admin-access-run.ts:128`의 `createReviewTarget('admin-access')`와 `target.ts:20`이 `.local/admin-access-integration`을 선택한다. 새 UI 대상의 감사 검증으로 전환하는 기존 인자는 없다. |
| c. A 전용 대상의 보관·재생성 명령이 없음 | `admin-access-cli.ts:11`은 prepare/status만 허용한다. `target.ts:36-38`은 이미 있는 대상 디렉터리를 거부하고 `recovery-target.ts:42`는 UI 경로만 허용하므로 기존 CLI로 A 전용 대상을 보존하며 재생성할 수 없다. `target.ts:64-65`의 인증서는 두 종류 대상 모두 7일이다. 이 문서의 아래 “F-1~F-3과 후속 순서” 이력에는 **2026-11-17 18:22 KST 추정**이 있으나 A 사전점검은 미도달이므로 실제 A 전용 CA/PG 만료는 미확인이다. UI 기록의 **11-16 08:47:58 KST**와 구분하며 인증서를 열지 않았다. |
| d. MVP-03 변경 파일에 따라 r4 재사용 불가 | 현재 MVP-03이 파일명으로 명시한 배포 7파일·문구 3파일은 r4 59개 목록과 직접 교집합 **0개**다. 다만 범주로 적힌 Auth/PostgreSQL 어댑터는 r4의 `auth/config.ts`, `auth/pool.ts`, `auth/runtime.ts`, `src/index.ts`, `postgres/pool.ts`, `postgres/stores.ts` **6개**와 겹친다(r4 JSON :51-56). 요청문의 추가 후보 `apps/api/src/auth.ts`, `packages/contracts/src/index.ts`, `package-lock.json`도 r4 :19,48,42에 있다. 요청문 후보 7개는 모두 r4에 있지만 실제 변경은 미정이다. `auth/index.ts`는 없고 `packages/server-adapters/src/index.ts`로 해석했다. 포함 파일 하나라도 바뀌면 기존 r4 MATCH를 재사용하지 않고 새 지문/검토가 필요하다. |

**되돌아가기 제한의 정확한 의미:** recreate 승인은 **고정 UI 경로에서 재추출부터 수행하는 기존 A 승인 경로로 코드 변경 없이 되돌아갈 수 없게 만드는 선택**이다. 기존 manifest는 history로 옮겨진 옛 UI 대상을 가리키며 새 UI 대상을 보호·검증하는 입력으로 바뀌지 않는다. 다만 `admin-access-run.ts:59,132`는 이미 있는 A 전용 manifest를 읽고 UI state를 다시 추출하지 않으므로, “recreate만 하면 모든 기존 A 실행이 기술적으로 불가능해진다”는 결론까지는 소스가 뒷받침하지 않는다. 기존 manifest 재사용의 승인·소유 근거와 A 전용 TLS/자원 조건은 미확인이다. 이 가능성을 승인된 복귀 경로로 간주하지 않고 state/manifest를 복사·변조하지 않는다.

**변경 필요성 구분:** A 전용 필수 인증서가 만료돼 새 대상을 써야 하면 현존 진입점으로는 부족하므로 최소 도구 변경 또는 새 수동 절차가 필요하다. r4 소스 해시 변경만 일어난 경우에는 새 검토·지문은 필수지만, 그 자체가 도구 수정 필요성을 증명하지는 않는다. 기존 도구가 최종 소스를 검증할 수 있는지는 변경 영향 검토로 판정한다. 어느 경우도 새 검토 없이 과거 성공/지문을 재사용하지 않는다.

**사용자 선택지 비교:** A 자체는 ledger 읽기 판정이고 로그인 행위·경합 재현은 check/races/isolation 쪽의 범위다. 아래 동등성 비교는 A 원장 증거와 MVP-04에 남은 실제 감사·경합 요구를 나눠 평가한다. 추가 시간은 코드 규모에 따른 Codex의 조건부 추정이며 확정 납기가 아니다. (다)는 선행 진단 선택일 뿐 최종 MVP-04 방법을 대체하지 않는다.

| 선택지 | 변경 범위·필요 검토 | 증거의 동등성 | 보존 영향 | 추가 실작업 추정·근거 | 위험·미확인 |
| --- | --- | --- | --- | --- | --- |
| (가) 기존 감사 도구 최소 수정 | `admin-access-{protected,support,resources}.ts`의 고정 보호 식별 계약, `admin-access-run.ts`·`target.ts`의 실행 대상 선택 또는 `admin-access-cli.ts`·`recovery-target.ts`·`recovery.ts`의 A 전용 보관·재생성 중 필요한 최소 조합과 관련 회귀를 설계. 보호값만 가변화해도 새 UI 대상 실행 문제가 저절로 해결되지는 않음. 최종 diff·부정 사례·정리/보존 검토 및 새 지문(r5 등) 필요 | 보호 대상 격리·원장/checksum·로그인 감사·경합에 기존 검증 로직을 재사용할 여지가 가장 큼. 대상 선택 변경 후 같은 검사·실패 차단이 유지됨을 실제로 입증해야 동등 | 옛 UI/A 전용 대상과 자료를 보존할 보관 경로·소유/정지 계약 필요. A 전용 재생성을 택하면 D37의 기존 UI recreate와 다른 범위이므로 별도 사용자 승인 필요 | **추가 6~12시간**: 범위 설계 1~2, 최소 구현 3~6, 관련 회귀·검토 보완 2~4. 실행 검토 대기·환경 복구·MVP-04 본 검증 제외 | 정확한 최소 조합 미정. 보호 범위 누락·대상 혼동·복구 결함 위험. 범용 B/C 개발로 확대하지 않음 |
| (나) 새 대상 수동 검증 절차 | 기존 제품/SQL을 바꾸지 않고 SQL·HTTP 명령, 역할/신원 확인, 복수 세션 순서, 증거 수집·중단/정리 조건을 담을 최소 절차서 준비. Claude 검토와 최종 소스/SQL/절차 지문(r5에 준하는 별도 근거) 필요. 이번에는 절차서 생성 안 함 | 격리·원장/checksum·권한·실제/기본 RC·로그인 감사는 명시된 조회/행위로 검증 가능. 경합은 복수 세션의 순서·대기·완료 조건을 고정해야 함. 순차 SQL·HTTP 확인만으로 기존 경합/주입/정리 증거와 동등하지 않으며 빠진 필수 사례는 보완 전 미검증 | 기존 UI 전체 보존 후 새 대상의 합성 자료만 사용. 옛 A 전용 대상·A/B/C·M06 보존. 기존 recreate 승인 범위는 별도로 필요 | **추가 5~10시간**: 절차 작성 2~4, 경합·실패 재현 설계 1~3, 증거/정리 및 검토 보완 2~3. 대기·환경 복구·본 검증 제외 | 누락·수동 순서 오류·반복 비용 위험. 응답 유실/중단 뒤 정리 등 기존 주입 사례를 재현할 방법과 필수 검증의 동등성은 미확정 |
| (다) 만료 전 기존 A 재실행 | 현행 소스를 유지하고 Docker 연결·기존 대상/manifest·필수 TLS·잠금 확인 및 r4/E-1 재대조 후 A만 별도 승인. 일치하면 코드 수정 없이 가능할 여지는 있으나 실행 가능 여부 미확인 | 기존 A의 읽기 전용 원장/checksum·함수/권한/격리 판정만 추가. check/races/isolation의 로그인 행위·경합 증거가 생기는 것은 아님. MVP-03 이전 소스 결과이므로 최종 MVP-04 대체 불가 | UI recreate를 먼저 하지 않고 기존 대상/manifest를 보존. A의 잠금·증거 파일 쓰기만 별도 승인 범위에 포함 | **추가 1~3시간**: 대상/지문·승인안 점검 0.5~1, A 1회와 결과 판독 0.5~2. 대기·엔진/대상 복구·누락 보완 제외. 이후 최종 검증 준비 시간은 별도 | UI 기록상 11-16 08:47:58 KST 전과 A 전용 대상의 실제 만료 전에 연결/승인을 마칠 수 있는지 미확인. 누락/드리프트·정지·잠금이면 STOP. 최종 검증 방법은 결국 별도 선택 필요 |

**최신 시간 기준:** 기존 MVP-04 **5~8시간**, 전체 **24~42시간(예비 포함 30~52시간)**은 검증 방법을 정한 뒤 다시 산정한다. 위 추가 준비 시간과 기존 추정의 중복 작업을 분리한 뒤 재계산하며 지금 단순 합산하지 않는다. Docker 연결 복구·잠금 문제·승인/검토 응답 대기·추가 결함은 위 범위 밖이다. D37 이하의 기존 표와 산정은 당시 이력으로 보존한다.

1. **최소 추가 확인:** 설정된 로컬 Docker 엔진의 실행 여부와 해당 context 소켓 경로가 실제 설치/실행 경로와 맞는지 확인해야 한다. 엔진 시작·context 변경은 이번 승인 밖이다. `docs/39_LOCAL_USER_TEST.md:20`에는 과거 OrbStack 시작 때 기존 설정으로 Supabase 컨테이너 11개가 자동 재개됐고, :71은 시작 전 다른 서비스의 자동 재개 영향 확인을 요구한다. 엔진 시작 승인안에 이 파급 범위를 포함한다. UI23 compose는 `tools/ui-review/safety.ts:41`의 `restart:'no'`이므로 소스 기준으로는 엔진 시작만으로 보호 PG/S3가 자동 재개되지 않는다. 현재 실제 restart 설정·서비스 상태는 미확인이다. 필요한 조작과 영향을 특정해 별도 승인받고, 해결 후 같은 한정 조회가 성공해야 대상 상태 확인으로 넘어간다. 다른 소켓/도구로 우회하지 않는다.
2. **검증 방법 사용자 결정:** Docker 연결 해결 다음에 위 (가)/(나)/(다)를 비교해 사용자가 방법과 허용 변경 범위를 정한다. 대상 식별에 필요한 추가 읽기 범위도 정하고 최종 결정이 미확인 조건에 달려 있으면 정지·recreate 승인으로 넘어가지 않는다. Codex는 고르거나 구현하지 않는다. (다)를 택하면 기존 소스를 고정한 A만 선행하고 MVP-03 이후 최종 검증 방법은 다시 정한다.
3. **대상 식별·읽기 승인안:** 현재 열지 않은 `.local/ui23-review/state.json`의 project·containers(postgres/s3)·ports와 소유 대조용 token/systemId, 필요 시 A 전용 `.local/admin-access-integration/state.json`의 같은 필드 및 scope 일치를 별도 범위로 특정한다. 식별값 원문/비밀값은 보고에 노출하지 않는다. 인증서는 해당 대상 certs의 ca/postgres/s3 공개 인증서에서 validFrom/validTo/valid만 확인한다. 기존 recovery 내부는 private 파일 전체 해시, 전체 자원 식별 목록 및 소유 후보 inspect를 사용하므로 이번의 한정 메타데이터 승인으로 실행할 수 없다. 그 실제 읽기 범위와 보존 영향을 검토·승인한 뒤 소유·파일/자원 지문을 확인한다. 현재 소유·잠금·정지 가능 여부는 미확인이다. `recovery-policy.ts:31,36`과 `recovery-target.ts:60`의 workspace·command·serve 잠금 표식을 확인한다. 오래된 표식이 있거나 소유/활성 여부가 불명확하면 멈춘다. workspace/command 잠금 또는 runtime 없는 serve 잠금은 UI23_RECOVERY_LOCK으로 recover-stop을 막고, recreate는 serve 잠금 부재까지 요구한다. 로그아웃 등 비정상 종료 뒤 남을 수 있으나 현재 잔존 여부는 미확인이다. 오래된 잠금의 정리 절차는 현재 없으므로 별도 검토·승인이 필요하며 이번에 절차를 새로 작성하거나 강제로 정리하지 않는다.
4. **실행 전 검토:** (가)/(나)의 최종 검증은 MVP-03 최종 소스가 준비된 뒤 source/SQL·대상·검증 명령·정리/보존 범위를 고정한다. (다)의 선행 A는 변경 전 소스·기존 manifest의 출처/해시와 두 대상의 실제 TLS/상태를 별도 승인 범위에서 확인해야 하며 최종 검증으로 대신하지 않는다. 새 대상 직접 검증은 기존 r4의 실행 경로와 다르므로 r4 통과를 그대로 적용하지 말고 별도 검토 근거와 지문을 준비한다. r1~r4는 덮어쓰지 않는다. 검증에는 원장/checksum·함수/권한·실제/기본 READ COMMITTED·로그인 성공/실패 감사·세션/늦은 INSERT/직원 상태 경합 및 기관 경계가 남는다. 범용 B/C 도구 고도화·N-6·D-4는 후속으로 유지한다. MVP-04 실행에 필요한 최소 변경 또는 수동 절차는 사용자가 정할 사항이다.
5. **기존 대상 정지·보존 승인:** 사용자가 (가)/(나)의 실제 검증 방법을 정하고 검토를 마친 뒤에만 해당 경로의 정지/보존 승인을 준비한다. 기존 UI recreate를 택하면 62550 보호 환경에 영향을 주고, 위 의미의 **기존 A 재추출 승인 경로로 되돌아갈 수 없게 만드는 선택**임을 승인안에 명시한다. `com.outfoot.ui23.local-user-test-20261110`가 등록돼 있다면 [기존 종료 절차](../39_LOCAL_USER_TEST.md)에 따라 재시작 관리부터 해제·종료 확인하는 범위를 승인받는다. 다음으로 정확한 소유 컨테이너만 기존 recover-stop/재생성 절차와 승인 지문으로 정지 확인한다. runtime/serve lock 부재·컨테이너 정지·소유 일치가 확인돼야 recreate가 가능하다. 소유가 불명확하거나 오래된 잠금 표식이 있으면 멈춘다. UI23_RECOVERY_LOCK 또는 serve 잠금 잔존으로 진행이 막힐 수 있으며 정리 절차는 현재 없으므로 별도 검토·승인이 필요하다. 불명확한 잠금이나 정지 결과를 강제 정리하지 않는다. 이 단계는 현재 실행하지 않았고 허가된 것으로 간주하지 않는다.
6. **검증 직전 새 대상 생성:** 선택한 방법이 기존 UI recreate를 쓰는 경우에만 아래 절차를 적용하며 (다)에는 적용하지 않는다. 재추출부터의 기존 A 경로로 돌아갈 수 없다는 제한을 확인하고 선택한 검증 방법의 준비·검토를 먼저 끝낸다. 정지 승인과 구분된 recreate 승인 및 정확한 project/전체 지문 재대조·TTY 확인이 필요하다. 기존 `.local/ui23-review` 전체를 private history로 보관하고 archive receipt/hash를 확인하는 기존 동작을 따른다. 경로가 이동되는 보존이며 같은 경로에 기존 설정을 유지한다는 뜻은 아니다. 기존 A 전용 대상·A/B/C 자료·Docker 볼륨/자원·M06 원본/복원·증거는 삭제하거나 새 대상으로 옮겨 쓰지 않는다. 새 UUID/project·자격정보·7일 TLS 및 신원/포트 비중첩을 확인한다. 부분 실패 시 자동 재시도·삭제·복구하지 않는다.
7. **새 대상에서 승인된 실제 검증:** 생성 후 7일 안에 최종 소스의 실제 PG 감사/권한·업무 검증과 정리/보존 증거를 남긴다. 생성 성공만으로 A STOP 해소나 DB 검증 성공으로 처리하지 않는다. 새 대상의 실제 만료일을 확인하기 전에는 유효성을 주장하지 않는다. 기존 기록의 만료는 **2026-11-16 08:47:58 KST**이며 이번에 실제 인증서를 읽지 않았다. 인증서 연장·갱신 기능은 만들지 않는다.

### 이번 범위·후속 영향

MVP-03에는 로컬 Docker 접근을 배포 연결/DB 준비와 분리된 선행 조건으로 명시하고, 소스·실행 검토가 준비된 뒤 7일 대상 생성 일정을 잡아야 한다는 영향만 전달한다. 이번 진단은 Railway 리전·가격·production ingress·준비 상태·원격 연결을 검증하지 않았고 MVP-03 설계/구현을 시작하지 않았다.

이번 정적 대조에서 r4의 59개 소스 해시·HEAD·기존 status 해시가 일치했다. 이는 Node 버전/실행 환경을 포함한 A 실행 승인이나 실제 DB 통과가 아니다. 지정된 세 문서에 최신 기록만 추가하고 이전 STOP·결정·검사 이력을 보존한다. Task23 IN_PROGRESS·M07 원격 미착수·M08 운영 미개시를 유지한다. **MVP-02는 진단·선택지 비교를 수행했으나 검증 방법 사용자 결정·접근/대상 확인·실행 경로 검토가 남아 IN_PROGRESS이며, MVP-04 실제 검증은 미실행**이다.

**직전 진단 회차의 정적 검사·보존 확인(이력):** 지정 문서의 `git diff --check`와 미추적 감사 문서를 포함한 세 문서 줄 끝 공백 검사, 새 내부 링크/앵커 검사를 통과했다. Git 목록의 기존 849파일 중 허용 세 문서를 제외한 846파일의 경로·내용 결합 SHA-256이 작업 시작과 일치하며 제품·SQL·테스트·도구·r1~r4 변경은 없다. 세 문서도 이번 추가 문단을 제외한 기존 내용의 해시가 일치한다. HEAD·status(일반 98항목, `-uall` 110항목)·스테이징0을 유지했다. A/추출/B/C/D/check/races/isolation·DB/SQL·시작/정지·recreate·인증서 생성/갱신·`.local` 자료 열람·62550/API/브라우저·원격·패키지/테스트/빌드·새 파일·커밋/푸시는 수행하지 않았다.

**문서 보완 회차 보존 기준:** 요청문 기준 HEAD `20467a716032009b1f226e59522e080607adb80c`, status 98항목·SHA-256 `ba349148450031b3ef00c9e3d2084ef97fb478d2d4ff21fb855a9919552ca23d`, 849파일 중 세 문서 제외 846파일 집계 `c68044a2106c58135b36c1fa4aba09222785fed5a6beadd7a846fdc494dd2862` 및 세 문서 개별 시작 해시가 모두 일치한 뒤 수정했다. 집계는 정렬한 각 경로에 `경로 + NUL + 파일 SHA-256 + LF`를 이어 해시하는 요청문 방식이다. 이번 보완은 위 MVP-02 절 내부만 수정하고 D37·기존 A STOP 등 뒤의 기록을 보존한다. 작업 후에도 846파일 집계·HEAD·status와 849파일 수가 위 기준과 일치했다. 세 문서의 허용 절 바깥 내용 해시도 일치했다. 추적 문서 2개의 `git diff --check` 종료0, 미추적 감사 문서 포함 세 문서의 줄 끝 공백0건, 내부 링크/앵커 오류0건, 스테이징0을 확인했다. 환경/진단 재실행·Node·DB/SQL·시작/정지/recreate·보호 자료 열람·제품/도구/SQL/지문 변경·새 파일·테스트/빌드·커밋/푸시는 하지 않았다.

## 보호 식별값 추출·승인 A 실행 결과 · 2026-11-13

**추출 1회 성공 / A 1회 실행 후 RESOURCE_BEFORE에서 STOP / DB 판정 미실행.** 이번 사용자 지시는 추출과 읽기 전용 A만 포함한다. 아래 (가) 결정은 이미 기록돼 있음을 확인했으며 다시 기록하지 않았다. B/C/D·check/races/isolation·시작/정지·마이그레이션 적용·재실행은 하지 않았다.

### 선행 조건·명령 증거

- (가) 추가 읽기/제외 범위 기록 확인, r4 `CLAUDE_REVIEW_PASSED` 확인.
- status 98항목·스테이징0, SHA-256 `ba349148450031b3ef00c9e3d2084ef97fb478d2d4ff21fb855a9919552ca23d` 일치.
- 추출 전 E-1, A 직전 E-1 모두 `{"result":"MATCH","differences":[]}`·종료0·stderr0바이트.
- 모든 실행은 저장소 루트에서, 모든 Node 명령은 `env -u NODE_OPTIONS`로 실행했다. 명령을 순차 실행하고 외부 실행 제한은 각 1,200초로 두었다. 도구 내부의 기존 시간 제한은 변경하지 않았다. 시간 초과·수동 중단 신호는 없었다.
- 새 OS 임시 증거 디렉터리: `/private/tmp/outfoot-admin-extract-a-20261113-5u8bwmp4/`(0700, 파일0600). 각 명령의 `.command.json`·`.stdout`·`.stderr`·`.exit`·`.time.json`, 최초 status/r4/문서 사본, 허용 필드만 추린 `a-allowed-summary.json`, 대조 결과 `a-comparison.json`을 보관한다. 기록 후 E-1/status 결과는 같은 디렉터리의 `e1-after-record.*`와 `final-verification.json`으로 확인한다.

### 추출과 A의 결과

추출 stdout은 `ADMIN_ACCESS_MANIFEST_CREATED`, `manifestSha256=b570955c180109ee5a63a92e90e6afae463eda8c1e1529ac458e0fc15885416f`이며 종료0·stderr0바이트다. E-2 표에 기록했다. 보호 state/manifest의 내용·token·systemId를 별도로 열람하거나 출력·기록하지 않았다.

A 프로세스는 종료1, stderr0바이트이며 stdout 요약은 다음과 같다.

```json
{"decision":"STOP","exitCode":1,"evidenceFile":"ledger-evidence-77df2775-41ae-4fe9-9823-f369db5d935b.json","protectedManifestSha256":"b570955c180109ee5a63a92e90e6afae463eda8c1e1529ac458e0fc15885416f","failure":"ADMIN_ACCESS_RESOURCE_QUERY_FAILED","failureStage":"RESOURCE_BEFORE"}
```

`.local`에서는 위 stdout이 지정한 이번 ledger-evidence 파일 하나만 보고용으로 읽고 아래 필드만 옮겼다. 보호 파일·설정·이전 결과를 별도로 읽지 않았으며, 도구 내부의 승인된 대상 확인과 구분한다.

| 허용 필드 | 이번 결과 |
| --- | --- |
| decision | STOP |
| missing | migrations=[], roleMigrations=[] — 원장 검사 전 초기값이므로 누락 없음의 증거가 아님 |
| stopReasons | LEDGER_NOT_COMPLETED, FAILURE_ADMIN_ACCESS_RESOURCE_QUERY_FAILED, CLEANUP_resources_unchanged |
| failure | sqlstate=OTHER, category=OTHER, identifier=ADMIN_ACCESS_RESOURCE_QUERY_FAILED |
| failureStage | RESOURCE_BEFORE |
| stages | LOCK → METADATA → LOAD_STATE → PROTECTED_TARGET → RESOURCE_BEFORE → CLEANUP → RESOURCE_AFTER → EVIDENCE |
| cleanup | resources_unchanged=false, source_hashes_unchanged=true |
| preflight | null. 서비스별 status/running·인증서 validFrom/validTo/valid 미취득 |
| 자원 관찰 | before=null, after=null. 검수/보호 그룹 presence 미취득 |
| comparison | ok=false, classification=UNAVAILABLE, differences=[SNAPSHOT_UNAVAILABLE] |
| lock | retained=false, reasons=[], releaseReason=WORK_AND_CLEANUP_SETTLED |
| 종료 후 command.lock | lstat 결과 부재. 내용 읽기·삭제 없음 |
| postgresVersions / nodeVersion | {} / v24.15.0 |
| protectedManifestSha256 | b570955c180109ee5a63a92e90e6afae463eda8c1e1529ac458e0fc15885416f |
| ledgerChecks | [] — 이름·상태·분류 없음 |
| 원장·함수·객체·권한 판정 | 모두 미실행·미취득 |

### 결과 대조·채택 범위

| 대조 항목 | 결과 |
| --- | --- |
| 증거 head·statusSha256·59개 hashes와 r4 | 모두 일치 |
| nodeVersion | r4의 v24.15.0과 정확히 일치 |
| protectedManifestSha256 | 추출 stdout·E-2·A stdout·증거 모두 일치 |
| 종료 코드·stdout·증거 | STOP/1로 일치. failure/failureStage도 일치 |
| stderr ADMIN_ACCESS_TOOL_FAILED / UNLOCK | 둘 다 없음. P3-a의 UNLOCK 경고 조건은 관찰되지 않음 |
| P3-b: 검수 containers/networks/volumes 전후 present | 확인 불가. absent로 단정하지 않으며 전체 present 입증 실패로 STOP 유지 |
| 보호 그룹·launchd 변경 | CHANGED 관찰이 아니라 UNAVAILABLE. 서비스 자체 재시작이나 불변을 단정하지 않음 |
| 인증서 만료·PG 정지 | 사전점검에 도달하지 않아 판정 불가. 갱신·시작하지 않음 |

**권한 제한 여부는 미확정이다.** 자원 조회 하위 오류가 `ADMIN_ACCESS_RESOURCE_QUERY_FAILED`로 치환되고 stderr가 비어 있어 Docker 소켓 권한/샌드박스 제한, 엔진 실행 상태, 명령 실패를 이번 증거만으로 구분할 수 없다. 권한 제한을 확인했다고 기록하거나 대상 PG/S3가 정지됐다고 단정하지 않는다. `.local`의 추출/증거 저장은 성공했으며 DB·인증서 사전점검은 미도달이다. 권한 상승·설정 변경·별도 환경 조회·재실행으로 원인을 추적하지 않았다.

이번 증거는 **소스가 일치하는 A 중단 기록으로만 채택**한다. 대상 정상·원장 일치·0014만 누락·실제 DB 검증의 근거로는 채택하지 않는다. 실제 인증서 날짜와 남은 기간은 미취득이며 기존 만료 추정일을 실제값으로 대체하지 않는다. B 필요 여부와 C 적용 필요 여부도 미판정이다. 다음은 별도 지시 범위에서 자원 조회 실패 원인을 구분할 수 있는 진단·증거 경로를 정하는 것이며, C 전용 도구·D 전 잔여 요건은 후속으로 유지한다. 이번에는 실행하지 않는다.

Task23 IN_PROGRESS·M07 원격 미착수·커밋 금지를 유지한다. 실제 DB 검증 완료·Railway 배포 준비 완료·Task23 DONE으로 확대하지 않는다. 아래 6차 검토 및 과거 회차의 추출/A 미실행 문구는 당시 기록이다.

<a id="sixth-review-20261112"></a>

## Claude 6차 재검토 통과 기록 · 2026-11-12 사용자 전달

사용자 전달 판정은 **도구·테스트 diff, r4 지문, F-1~F-3 문서 검토 통과 · P1/P2 없음**이다. 비차단 P3-a/P3-b는 아래 실행자 절차로 보완하며 이번 코드 수정은 없다. 실제 Docker·PostgreSQL·인증서·OS 파이프는 미검증이고, 이 판정을 추출/A~D 실행 허가로 사용하지 않는다.

Claude 직접 확인은 r4의59개 소스 해시/집계 재계산, r4 status 한 줄을 제외한 r3 status 재현, baseline 원문으로 재구성한 task.diff 일치, r1/r2/r3·target/safety/preflight·dist 보존, E-1 기록과 문서의 일치다. **관련90건·typecheck·lint는 Claude가 Codex 기존 로그로만 확인**했으며 재실행한 결과가 아니다. 이번 Codex 회차도 테스트·typecheck·lint·build를 실행하지 않는다.

시작 기준 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, status98/실제110파일·스테이징0, statusSha256 `ba349148450031b3ef00c9e3d2084ef97fb478d2d4ff21fb855a9919552ca23d`와 r4의59개/집계가 일치했다. r4는 reviewState/reviewedAt/reviewEvidence만 갱신한다. reviewedAt는 **사용자 전달 결과를 기록한 시각**이며 Claude의 검토 종료 시각으로 추정하지 않는다. HEAD·status·Node·개별 해시·집계·알고리즘은 그대로 보존한다.

### 비차단 P3와 실행자 확인 규칙

- **P3-a:** UNLOCK의 rmdir 실패 뒤 stderr의 lockRetained:false는 실제 잠금 부재를 입증하지 않는다. 아래 A-6에 stage=UNLOCK이면 값과 무관하게 자기 lock이 남았을 수 있다고 보고하고 자동 삭제하지 않는 규칙을 추가했다. `UNLOCK_FAILED` 사유와 잠금 상태 표시의 코드 보정은 다음 코드 회차의 후속이다.
- **P3-b:** Docker 이름 필터의 정규식 해석은 실제 환경에서 미검증이다. 아래 A 증거 체크리스트에서 검수 대상 그룹의 containers/networks/volumes가 실행 전후 모두 present인지 확인한다. absent이면 필터 해석 불일치 가능성으로 STOP·보고하며 결과를 판정 근거로 채택하지 않는다. 실제 원인은 별도 확인 전 단정하지 않는다. 보호 그룹의 부재 자체는 여전히 허용된 관찰값이다.

### 사용자 결정과 실행 경계

**사용자 결정 · 2026-11-12: (가).** 사용자가 “(가)로 기록해줘”라고 결정했다. 선택한 범위는 다음과 같다.

> (가) 승인 A에 다음 추가 읽기를 포함한다:
> 검수 대상·보호 프로젝트로 한정한 Docker 컨테이너·네트워크·볼륨 메타데이터,
> 고정 launchd label(com.outfoot.ui23.local-user-test-20261110)의 PID·상태.
> 62550 DB·A/B/C·보호 state·비밀 설정 읽기는 여전히 제외한다.

이전 기록의 추가 읽기 선택 대기는 이 명시적 결정으로 해소됐다. **이번 지시는 결정 기록이며 추출/A 실행 지시는 아니다.** 요청문 2는 별도 후속 지시로 취급하며 추출·A~D·.local·62550/A·B·C·DB·Docker·launchd를 실행하거나 조회하지 않는다. 동일 범위의 결정을 다시 묻지 않고, 후속 실행 지시와 지문/준비 조건을 확인한다.

(가) 결정 추가 기록의 전후 해시·문서 diff·E-1 대조는 `/private/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-review6-choice-a-tw7juqyl/`(0700/0600)에 별도로 보관한다. 앞선 검토 통과 기록 증거는 그대로 보존한다.

### 이번 직접 대조와 다음 단계

Codex가 문서 E-1 명령을 그대로 `env -u NODE_OPTIONS`로 실행해 `{"result":"MATCH","differences":[]}`·종료0·stderr0바이트를 확인했다. git diff --check도 종료0이다. 이번 수정은 기존 문서4개와 r4 검토 메타데이터뿐이며 저장소 새 파일/소스/테스트 변경은 없다. status98/실제110파일·스테이징0과 statusSha256 `ba349148450031b3ef00c9e3d2084ef97fb478d2d4ff21fb855a9919552ca23d`는 그대로다. r4의59개 소스·집계 `7994fbe268a529bc931f96bcd1dc45327c26ec65edc29ae3628d3cdb03e98f3a` 및 고정 필드도 바뀌지 않았다.

증거: `/private/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-review6-receipt-klj4xehe/`(0700/0600). baseline.json, E-1 명령/stdout/stderr/.exit, diff-check, final-scope.json의 당시5파일 전후 SHA-256과 task.diff를 보관한다. 이후 (가) 결정 기록은 별도 증거에 남기며 이전 증거를 덮어쓰지 않는다. MISMATCH면 원인을 보고하고 멈추며 고정 지문을 다시 계산해 덮어쓰지 않는다. **E-1 MATCH는 별도 실행 지시를 대신하지 않는다.** 추가 읽기는 (가)로 결정됐으며 추출/A는 미실행·실행 지시 대기다. Task23 IN_PROGRESS·M07 원격 미착수·커밋 금지를 유지한다. 아래는 이전 회차 기록이며 최신 검토 상태와 실행 조건은 이 절을 따른다.

<a id="fifth-review-fixes-20261112"></a>

## Claude 5차 재검토 후 보완 · 2026-11-12

**5차 보완·단위/합성 검증 완료 / r4 Claude 검토 대기.** 사용자 전달 5차 판정은 추출 도구 변경·D-1·N-7·D-3 소스 검토 통과, P2-1·P3-1/2 보완 필요다. r3의59개/집계/status 일치는 검토자가 확인한 사실이며 이번 수정 후 통과 증거가 아니다. r3를 통과 표시하지 않고 r4 후보로 대체한다. 이번에 처음 전달된 계획 검토 F-1~F-3도 반영했다. 아래 회차별 수치·당시 판정은 보존하며, 자원 범위/잠금/후속 순서는 이 절을 우선한다.

시작 기준은 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, 기본 status97/실제109파일·스테이징0, status stdout 바이트 SHA-256 `3e553529643a20d3d172722498772ac6a13e375642b51892e3333449ed7101d1`로 일치했다. r3의59개 소스 해시가 모두 같았다. 기존 변경을 초기화하지 않았고 r1/r2/r3 JSON은 바이트 그대로 보존했다.

### P2-1 요구 1·2: 한정 관찰과 보호 대상 부재

- 관찰 입력은 admin-access state의 project·postgres/s3 컨테이너 ID뿐이다. Docker 컨테이너는 **compose project label 필터**로 대상/보호 프로젝트를 각각 조회하고, 대상 state의 정확한 컨테이너 ID도 별도 필터로 조회해 이름/label 변화가 빠지지 않게 한다. 네트워크는 `^<project>_local$`, 외부 compose 볼륨은 `^<project>_[A-Za-z0-9_.-]+$` 이름 필터다. 전역 목록을 먼저 모으지 않는다. 출력도 다시 범위 대조하고, 범위 밖 이름/ID는 증거와 판정에서 버린다.
- 대상 그룹과 보호 그룹(`outfoot-ui23-5991dbcf`)별 컨테이너/네트워크/볼륨 배열 및 `presence`(present/absent)를 남긴다. **이미지는 조회하지 않는다.** 네 감사 도구는 이미지 생성/삭제/변경을 하지 않으며 이미지 전체 목록을 환경 보존 조건으로 삼을 이유가 없다. 이미지 내용/태그 동일성은 이 관찰이 보증하지 않는다.
- launchctl list에서는 고정 label `com.outfoot.ui23.local-user-test-20261110`의 줄만 엄격히 해석한다. 다른 줄의 형식 차이는 무시하고 저장하지 않는다. 고정 줄 중복/잘못된 형식과 조회 실패는 실패다. 상태는 running/stopped/unloaded, PID/종료 상태만 기록한다. 원문 목록은 증거에 저장하지 않는다.
- 62550 존재/launchd 등록은 필수 조건이 아니다. [docs/39](../39_LOCAL_USER_TEST.md)의 현재 로그인 세션 한정 임시 launchd 특성을 반영했다. 보호 자원이 전후 모두 absent이고 launchd가 unloaded면 MATCH이며 되살리지 않는다. 실행 중 등록·PID·상태·대상 목록이 달라지면 CHANGED/STOP이다. admin-access 대상 PG의 실행/CA·PG 인증서와 attest 조건은 계속 필수다.
- 이 비교는 포트 바인딩·소켓, DB/S3 내용·계정·자료·ACL 보존 증명이 아니다. 볼륨의 이름 재사용·동일 PID/ID 재사용, 관찰 사이 잠깐의 변화는 놓칠 수 있다. 변경을 도구가 일으켰다고 단정하거나 자동 원복하지 않는다. 실제 Docker/launchctl 출력 형식은 미검증이며 합성 출력만 검사했다.

### P2-1 요구 3: STOP과 자기 잠금 보존 분리

| 경우 | 결과 | 이번 실행이 만든 command.lock | 이유 |
| --- | --- | --- | --- |
| WORK 전 첫 관찰 실패 | STOP/종료1, WORK 없음; 가능한 후속 관찰 시도 | 해제 | DB 작업이 시작되지 않았고 정리할 연결이 없음 |
| CHANGED·UNAVAILABLE·실행 전후 소스 불일치, 작업/정리 완료 | STOP/종료1 | 해제 | 읽기 전용 대조 실패가 미완료 DB 변경을 뜻하지 않음 |
| 후속 관찰/소스 대조 시간 초과, 작업/정리 완료 | STOP/종료1, 고정 출력 후 강제 종료 | 해제 | 남은 Promise는 읽기 전용 관찰이며 DB/연결 정리는 완료 |
| 작업 대기/정리 시간 초과·개별 정리 실패 | STOP/종료1 | 보존 | 작업·연결·역할·세션 정리의 불확실성 |
| 증거 저장 실패/시간 초과 | STOP/종료1 | 보존 | 실행/정리 결과의 완전한 증거를 확보하지 못함 |

증거 `details.lock`은 retained/reasons/releaseReason을 남기며 기존 lockRetained도 유지한다. resources_unchanged/source_hashes_unchanged 실패는 계속 STOP 근거지만 잠금 보존 여부는 실제 정리 결과로 결정한다. 증거 저장 실패는 완성된 증거가 없을 수 있으므로 stderr 고정 사건의 lockRetained/lockReasons로 보존 사유를 남긴다. 저장 중 시간 초과는 Promise 취소가 아니며 부분 파일을 유효 증거로 채택하지 않는다. 기존/남은 lock은 자동 삭제하지 않는다. 소유한 lock의 해제가 실패해도 STOP이며 운영자 확인을 기다린다.

### P2-1 요구 4: 승인 A의 읽기 범위 — 사용자 확인 필요

**A는 admin-access 검수 DB의 읽기 전용 확인에 더해, 검수 대상/보호 프로젝트에 한정한 Docker 컨테이너·네트워크·볼륨 메타데이터와 고정 launchd label의 PID·상태를 실행 전후 읽는다. 이 추가 읽기 범위는 사용자 확인 필요이며 기존 조건부 승인 A에 자동 포함됐다고 간주하지 않는다.** 기존 62550 DB·A/B/C·보호 state·비밀 설정은 A에서 읽지 않는다. 보호 식별값 추출은 별도 승인된 한 파일 읽기 절차이고 A와 구분한다. 기존 대상 설정/manifest·인증서·원장 확인 및 자기 잠금/증거 쓰기의 범위는 유지한다. 이번에는 위 명령을 실행하지 않았다.

### P3-1·P3-2

- **P3-1:** 강제 종료 경로는 이미 정제된 stdout 요약/stderr 고정 사건을 `fs.writeSync`로 쓴 뒤 종료1로 끝낸다. 부분 쓰기는 남은 바이트를 이어 쓰며, 출력 실패는 원 오류 대신 ADMIN_ACCESS_OUTPUT_FAILED만 시도한다. 닫힌 파이프·프로세스 사망에서 출력 전달을 보장할 수는 없다. 주입한 쓰기/exit 함수로 순서·부분 쓰기·오류 비노출을 검사했고 실제 프로세스 강제 종료/파이프는 실행하지 않았다.
- **P3-2:** `account-recovery-<runId>.json`은 **성공·실패와 무관하게 자동 삭제하지 않는다.** 합성 대상 식별자/실행 UUID와 변경 전 role/status만 담은 운영자 확인 근거다. 자동 복구·재실행 지시가 아니며, 삭제/정리는 사용자 결정 후 별도 작업으로 한다. 파일 내용을 문서·대화로 옮겨 적지 않는다. 이번에 실제 복구 기록을 읽거나 만들지 않았다.

### F-1~F-3과 후속 순서

[D35 후속 계획](2026-11-05-remaining-work-plan.md#local-to-railway-20261112)에 F-2/3을, admin-request-access/admin-ip-dormant 문서에 F-1을 반영했다. ngrok 전용 헤더 치환·sidecar는 후속 제외다. 실제 PostgreSQL의0013/0014·로그인 감사 검증(D 또는 동등 검증)은 **M07 공개 전 필수**이며 C는 기존 로컬 합성 대상 전용이다. 새 Railway DB는0001~0014부터 적용하는 별도 배포 계획이다.

다음은 **r4 Claude 검토 통과 → 작업 트리 고정 → env -u NODE_OPTIONS로 E-1 MATCH → 범위 확인과 별도 지시를 갖춘 추출 → A를 먼저 완료 → 다음 소스 작업**이다. B/C는 A 결과에 따른 전용 도구 구현·검토가 남았다. 소스 변경이 필요하면 새 지문/검토 없이 이전 MATCH를 재사용하지 않는다. 로컬 인증서 만료는 **2026-11-17 18:22 KST 추정**, 실제 A 사전점검 값으로 대체하며 만료면 갱신하지 않고 STOP·보고한다. 현재 날짜만으로 유효성을 확정하지 않는다.

D-4 immutable/전체 ACL·운영 로그 P3-2·N-6 target/preflight 결합 분리, composition/entrypoint ADMIN access 활성화는 남아 있다. **A의 MISSING_ONLY는 D-4를 보증하지 않는다.** 이번 target.ts/safety.ts/admin-access-preflight.ts는 수정하지 않았다. Task23 IN_PROGRESS·M07 원격 미착수·M08 별도 승인을 유지한다.

### 이번 Codex 직접 검사·증거 (이전 수치와 별도)

새 증거: `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-review5-20261112-xneh90m5/`(0700/0600). baseline.json의 시작 내용(beforeText)과 전 파일 해시로 이번 차이를 재구성하며, final-scope.json은 테스트·문서·r4를 포함한 전후 SHA-256, task.diff는 이번 회차 변경만 보관한다. 이전 증거는 덮어쓰지 않는다.

| 묶음 | RED 실패/통과 | GREEN 통과/실패 | 로그 |
| --- | --- | --- | --- |
| 관찰 범위·부재·엄격한 선택 줄 | 6/2 | 8/0 | resources-red / resources-green.log |
| 실행기 잠금·부재·STOP | 6/3 | 9/0 | run-red / run-green.log |
| 종료 출력·증거 저장 실패 | 4/9 | 13/0 | output-red / output-green.log |

수치는 개발 순서별 기록으로 합산하지 않는다. Codex가 직접 실행한 최종 관련 **8파일90건 통과**, noEmit typecheck 종료0, lint 경고0/종료0. scripts의 pre/post hook·빌드 호출 없음과 루트 tsconfig noEmit을 확인했다. tools-final.log, typecheck-final.log, lint-final.log와 각 .exit에 보관한다. 명령은 다음과 같다.

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-*.test.ts tools/ui-review/target-scope.test.ts tools/ui-review/files.test.ts
env -u NODE_OPTIONS npm run typecheck
env -u NODE_OPTIONS npm run lint -- --max-warnings=0
git --no-optional-locks diff --check
```

r4는59개 소스·HEAD·Node·최종 status·동일 집계 규칙을 기록한 **CLAUDE_REVIEW_PENDING** 후보다. 테스트/문서는 final-scope에 포함한다. E-1은 r4를 참조하며 최종 대조 결과와 범위 확인은 아래에 기록한다. .local·DB·Docker·launchd·62550·A/B/C·추출/A~D·ngrok·Railway·루트 npm test·build는 실행하지 않았다. 앱 dist 크기/mtime와 target/safety/preflight·r1/r2/r3 해시는 시작값과 대조한다. 실환경을 읽지 않았으므로 서비스/자료의 실제 불변성을 별도 관측했다고 주장하지 않는다.

최종 대조: r4 statusSha256은 `ba349148450031b3ef00c9e3d2084ef97fb478d2d4ff21fb855a9919552ca23d`, 소스59개 집계는 `7994fbe268a529bc931f96bcd1dc45327c26ec65edc29ae3628d3cdb03e98f3a`, Node는 `v24.15.0`이다. r3와 같은 UTF-16 경로 정렬·공백 없는 JSON·UTF-8 SHA-256 규칙이며 source 경로 집합은 그대로다. r4 파일을 먼저 만든 뒤 status를 계산했다. 기본 status98/실제110파일·스테이징0이며 r4 신규 한 줄을 빼면 시작 r3 status 해시가 정확히 재현된다. 이번 변경은 기존10파일(소스2·테스트2·문서6)과 새 r4 1파일이며 범위 밖 변경/삭제0이다.

문서 E-1을 그대로 실행한 결과 `{"result":"MISMATCH","differences":["reviewState"]}`, 종료1·stderr0바이트였다(e1-r4-pending.command.sh/stdout.log/stderr.log/.exit). 이는 대기 차단의 정상 확인으로 추출/A 실행이 아니다. git diff --check와 변경11파일 공백/끝 개행 검사를 통과했다. target.ts·safety.ts·admin-access-preflight.ts와 r1/r2/r3 해시는 시작값과 같았다. apps/api/dist/index.js의 크기493738과 mtime_ns1794302865659910402도 같았다. 이 대조와 전체 변경 전후 해시는 final-scope.json에 남긴다.

아래는 이전 회차 기록이다. 특히 r3 회차의 전체 자원 관찰·62550 존재 필수·관찰 실패 잠금 보존 설명은 위 P2-1로 대체됐다.

<a id="local-tools-20261112"></a>

## 로컬 감사 검증 도구 D-1·D-2·N-7·D-3 보완 · 2026-11-12

**로컬 감사 검증 도구 보완·단위/합성 검증 완료 / Claude 검토 대기.** 이번 범위는 도구·단위/합성 검사·허용 문서·새 r3 후보까지다. 실제 DB·Docker·추출·A~D·Railway는 실행하지 않았다. [D35와 로컬→Railway 순서](2026-11-05-remaining-work-plan.md#local-to-railway-20261112)를 유지하며 ngrok/다른 터널 작업과 커밋 요청은 재개하지 않는다. 계획 변경에 대한 Claude 판정은 아직 전달받지 않았고, r2의 4차 통과를 이번 구현/계획 변경의 통과로 확대하지 않는다. 아래 날짜별 절에서 “미구현”이라고 한 D-1/D-2/N-7/D-3은 당시 이력이며 현재 상태는 이 절이 우선한다.

시작 기준은 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, 기본 status91/실제103파일·스테이징0, stdout 원문 SHA-256 `e938f26ddb7e430903dbd69ee1dcc5c6bb919ee70b2240c30d4c5c98d89188ab`으로 일치했다. r2의57개 소스 해시도 모두 일치했다. 기존 미커밋 작업을 초기화하지 않았고 r1/r2 JSON을 수정하지 않는다.

### D-1: 신호, 작업 종료와 단일 정리

- import 시 I/O가 없는 `admin-access-lifecycle.ts`로 실행 수명주기를 분리했다. 공통 실행기는 SIGINT/SIGTERM 첫 신호를 기록하고 새 `step`/검사를 차단한다. 반복 신호는 횟수만 기록하며 중복 정리를 시작하지 않는다. 네 도구의 작업 경계에 checkpoint를 적용했고, 병행 잠금 조회도 추적해 작업이 끝나기 전에 같은 연결로 정리 SQL을 보내지 않는다.
- 신호 뒤 진행 중 작업의 종료를 최대20초 기다린다. 실패한 검사에 남은 병행 작업도 최대20초 기다린다. 정리는 한 경로에서 순서대로 한 번 수행하며, races/isolation은 rollback→연결 반환→해당 실행의 세션/연결 정리 순서를 유지한다. 정상·오류·신호가 경합해도 완료한 정리를 다시 시작하지 않는다.
- 정리 전체 상한은15초다. 개별 실패는 단계명과 정제된 식별자로 남기고 다음 단계를 시도한다. **시간 초과는 Promise 취소가 아니다.** 작업/정리가 아직 살아 있으면 경쟁하는 후속 정리를 시작하지 않고 미실행 단계를 skipped/실패로 기록한다. 자기 command.lock을 남기고 STOP/종료1로 끝낸다. 정리 실패·전후 비교 실패·소스 불일치도 잠금을 보존하며 기존 lock은 자동 삭제하지 않는다.
- 정리 뒤 자원 관찰20초·소스 재대조15초·증거 저장10초의 별도 상한을 둔다. 완료하지 못한 작업이 있으면 가능한 증거/고정 오류 출력을 시도한 뒤 강제 종료1로 끝낸다. 증거 저장 자체가 실패하면 `ADMIN_ACCESS_EVIDENCE_WRITE_FAILED`만 출력하고 증거 완성을 주장하지 않는다. 종료 코드·stderr·증거의 불일치 시 STOP 규칙은 유지한다.
- `check`의 role/status 변경 전에 `account-recovery-<runId>.json`을 privateWrite(O_EXCL·0600·fsync)로 저장한다. 실행 UUID와 합성 userId/organizationId/authId·원래 role/status만 허용하며 비밀번호·token·접속 문자열은 저장하지 않는다. 복원은 이 원래 값으로 수행하고, 실패한 복원 SQL을 자동 재시도하지 않는다. 세션 삭제는 실행이 소유한 ID로 한정하고 기존 id/expiresAt 집합 검사를 유지한다.
- SIGKILL·프로세스 사망·정리 상한 초과에는 역할/세션/연결 정리를 보장하지 못한다. 복구 기록은 운영자 확인 근거이며 자동 복구 도구가 아니다. 실제 OS 신호·DB 연결의 중단/rollback 동작은 이번에 검증하지 않았다. 테스트는 EventEmitter·가짜 작업/연결·합성 임시 파일만 사용했다.

### D-2: 자원 전후 사실 대조

`admin-access-resources.ts`는 주입한 조회 함수만 호출한다. 후속 승인 실행에서는 대상 분리 확인 뒤/DB 연결 전에 Docker 컨테이너·네트워크·볼륨·이미지의 이름/ID/상태와 고정 launchd 작업의 PID/종료 상태를 수집한다. 정리 이후에도 정상·오류·신호 여부와 무관하게 가능한 범위에서 같은 관찰을 시도한다. 조회 실패/형식 불일치/없는 시작 자료는 UNAVAILABLE이며 “변경 없음”이 아니다. 차이는 CHANGED/STOP으로 기록하고 자동 원복·시작·정지는 하지 않는다. 다른 프로세스가 만든 변화일 수 있어 원인을 이 도구로 단정하지 않는다.

후속 실행에 제안된 명령은 `docker container ls --all --no-trunc`, `network ls --no-trunc`, `volume ls`, `image ls --all --no-trunc`의 제한된 `--format` 출력과 `launchctl list`다. Docker 형식은 공식 [컨테이너](https://docs.docker.com/reference/cli/docker/container/ls/), [네트워크](https://docs.docker.com/reference/cli/docker/network/ls/), [볼륨](https://docs.docker.com/reference/cli/docker/volume/ls/), [이미지](https://docs.docker.com/reference/cli/docker/image/ls/) 문서와 정적으로 대조했다. 실제 명령은 실행하지 않았으며 inspect 원문/환경변수/실행 인수는 이 증거에 넣지 않는다. launchd 전체 목록에서는 고정 작업 `com.outfoot.ui23.local-user-test-20261110`만 남긴다.

보호 대상은 `outfoot-ui23-5991dbcf`의 postgres/s3 컨테이너와 local 네트워크 존재, launchd 작업 등록을 먼저 요구한다.62550은 같은 launchd PID/상태,62551/62552는 해당 컨테이너 ID/상태의 전후 동일성으로 관찰한다. **포트 바인딩/소켓·DB/S3 내용·설정·ACL·계정/자료의 동일성 검사는 아니다.** 볼륨은 Docker가 제공하는 이름을 식별자로 쓰므로 같은 이름의 교체를 검출하지 못할 수 있다. 관찰 사이의 일시 변화와 동일 PID/ID 재사용도 보증하지 않는다. 이번에는 합성 명령 결과·주입 함수만 사용했고 Docker/launchd/62550을 조회하지 않았다.

### N-7 / D-3

- 추출 실행부와 공통 실행기의 첫 본문에서 NODE_OPTIONS 속성 자체를 거부한다. 빈 문자열도 `ADMIN_ACCESS_NODE_OPTIONS`이며 값은 기록하지 않는다. Node가 이미 처리한 preload를 되돌리거나 방지하는 방어는 아니므로 **`env -u NODE_OPTIONS` 실행 절차를 계속 적용한다.** 실제 --require/--import 코드는 실행하지 않고 합성 환경 객체로 검사했다.
- 설치된 pg DatabaseError/postgres.js PostgresError 형태와5자리 SQLSTATE 조건을 유지하면서 severity를 영어3개 값 대신 비어 있지 않은 문자열로 판별한다. 번역된 severity·25000/AUTH_ISOLATION_UNSUPPORTED 가드를 분류하고 ELOOP/EPERM 등 Node 파일 오류는 OTHER로 둔다. 오류 메시지·SQL·비밀값은 저장하지 않는다. 이는 진단 분류이며 신뢰/권한 경계를 대신하지 않는다.

### 이번 Codex 직접 검사와 증거

증거 디렉터리: `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-local-tools-20261112-q82_w4p5/`(0700, 파일0600). 기존 증거는 덮어쓰지 않았다. baseline.json의 회차 시작 파일 해시/내용과 final-scope.json의 **이번 변경 전체** 전후 SHA-256을 대조한다. 테스트·문서·r3도 포함하며 HEAD 전체 diff와 이번 회차 diff를 구분한다.

| 회귀 묶음 | RED (실패/통과) | GREEN (통과/실패) | 로그 |
| --- | --- | --- | --- |
| N-7/D-3 | 2/37 | 39/0 | support-red / support-green.log |
| 수명주기/복구/잠금 | 10/0 | 10/0 | lifecycle-red / lifecycle-green2.log |
| 병행 조회 정리 경합 | 1/10 | 11/0 | lifecycle-concurrency-red / lifecycle-concurrency-green.log |
| 자원 관찰/비교 | 5/0 | 5/0 | resources-red / resources-green.log |
| 공통 실행기 연결 | 4/0 | 4/0 | run-red / run-green2.log |
| 이미지 전체 조회 | 1/5 | 6/0 | resources-images-red / resources-images-green.log |
| 정리 중 신호의 실패 단계 | 1/4 | 5/0 | run-stage-red / run-stage-green.log |

이 수치는 순차 개발 기록이며 합산하지 않는다. 초기 GREEN 시도 중 macOS 임시 경로의 symlink 안전 검사와 합성 인증서 날짜 형식 때문에 fixture 실패가 있었다. 테스트 fixture를 realpath/유효 ISO 날짜로 고쳤으며 운영 안전 검사를 완화하지 않았다. 첫 typecheck의 변수 shadow/테스트 unknown 타입 및 lint의 prefer-const 오류도 수정한 뒤 아래 최종 검사를 다시 실행했다. 환경 차단으로 오인하거나 RED의 제품 회귀 수에 합산하지 않는다.

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-*.test.ts tools/ui-review/target-scope.test.ts tools/ui-review/files.test.ts
env -u NODE_OPTIONS npm run typecheck
env -u NODE_OPTIONS npm run lint -- --max-warnings=0
git --no-optional-locks diff --check
```

최종 관련 **8파일80건 통과**, typecheck 종료0, lint 경고0/종료0. 로그는 tools-verified.log/typecheck-verified.log/lint-verified.log와 각각의 .exit다. 모든 workspace typecheck는 noEmit이고 lint는 수정 옵션/빌드 hook이 없음을 먼저 확인했다. 루트 npm test·apps/api npm test·build·functions:check는 실행하지 않았다. git diff --check와 이번19파일 공백/끝 개행 대조를 통과했다. apps/api/dist는 시작/끝 크기·mtime가 일치했다. 실제 DB·추출·Docker·.local·62550/A/B/C 상태는 읽지 않았으므로 실환경 보존을 별도 관측했다고 주장하지 않는다.

시작점 대비 기존13파일 수정·신규6파일(도구/테스트5+r3)이 전부이며 범위 밖 변경/삭제0, 스테이징0이다. 전체 작업 트리는 기본 status97/실제109파일이다. final-scope.json에19파일의 전후 해시와 각 검증 결과, task.diff에 이번 회차 차이를 남긴다. 기존 다른 작업의 파일 해시·target/safety·r1/r2 보존을 대조했다.

### 새 r3 후보와 후속 실행 조건

[r3 검토 후보](2026-11-12-admin-access-review-fingerprint-r3.json)는 CLAUDE_REVIEW_PENDING이다. r1/r2는 바이트 그대로 보존하며 r2의 과거 통과 이력도 바꾸지 않는다. 새 lifecycle/resources 모듈을 evidenceSourcePaths에 포함한59개 소스, HEAD·status stdout 원문·Node 버전·개별/집계 해시를 기록했다. 집계는 경로의 UTF-16 코드 단위 정렬→공백 없는 JSON.stringify([경로,해시] 배열)→UTF-8(BOM/끝 개행 없음) SHA-256이다. 테스트/문서는 final-scope로 별도 고정한다. final-scope/지문 작성은 검토 통과·실행 승인이 아니다.

현재 E-1 명령은 아래 r3 후보를 참조한다. 문서 명령을 저장소/Git 읽기만으로 실행해 `{"result":"MISMATCH","differences":["reviewState"]}`·종료1·stderr0바이트를 확인했다(e1-r3-pending.*). 이는 검토 대기 차단의 정상 결과이며 추출/A 실행이 아니다. 사용자 전달 Claude 통과 뒤에만 검토 메타데이터를 갱신하고, 추출/A/D 직전 HEAD·status·전체 소스·Node 버전을 다시 맞춘다. 추출 code/manifest 해시 연결·인증서 실제 확인·프로세스 종료/증거 일치·남은 lock의 사용자 판단 규칙도 유지한다. 새 파일/소스 변경으로 지문이 바뀌면 이전 MATCH를 재사용하지 않는다.

| 남은 항목 | 경계 |
| --- | --- |
| B-1 | PG만 시작/정지하는 전용 도구 미구현. A에서 PG 중지 확인 시 필요 여부 판단. target.resume/초기화/자동 시작 금지 |
| C-1 | 단일0014·원장 전용 적용 도구 미구현. A의 MISSING_ONLY와 정확히 승인된 누락 목록일 때만 검토·별도 실행. 임의 SQL 금지 |
| D-4 | immutable 함수 본문/속성·소유자 외 전체 ACL 확장 미구현. **A의 MISSING_ONLY는 이 범위를 보증하지 않는다** |
| P3-2 | 운영 로그만·관리자 화면 미표시·IP 원문/해시/부분 미기록 결정 완료, 보관/열람/최소 필드 등 설계·구현 대기 |
| N-6 / 조립 | target/preflight 결합 분리 미실시. target.ts/safety.ts ui23 동작, composition/entrypoint ADMIN access 활성화, Runtime private M3·Railway 구성은 변경하지 않음 |
| 실제 검증 | 신호 정리·동시 쿼리·Docker/launchd 출력·원장/함수/인증서·계정/세션/기관 경계의 실제 환경 결과는 미검증. 기존34/7 DB 결과를 최종 소스 증거로 확대하지 않음 |

다음은 **Claude 읽기 전용 재검토 → 검토된 지문 기준 별도 지시된 추출/A → 결과에 따라 필요한 B/C → 조건을 갖춘 D**다. 조건부 승인 A~D는 이번 실행 권한이 아니다. Railway 원격·M08은 별도 범위이고 Task23 IN_PROGRESS를 유지한다. 아래는 이전 회차 기록이다.

## ngrok 취소 뒤 이 묶음의 역할 · 2026-11-12

[사용자 결정 D35](../02_DECISIONS.md#d35-local-railway-20261112)에 따라 ngrok 외부 연결은 취소됐으며 **로컬 검증 후 Railway M07/T18A 배포**로 순서를 변경한다. 로그인 감사·ADMIN 요청 접근·기존 세션/기관 경계 보존은 플랫폼 공통 요구이므로 이 보정과 로컬 검증을 유지한다. ngrok 전용 헤더/sidecar 구현은 후속에서 제외한다. [전체 작업 순서](2026-11-05-remaining-work-plan.md#local-to-railway-20261112).

이번에는 문서만 수정했다. 추출/A~D·DB·Docker·62550/A/B/C·보호 파일을 실행하거나 조회하지 않았다. 기존 조건부 승인과 보존 규칙은 유지하되 이를 Railway 원격 권한으로 확대하지 않는다. P3-2의 운영 로그만 기록·관리자 화면 미표시·IP 원문/해시/일부 미기록 결정과 구현 잔여도 유지한다.

**지문 후속:** 시작 시 r2의 57개 소스 해시와 status 지문은 일치했다. 이번 결정/전환 문서 수정으로 status 출력은 바뀌므로 과거 E-1 MATCH를 실행 직전 근거로 재사용할 수 없다. r1/r2의 해시·검토 메타데이터는 그대로 보존하며, 기존 소스 검토 통과를 취소하거나 새 문서까지 검토됐다고 주장하지 않는다. 후속 실행 전에 문서 변경 범위와 새 status를 대조하고 지문 갱신·검토 절차를 따른다. 아래 4차 검토 기록과 E-1~E-3의 불일치 시 중단 규칙은 유지한다.

<a id="fourth-review-20261112"></a>

## Claude 4차 재검토 통과와 문서 보완 · 2026-11-12 사용자 전달

사용자가 전달한 판정은 **이번 E-1~E-3·A-9~A-13 diff와 r2 지문의 소스·문서 검토 통과**다. P1/P2 없음, 비차단 P3 N-6/N-7과 경미 N-8이 남았다. 추출·A의 안전을 막는 새 결함은 없다는 검토이며, 실제 PostgreSQL·Docker·보호 파일·인증서 유효 기간 검증이나 실행 허가는 아니다. 검토 결과 전달을 근거로 r2의 reviewState만 `CLAUDE_REVIEW_PASSED`로 바꾸고 reviewedAt/reviewEvidence를 기록한다. reviewedAt는 **사용자 전달 결과를 기록한 시각**이며 Claude의 정확한 검토 종료 시각은 제공되지 않았다. HEAD·status·nodeVersion·57개 소스 해시·집계 알고리즘/해시는 그대로 보존한다.

Claude 직접 확인과 Codex 기존 로그를 구분한다. Claude는 Git/status·final-scope 10파일·r1 보존·r2 57개 해시/집계·dist 크기/mtime, 네 도구의 S3 경로·ui23 연결·테스트 내용을 확인했다. 기존 56건·타입/lint는 Codex 로그 열람이며 Claude 재실행이 아니다. 이번 Codex 작업은 기존 문서3개와 r2 검토 메타데이터만 수정하며 코드·테스트·새 저장소 파일을 추가하지 않는다.

| 항목 | 이번 반영과 남은 일 |
| --- | --- |
| N-6 · P3 | docs/39의 launchd 명령은 작업 트리의 `cli.ts serve`를 실행한다. 정적 경로는 cli→launcher→target.connect→admin-access-preflight이며, ui23은 기존처럼 certificates(true)를 호출하지만 **62550 다음 시작/재시작 때 admin-access-preflight도 로드하는 결합**이 생겼다. 앞으로 이 모듈을 바꾸면62550 재시작 영향을 함께 검토한다. 현행 프로세스 상태는 이번에 읽지 않았다. 다음 target 보완(B-1 등) 때 admin-access 정책을 실행기에서 주입하는 방식 등으로 분리를 검토한다. 이번 소스 변경 없음 |
| N-7 · P3 | process.execArgv 허용 목록만으로 NODE_OPTIONS의 사전 로드 옵션을 통제하지 못하는 **정적으로 확인한 검사 공백·이번 회차 미재현 위험**이다. 아래 실행 환경 규칙을 추가한다. D-1 후속 때 추출/공통 실행 경로의 NODE_OPTIONS 존재 거부를 검토·구현하고, 빈 값/사전 로드 옵션 포함 여부와 값 비출력 회귀를 추가한다. 이번 코드 방어 추가 없음 |
| N-8 · 경미 | 이전 document-command-syntax.log는 문서 본문을 stdin으로 전달한 `node --input-type=module --check`의 구문 검사였다. 출력0바이트·종료0은 그 결과이며 E-1의 실제 동작 증거가 아니었다. 이번에는 문서 E-1 명령을 실제 실행해 통과 표시 전 reviewState만 MISMATCH/종료1, 표시 후 MATCH/종료0을 확인하고 stdout/stderr와 종료 코드를 따로 남긴다 |

### N-7 실행 환경 규칙 — 추출·A/D 및 E-1

추출·A/D·E-1은 **NODE_OPTIONS가 없는 자식 프로세스 환경**에서만 실행한다. 승인된 각 Node 명령 앞에 `env -u NODE_OPTIONS`를 붙인다. 값이 있는지 확인하려고 값 자체를 출력/기록하지 않으며, 기존 셸·launchd·62550 설정은 바꾸지 않는다. 이 규칙은 현재 실행자 절차이고 자동 코드 차단은 아직 없다. 실제 실행 시 사용할 형태는 다음과 같으며 **이번에 아래 추출/A/D 명령은 실행하지 않는다**.

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-protected-manifest.ts
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-ledger.ts
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-check.ts
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-races.ts
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings tools/ui-review/admin-access-isolation.ts
```

과거 기록의 NODE_OPTIONS 제거 없는 명령은 당시 기록으로 보존한다. 현재 실행에는 위 규칙과 E-1 대조를 함께 적용한다. NODE_OPTIONS의 실제 영향 재현·값 수집은 하지 않았고 값 존재 거부 코드도 구현하지 않았다.

### 이번 직접 확인과 다음 실행 경계

새 증거는 `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-review4-receipt-skwmz3mc/`(디렉터리0700·파일0600)에 보관한다. 이전 로그/final-scope는 덮어쓰지 않는다.

- 통과 표시 전: 문서 E-1을 NODE_OPTIONS를 제거한 자식 셸에서 그대로 실행. `{"result":"MISMATCH","differences":["reviewState"]}`, 프로세스 종료1, stderr0바이트. e1-pending-result.json과 stdout/stderr 로그.
- 통과 표시 후: NODE_OPTIONS 제거를 명시한 현재 문서 E-1을 실행. `{"result":"MATCH","differences":[]}`, 프로세스 종료0, stderr0바이트. e1-passed-result.json과 stdout/stderr 로그.
- 두 실행은 저장소 소스·지문·Git만 읽는다. E-1 본문 자체의 파일 쓰기는 없고 바깥 기록자가 OS 임시 증거만 저장한다. git diff 공백·4파일 범위·r2 메타데이터3필드 외 동일성·r1 및 dist 크기/mtime 보존을 대조한다. npm test/typecheck/lint/build는 이번에 재실행하지 않는다.

**r2 소스·문서 검토 통과 기록 및 N-6~N-8 문서/대조 보완 완료 / 추출 실행 지시 대기.** 이 상태는 승인 A 실행 준비 완료가 아니다. 추출 직전에 E-1 MATCH를 다시 확인하고 사용자 실행 지시가 있어야 한다. 추출 성공 code와 manifest 해시는 E-2에 기록하며 아직 미취득이다. A는 성공 추출 해시 일치·PG 실행·CA/PG 인증서 실제 유효성·종료/증거 대조가 추가로 필요하다. B/C/D는 기존 전용 절차 구현·새 지문·검토 요건을 유지한다. .local·62550/A/B/C·DB·Docker·서비스·추출/A~D·커밋/푸시에는 접근하거나 실행하지 않았다. 아래는 이전 회차 기록이다.

<a id="third-review-fixes-20261112"></a>

## Claude 3차 재검토 후 보완 · 2026-11-12

사용자 전달 **2026-11-11 Claude 3차 재검토**는 A-1~A-8 소스 기준 해소·P1/P2 없음이다. 실제 PostgreSQL·Docker·인증서·보호 파일은 미검증이다. 이번에는 **E-1~E-3 절차 문서화, A-9~A-13 도구·지문 보완과 빌드 없는 단위/합성 검사**만 수행했다. 추출 및 조건부 승인 A~D는 이번 실행 권한이 아니다. **3차 보완·소스/합성 검증 완료 / 새 지문 Claude 재검토 대기**로 한정하며, 추출 미실행·지문 검토 대기·인증서 유효 기간 미확인 때문에 승인 A는 준비되지 않았다. Task23 IN_PROGRESS·M07 원격 미착수·공개 차단을 유지한다.

시작은 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, 기본 status88항목/실제100파일·스테이징0으로 일치했다. `git --no-optional-locks status --porcelain=v1` stdout의 SHA-256은 `ebc5112c643bd7d0be02bef4bea0ad377fee117e93fb88d6dcae4aab0b504771`이었다. 기존 지문57파일이 모두 일치하고 집계 `ced445b86f8d184702ee42ca0c5e99155d46515234f489201d75a313cb220972`도 대조했다. 기존 미커밋 변경·지문 JSON·증거는 보존했다. 아래 이전 회차 절의 S3 필수 조건과 r1 지문은 이번 절로 대체된다.

### E-1 추출 실행 전 지문 대조 / A-11 Node 버전

추출 실행을 별도로 지시받아도 먼저 **사용자가 해당 지문의 Claude 검토 통과를 전달했는지** 확인한다. 그 지문의 HEAD·statusSha256·evidenceSourcePaths 전체 경로 및 개별 SHA-256·nodeVersion이 현재 값과 같아야 한다. 작성 당시 r2는 검토 후보여서 MATCH를 반환하지 않았고, 이후 [4차 검토 전달 기록](#fourth-review-20261112)에 따라 통과 표시 전·후 실제 대조를 확인했다. 이 명령은 저장소 소스/문서와 Git만 읽고 .local·도구 실행부·DB·Docker에 접근하지 않는다. 저장소 루트에서 NODE_OPTIONS 없이 실행한다. MATCH는 추출 실행 허가를 대신하지 않는다.

```sh
env -u NODE_OPTIONS node --experimental-transform-types --no-warnings --input-type=module <<'NODE'
import {readFile,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {evidenceSourcePaths,sourceHashesJson} from './tools/ui-review/admin-access-support.ts';
const sha=value=>createHash('sha256').update(value).digest('hex');
const differences=[];
try {
  const fp=JSON.parse(await readFile('docs/plans/2026-11-12-admin-access-review-fingerprint-r4.json','utf8'));
  if(fp.reviewState!=='CLAUDE_REVIEW_PASSED'||!fp.reviewedAt||!fp.reviewEvidence) differences.push('reviewState');
  const head=execFileSync('git',['--no-optional-locks','rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const status=execFileSync('git',['--no-optional-locks','status','--porcelain=v1'],{stdio:['ignore','pipe','pipe']});
  if(head!==fp.head) differences.push('HEAD');
  if(sha(status)!==fp.statusSha256) differences.push('statusSha256');
  if(process.version!==fp.nodeVersion) differences.push('nodeVersion');
  const migrations=(await readdir('db/postgres/migrations')).filter(p=>p.endsWith('.sql'));
  const roles=(await readdir('db/postgres/role-migrations')).filter(p=>p.endsWith('.sql'));
  const paths=evidenceSourcePaths(migrations,roles),hashes={};
  if(paths.length!==fp.sourcePaths) differences.push('sourcePaths');
  for(const path of paths) {
    hashes[path]=sha(await readFile(path));
    if(hashes[path]!==fp.hashes[path]) differences.push(path);
  }
  for(const path of Object.keys(fp.hashes)) if(!paths.includes(path)) differences.push(path);
  if(sha(sourceHashesJson(hashes))!==fp.sourceHashesSha256) differences.push('sourceHashesSha256');
} catch { differences.push('FINGERPRINT_READ'); }
console.log(JSON.stringify({result:differences.length?'MISMATCH':'MATCH',differences:[...new Set(differences)]}));
process.exitCode=differences.length?1:0;
NODE
```

MISMATCH면 추출도 A/D도 실행하지 않는다. A/D의 기존 결과를 읽을 때도 같은 HEAD·status·전체 소스·**완전히 일치하는 nodeVersion**을 요구한다. Node major 일치만으로 충분하지 않으며, 다른 버전의 결과는 판정 근거로 쓰지 않고 새 지문으로 재검토한다. 실행 전후 `source_hashes_unchanged`에도 nodeVersion을 포함했다. 이는 실행 소스와 결과의 연결 근거이며 설치된 node_modules의 전체 바이트나 실제 DB 상태를 보증하지 않는다.

### E-2 추출 결과 기록과 A/D 연결

추출 실행자는 고정 code와 manifestSha256을 **이 계획**의 아래 표에 기록한다. token/systemId 원문이나 state 내용은 쓰지 않는다. 합성 단위 검사에서 만든 manifest를 실제 환경의 추출 결과로 옮겨 적지 않는다.

| 실행 시각·근거가 된 검토 통과 지문 | 결과 code | manifestSha256 | 현재 취급 |
| --- | --- | --- | --- |
| 2026-11-13 · r4(6차 검토 통과) | ADMIN_ACCESS_MANIFEST_CREATED | b570955c180109ee5a63a92e90e6afae463eda8c1e1529ac458e0fc15885416f | 추출 1회 성공. A 증거와 해시 일치, A는 RESOURCE_BEFORE에서 STOP. 재사용·재실행 없음 |

`ADMIN_ACCESS_MANIFEST_CREATED` 결과만 사용한다. 후속 A/D 증거의 `protectedManifestSha256`은 이 기록값과 같아야 하며, 다르면 결과를 무효로 하고 STOP한다. `IO_FAILED`·`LOCKED` 등을 포함한 비성공 code에서는 기존 manifest가 있어도 사용하지 않는다. 필요하면 lstat으로 존재 여부만 확인하고, 내용은 열지 않는다. 잔여 파일/lock을 삭제·덮어쓰기·재시도하지 않고 보고한 뒤 사용자 결정을 기다린다. 이는 실행자 절차와 결과 채택 조건이며, 이번에 추출을 실행했거나 검토 통과 지문을 실행기에 자동 연결했다는 뜻이 아니다.

### E-3 manifest 유효 범위

manifest는 **추출 시점의 62550 신원**이다. 이후62550을 재준비·초기화·교체하면 사용하지 않는다. 새 실행 지시로 다시 추출한다. O_EXCL의 기존 파일 거부를 유지하며 이전 manifest를 자동 삭제해 다시 만들지 않는다. 보호 파일의 “읽기 전용”은 내용 기준이며 atime 같은 메타데이터는 갱신될 수 있다.

### A-9 필수 서비스와 증거의 구분

`admin-access-{ledger,check,races,isolation}.ts`를 읽고 `rg -n 's3|storage|S3|Storage'`로도 대조했다. 네 도구 모두 S3 클라이언트나 스토리지 업무를 사용하지 않는다. 필수 실행 서비스는 **postgres만**, 유효성이 필수인 인증서는 **ca/postgres만**이다. S3 상태·인증서는 계속 조회해 증거에 기록하지만 정지나 만료만으로는 중단하지 않는다. 조회 실패·누락/잘못된 형식은 STOP을 유지한다. attest의 S3 컨테이너 존재·소유/설정 확인도 제거하지 않는다.

공통 preflight만 바꾸면 `target.connect()` 안의 `certificates()`가 S3 만료를 다시 거부하므로 **admin-access 연결만** 같은 CA/PG 필수 판정을 재사용하게 했다. ui23 연결은 이전처럼 `certificates(true)`로 전체 인증서를 검사한다. target.ts의 다른 준비/재개/S3 경로와 safety.ts는 바꾸지 않았다. 합성 검사로 admin-access의 S3 정지/만료 허용·PG 정지/CA/PG 만료 거부·조회 실패 거부·ui23 기존 거부를 확인했다. 실제 Docker/TLS 연결은 미실행이다.

### A-10 실행 명령과 stdout 최소화

증거의 command는 `node`·허용한 경로 없는 옵션(`--experimental-transform-types` / `--no-warnings`)·저장소 상대 스크립트 이름만 남긴다. 알 수 없는 옵션은 `ADMIN_ACCESS_EXEC_OPTIONS`, 저장소 밖 스크립트는 `ADMIN_ACCESS_SCRIPT_OUTSIDE_REPOSITORY`로 거부한다. 문자열 경로 대조에 더해 realpath로 심볼릭 링크를 통한 이탈도 거부하고, 네 도구의 대응 이름을 확인한다. execPath는 남기지 않고 nodeVersion을 기록한다.

stdout은 decision(있을 때)·exitCode·evidenceFile(파일명만)·protectedManifestSha256·failure 식별자·failureStage만 담은 JSON이다. 전체 보고서는 기존0600 증거 파일에만 기록한다. stderr의 고정 실패 event/단계/분류도 원 예외를 출력하지 않는다. 합성 보고서와 stdout 요약에 홈·`/Users/`·`/var/folders/`·execPath가 없다는 회귀를 추가했다. 실행 요청의 잘린 execArgv 문장은 현재 사용하는 경로 없는 두 옵션만 기록하는 것으로 해석했으며, 다른 옵션을 조용히 버리지 않고 거부한다.

### A-12 지문 버전 관리 / A-13 집계 방법

| 버전 | JSON | 상태·대체 이유 |
| --- | --- | --- |
| r1 | [2026-11-11 지문](2026-11-11-admin-access-review-fingerprint.json) | **검토 후보 r1 — 3차 재검토 후 코드 보완으로 대체, 미통과**. 기존 JSON과 모든 해시는 변경하지 않음. 기존 집계 `ced445b86f8d184702ee42ca0c5e99155d46515234f489201d75a313cb220972` 보존 |
| r2 | [2026-11-12 지문](2026-11-12-admin-access-review-fingerprint-r2.json) | 작성 당시 CLAUDE_REVIEW_PENDING → 사용자 전달 [4차 소스·문서 검토 통과](#fourth-review-20261112) 후 **CLAUDE_REVIEW_PASSED**. 고정 해시는 그대로 보존 |
| r3 | [2026-11-12 r3](2026-11-12-admin-access-review-fingerprint-r3.json) | **5차 재검토 후 코드 보완으로 대체, 미통과**. 값 일치 확인과 검토 통과를 구분하고 기존 JSON 보존 |
| r4 | [2026-11-12 r4](2026-11-12-admin-access-review-fingerprint-r4.json) | 사용자 전달 [6차 검토 통과](#sixth-review-20261112)에 따라 **CLAUDE_REVIEW_PASSED**. reviewState/reviewedAt/reviewEvidence만 갱신하고 고정 지문은 보존 |

r2는 HEAD `20467a716032009b1f226e59522e080607adb80c`·Node `v24.15.0`·소스57파일이다. statusSha256은 `bf376547d7aefdebfdeb2f86407fe8add5df5510e0fe873bc28eaeb4dfd1c79a`, sourceHashesSha256은 `6a30e93e5312b2ff330a3ec3beefc7500da2b96503a5760f15d02f04ca446257`이다.

reviewState는 사용자가 **해당 버전의 Claude 검토 통과**를 전달한 뒤에만 바꾼다. 바꿀 때 HEAD·statusSha256·nodeVersion·개별/집계 해시를 그대로 두고 검토 날짜 reviewedAt와 근거 절 reviewEvidence를 남긴다. 코드가 바뀌면 기존 값을 다시 계산해 덮어쓰지 않고 별도 후보를 만든다.

r2의 sourceHashesAlgorithm에 계산 규칙을 명시했다. 경로를 **UTF-16 코드 단위 오름차순**으로 비교(`a < b ? -1 : a > b ? 1 : 0`, localeCompare 미사용)하고, `[경로, SHA-256]` 배열을 공백 없는 `JSON.stringify`로 직렬화한다. 그 문자열의 UTF-8 바이트(BOM/끝 개행 없음)에 SHA-256을 적용한다. 순수 함수 sourceHashesJson을 사용하며 식은 `sha256(sourceHashesJson(hashes))`다. status는 개행을 포함한 Git stdout 바이트 그대로 해시를 구한다.

이전 A-5 실행 기록의 “계산 명령은 JSON에 있다”는 부정확했다. 이전 JSON에는 statusCommand만 있고 집계 식은 없었다. 과거 기록값을 바꾸지 않고 새 JSON에 식·직렬화 규칙을 추가해 정정한다. 이번 변경 전체(테스트·문서·새 지문 포함)의 전후 SHA-256은 새 로그의 final-scope.json에 남긴다. 새 파일의 beforeSha256은 null이며, 이전 지문 JSON의 시작점 동일성도 대조한다.

### 3단계 — 요구사항 문서화만, 구현은 별도 지시 후

| 항목 | 후속 요구사항과 현재 한계 |
| --- | --- |
| D-3 pg severity 언어 의존 | 설치된 pg-protocol parser는 번역되는 S 필드를 severity로, postgres.js는 번역되지 않는 V 필드를 severity로 쓴다. 현재 영어 ERROR/FATAL/PANIC 한정 판별은 비영어 lc_messages에서 OTHER로 분류해 isolation의 거짓 STOP을 만들 수 있다. DatabaseError의 비어 있지 않은 severity 문자열을 인정하거나 ledger에서 lc_messages를 확인하는 방안을 별도로 결정하고 번역된 severity 회귀를 추가한다. 이번 classifySqlFailure 변경 없음. **D 전 권장** |
| D-4 0012 보호 범위 잔여 | journal 트리거가 참조하는 `staff_auth_audit.immutable()`의0003 본문·언어/volatility/SECURITY DEFINER/search_path/인자/결과형도 대조한다. 선택 보완으로 소유자 외 전체 journal ACL을 확인해 현재4역할 한정 실효 권한 검사를 보강한다. 이번 구현 없음. A의 MISSING_ONLY는 이 미검사 범위의 일치를 보증하지 않음. **D 전 권장** |
| C-1 추가 | 기존 요건에 더해 공통 실행기를 재사용하여 preflight·attest·증거·지문/실행 전후 대조를 상속한다. 제안 연결 역할은 outfoot_migrator, 같은 전용 연결에서 SET ROLE outfoot_owner, 마지막 RESET ROLE/lock 해제/연결 종료다. 기존 migrate.ts와 target 허용 역할에 맞춘 설계이며 실제 권한은 미검증이다. migrate.ts의 금지 문장 검사를 재사용하며0014 한 파일과 원장 기록만 같은 transaction/advisory lock에서 처리한다. 모든 미적용 파일을 적용하는 applyMigrations를 그대로 호출하지 않는다. C 도구 추가 때 해시 목록·새 지문을 갱신하고 독립 검토한다 |
| B-1 추가 | **PG만** 대상으로 한다. 정확한 소유 컨테이너 ID를 대조하고 원래 실행 중인 자원을 유지한다. 이번에 시작한 PG만 정지한 뒤 서비스 상태를 다시 확인한다. 명령 종료0만으로 복구를 판정하지 않는다. S3 시작·새 환경·초기화·target.resume은 범위 밖 |
| D-1/D-2 유지 | 신호 종료 시 단일 정리/복구 기록과 Docker 자원 전후 대조는 기존 요건대로 **D 전 필수**다. 이번에도 미구현. SIGKILL 등의 불확실성과 잔여 lock의 별도 판단은 유지 |

인증서 만료 추정은 이전 기록대로2026-11-17 18:22 KST 무렵이며, 이번에 실제 파일은 열지 않았다. CA/PG 만료면 STOP이며 갱신은 A~D 범위 밖이다. P3-2는 운영 로그만·관리자 화면 미표시·IP 원문/해시/일부 값 미기록의 **결정 완료·구현 대기**를 유지한다.

### 이번 직접 검증과 보존 범위

새 로그: `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-review3-e_rvqc81/`(디렉터리0700·파일0600). 이전/Claude 수치와 합산하지 않으며 기존 로그를 덮어쓰지 않았다.

| 검사 | 이번 결과 |
| --- | --- |
| preflight 회귀 | 수정 전 **3실패/5통과**(`preflight-red.log`) → **8통과**(`preflight-green.log`) |
| support 회귀 | 수정 전 **5실패/32통과**(`evidence-red.log`) → **37통과**(`evidence-green.log`) |
| 직접 Node 단위5파일 | `node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-support.test.ts tools/ui-review/admin-access-protected.test.ts tools/ui-review/admin-access-preflight.test.ts tools/ui-review/target-scope.test.ts tools/ui-review/files.test.ts`. 최종 **56통과, 실패0**(`tools-final-confirmed.log`). 이전47과 합산하지 않음 |
| 타입·lint | workspace noEmit·lint 비수정과 hook 부재를 먼저 확인. `npm run typecheck` **통과**, `npm run lint -- --max-warnings=0` **통과**(typecheck-final.log/lint-final.log). 직전 동일 최종 소스 실행은 로그만 확보되어 종료 코드까지 확보한 위 최종 회차를 보고 기준으로 사용 |
| 정적 확인 | `git --no-optional-locks diff --check`, 시작점 차이/전체 파일 SHA-256, 이전 지문 보존, apps/api/dist 크기·mtime 대조. 결과는 diff-check.log/final-scope.json/whitespace-check.json |

실행형 도구를 테스트에서 import하지 않고 주입한 합성 inspect/인증서·합성 임시 파일만 사용했다. 추출·A~D·DB/SQL·Docker/서비스/브라우저·.local/62550/A/B/C에 접근하지 않았으며 루트 npm test/build나 migration·runtime·ui23 동작 변경도 하지 않았다. 커밋/스테이징/공개 없음. 다음은 **이 diff와 r2 지문의 Claude 읽기 전용 재검토**이며 추출과 A를 자동 실행하지 않는다.

아래는 **이전 회차 기록**이며 당시 후보/절차와 검사 수치를 현재 통과 근거로 재사용하지 않는다.

<a id="a-preparation-20261111"></a>

## Claude 2차 재검토 후 승인 A 전 보완 · 2026-11-11

사용자 전달 Claude 판정은 **R-P2·R-P3-1·2·3 소스 기준 해소, P1/P2 없음, 실제 PostgreSQL 미검증**이다. R-P3-4는 (나) 선택이 끝났으나 추출 절차가 없어 승인 A 실행 준비가 아니었다. 이번 범위는 A-1~A-8 도구·문서 보완과 빌드 없는 단위/합성 검사다. **2단계 D-1·D-2·C-1·B-1은 아래 요구사항 문서화만 했으며 구현하지 않는다.** 조건부 승인 A~D를 이번 작업의 실행 권한으로 사용하지 않는다.

시작 기준 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, status82항목/실제94파일·스테이징0, 직전 `final-scope.json`의 8파일 afterSha256이 모두 일치했다. 최초 요청의 status 해시는63자리여서 먼저 멈췄고, 실제64자리 `c0c8e3fcd5a258625dfd51198cc780456f114988ad15857d75c7462ce6a6373a`를 보고한 뒤 사용자의 “진행해줘”로 기준 정정을 확인했다. 기존 변경·증거를 보존한다.

### A-1 / R-P3-4 (나) 결정 완료 · 추출 절차 Claude 검토 대기 · 미실행

선택은 **보호 대상에서 필요한 식별값만 제한적으로 읽기**다. `createReviewTarget('ui23')`의 dir와 load 구현은 `.local/ui23-review/state.json`을 사용한다. `docs/37_UI_REVIEW_LOCAL.md`의 고정 디렉터리 기록과 `docs/39_LOCAL_USER_TEST.md`의62550/62551/62552·project `outfoot-ui23-5991dbcf` 기록이 연결 근거다. **코드상 출처 경로는 확정했으나 현재 파일이 실제 보호 대상인지는 미확인**이다. .local을 열어 확인하지 않았고 실행 시 값 대조를 생략하지 않는다. 고정 project·포트·token 접두사 대조는 오기/잘못된 대상 방지이며 독립적인 소유 증명이나 같은 UID/root의 변조 방어가 아니다.

검토 대상은 `tools/ui-review/admin-access-protected-manifest.ts`와 import-safe 지원 모듈 `admin-access-protected.ts`다. 지원 모듈의 순수 검증과 합성 임시 파일 검사를 실행부와 분리했다. 실행부는 테스트에서 import하지 않는다.

| 구분 | 후속 실행에서 허용할 정확한 범위 |
| --- | --- |
| 명령 | 저장소 루트에서 `node --experimental-transform-types --no-warnings tools/ui-review/admin-access-protected-manifest.ts`. 임의 경로/추가 인자 없음. **Claude 검토 통과 후 사용자가 추출 실행을 지시할 때만** 실행 |
| 읽기 | `.local`·출처/출력 디렉터리의 소유·모드·실경로 metadata 확인. 보호 대상의 `state.json` **한 파일을 한 번 open하고 한 번의 최대1MiB 읽기**로 취득. 파일은 소유자 일치·일반 파일·link1·정확한0600이어야 함. 전후 크기/mtime/ctime 불일치도 거부 |
| 검증 | project=`outfoot-ui23-5991dbcf`, ports={api:62550,pg:62551,s3:62552}, token=정규 UUID 형식, systemId=숫자 문자열, project=`outfoot-ui23-`+token 앞8자. 누락·오류면 중단하며 다른 state를 검색하지 않음 |
| 쓰기 | `.local/admin-access-integration/protected-target.json` 하나를 O_EXCL/O_NOFOLLOW·0600으로 신규 작성. 필드는 token/project/systemId/ports 네 개만. 같은 admin-access 디렉터리의 command.lock 생성·정상 해제만 추가 허용. 출력 디렉터리가 없으면 생성하지 않음 |
| 출력 | 성공/실패 고정 code와 manifestSha256만. token/systemId 원문·state 원문·원 오류/cause·자격정보를 stdout/stderr/로그/증거/문서/대화로 내보내지 않음 |
| 중단 | 기존 manifest 또는 심볼릭 링크, 부적합 권한/소유·경로, 원본 변경·초과 크기, 잘못된 JSON/신원, 기존 lock, 쓰기/닫기/잠금 해제 실패. 자동 덮어쓰기·삭제·재시도 없음 |
| 금지 | 보호 ui23 디렉터리의 lock/임시 파일/state 저장, ui23의 load/attest/connect/resume/save helper, DB 연결·docker exec·비밀번호/설정 변경 |

state에는 passwords/s3/phoneEncryption/phoneLookup/authSecret/admin이 같이 있어 메모리로 읽히는 것을 피할 수 없다. 이 값들을 출력/오류 체인에 남기지 않는 것이 핵심이다. JSON.parse를 포함한 모든 예외는 고정 코드로 바꾼다. 부분 파일 쓰기나 unlock 실패는 성공으로 처리하지 않으며, 남은 파일/lock을 임의 제거하지 않는다. 일반 실행기의 manifest 읽기도 strict 네 필드와 접두사 일관성을 확인한다. **이번에 manifest를 만들거나 보호 파일을 읽지 않았다.**

### A-2 사용자 결정·조건부 승인과 실행 경계

P3-2는 **결정 완료 · 구현 대기**다. 차단된 관리자 로그인을 개발·운영 로그에만 보관하고 관리자 감사 화면에는 표시하지 않는다. IP 원문뿐 아니라 **해시·일부 주소도 남기지 않는다**(IPv4 단순 해시는 전수 대입으로 복원될 수 있어 익명화로 간주하지 않음). 이번에는 로그 코드를 추가하지 않았다.

후속 설계에서 정할 항목:
- 최소 필드: 시각·사건 종류·DENIED/UNKNOWN 구분·policyRevision·attemptId, 계정 식별자 포함 여부.
- 이 사건은 “비밀번호는 맞았으나 허용되지 않은 네트워크”라는 정보를 드러낸다. 열람 범위·경보 여부를 따로 정한다.
- 보관 기간·저장 위치·접근 권한·반복 시도 기록 제한. 비밀번호/세션/접속 문자열 기록은 허용하지 않는다.

사용자가 대화에서 아래를 각각 조건부 승인했다. **조건부 승인 ≠ 실행 준비 완료 ≠ 이번 회차 실행 권한.** 동일 조건·범위는 반복 승인하지 않되 범위 확대·새 작업은 별도 승인이다. 최신 요청에 따라 추출 실행과 A~D는 이번 완료 뒤 자동 시작하지 않는다.

**5차 보완의 A 조건 추가:** [한정 Docker 메타데이터·고정 launchd label 읽기](#fifth-review-fixes-20261112)는 당시 사용자 확인이 필요했다. 이후 [6차 기록의 사용자 결정 (가)](#sixth-review-20261112)로 해당 추가 읽기를 포함했으며, 별도 추출/A 실행 지시는 여전히 필요하다.

| 승인 | 확정된 조건과 제외 범위 |
| --- | --- |
| A | 보완 도구와 추출 절차의 Claude 검토 통과·준비 조건 충족 후 별도 admin-access DB 신원·원장·함수·격리·권한을 읽기 전용 확인. 불일치는 고치지 않고 보고.62550 DB/A·B·C는 제외 |
| B | 대상 확인과 전용 시작·정지 절차 검토 후 필요할 때만. 원래 실행 중인 서비스 유지, 이번에 시작한 것만 종료해 시작 전 상태로 복귀. 신규 환경·초기화·삭제·migration 적용 제외 |
| C | A가 MISSING_ONLY, 업무 누락이 정확히 `[0014_request_login_read_committed.sql]`, role 누락 `[]`, 다른 불일치 없음. 전용 적용 절차 검토 후 원장/해시 기록. 임의 SQL/기존 migration 수정 금지 |
| D | Claude 검토·A 불일치 해소·필요한 C 완료·최종 소스 지문 고정 후 별도 합성 대상의 check/races/isolation. 일시 역할/상태 변경·시험 세션/감사 생성·동시 요청/실패 주입. 기존 역할/상태/세션과 정리 결과 보존·실패/불명 그대로 보고 |

62550·A/B/C·M06 원본/복원 자료·볼륨·private 설정을 보존한다. 공개/ngrok·M07/M08·원격 변경·커밋/푸시는 승인 밖이다. **인증서 갱신도 A~D 밖**이다.

`packages/server-adapters/src/postgres/pool.ts`는 `expectedMigrations.some(e => !applied.some(...))`로 기대 목록의 **부분집합 포함 여부**를 검사한다. 기존 기대 항목/해시가 맞으면 더 뒤의0014가 추가되어도 실패하지 않으므로 **0014 적용 후 api.json 갱신 불필요**다. 과거 계획의 설정 갱신 가능성 문구를 정정하며, 자동 설정 재생성은 금지한다.

검수용 인증서는 target.ts의 `openssl -days 7`로 생성된다. admin-access 생성 기록이2026-11-10 18:22 KST이므로 만료는 **2026-11-17 18:22 KST 무렵으로 추정**할 뿐이다. 실제 validFrom/validTo/valid는 A 실행 전 인증서 자체로 확인한다. 보호62550의 별도 TLS 이력과 혼동하지 않는다. 만료라면 갱신/prepare를 하지 않고 STOP 및 별도 제안이다.

### A-3·A-4 실행 전 상태·증거 보강

공통 admin-access 실행기의 PREFLIGHT에서 state에 기록된 postgres/s3 **정확한 컨테이너 ID**만 제한된 docker inspect 형식으로 조회한다. 서비스별 id/status/running만 증거에 남기고 inspect 원문은 남기지 않는다. stopped/paused/restarting 등은 `ADMIN_ACCESS_TARGET_NOT_RUNNING`으로 중단하고 work/DB 연결에 진입하지 않는다. target.certificates(false)의 ca/postgres/s3 validFrom/validTo/valid도 제한된 형태로 남기며, 날짜 범위가 잘못됐거나 만료되면 STOP이다. inspect/인증서 자체 읽기 실패도 STOP이며 미확인 사실을 정상으로 간주하지 않는다.

`validateContainer`와 target.ts/safety.ts의 기존 ui23 준비 동작은 변경하지 않았다. preflight의 환경 I/O는 호출자가 주입하며 단위 검사는 합성 inspect/인증서만 사용한다. attest와 connect의 기존 검사는 그대로 뒤에서 적용된다.

증거에 `protectedManifestSha256`(입력 바이트의 SHA-256), `nodeVersion=process.version`, 연결해 조회한 `postgresVersions`(server_version), `executorRole=DEVELOPMENT_OPERATIONS`를 추가했다. 개인 이름/계정명/환경변수를 실행 주체로 수집하지 않는다. DB 연결 전 실패로 버전을 읽지 못하면 빈 목록으로 남기며 확인했다고 쓰지 않는다. manifest 값은 증거에 복제하지 않는다. Git 조회는 `git --no-optional-locks status --porcelain=v1`로 바꿨고 기본 미추적 디렉터리 집계 형식을 유지했다(`--untracked-files=all` 미사용).

### A-5 검토 기준 지문 고정

최종 HEAD·statusSha256·`evidenceSourcePaths`의 전체 경로별 SHA-256과 정렬 집계 해시는 저장소 문서 [고정 지문 JSON](2026-11-11-admin-access-review-fingerprint.json)에 보관한다. OS 임시 로그만을 기준으로 삼지 않는다. 이 JSON은 **검토 후보 지문이며 Claude 검토 통과 표시는 아니다**. 문서 자체를 해시 목록에 넣어 자기 해시 순환을 만들지 않으며, 모든 실행 코드/관련 계약/SQL/lockfile 목록은 공통 실행기와 같다. Git status는 파일 내용 증명이 아니므로 반드시 개별 소스 해시와 함께 비교한다.

A/D 실행 전과 결과 해석 때 증거의 head/statusSha256/전체 hashes가 **Claude가 검토한 이 지문**과 같아야 판정 근거로 사용한다. 다르면 다른 소스로 실행한 결과이며 검토 대상 통과 증거로 사용하지 않고 중단·재검토한다. B/C/D-1 등 후속 구현으로 소스가 바뀌면 새 지문과 그에 대한 검토가 필요하다. 실행 중 변경은 공통 source_hashes_unchanged로 다시 실패 처리한다.

### A-6 실제 종료와 잔여 lock

A 실행자는 프로세스 종료 코드, stderr의 `ADMIN_ACCESS_TOOL_FAILED` 유무, 새 evidenceFile 이름을 별도로 기록한다. 결과 파일의 exitCode/decision과 실제 종료 코드를 대조한다. READY/0, MISSING_ONLY/1, STOP/1의 의미를 구분하고, 불일치 또는 TOOL_FAILED가 있으면 **STOP**이다. 파일 작성 뒤 unlock이 실패하면 증거에 READY가 남더라도 프로세스 실패가 우선한다. 증거가 아예 없으면 확인 미완료다.

**6차 P3-a 보완:** stderr의 stage가 `UNLOCK`이면 `lockRetained` 값과 무관하게 자기 command.lock이 남았을 수 있다고 보고한다. 현 코드에서는 rmdir 실패에도 false가 남을 수 있으므로 잠금 부재의 근거로 사용하지 않는다. 자동 삭제·재실행하지 않는다. 코드 보정(`UNLOCK_FAILED` 사유 추가와 실제 잠금 불확실성 표시)은 다음 코드 회차의 후속이며 이번에는 구현하지 않았다.

남은 command.lock은 자동 제거하지 않는다. 존재 사실과 불확실한 실행/정리 상태만 보고한다. 제거는 .local 쓰기이므로 별도 사용자 결정·실행자 종료/소유 확인 후의 절차가 필요하다. 현재 잠금 해제는 기존 withLock의 정상 종료 경로뿐이며, 사전 잔여 lock 강제 해제 기능은 없다. 잘못된 실행 인자에도 ADMIN_ACCESS_TOOL_FAILED/ADMIN_ACCESS_USAGE 고정 진단을 출력한다.

### A 증거 확인 체크리스트 — 6차 P3-b 보완

- 증거의 HEAD·statusSha256·전체 소스 해시·nodeVersion을 검토된 r4와, protectedManifestSha256을 성공 추출의 E-2 기록과 대조한다. 실제 종료 코드·stdout·stderr·증거 decision/exitCode도 함께 확인한다.
- `details.resources.before.target.presence`와 `after.target.presence`에서 **containers·networks·volumes가 모두 present**인지 확인한다. attest가 검수 대상 자원의 존재를 요구하므로 정상 결과에서는 모두 present여야 한다.
- 하나라도 absent이면 **필터 해석 불일치 가능성으로 취급하고 STOP·보고**한다. 증거의 READY/MISSING_ONLY나 전후 MATCH를 채택 근거로 사용하지 않는다. 스냅샷이 없거나 조회 불가인 경우도 확인 실패이며 판정 근거로 사용하지 않는다. 원인을 고치거나 재실행하지 않는다.
- 이 절차는 이름 필터 해석의 실제 환경 미검증을 보완하는 실행자 규칙이다. 보호 그룹의 모든 부재가 실제 부재임을 별도로 입증하거나 DB/자료 불변성을 보증하는 검사는 아니다. 보호 그룹 absent/unloaded 자체를 오류로 바꾸지 않는다.

### A-7·A-8 오류 및0012 보호 범위

`classifySqlFailure`는 설치된 pg DatabaseError/postgres.js PostgresError의 Error 클래스 형태와 ERROR/FATAL/PANIC severity를 확인한 경우만 5자리 code를 SQLSTATE로 취급한다. 일반 Node ELOOP/EPERM/EBUSY와 단순 `{code:...}`는 OTHER다. 실제 드라이버 객체를 합성한25000은 ISOLATION_GUARD로 유지한다. 이것은 진단 분류이며 신뢰/인증 경계는 아니다. 원문 오류/SQL을 기록하지 않는다.

0012가 생성/교체한 **6함수 전부**와 기존 gate를 비교한다. 함수별 언어(sql/plpgsql), volatility(s/v), SECURITY DEFINER, search_path, 결과형, 인자를 명시하고 본문과 함께 검사한다.

| 함수 | 원장상 마지막 정의 후보 |
| --- | --- |
| begin_request_login / finish_request_login / request_login_result | 0012 |
| last_login | 0003 → 0012 |
| admin_records | 0007 → 0012 |
| admin_rows | 0007 → 0008 → 0012 |
| request_login_gate | 0013 → 0014 |

journal의 immutable 트리거는 존재·BEFORE UPDATE OR DELETE·FOR EACH ROW·활성·조건 없음·`staff_auth_audit.immutable()` 연결을 검사한다. outfoot_auth/outfoot_api/outfoot_archive_importer/outfoot_auth_collector의 journal 실효 테이블 **및 컬럼** 직접 권한이 없어야 한다. 원장 없는 객체나 기록된 객체 누락/속성 불일치, 함수 변경, 직접 권한은 DRIFT/필수 사실 실패로 STOP이다. 단순히0014만 빠졌다고 MISSING_ONLY로 처리하지 않는다. SQL·메타데이터 표현과 실제 실행은 여전히 PostgreSQL에서 미검증이다.

### 2단계 요구사항 — 이번 구현 없음

| 항목 | 별도 구현·검토할 요구사항 |
| --- | --- |
| D-1 강제 종료 정리 | SIGINT/SIGTERM 첫 신호에 새 검사를 중단하고 진행 중 작업 종료/rollback 후 기존 단일 정리 경로를 한 번 수행, 증거 기록, 종료1. 반복 신호는 중복 정리를 시작하지 않도록 처리 규칙을 정한다. 변경 전 원 role/status를0600 별도 복구 기록에 보관. SIGKILL/프로세스 사망은 정리를 보장할 수 없으며 잔여 lock/세션/역할 상태를 불확실로 보고해 별도 복구 절차를 따른다. **현재 신호 처리는 없으므로 D 착수 전 필수 보완** |
| D-2 자원 전후 대조 | 승인된 검사 전후 Docker 자원의 이름·ID·상태만 수집해 비교.62550/62551/62552·보호 project outfoot-ui23-5991dbcf 및 기존 launchd 작업에 영향이 없는지 확인. inspect 원문/환경변수/자격정보 출력 금지. 비교 도구와 안전한 증거 보관은 별도 구현·검토. 이번 사전점검은 대상 상태 조회만이며 전체 전후 비교 구현이 아님 |
| C-1 0014 전용 적용 | MISSING_ONLY라는 문자열만 신뢰하지 않고 missing.migrations가 정확히 `[0014_request_login_read_committed.sql]`, missing.roleMigrations가 `[]`인지 검사. 같은 command.lock 안에서 ledger 사실을 재수집해 확인과 적용 사이 변경을 차단. 고정 지문과0014 해시 대조 후 DB advisory lock·동일 transaction 안에서 그 한 파일과 원장 기록만 처리. 전체 미적용 파일을 적용하는 기존 applyMigrations를 그대로 호출하지 않음. 적용 후 ledger 재수집. 실패하면 자동 재시도/수정 없이 보고.0001~0013 변경·수동 원장 기입 금지 |
| B-1 대상 시작·정지 | A 사전점검에서 PG 정지가 확인된 경우에만 전용 경로를 검토. 정확한 소유 컨테이너 ID·project·token·포트 대조 후 시작하며 원래 실행 상태를 기록. 기존 실행 자원은 유지하고 이번에 시작한 것만 종료. 신규 환경/DB 초기화/볼륨/설정 생성은 금지. S3 등으로 조작 범위를 자동 확대하지 않음. 조건부 초기화가 있는 target.resume을 사용하지 않음 |

### 이번 실행 기록

**A-1~A-8 도구·문서 보완 및 빌드 없는 단위/합성 검증 완료 / Claude 재검토 대기.** 실제 DB 검증 완료·승인 A 준비 완료·Task23 DONE으로 판정하지 않는다. 2단계는 문서화만 했고 추출/A~D는 자동 실행하지 않는다.

새 로그 디렉터리는 `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-a-prep-p3yzfagn/`(디렉터리0700·파일0600)이며 기존 로그를 덮어쓰지 않았다. 임시 위치는 소실될 수 있으므로 고정 지문은 저장소 JSON에도 남겼다. 이번 결과와 이전 회차·Claude 검사 수치는 합산하지 않는다.

| 직접 실행한 검사 | 이번 결과/로그 |
| --- | --- |
| `node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-support.test.ts` | A-7/A-8 RED **5실패/26통과**(`support-red.log`) → **31통과**(`support-green.log`). 기존 일반 SQL 오류 fixture를 실제 pg/postgres.js Error 생성자로 바꿔 드라이버 판별 계약을 반영 |
| 같은 Node 명령의 `tools/ui-review/admin-access-protected.test.ts` | 추출 지원 부재 RED **5실패/0통과**(`manifest-red.log`). 최초 GREEN 시도에서 합성 tmp의 /var 심볼릭 경로 때문에2실패/3통과(`manifest-green.log`); 테스트 fixture만 realpath로 정규화해5통과(`manifest-green-final.log`). strict manifest 읽기 추가 RED **1실패/5통과**(`manifest-strict-red.log`) → **6통과**(`manifest-strict-green.log`). 파일 경계 검사를 완화하지 않음 |
| 같은 Node 명령의 `tools/ui-review/admin-access-preflight.test.ts tools/ui-review/admin-access-support.test.ts` | 상태/인증서·증거 필드 RED **4실패/31통과**(`preflight-evidence-red.log`). 구현 후 manifest 검사까지3파일40통과(`preflight-evidence-green.log`) |
| `node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-support.test.ts tools/ui-review/admin-access-protected.test.ts tools/ui-review/admin-access-preflight.test.ts tools/ui-review/target-scope.test.ts tools/ui-review/files.test.ts` | 최종 **5파일47통과, 실패0**(`tools-final.log`). 0012가 정의한6함수와 선언 계약의 소스 대조 포함. 실행형 도구 import/실행 없음 |
| `npm run typecheck` | 최초 테스트 fixture에서 postgres.js 실제 생성자와 .d.ts의 차이1건(`typecheck-first.log`). 실제 클래스 생성 fixture를 Reflect.construct로 맞춘 뒤 최종 통과(`typecheck-final.log`). 모든 workspace --noEmit·도구 tsc noEmit 확인 |
| `npm run lint -- --max-warnings=0` | 최초 오류 cause 보존 규칙2건(`lint-first.log`). 비밀값 포함 가능 원 오류/cause를 버리라는 요구에 따라 해당2줄만 사유를 적어 제한적으로 예외. 최종 오류0·경고0(`lint-final.log`) |
| 순수 evidenceSourcePaths만 import한 정적 지문 작성·재대조 | 실행기와 같은 Git 명령·경로 목록 사용. 소스57파일, 업무 SQL14·role SQL7. 실행 도구/metadata/DB 호출 없음. 고정 JSON은 검토 후보이며 통과 증명이 아님 |
| git diff --check·새 파일 공백·범위/산출물 대조 | 최종 `diff-check.log`, `final-scope.json`, `whitespace-check.json` 참조. 기존7파일 수정·신규6·삭제0, 범위 밖 변경0 |

최종 지문:
- HEAD: `20467a716032009b1f226e59522e080607adb80c`
- statusSha256: `ebc5112c643bd7d0be02bef4bea0ad377fee117e93fb88d6dcae4aab0b504771`
- 소스57파일 정렬 해시 목록의 SHA-256: `ced445b86f8d184702ee42ca0c5e99155d46515234f489201d75a313cb220972`
- 각 파일의 실제 SHA-256과 계산 명령은 [고정 지문 JSON](2026-11-11-admin-access-review-fingerprint.json)에 있다. 실행 Node는 v24.15.0이다.

이번 수정7파일은 `README.md`, `docs/15_TASKS.md`, 이 감사 계획, `admin-access-support.ts`, `admin-access-support.test.ts`, `admin-access-run.ts`, `admin-access-ledger.ts`다. 신규6파일은 `admin-access-protected.ts`/`.test.ts`, `admin-access-protected-manifest.ts`, `admin-access-preflight.ts`/`.test.ts`, 고정 지문 JSON이다. 새 도구는 tools/ui-review 안에만 추가했다.

0001~0014·target.ts/safety.ts·apps/api·server-adapters 및 관련 없는 UI/Runtime private/ingress 변경은 시작점 해시와 같다. apps/api/dist의 파일 크기·mtime도 같다. .local·62550/A·B·C에 접근하지 않아 내부 상태를 재검증했다고 주장하지 않는다. DB/SQL·추출/cli/check/races/isolation/ledger 실행·Docker/서버/브라우저/launchd/ngrok·패키지 설치·루트 npm test/build·커밋/스테이징/푸시는 하지 않았다. 실제 파일 출처·Docker inspect/인증서·PG 함수 metadata/권한/잠금은 미검증이며, 다음은 Claude 읽기 전용 재검토다.

아래는 **이전 회차 기록**이며 당시의 “결정 대기/승인 대기”나 수치를 현재 상태로 재사용하지 않는다.

<a id="r-review-20261110"></a>

## 이전 회차 기록: Claude 재검토 · 2026-11-10

사용자 전달 재검토 결과: 이전 P2-1은 **소스 기준 해소·실제 PostgreSQL 검증 없음**, P2-2/P3-3·4·8은 문서 정리, P3-1·5·6·7은 해소됐다. 당시 P3-2는 결정 대기였으며, 아래 사용자 결정으로 정책 방향만 정했다. 새 **R-P2 1건·R-P3 4건으로 승인 A 전 보완 필요**였다. 재검토 통과나 DB 검증 완료가 아니다. 아래 `review-fixes-20261110` 절과 기존 수치는 이전 회차 기록으로 보존한다.

이번 Codex 시작 기준은 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, 기본 status82항목/실제94파일, 추적 +2,655/−147, 스테이징0으로 일치했다. 승인 범위는 도구·문서와 빌드 없는 소스/합성 검사다. DB/실행 도구·환경·공개·커밋은 실행하지 않는다.

| 항목 | 이번 처리 | 한계 |
| --- | --- | --- |
| R-P2 요구1 | ledger의 사실 수집과 마지막 판정을 분리. 원장 불일치·개별 읽기 오류 뒤에도 나머지 사실 수집 | 설정 신원·보호 대상·attest/owner DB 신원 같은 안전 선행 조건 실패는 즉시 중단. 잘못된 대상에 계속 연결하지 않음 |
| R-P2 요구2 | 업무/role 원장을 각각 MATCH·MISSING_TAIL·DRIFT로 분류 | MISSING_TAIL은 정확한 이름/해시 앞부분만 허용. 중간 누락·추가·순서/해시 오류는 DRIFT |
| R-P2 요구3 | 원장에 기록된 마지막 정의를 선택하고 기준 파일/정의 해시/비교 결과 기록 | gate는0013 또는0014, finish는0012. 원장 DRIFT에서도 비교를 수집하되 신뢰된 적용 증명으로 해석하지 않음 |
| R-P2 요구4 | 0012 journal/RLS/begin·finish·result,0013 gate/trigger,0014 격리 가드와 원장 존재를 대조 | 원장 없는 객체·기록만 있고 없는 객체 모두 DRIFT. 가드 존재와 전체 함수 일치는 별개 검사 |
| R-P2 요구5 | READY·MISSING_ONLY·STOP과 누락 목록/중단 사유 기록 | READY만 종료0. 읽기 오류·확인되지 않은 필수 사실·정리/소스 변경 오류는 STOP |
| R-P2 요구6 | 분류·정의 선택/비교·객체 대조·최종 판정을 support 순수 함수로 분리, 회귀 추가 | 실제 PG가 아닌 합성 입력 검사 |
| R-P2 요구7 | 현재 예상 A 결과와 C 요청 조건을 아래 승인안에 반영 | 다른 항목이 모두 일치할 때만0014 누락으로 MISSING_ONLY |
| R-P3-1 | 허용 형식의 내부 코드만 식별자로 유지하고 공통 실행 단계/실패 단계 기록 | 원 오류 문자열·SQL·자격정보는 남기지 않음 |
| R-P3-2 | isolation 사례별 inserted 추가 | 성공 INSERT는 inserted=true/failure=null, 비SQL 실패는 inserted=false와 제한된 실패 분류. 가드 거부와 구분 |
| R-P3-3 | 요청 접근·인증 설정·실제 DB/계정 조회·업무 인증 구현·mapping·전체 SQL·lockfile 및 Git status 해시 추가 | 실행 전후 같은 목록 비교. 도구를 실행해 실제 증거를 만든 것은 아님 |
| R-P3-4 | 보호 대상 값의 출처 한계·선택지 문서화 | **승인 A 전 사용자 결정 대기. manifest 검사 코드는 변경하지 않음** |

### R-P2 수집·판정 방식

ledger는 각 항목을 PASS/FAIL/ERROR와 분류로 남긴다. owner 조회는 사실별 독립 READ ONLY transaction이라 한 SQL 오류로 다음 사실의 transaction이 중단된 상태를 물려받지 않는다. auth와 collector도 따로 읽기 전용 pool을 열고, 연결 실패로 확인할 수 없는 사실은 ERROR로 남긴다. 설정/보호 대상·DB 신원이 확인되지 않으면 안전 선행 조건에서 멈추며 STOP이다. check/races/isolation의 `run.check` 즉시 중단 동작은 유지한다.

원장이0013까지 정확하면 gate를0013과 비교한다.0013 기록 없이 trigger가 있거나0014 기록 없이 guard가 있으면 객체/원장 불일치이며 STOP이다.0013 해시가 다르면 현재 파일로 함수 비교 결과도 남기지만 원장 DRIFT를 해제하지 않는다. 원장을 읽지 못하면 함수 기준은 미확인으로 남겨 READY/MISSING_ONLY가 되지 않게 한다.

- **READY:** 두 원장·신원·보호 대상·실제/기본 격리·읽기 전용·권한·객체·함수가 모두 일치한다.
- **MISSING_ONLY:** 한 원장 이상이 정확한 앞부분이고 뒤쪽만 빠져 있으며, 다른 필수 사실은 모두 일치한다. 누락은 업무/role 목록을 구분한다. 종료 코드는1이다.
- **STOP:** 그 외 경우. 원장 DRIFT·미확인 사실·불일치와 정리 실패 등의 사유를 남긴다. 종료 코드는1이다.

현재 대상은 사용자 전달 기준0014 미적용이다. **다른 항목이 모두 통과한다면** 예상 A 결과는 `MISSING_ONLY`, 업무 누락 `[0014_request_login_read_committed.sql]`, role 누락 `[]`다.0013 수동 적용 가능성/원장 여부는 여전히 미상이며 사실이 다르면 STOP일 수 있다. 이 예상은 실제 DB 조회 결과가 아니다.

### R-P3-1·2 진단 구분

실패 식별자는 기존 AUTH_ISOLATION_UNSUPPORTED/AUTH_REJECTED 또는 `^(ADMIN_ACCESS|UI23|CHECK|SYNTHETIC)_[A-Z0-9_]+$`에 정확히 맞는 내부 코드만 기록한다. 그 밖의 메시지는 UNCLASSIFIED로 남긴다. 공통 단계는 LOCK/METADATA/LOAD_STATE/PROTECTED_TARGET/ATTEST/WORK/CLEANUP/EVIDENCE/UNLOCK이며, 실패가 난 단계도 별도로 보존한다. 원문 SQL/오류/비밀값은 기록하지 않는다.

isolation 결과의 inserted=true는 실제 INSERT가 성공했다는 뜻이며 가드 차단 실패다. SQL 오류 또는 비SQL 오류는 inserted=false와 SQLSTATE/제한된 식별자로 구분한다. 이후 ROLLBACK 성공 여부도 별도다. 이 파일은 이번에 실행하지 않았다.

### R-P3-3 소스 증거 범위

import/호출 경로를 정적으로 대조했다. `admin-access-check → @outfoot/server-adapters/src/index.ts → postgres/pool.ts`가 DB 설정/연결/probe를, `postgres/stores.ts → supabase/functions/api/database.ts`가 `withApiRole`과 `createPostgresStaffDirectory`의 실제 SQL을 제공한다. `auth/runtime.ts → @outfoot/api-core/src/index.ts → modules/auth/staffAuthenticator.ts`가 `authenticateStaffRecord`를 제공한다. 경계 파일과 이 구현들을 함께 해시한다. DB/계정 구현이 barrel 파일에 있다는 것으로 끝내지 않는다.

`evidenceSourcePaths`는 기존 runtime/pool/API auth·실행 도구/공통 도구에 더해 admin-network/admin-request-access, auth/config, 위 DB/계정·업무 인증 구현 및 계약 경계, db/postgres/tools/mapping, package-lock.json을 포함한다. 업무 migration과 role-migration은 매번 두 디렉터리의 모든 SQL 파일을 열거한다. 추가된 SQL 파일도 실행 전후 비교 대상이다. 정확한 목록은 support.ts의 함수와 이번 `evidence-paths.json` 정적 대조 기록에 남긴다.

`git status --porcelain=v1` stdout 원문을 그대로 SHA-256으로 계산해 statusSha256에 넣고, HEAD·전체 파일 해시와 함께 종료 때 비교한다. status 원문이나 설정·토큰을 증거에 넣지 않는다. 이 지문은 검수 코드/파일의 연결 근거이며 설치된 node_modules의 바이트나 실제 DB 적용 상태까지 보증하지 않는다.

### P3-2 사용자 결정 — 정책 방향 확정, 구현 대기

이 대화에서 사용자는 다음을 순서대로 결정했다: **차단된 관리자 로그인 시도는 기록한다 → 개발·운영 담당자의 운영 로그에만 보관한다 → 접속 IP 주소는 남기지 않는다.** 관리자 감사 화면에는 표시하지 않는다. 재검토 당시의 “사용자 결정 대기”를 현재 정책 상태로 재사용하지 않는다.

이번에는 결정을 문서화만 했고 운영 로그를 추가하지 않았다. 최소 필드/보관 기간/운영 접근 권한의 세부 설계·구현·검토는 후속이며, 비밀번호·세션 토큰·접속 문자열을 기록하는 승인이 아니다. 별도 DB 원장/업무 감사 화면 추가 또는 공개 승인으로 확대하지 않는다.

### 이전 회차 기록: R-P3-4 선택지 — 보호 대상 값의 출처

현재는 **(나) 결정 완료 · 추출 절차 Claude 검토 대기 · 미실행**이며 [최신 A-1 절](#a-preparation-20261111)이 우선한다. 아래 선택지/당시 미결정 문구는 이력이다.

보호 대상62550의 정확한 token/systemId는 사용자 제공이 없으면 그 대상의 state 또는 DB를 읽어야 알 수 있다. 이는 현재 보호 대상 접근 금지와 충돌한다. 도구는 manifest의 값이 실제62550 값인지 검증하지 못한다. **현재 확정된 보호 경계는 전체 project 이름과62550/62551/62552 포트 비교**이며, token/systemId 비교는 제공값이 정확하다는 추가 신뢰 전제에 의존한다. 공유 접두사/label은 구분 근거가 아니다.

| 선택지(아직 미결정) | 필요한 범위와 위험 |
| --- | --- |
| (가) 사용자가 직접 값 제공 | 에이전트가 보호 대상에 접근하지 않음. 사용자가 신뢰할 출처의 정확한 값을 제공해야 하며 오기/오래된 값은 도구가 검증하지 못함. 실제 값을 채팅/일반 로그로 출력하는 절차는 만들지 않음 |
| (나) 해당 값만 추출하는 별도 범위 승인 | 전용 읽기 전용 추출안·소유/신원·최소 접근·출력 보안 검토 뒤 승인 필요. state를 열면 다른 민감 설정도 메모리에 읽힐 수 있고 DB라면 별도 연결/자격정보 접근 범위가 필요함. 지금 승인된 A에는 포함되지 않음 |
| (다) token/systemId 선택, project/포트 필수 | 보호 대상 값을 추출하지 않고 진행할 수 있지만 다른 이름/포트로 연결된 동일 대상이나 복제본 식별은 약해짐. 현재 코드는 두 값이 필수이므로 별도 코드 보완·회귀·검토 후에만 선택 가능 |

이번에는 어떤 선택지도 실행하지 않고 `protected-target.json`을 만들지 않았다. manifest의 필수 필드/검사 코드는 그대로다. 사용자가 선택하고 필요한 후속 보완을 검토하기 전 승인 A는 요청하지 않는다.

### 이번 실행 기록

**R-P2/R-P3-1~3 도구 보완·소스/합성 검증 완료 / Claude 재검토 대기 / R-P3-4 결정 및 승인 A 대기.** 실제 DB 검증·공개 차단을 유지한다.

이번 Codex 로그는 `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-r-review-6o1tpoc0/`에 별도 보관한다(임시 위치, 시스템 정리 시 소실 가능). .local을 읽거나 쓰지 않았고 이전 로그/결과도 이동·덮어쓰지 않았다.

| 명령·검사 | 이번 결과·로그 |
| --- | --- |
| `node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-support.test.ts` | 새 분류/판정/증거 동작 부재의 RED **15실패/9통과**(`support-red.log`) → **24통과**(`support-green-first.log`). 추가 정의 비교/가드 식별 RED **2실패/24통과**(`definition-red.log`) → **26통과**(`support-green.log`) |
| 위 명령에 `tools/ui-review/target-scope.test.ts tools/ui-review/files.test.ts` 추가 | 최종 **3파일31통과, 실패0**(`support-final.log`). 실행형 스크립트는 import하지 않음 |
| `npm run typecheck` | 초기 테스트의 선택 필드 접근 진단1건 수정(`typecheck-first.log`) 후 전체 통과(`typecheck-final.log`). workspace --noEmit과 각 tsc 설정의 noEmit=true 확인 후 실행 |
| `npm run lint -- --max-warnings=0` | 전체 통과, 경고0(`lint-final.log`). fix/cache/build 없음 |
| support의 순수 `evidenceSourcePaths`만 import한 소스 경로/해시 대조 | **54파일 존재**, 업무 SQL14·role SQL7 포함. `evidence-paths.json`. 실행 도구·DB 메타데이터를 실행한 결과가 아님 |
| `git diff --check`, 변경 파일 공백/끝·시작점 지문 대조 | 최종 정적 확인: `diff-check.log`, `final-scope.json`, `whitespace-check.json` |

이전 회차64/15/9/14·실제34/7·Claude 결과와 합산하지 않았다. server-adapters/API 소스는 변경하지 않아 해당 Vitest를 반복하지 않았다. 루트/API npm test·빌드·functions:check·admin-access CLI/check/races/isolation/ledger 실행·DB 연결/SQL 적용·Docker/서버/브라우저/launchd·ngrok은 하지 않았다. SQL 문장·함수 metadata 반환 형태와 실제 READ ONLY/잠금 효과는 PostgreSQL에서 미검증이다.

이번 변경은 **기존8파일, 신규/삭제0**이다.

- `tools/ui-review/admin-access-support.ts`: 원장/정의/객체/최종 판정, 제한된 오류·INSERT 분류, 증거 범위/비교.
- `tools/ui-review/admin-access-support.test.ts`: R 회귀 및 기존 비밀정보 배제 검사 유지.
- `tools/ui-review/admin-access-ledger.ts`: 안전 선행 검사 뒤 모든 독립 읽기 수집, 마지막 판정.
- `tools/ui-review/admin-access-run.ts`: 단계·실패 단계, 전체 해시와 Git status 해시, ledger 종료 코드.
- `tools/ui-review/admin-access-isolation.ts`: inserted와 오류/거부 구분.
- `README.md`, `docs/15_TASKS.md`, 이 감사 계획: 재검토 결과·사용자 결정·최신 승인 조건·검사 범위.

0001~0014와 composition/entrypoint·server-adapters/API·관련 없는 UI/Runtime private/ingress 및 다른 미커밋 변경을 보존했다. apps/api/dist의 파일 크기·mtime은 시작점과 동일하다. .local 내부와62550은 접근/조작하지 않았으며 내부 상태를 별도 조회해 확인했다고 주장하지 않는다. 스테이징·커밋·푸시 없음. 다음은 Claude 읽기 전용 재검토이며 DB·커밋·다음 작업은 자동 진행하지 않는다.

<a id="review-fixes-20261110"></a>

## Claude 검토 보완 · 2026-11-10 Codex

사용자 전달 Claude 읽기 전용 검토는 **P1 0건·P2 2건·P3 8건, 실제 DB 검증 전 보완 필요**였다. 검토 통과가 아니다. 이번 승인은 코드·도구·문서와 빌드 없는 소스/합성 검사까지만이다. 시작은 main·HEAD `20467a716032009b1f226e59522e080607adb80c`, status75/실제87파일(수정35·미추적52), 추적 +2,604/−143, 스테이징0으로 일치했다. 아래 이전 상태 동기화·검사 수치는 당시 이력이다.

| 검토 ID | 이번 처리 | 판단·남은 조건 |
| --- | --- | --- |
| P2-1 | RC 시작/probe 검사, auth/collector pool 기본 RC, forward0014 비RC INSERT 가드, RR 도구 기대값 수정 | 구현·소스/합성 검사 범위. 실제 PG 적용·잠금 검증은 미실행 |
| P2-2 | 적용/설정 재기록 이력과18:35 이후 변경의 확인 한계를 아래에 명시 | 기록 없는 경로는 미상. 원장 검증 전 해시 보존 미검증 |
| P3-1 | 복구 AggregateError에 attemptId, API에 제한된 사건 로그 추가 | 일반 오류/잘못된 UUID는 추가 사건 없음. 응답 본문은 기존503 유지 |
| P3-2 | 생성 전 IP 거부의 감사 공백과 세 선택지 문서화 | **공개 전 사용자 결정 대기**, 구현하지 않음 |
| P3-3 | APPROVED 후 REJECTED의 무기한 추가·collector 신뢰 범위 기록 | 응답 유실 복구 의도와 자격정보 침해 위험 구분 |
| P3-4 | PENDING 세션 잔존과 승인된 읽기 전용 진단 도구 제안 | 자동 삭제/복구·진단 실행 없음 |
| P3-5 | 원 role/status 복원, 이번 발급 ID만 만료 변경, 기존 ID/expiresAt 집합 대조, 정리 독립 시도 | check/races의 식별한 새 세션만 정리. 감사/원장은 보존. 실제 실행 전 검토 필요 |
| P3-6 | deny-second·fail-second·promote-second에 pendingObserved 및 주입1회 단언 | 조회 횟수 자체가 변하면 검사가 실패하도록 유지 |
| P3-7 | races/isolation도 auth token/systemId를 state 전체 값과 대조 | 세 도구 모두 host/port/database도 연결 전에 대조. check의 API 설정에도 적용 |
| P3-8 | 업무 요청 조회 횟수·collector 연결/시간 제한과 부하 미검증 기록 | 부하 측정·최적화 없음 |
| T1 | 공통 HEAD/dirty·소스/SQL/도구 해시·실행 명령·시각·격리·종료/정리 결과 | 정리 완료 뒤 새 결과 파일. 과거 JSON 보충/덮어쓰기 없음 |
| T2 | isolation의 사례별 실제 RR·SQLSTATE·제한된 식별자·JSON | 25000 가드만 새 성공 기대값. 42501/40001/55P03/기타 별도 |
| T3 | check/races/isolation 및 ledger에 대상 디렉터리 withLock | 남아 있는 잠금은 자동 제거하지 않음 |
| T4 | 읽기 전용 admin-access-ledger.ts 구현 | 원장·함수·신원·격리·권한 확인. 실행 안 함. 승인 A 전 검토 필수 |
| T5 | admin-access-support.ts의 순수 로직과 단위 검사 분리 | 실행형 스크립트를 테스트에서 import하지 않음 |

### P2-1: 격리 전제와 호환성

0013은 PENDING 행을 수정하지 않고 잠근다. RR에서 PENDING 이전 snapshot이면 해당 행이 보이지 않고, PENDING 이후 snapshot도 잠금만으로 새 REJECTED를 보게 되지 않는다. 두 사례는 기존 코드에서 INSERT 성공이 예상되는 정적 검토 결과이며, 이번에 DB로 재현했다는 뜻이 아니다.

auth와 collector 모두 물리 연결 옵션에 `default_transaction_isolation=read committed`를 고정했다. collector도 finalizer의 잠금 뒤 최신 거부 기록을 읽어야 하므로 같은 전제를 적용한다. optional access의 startup/probe는 두 연결의 실제 `transaction_isolation`을 검사한다. startup 불일치는 AUTH_START_FAILED, probe는 false다.

0014의 `AUTH_ISOLATION_UNSUPPORTED`/SQLSTATE25000은 비밀번호·권한 거부의 AUTH_REJECTED/42501과 구분한다. 런타임은 이를401 자격 오류로 분류하지 않고 오류 경로로 드러낸다. `CREATE OR REPLACE`로 기존 trigger 함수 연결·행/BEFORE INSERT·무조건 실행 계약을 유지했다. **0001~0013의 주석/본문은 변경하지 않았다.**

0014가 적용되면 access 없는 기존 로그인도 비RC transaction에서는 INSERT가 차단된다. 기본 RC 경로는 동작을 유지한다. 이번 pool 고정 때문에 애플리케이션 연결은 DB의 비RC 기본값을 RC로 덮어쓰지만, 직접 연결/명시적 RR transaction의 로그인은 막힌다. 기본 DB/role 설정이 비RC인 환경은 승인 A에서 중단하고 호환성을 따로 판단한다. 새 migration은 작성만 했고 적용하지 않았다.

### P2-2: 과거 적용/재기록 경로의 증거 한계

사용자 전달 파일 시각: scope/compose/인증서18:22, auth/storage18:23,0013 수정18:26:06, api/state 재기록18:29, 기존 결과18:34~18:35다. 시각만으로 실행 명령·적용 원장을 복원하지 않는다. 이번에는 검수 대상 설정/state/DB를 열지 않았다.

| 확인 요청 | 확인 가능한 작업 기록에 따른 답 |
| --- | --- |
| 18:23~18:35의0013 적용 방법 | **미상**. 이 대화/문서에 실제 적용 명령·실행 로그가 없음. 기존 CLI에는 적용 명령 없음 |
| 0013 원장 기록 여부 | **미상**. 기존 두 JSON에 원장/파일 해시가 없고 이번 DB 조회 금지 |
| 18:29 api.json/state.json 재기록 이유·방법 | **미상**. 설정을 열어 추정하거나 재생성하지 않음 |
| 18:35 이후 runtime.ts/runtime-access.test.ts의 정확한 변경 | **미상**. 당시 전후 소스/해시/patch 없음. 이번 시작 소스에는 tgtype=7·tgqual 없음 검사와 해당 회귀가 있었지만 그것이 그 시각의 수정이라고 단정하지 않음 |

“0012 적용 해시 보존”은 원장 확인 전 미검증이다. 이번 작업 전후 파일 보존과 실제 DB 적용 해시 보존은 다른 주장이다. 이후에도 **임의 SQL 적용·원장 수동 기입·설정 재생성으로 통과시키지 않는다.** 누락/드리프트가 보이면 중단하고 승인 C의 전용 구현·검토·실행 절차를 요청한다.

### 이전 회차 기록: P3-2 선택지 — 세션 생성 전 IP 거부

현재는 **결정 완료 · 구현 대기**이며 최소 필드·열람·경보·보관 등 남은 설계는 [최신 A-2 절](#a-preparation-20261111)에 분리했다. 아래 미결정 표는 당시 이력이다.

현재 세션 생성 전 요청 정책 검사가 PENDING보다 앞선다. 올바른 비밀번호를 불허 IP에서 입력한 ADMIN 시도는 세션/event/PENDING이 없어 감사 목록에 나타나지 않는다. 틀린 비밀번호는 기존 PASSWORD_MISMATCH로 남는다. 이번에 이 순서나 기록 정책을 바꾸지 않았다.

| 선택지(미결정) | 계약·화면 영향 |
| --- | --- |
| 기록 안 함 | 현재 API/화면 유지. 로그인 감사 수집 범위 안내에서 네트워크 거부 미수집을 명시해야 함 |
| 새 원장에 기록 | 생성 전 거부용 append-only 사건·최소 수집값/보존·권한·중복 정책을 결정해야 함. 감사 API projection/action/result와 사용자/관리자 조회·수집 범위 문구의 별도 설계 필요. 성공/실패 비밀번호 추정 정보 노출도 검토 |
| 기타(별도 운영 사건 등) | 운영 사건으로만 남길지, 업무 감사에 노출할지부터 결정. API를 유지할 수 있지만 운영 조회 권한·수집/보존 범위와 안내 문구가 필요 |

사용자가 선택하기 전 계약·화면·원장을 추가하지 않는다. 공개 차단 사유로 유지한다.

### P3-3·4: finalizer 신뢰 범위와 잔존 세션

finish_request_login은 REJECTED 뒤 APPROVED를 막지만, APPROVED 뒤 REJECTED에는 기한이 없다. APPROVED COMMIT 응답 유실 뒤 실패로 보정하려는 의도다. 원본 event와 각 원장 행의 collected_at은 삭제/수정하지 않아 발급·승인·후속 거부의 흔적이 남는다. collector 자격정보는 auth 자격정보와 같은 설정 문서에 있으므로 독립 보안 경계가 아니다. 이를 얻은 공격자는 알려진 PENDING 시도의 승인 결과를 나중에 거부로 보정할 수 있다. 직접 테이블 변경 금지와 auth/collector 역할 분리는 유지하지만 이 침해 위험·무기한 보정 정책이 없어지는 것은 아니다.

세션 INSERT 후 APPROVED 전에 프로세스가 종료되면 PENDING 원장과 발급 세션이 만료까지 남을 수 있다. 감사는 UNKNOWN이지만 기존 세션 인증이 journal의 APPROVED를 요구하지는 않는다. HTTP 성공 쿠키 수신 여부도 원장만으로 알 수 없다. 이번 범위에서 인증 정책·자동 정리 작업을 추가하지 않았다.

운영 진단 **제안만**: 별도 검토된 읽기 전용 도구에서 사건 로그의 attemptId(UUID)를 바인딩하고, READ ONLY transaction으로 journal의 stage/collected_at, events의 event_id/kind/occurred_at, 같은 auditEventId 세션의 id/expiresAt 존재만 조회한다. PENDING 있고 APPROVED/REJECTED 없는 발급과 살아 있는 세션을 구분한다. token·비밀번호·접속 문자열은 선택하지 않는다. 현재 ledger 도구는 이 진단을 구현하지 않았으며 임의 psql/SQL 실행이나 자동 삭제로 대신하지 않는다. 실제 복구는 원본 보존과 별도 승인/검토가 필요하다.

### P3-8: 부하 미검증

access 모드의 허용 업무 요청은 세션 조회2회와 계정 조회2~3회를 수행한다(세션 갱신 여부 등에 따라 다름). collector pool은 연결1개이고 로그인마다 PENDING/APPROVED, 실패/응답 유실 시 REJECTED까지2~3회 쓰인다. lock_timeout은750ms다. 병렬 로그인 대기·lock timeout·처리량·지연/풀 점유는 측정하지 않았다. 합성 회귀 통과를 부하 검증으로 해석하지 않는다.

### T4·D7: 실행 승인의 선행 조건

새 도구는 기존 admin-access 후보를 사용하며 prepare를 재실행하지 않는다. 공통 실행기는 **해당 대상 디렉터리의** `protected-target.json`에 별도 승인·검토된 보호 대상 전체 token/project/systemId/ports가 있어야 진행한다. 고정 보호 프로젝트 `outfoot-ui23-5991dbcf`와62550/62551/62552를 확인하고, 실행 대상의 전체 token·project·systemId 또는 어느 포트라도 겹치면 중단한다. 공통 접두사 outfoot-ui23-/label UI23만으로 구분하지 않는다. auth/API 설정의 host/port/database·전체 신원도 state와 대조한다. 이 입력 문서는 **이번에 만들거나 기존 보호 대상에서 추출하지 않았다**. 신뢰할 이전 소유 기록/사용자 제공 값이 없으면 먼저 별도 확인 범위를 제안해야 한다. 같은 UID/root의 임의 변조 방어를 주장하지 않는다.

| 승인 | 검토·승인 조건과 중단 기준 |
| --- | --- |
| A 읽기 전용 확인 | T4·공통 실행기·보호 대상 신원 입력을 검토한 뒤 제한된 대상 설정 읽기/DB SELECT·Docker 조회·잠금/증거 파일 쓰기를 별도 승인. 원장 이름/해시·함수 본문/보안 속성 불일치, 보호 대상 겹침, 실제/기본 격리 비RC 중 하나면 중단. 대상을 고쳐 통과시키지 않음 |
| B 해당 대상 시작/정지 | 기존 CLI/resume로 대체하지 않음. 정확한 컨테이너 소유·보존/종료를 다루는 전용 경로 구현→검토→별도 승인. 이번에 경로를 만들지 않음 |
| C 누락 migration | A 결과로 누락과 드리프트를 구분하고 전용 원장/해시 검증 적용 경로 구현→검토→별도 승인.0014 포함 승인된 누락 파일만.0001~0013 수정·임의 SQL·원장 수동 보충 금지. **정정(A-2): API probe는 기대 목록의 부분집합 검사이므로0014 적용 후 api.json 갱신 불필요** |
| D 합성 쓰기 | T1~T5/P3-5~7 검토 후 승인. 최종 소스 해시를 고정해 check/races/isolation을 모두 재실행. 기존34·7 결과를 재사용하지 않음. 현재 도구가 덮지 않는 실제 COMMIT 응답 유실·정리 실패·타기관/기본 경로 사례는 추가 도구/fixture 승인 필요 |

**62550 계열은 A~D 어디에도 포함하지 않는다.** 승인된 실행 전후 Docker 자원 목록을 안전한 이름/ID/상태로 비교해 보호 자원 영향이 없는지 확인한다(원문 inspect/설정 출력 금지). 현재는 Docker 조회도 하지 않았다. 비적합 대상은 재생성/수정하지 않고 보고한다. ngrok/M07 원격·Task23 완료·커밋 승인은 포함하지 않는다.

### 이번 직접 검사와 상태

**코드·도구 보완 및 빌드 없는 소스·합성 검증 완료 / Claude 재검토 대기 / 실제 DB 검증·공개 차단 유지.** 이전48/8/2,867·기존 실제34/7 및 Claude 검토와 합산하지 않았다.

이번 Codex 로그: `/var/folders/b4/ct97vl657jx_v4gkt25t1r8m0000gn/T/outfoot-admin-review-_007iz62/`. .local 접근 금지에 따라 OS 임시 디렉터리에 별도 보관했으며 재부팅/시스템 정리 시 사라질 수 있다. 기존 DB 결과·로그를 읽거나 덮어쓰지 않았다.

| 검사 | RED(이번 보완 전) | 최종 GREEN·로그 |
| --- | --- | --- |
| server-adapters의 direct Vitest: runtime-access.test.ts + pool.test.ts | 8실패/53통과(`adapters-red.log`). 추가 readonly pool 옵션은2실패/2통과(`pool-readonly-red.log`) | 2파일64통과(`adapters-final.log`). RC startup/probe·pool·복구 UUID,25000 비자격 오류 분류 포함 |
| apps/api의 direct Vitest: auth.test.ts | 1실패/14통과(`api-red.log`) | 15통과(`api-final.log`). 제한된 사건/UUID·비밀값 배제·기존 응답 |
| node --test db/postgres/tools/request-login-audit.test.ts | 0014 부재로1실패/8통과(`migration-red.log`) | 9통과(`migration-final.log`). SQL 소스/계약만 검사 |
| node --experimental-transform-types --no-warnings --test tools/ui-review/admin-access-support.test.ts tools/ui-review/target-scope.test.ts tools/ui-review/files.test.ts | 새 순수 로직 stub8실패/0통과(`tools-red.log`), 후속 대상 연결 단언1실패/8통과(`tools-target-red.log`) | 3파일14통과(`tools-final.log`). 순수 로직·합성 임시 파일 잠금. DB 실행형 파일 import 없음 |
| npm run typecheck | 초기 도구 타입 진단10개(`typecheck-first.log`), 수정 | 전체 통과(`typecheck-verified.log`), 마지막 도구 정리 수정 후 tsc -p tools/ui-review/tsconfig.json 추가 통과(`tools-typecheck-final.log`) |
| npm run lint -- --max-warnings=0 | 초기16개 오류(`lint-first.log`), 수정 | 전체 경고0 통과(`lint-complete.log`) |
| git diff --check·시작점 지문/범위 대조 | 해당 없음 | 최종 공백·범위 검사 기록(`final-scope.json`, `diff-check.log`) |

Vitest는 각 workspace에서 `../../node_modules/.bin/vitest run --config vitest.config.ts --no-cache ...`로 직접 실행했다. npm typecheck의 모든 workspace는 --noEmit이고 나머지 tsc 설정도 noEmit=true이며, lint는 eslint .(fix/cache 없음)인 것을 먼저 확인했다. 루트/API npm test·build·functions:check·모든 실제 admin-access 스크립트·DB 연결/마이그레이션·Docker/서버/브라우저/launchd·ngrok은 실행하지 않았다. 이 수치는 실제 PG의 구문/잠금/격리/장애 검증이나 운영 승인 근거가 아니다.

이번 변경20파일(기존 작업 위 수정14·신규6):

- 런타임/로그: `packages/server-adapters/src/auth/{runtime.ts,pool.ts,runtime-access.test.ts,pool.test.ts(신규)}`, `apps/api/src/{auth.ts,auth.test.ts}` — P2-1/P3-1·읽기 전용 pool 옵션과 회귀.
- SQL 소스: `db/postgres/migrations/0014_request_login_read_committed.sql(신규)`, `db/postgres/tools/request-login-audit.test.ts` — 순방향 격리 가드와 구조 검사.
- 실행 도구: `tools/ui-review/{admin-access-check.ts,admin-access-races.ts,admin-access-isolation.ts,target.ts}` — 정리/대상 확인/격리 기대값과 읽기 전용 owner 연결. target의 기본 소비 경로는 기존 옵션 유지.
- 공통/새 도구: `tools/ui-review/{admin-access-run.ts,admin-access-support.ts,admin-access-support.test.ts,admin-access-ledger.ts}`(4신규) — 잠금·증거·순수 단위 검사·승인 A 전용 확인.
- 문서: `README.md`, `docs/15_TASKS.md`, `docs/plans/{2026-11-10-admin-request-access.md,2026-11-10-request-login-audit.md}` — 상태·검토 번호·한계·승인/실행안.

D1(RC/0014 전제), D2(RR의 이전/새 기대값), D3(복구 UUID 사건 연결), D4(event가 있는 시도의 표시 범위), D5(문서 정정 전 시작 기준), D6(Claude P1/P2/P3 판정), D7(A~D 승인 조건)은 위 관련 절과 최신 요약에 반영했다. P3-2만 사용자 정책 결정을 기다린다. P2-2의 실행 경위는 미상 자체를 기록한 것으로, 확인 완료를 주장하지 않는다.

시작점 대비 범위 밖 소스 변경 없음,0001~0013·composition/entrypoint·기존 UI/Runtime private/ingress와 기존 미커밋 변경을 보존했다. apps/api/dist의 파일 크기·mtime은 시작점과 동일하다. .local 내용/설정/state와62550은 읽거나 조작하지 않아 내부 상태를 별도로 검사했다고 주장하지 않는다. 커밋·스테이징·푸시 없음. 다음은 Claude 읽기 전용 재검토이며 DB 검증/커밋/다음 구현은 자동 진행하지 않는다.

<a id="status-sync-20261110"></a>

## 현재 상태 동기화 · 2026-11-10

**감사 보정 구현·일부 실제 DB 검증 기록 확인 / 최종 소스 검증·독립 검토 대기 / 공개 차단 유지.** 이번 Codex 작업은 지정 네 문서 정정과 코드·허용된 기존 결과 JSON의 정적 대조다. 아래 최초 구현 기록의 “이 작업자가 실제 DB를 검증한 결과가 아니다”는 당시 작업자의 증거 한계이며, 다른 후속 실행 증거까지 없다는 뜻이 아니다. 기존 문장·수치는 보존한다.

main·HEAD `20467a716032009b1f226e59522e080607adb80c`, 저장된 origin/main `e420444`보다29커밋 앞섬, status75항목/실제87파일(수정35·미추적52), 추적 diff +2,573/−143(문서 정정 전 시작 기준), 스테이징0으로 시작 기준이 일치했다. fetch·테스트·DB 연결·환경 조작은 하지 않았다. 현재 ADMIN access는 실제 composition/entrypoint에 미연결이다. Task23 전체 IN_PROGRESS·M07 원격 미착수 및 공개 차단은 유지한다.

<a id="evidence-sync-20261110"></a>

## 기존 실행 증거 대조 · 이번 재실행 아님

| 구분 | 기존 증거 | 확인한 범위와 제한 |
| --- | --- | --- |
| 합성·소스 검사 | 아래 Codex 실행 기록: runtime48, migration8, 전체2,867, typecheck/lint | 당시 기록. SQL 소스 검사를 실제 PostgreSQL 실행으로 해석하지 않으며 이번에 재실행/합산하지 않음 |
| 실제 통합 | [integration-result JSON](../../.local/admin-access-integration/integration-result-92f32bfa-c6a5-40e9-add0-19a90570d771.json), 파일 mtime 2026-11-10 18:34:25 KST | checks34·passed34·고유 항목34. 모든 항목명이 현 `admin-access-check.ts`에 존재. 실제 BetterAuth/PG, 합성 요청 문맥 범위 |
| 실제 잠금 경합 | [race-result JSON](../../.local/admin-access-integration/race-result-676bf9a8-7788-444d-b242-8a0e8fbe07da.json), 파일 mtime 18:35:48 KST | checks7·passed7·고유 항목7. 모든 항목명이 현 `admin-access-races.ts`에 존재. `pg_blocking_pids`와 두 실제 transaction 순서 범위 |
| 격리 수준 | `tools/ui-review/admin-access-isolation.ts`, mtime18:38:58 KST | PENDING 전/후 Repeatable Read snapshot 두 사례를 정의하지만 **실행 결과 미확인**. 결과 JSON 두 개는 이 검사를 포함하지 않음 |

두 JSON은 `project/systemId/checks/passed/scope`를 가지며 통합 JSON에는 `purpose`가 추가된다. **소스 해시·migration 해시·실행 명령·프로세스 종료 코드·명시적인 실행 시각/실행 주체 필드는 없다.** 위 시각은 파일시스템 mtime이며 정확한 실행 완료 시각의 증명이 아니다. 도구는 성공 항목을 기록한 뒤 finally에서 연결/역할 정리를 하므로 JSON 존재만으로 정리와 프로세스 정상 종료까지 확인할 수 없다. 기존 JSON을 수정하거나 누락 정보를 소급해서 넣지 않는다. Git 제외 로컬 증거이므로 다른 체크아웃에서는 링크 파일이 없을 수 있다.

현 `packages/server-adapters/src/auth/runtime.ts`는18:40:02, `runtime-access.test.ts`는18:39:56에 수정됐다. 기존 결과보다 뒤이며, JSON의 해시 부재 때문에 최종 소스 동일성을 입증할 수 없다. 34항목은 ADMIN 거부/허용·갱신·발급 후 거부/조회 실패·비밀번호 실패·역할 변경·일부 권한/불변성, 7항목은 발급 선행/거부 선행·늦은 INSERT·거부된 시도 재사용을 다룬다. 외부 IP·ngrok·공개 ingress·전체 장애/기관 경계 검증으로 확대하지 않는다.

[IP 판정 모듈](2026-11-10-admin-ip-dormant.md)과 [초기 요청 접근](2026-11-10-admin-request-access.md)의 독립 검토 문구는 존재한다. 읽은 기록에는 검토자·원문·정확한 소스 해시를 식별할 근거가 부족하며, 최신 감사/0012·0013/실행 도구 전체의 독립 검토는 완료로 표시하지 않는다. P2는 **보정 구현 있음·최종 검증/검토 대기**로 관리하고 공개 차단을 유지한다.

<a id="db-validation-proposal"></a>

## 실제 DB 검증 착수안 · 승인 전 제안, 이번 미실행

**현재 적용 조건:** [D-1/D-2/N-7/D-3 구현·r3 후보](#local-tools-20261112)가 아래 이전 승인안보다 우선한다. 구현/합성 검사 후 Claude 검토 대기이며 실제 추출/A~D는 미실행이다. r3 검토 통과와 실행 직전 E-1, 성공 추출 manifest 해시, PG/CA·PG 인증서, 종료·증거 일치 확인이 필요하다. D-4 미검사 범위와 B/C·P3-2·N-6 잔여는 유지한다. 아래의 “아직 구현하지 않았다”는 과거 회차 시점이다.

**2026-11-12 최신 조건:** [E-1~E-3·A-9~A-13 및 후속 요건](#third-review-fixes-20261112)이 아래 이전 승인안보다 우선한다. 추출 전 검토 통과 지문/Node 버전 대조와 성공 추출 해시 기록·A/D 해시 연결이 필수다. r2는 [4차 사용자 전달 검토 통과](#fourth-review-20261112)를 기록했으며 추출은 아직 미실행이다. NODE_OPTIONS 제거 규칙을 적용하고 실행 직전 E-1 MATCH를 다시 확인한다. PG 실행/CA·PG 유효만 필수지만 S3 조회 실패는 STOP이다. B는 PG만, C는 단일0014·원장 전용 경로, D-1/D-2는 D 전 필수이며 아직 구현하지 않았다. 추출·A~D를 이번에 실행하지 않는다. 아래 단락은 이전 회차 기록이다.

**최신 조건부 승인/미실행:** [2026-11-11 보완·사용자 결정](#a-preparation-20261111)이 앞선 승인안보다 우선한다. R-P3-4 (나) 및 A~D는 사용자 결정/조건부 승인이 끝났지만 추출 절차와 이번 A-1~A-8 보완은 Claude 재검토 대기다. 추출 실행은 검토 통과 뒤 사용자 지시가 필요하며 이번에는 추출/A~D를 실행하지 않는다. ledger는 안전 선행 조건 뒤 사실을 모두 수집한다. 다른 사실이 모두 일치할 때0014만 누락이면 MISSING_ONLY가 예상되며, C는 decision=MISSING_ONLY와 정확한 업무 누락 `[0014_request_login_read_committed.sql]`·role 누락 `[]`를 함께 확인해야 한다. STOP을 적용으로 고쳐 통과시키지 않는다. B/C 전용 경로와 D-1/D-2는 요구사항만 있고 미구현이므로 해당 단계에 착수하지 않는다. READY도 후속 조건 충족이나 공개 허가를 뜻하지 않는다. A/D 증거는 검토된 고정 지문과 실제 종료 코드까지 대조한다.

### 대상과 승인 경계

기존 결과가 있는 `.local/admin-access-integration`을 62550 UI 환경과 분리된 검수 후보로 삼는다. 이번에는 두 결과 JSON만 읽었으며 현재 DB 신원·가동·적용 원장을 확인하지 않았다. 대상의 존재를 완전한 격리/실행 승인으로 간주하지 않는다. 아래 절차는 Claude 정적 검토 및 사용자 실행 승인 후에만 진행한다.

- 보존 대상: `127.0.0.1:62550`, 같은 UI 대상의 PG62551/S3 62552, `com.outfoot.ui23.local-user-test-20261110`, `outfoot-ui23-5991dbcf`의 A/B/C·계정·역할·비밀번호·자료·볼륨·private 설정, M06 원본/복원 대상과 증거.
- 승인 범위를 분리한다: (A) admin-access 대상의 제한된 설정 읽기·소유/격리·읽기 전용 DB 원장 확인, (B) 해당 대상만의 서비스 시작/정지, (C) 확인된 누락 migration 적용, (D) 전용 합성 계정/세션/감사 쓰기·장애 주입. 필요한 항목과 정확한 대상만 요청하며 A 승인으로 B~D를 수행하지 않는다.
- 새 자격정보·대상 생성/초기화, 기존 비밀번호 재설정, API/Worker 기동, ngrok·M07 원격은 포함하지 않는다. 대상이 부적합하면 멈추고 별도 준비안을 제안한다. 오래된 scope/잠금/설정을 지우거나 고쳐 통과시키지 않는다.
- `createReviewTarget('admin-access')`의 고정 경로·scope marker·소유·파일 해시·컨테이너/네트워크/볼륨·loopback·엄격 TLS 검사와 실제 DB identity/system ID를 대조한다. 보호 대상의 프로젝트/컨테이너/볼륨/포트와 겹치면 중단한다. marker는 우발적인 대상 혼동 방지이며 동일 UID/root 공격이나 생성 주체의 독립 증명은 아니다.
- 이후 승인된 실행기가 비밀값을 내부에서만 읽고 로그에 남기지 않는다. 이번 문서·소스 보완에서는 설정·자격정보를 읽지 않았다.

### 현재 명령과 필요한 쓰기·종료·증거

아래 명령은 저장소 루트 기준의 **검토용 명령**이다. 이 문서에서는 실행하지 않았고, 표의 선행 검토/승인 전 실행하면 안 된다. 실제 검증 도구는 TS 소스를 직접 import하며 `@outfoot/server-adapters`도 package exports가 `src/index.ts`를 가리킨다. 루트 npm test/API dist 재빌드를 선행 명령으로 넣지 않는다.

| 명령/절차 | 목적·대상 | 쓰기와 선행 조건 | 종료·보존·증거 |
| --- | --- | --- | --- |
| `node --experimental-transform-types --no-warnings tools/ui-review/admin-access-cli.ts status` | admin-access의 load→attest→certificates. 소유/파일/컨테이너·네트워크·볼륨과 인증서 정보 확인 | 설정 읽기·Docker/openssl 조회. DB에 연결하거나 원장/업무 준비를 확인하는 명령은 아님. 승인 A 필요 | 서버 시작/정지·설정 쓰기 없음. 원문 config/inspect를 출력하지 않고 publicState와 안전한 진단·종료 코드를 새 실행 증거에 보관 |
| `node --experimental-transform-types --no-warnings tools/ui-review/admin-access-ledger.ts` | 승인 A 전용 원장·대상·함수 정의·auth/collector 격리·collector 실효 권한 확인 | **구현·소스/합성 범위이며 실제 실행 없음. A 조건부 승인 기록은 있으나 최신 보완/추출 절차 재검토와 준비 조건 충족 전 실행 금지.** 사전 승인된 보호 대상 전체 신원 문서가 없으면 DB 연결 전에 중단. DB는 startup부터 read-only | 같은 대상의 command.lock과 새 ledger-evidence JSON만 파일로 기록. 안전 선행 조건 실패는 즉시 중단. 원장/함수/격리/권한 등 사실을 모아 READY/MISSING_ONLY/STOP으로 판정하고 수정하지 않음. 연결 정리 결과 포함 |
| `node --experimental-transform-types --no-warnings tools/ui-review/admin-access-check.ts` | 기존34항목 범위 및 추가 안전 단언 재확인(이번 실행 아님) | D와 T1~T5/P3-5~7 검토 후. 로그인·합성 세션·감사 쓰기, 이번 발급 세션 ID 한 개의 만료값 수정, 역할 변경 | 원래 role/status 복원, 이번에 식별한 세션만 정리, 기존 ID/expiresAt 집합 보존 확인. 각 정리를 독립 시도한 뒤 `check-evidence-<UUID>.json` 기록 |
| `node --experimental-transform-types --no-warnings tools/ui-review/admin-access-races.ts` | 실제 행 잠금과 발급/거부 두 순서, 늦은 INSERT | 승인 D. PENDING/REJECTED 기록·합성 세션 INSERT/일부 DELETE·COMMIT/ROLLBACK. 기존 API/S3·자료에 쓰지 않음 | ROLLBACK·이번 세션 ID 정리·각 연결 종료를 독립 시도. COMMIT된 원장/사건 보존. `races-evidence-<UUID>.json`에 실제 RC·정리 결과 기록 |
| `node --experimental-transform-types --no-warnings tools/ui-review/admin-access-isolation.ts` | PENDING 전/후 snapshot의 Repeatable Read 늦은 INSERT | 승인 D. collector의 PENDING/REJECTED는 COMMIT되고 시험 INSERT는 ROLLBACK | 보완 전0013의 두 RR 사례는 직렬화 오류보다 INSERT 성공(차단 실패)이 예상되는 정적 분석이며 기존 실행 결과는 미확인. 0014 후 기대값은 두 사례 모두 격리 가드25000/AUTH_ISOLATION_UNSUPPORTED. 42501/40001/55P03/기타는 각각 구분하고 통과로 세지 않음. `isolation-evidence-<UUID>.json`에 사례별 실제 RR·SQLSTATE·식별자·정리 기록 |
| 누락 migration 적용·대상 서비스 시작/정지 — **admin-access CLI에 해당 명령 없음** | 필요한 경우 해당 대상에만 수행 | B/C 조건부 승인 범위 안의 전용 경로 구현·검토가 필요하며 이번에는 요구사항만 문서화. 범위 추가는 별도 승인. C는 MISSING_ONLY 및 정확한0014 단독 누락일 때만 가능. 임의 SQL/기존 기본 CLI로 대신하지 않음 | 대상 확인 후 정확한 승인 자원만 조작. 적용 원장·파일 해시·정상 종료·자료 보존을 별도로 확인 |

`admin-access-cli.ts prepare`는 **이번 재검증 경로에서 사용하지 않는다**. 이는 새 secret/state·인증서·PG/S3 볼륨/컨테이너·역할/migration·기관/관리자를 만드는 경로이며, 기존 디렉터리가 있으면 `ensureAbsent`가 거부한다. `tools/ui-review/cli.ts up/stop/prepare/recreate`는 기본 ui23 대상에 연결되므로 admin-access용으로 사용하지 않는다. `target.resume`도 PG/S3 시작·상태 저장과 조건부 초기화를 포함하므로 단순한 읽기 재개 명령으로 제안하지 않는다.

### 실행 전 보완·검토가 필요한 범위

승인 상태·구현 순서는 [최신 A-1~A-8 및 2단계 요구사항](#a-preparation-20261111)을 따른다. 아래 기존 검증 공백을 조건부 승인이나 소스 검사 통과로 닫지 않는다.

1. **대상/원장 사전 확인:** 이번 T4 구현은 검토 대기다. `admin-access-ledger.ts`가 원장 이름/해시·함수 본문/속성·실제 격리 및 DB/role 기본값·collector 실효 권한을 대조한다. status와 접두사/label만으로 격리를 판정하지 않는다.
2. **도구의 쓰기·정리 범위:** P3-5 보완으로 원래 role/status·기존 session ID/expiresAt을 저장하고, 만료값 변경을 이번 발급 ID로 제한했다. 각 정리 실패를 따로 기록하고 이후 정리도 시도한다. 실제 DB에서 보존이 확인된 것은 아니다. 도구 실행 중 해당 합성 계정을 다른 사용자가 이용하면 안 된다.
3. **격리 수준:** auth/collector 연결 기본을 RC로 고정하고 startup/probe와 새0014에서 비RC를 거부한다. races의 RC 두 잠금 순서와 isolation의 RR 두 가드 거부는 서로 다른 증거다. SQL 소스/합성 통과로 PostgreSQL의 잠금·가드 실행을 입증하지 않는다.
4. **기능·권한 공백:** PENDING의 UNKNOWN과 본인/관리자 두 최근 로그인 조회 제외, APPROVED 성공, REJECTED의 원본 보존·실패·이전 성공 유지, 기본 access 없는 로그인/비밀번호 오류·archive, 관리자/시술자·타기관 경계를 각각 확인한다. 현재34항목은 이를 모두 덮지 않는다. 새 합성 계정/기관 fixture가 필요하면 생성 범위를 따로 승인받는다.
5. **장애 주입 공백:** PENDING/INSERT/APPROVED/REJECTED COMMIT 응답 유실, 보정 기록 실패, 세션 삭제 실패, 연결 종료 실패를 실제 엔진에 안전하게 주입하는 도구는 현재 세 검사에 없다. 별도 구현·검토·승인 전 실행하지 않는다. 오류와 실제 DB 최종 상태·잔존 세션을 함께 기록하고 불확실성을 통과로 바꾸지 않는다.
6. **적용과 재검증:** A 결과가 MISSING_ONLY이고 누락이 승인 대상0014 하나(role 누락 없음)와 정확히 일치할 때만 C를 요청한다. C 전용 경로의 구현·검토·승인 후 누락된 승인 파일만 적용한다. 적용된0012/0013·이전 파일 해시와 원장은 보존하고 드리프트면 중단한다. 보완이 필요하면 이미 적용된 파일을 다시 쓰지 않고 별도 순방향 migration 제안을 검토한다. API probe의 기대 migration은 부분집합 검사이므로0014 추가 적용 후 api.json 갱신 불필요다. 설정을 자동 재생성하지 않는다.

### 증거 보관·종료 조건

후속 도구 결과 위치는 `.local/admin-access-integration/{check,races,isolation,ledger}-evidence-<UUID>.json`이다. 별도 프로세스 종료/자원 목록 기록은 기존 제안 `.local/admin-access-integration/verification-<UTC시각>-<실행ID>/`에 둔다. **이번에 만들지 않았다.** 승인 후 디렉터리0700·파일0600·기존 파일 덮어쓰기 금지로 생성한다. 검사별 시작/끝 시각·실행 주체·명령·종료 코드·Node/PG 버전·대상 안전 식별값·검토한 소스/SQL SHA-256·적용 원장 대조·항목 결과·정리/잔존 상태를 기록한다. 비밀값·토큰·쿠키·서명 URL·접속 문자열·원문 SQL parameter는 수집하지 않는다. 기존 두 결과 JSON은 그대로 보존한다.

보완 전 성공 결과 작성 뒤 finally가 실패할 수 있던 문제는, 공통 실행기의 정리 완료 후 결과 기록으로 바꿨다. 그래도 결과 파일 쓰기나 command.lock 해제 자체가 실패할 수 있으므로 실제 프로세스 종료 코드도 별도로 확인한다. 실패하면 자동 재실행·재생성·전체 세션 삭제 없이 다음 검사를 멈추고 해당 합성 대상의 불확실 상태를 보고한다. 실행기가 연 연결만 닫으며, 실행 전부터 켜진 PG/S3나 62550은 자동으로 끄지 않는다. 별도 승인을 받아 이번 실행에서 시작한 자원만 확인된 소유 범위와 승인된 종료 절차로 정지한다. 자료·볼륨·감사 증거는 보존한다.

전체 npm test/typecheck/lint/build를 추가해야 한다면 필요성과 범위를 먼저 보고한다. 특히 루트 npm test의 `apps/api/dist` 재작성·62550 실행 산출물 영향은 별도 확인 전 진행하지 않는다. 이번 승인안은 인터넷 공개·파일 공개 경계·실기기 검수·M07/M08 승인이 아니다.

### Claude 읽기 전용 검토 초점

최신 ADMIN IP/요청 문맥·optional 인증 연결·0012~0014·통합/잠금/isolation/ledger 도구·target/scope/복구 경계를 함께 검토한다. 기존 인증·기관·역할 보존, 거부 후 쿠키/세션/성공 감사, 잠금/격리/응답 유실/정리 실패, 보호 대상 접근 가능성, 증거와 주장의 일치, 위 승인안의 실행 가능성을 확인한다. 코드 수정·검사 실행·DB/환경 조작 없이 P1/P2/P3와 파일/행·근거·미확인 범위를 보고하도록 요청한다. 검토 통과는 실행/공개 승인을 대신하지 않는다.

아래는 동기화 전 구현·검증 기록이며 원문을 보존한다.


## 범위와 원인

ADMIN 요청/IP 정책의 비활성 인증 연결에서 발견된 P2를 보완한다. 기존 세션 INSERT trigger는 `LOGIN_SUCCEEDED`를 먼저 기록한다. 그 뒤 현재 역할·상태·요청 정책을 검사하여 거부하고 세션을 삭제해도 불변 감사와 `lastLoginAt`에는 성공이 남았다.

기존 감사 수정·삭제, 이전 migration 수정, 원격·운영 DB 적용, 실제 자격정보 사용은 하지 않는다. 새 `0012_request_login_audit.sql`, `0013_request_login_insert_fence.sql`과 optional access 런타임을 준비한다. 실제 composition에는 access를 전달하지 않는다. 적용과 실제 BetterAuth/PostgreSQL 검증은 별도의 새 합성 target에서 진행하며, 소스/외부 double 검증을 실제 DB 통과로 간주하지 않는다.

## 선택한 최소안

요청 정책이 있는 로그인에만 append-only `request_login_journal`을 연결한다. 원본 `events`와 `session_issued`의 계정·기관·authVersion 검사를 보존한다.

1. 비밀번호 확인 및 세션 생성 전 현재 역할·정책을 검사한다.
2. 별도 collector 연결에서 시도 UUID·대상 auth UUID의 `PENDING`을 먼저 기록한다. 이 기록이 확인되지 않으면 세션 INSERT로 진행하지 않는다.
3. 세션 생성 이후 현재 역할·상태·정책을 다시 검사한다.
4. 기존 세션 cookie만 응답 헤더로 준비하고 `APPROVED` 기록이 정상 응답한 뒤 200을 반환한다. APPROVED는 서버의 최종 허용 결정이며 브라우저가 응답을 받았다는 증거가 아니다.
5. 거부·엔진 실패·예외에서는 `REJECTED` 기록과 해당 시도 세션 삭제를 각각 한 번 시도한다. 한쪽 실패가 다른 쪽 실행을 막지 않는다. 둘 이상의 오류도 `AggregateError`로 보존한다.

세션 ID가 after hook에 도착하기 전에 INSERT 응답을 잃을 수 있으므로 access 모드의 정리는 `auditEventId + userId`로 제한한다. 기존 같은 계정·다른 계정의 세션은 삭제하지 않는다. access 없는 기존 경로의 cleanup은 기존 세션 ID·사용자 조합을 유지한다.

추가 `0013`의 BEFORE INSERT trigger는 PENDING 행을 FOR SHARE로 잠그고 기존 최종 결과를 검사한다. finalizer는 같은 행을 FOR UPDATE로 잠근다. 따라서 이미 진행 중인 INSERT의 transaction이 끝나기 전에 REJECTED와 후속 DELETE가 앞질러 완료되지 않는다. 이 보장은 READ COMMITTED(RC) 전제다. RC에서 REJECTED가 먼저 기록된 경우 늦은 INSERT는 AUTH_REJECTED/42501로 거부한다. APPROVED 뒤 같은 시도 ID의 재사용도 차단한다. 0013만으로는 Repeatable Read의 오래된 snapshot을 막지 못한다. 후속0014는 journal 조회 전에 비RC INSERT를 AUTH_ISOLATION_UNSUPPORTED/25000으로 거부한다. 당시 “0012는 새 합성 DB에 적용된 해시를 보존”했다는 주장은 원장 대조 전 **미검증**이다. 이번에는0001~0013 파일을 보존하고0014만 새로 추가했으며 적용하지 않았다.

## 감사 조회와 호환성

아래 표시 규칙은 **세션 INSERT로 원본 event가 생긴 시도에만** 적용한다. INSERT 전에 끝난 PENDING만 또는 PENDING+REJECTED 시도는 감사 목록에 나타나지 않는다. 세션 생성 전 네트워크 거부는 PENDING도 없으며 별도 사용자 결정(P3-2)이 필요하다.

- 기존 legacy 성공 또는 PENDING+APPROVED: 기존 `LOGIN_SUCCEEDED / SUCCEEDED`.
- PENDING+REJECTED: `LOGIN_FAILED / FAILED`; actor는 UNVERIFIED와 null로 기존 실패 계약을 지킨다. 대상 계정·기관은 원본 event의 기록을 사용한다.
- PENDING만 있는 발급: 기존 `UNKNOWN / UNKNOWN`. 이 단계는 성공이 아니다.
- REJECTED는 APPROVED보다 항상 우선한다. 새 APPROVED로 REJECTED를 되돌릴 수 없다.
- 본인 `last_login`과 관리자 `logins`의 최근 성공은 최종 결과가 SUCCEEDED인 원본 event에서만 계산한다. 거부·미확정의 시간은 최근 성공을 덮어쓰지 않는다.
- 비밀번호 오류는 기존 PASSWORD_MISMATCH 의미를 유지한다. 일반적인 최종 미완료의 원본 metadata는 LOGIN_NOT_COMPLETED이며 기존 API의 허용 목록 밖이므로 상세 reason은 사용자 응답에 나오지 않는다. 오류 원문·IP·토큰은 감사에 추가하지 않는다.
- 기존 API는 UNKNOWN action의 result를 UNKNOWN으로 강제하므로 OUTCOME_UNKNOWN enum을 새로 연결하지 않는다. 기존 계약을 실제 API-core projection에 통과시키는 합성 호환 회귀를 둔다. UI·계약 변경은 없다.
- 업무 감사, archive attribution, 관리자/기관 권한, 검색 필터·커서·비밀번호 수집 표시는 보존한다.

## 권한과 실패 시 차단

새 원장은 RLS를 활성화하고 public/API/auth/collector/archive importer의 직접 테이블 권한을 모두 제거한다. UPDATE/DELETE 불변 trigger를 적용한다. `SECURITY DEFINER` 함수는 고정 `pg_catalog` search_path와 완전한 객체명을 쓴다.

새 실행 권한은 기존 collector 역할의 `begin_request_login(uuid,uuid)`·`finish_request_login(uuid,text)` 두 함수뿐이다. auth/API 역할에 새 테이블·함수 권한을 주지 않는다. 시작 함수는 실제 auth 사용자와 과거 event ID 재사용을 검사한다. 승인 함수는 PENDING의 auth UUID와 실제 발급 event·살아 있는 session의 사용자/시도 ID 일치를 확인한다. 원본 기록이 없는 임의 승인과 다른 계정으로 바꾼 승인은 거부한다.

access 모드 런타임 생성 시 auth/collector의 실제 transaction_isolation=read committed, 두 함수 존재와 EXECUTE 권한, 실제 session 테이블의 trigger 함수 연결·활성을 읽기 전용으로 확인한다. 0014는 같은 함수의 CREATE OR REPLACE이며 기존 trigger OID 연결·tgtype=7·조건 없음 검사는 유지된다. 이 시작 검사만으로0014의 적용 해시/함수 본문까지 입증하지 않으므로 승인 A 원장 검사가 별도로 필요하다. migration·권한·INSERT fence가 없는 DB에서는 AUTH_START_FAILED로 종료하고 열린 pool도 닫는다. 실행 중 probe도 이를 검사한다. 이후 권한을 잃으면 PENDING 기록이 실패하므로 세션 생성으로 진행하지 않는다. access 없는 기본 실행은 새 migration에 의존하지 않는다.

## COMMIT 응답 유실과 한계

DB commit과 HTTP 응답 수신은 하나의 transaction이 아니다. APPROVED의 의미는 승인 기록 시점 직전의 서버 검사 결과다. 승인 기록 중 역할/IP 정책이 바뀌는 전체 구간의 원자성, 브라우저 응답 수신은 보장하지 않는다. 이후 요청은 최신 권한/정책을 재검사한다.

- PENDING 응답 유실: 세션 생성을 진행하지 않는다. 거부 기록·정리를 각각 시도하고 오류를 반환한다.
- INSERT 응답 유실: after hook에 세션 ID가 없어도 시도 UUID·대상 UUID로 거부 기록과 정리를 시도한다.
- APPROVED 응답 유실: 성공/cookie를 반환하지 않는다. REJECTED가 기록되면 기존 APPROVED를 지우지 않고 최종 실패로 보정한다.
- APPROVED가 실제 commit됐지만 그 응답과 후속 REJECTED 기록이 모두 실패하면 DB projection은 여전히 성공일 수 있다. 이 경우 AUTH_LOGIN_RECOVERY_INCOMPLETE가 승인 불확실·보정 실패 원인을 보존하며 세션 삭제는 별도로 시도한다. 이를 보정 완료·정확한 최종 실패로 보고하지 않는다. 관련 UUID의 DB 확인/복구가 필요하며 자동 재시도는 없다. P3-1 보완으로 AggregateError.attemptId와 제한된 auth_login_recovery_incomplete 사건(attemptId/requestId)을 연결한다. 원 오류·SQL·토큰은 로그나 응답에 넣지 않으며, 아래 P3-4의 읽기 전용 확인 제안도 실행 승인이 필요하다.
- REJECTED 응답 유실: 실제로는 실패로 보일 수도 있다. 런타임은 이를 확인된 정상 거부로 처리하지 않고 복구 불확실 오류를 반환한다.
- REJECTED 쓰기 자체 실패: PENDING은 UNKNOWN으로 남고 성공으로 계산하지 않는다. 세션 삭제는 여전히 시도한다.
- 세션 삭제 실패: 감사가 실패여도 잔존 가능성을 오류로 드러낸다. 성공 cookie는 반환하지 않는다.

## 검증

초기 합성 런타임 44건 중 새 동작 부재로 14건 실패한 뒤 구현 후 44건 통과했다. 기존 계약 호환 3건과 INSERT fence 누락의 fail-closed 회귀 1건을 추가하여 **48건**을 통과했다. fence 누락 테스트도 수정 전 실패를 확인했다. migration의 소스/권한/기존 함수 보존 검사 7건과 후속 fence 검사 1건도 먼저 실패한 뒤 **8건** 통과했다. 이는 SQL 구조 보존 검사이며 PostgreSQL 실행·잠금 검증이 아니다.

최종 소스 상태에서 공유 작업 트리의 전체 `npm test` **2,867건**, 전체 `npm run typecheck`, `npm run lint`, `git diff --check`를 통과했다. 이 작업의 새 회귀는 runtime 19건과 migration 8건이며 전체 수치는 병행된 새 합성 target 도구 3건도 포함한다. npm test는 기존 API 산출물 빌드와 합성/loopback 검증을 포함한다. 실제 DB에 이 작업자가 연결하거나 migration을 적용한 검증 결과가 아니다. 이전 migration 0001~0011은 수정하지 않았다.

실제 PostgreSQL 시험은 별도 새 합성 target에서 다음을 확인해야 한다.

1. 이전 11개 migration과 새 버전의 순서·원장·구문, collector 최소권한과 immutable/RLS.
2. legacy 정상 로그인·비밀번호 오류·archive와 관리자/시술자·타기관 권한.
3. PENDING 시 UNKNOWN과 두 lastLogin 제외, 승인 후 성공, 거부 후 원본 보존·실패·이전 lastLogin 유지.
4. 생성 중 역할/정책 변경, 마지막 계정 조회 실패, 같은 사용자 기존 세션 보존.
5. 실제 세션 INSERT와 PENDING 행 lock의 양방향 경합, 늦은 INSERT와 REJECTED 직렬화.
6. INSERT/APPROVED/REJECTED commit acknowledgement 유실, 실패 보정 실패, 삭제 실패를 별도로 주입하여 실제 DB 보이는 결과와 런타임 오류를 함께 확인.

공개 endpoint 활성화, 실제 외부 IP·프록시 출처·파일 전송 경계, 외부 기기 사용자 검수까지 완료했다는 의미가 아니다.
