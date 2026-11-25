# 로컬 사용자 테스트 서버

2026-11-10 준비한 **합성 자료 전용, 단일 Mac 내부 검수 환경**이다. 실서버 배포 또는 전체 사용자 인수검수 완료가 아니다.

## 접속과 현재 범위

- 이 Mac의 Chrome/Safari에서 **http://127.0.0.1:62550**을 연다. `localhost`로 바꾸면 고정 출처 검사에 걸릴 수 있으므로 주소를 그대로 사용한다.
- API/웹 62550, PostgreSQL 62551, S3 62552는 모두 `127.0.0.1`에만 연결한다. 다른 PC/휴대폰/태블릿에서는 접속할 수 없다.
- 기존 `outfoot-ui23-5991dbcf` 환경과 관리자·시술자 계정, 합성 A/B/C 자료를 보존했다. 새 DB·계정·키를 만들거나 비밀번호를 재설정하지 않았다.
- 실제 고객 이름·전화번호·건강정보·발 사진을 넣지 않는다. 기존 A/B/C는 이전 검수의 비교 기준이므로 수정·삭제하지 않고, 쓰기 검수는 별도 합성 대상과 허용 범위를 정한 뒤 진행한다.
- AI와 발도장 mock은 모두 꺼져 있고 Worker도 없다. 실제 분석 성공, 최종 분석 결과 또는 전체 업무 준비 완료를 검증하는 환경이 아니다.
- 관리자 기존 자격정보를 이용한 API 로그인/로그아웃은 확인했다. 비밀번호는 문서·로그에 넣지 않았다. 사용자가 직접 로그인할 계정 전달 또는 기존 시술자 비밀번호 재설정은 별도 확인이 남아 있다.

## 이번 확인 결과

- 안전·수명주기·복구 정책·PostgreSQL 준비·TLS 회귀 25건 통과. 최초 제한된 읽기 실행에서 임시 TLS 테스트 파일 생성이 차단된 1건은 허용된 합성 시험 환경에서 재실행해 통과했다.
- 홈페이지와 정적 자산, 비로그인 거부, 관리자 로그인·세션·역할·관리자 조회, A/B/C 상담의 기본정보·방문 준비·단계·미디어·발도장/AI 작업 이력·최종본 조회, 로그아웃과 세션 폐기까지 HTTP 32건 확인했다. 업무 자료 쓰기는 0건이다.
- 실제 Chrome에서 로그인 화면과 합성 계정 안내를 시각 확인했다. 이 확인을 로그인 이후 전체 UI 검수로 확대하지 않는다.
- PostgreSQL/S3의 엄격한 인증서 검증과 기존 대상 식별을 통과했다. 환자 3·상담 3·제출 1·방문 0·파일 0 및 환자 원답, 상담 버전, 계정 역할/상태가 보존됐다.
- OrbStack을 한 번 시작했고 기존 설정에 따라 Supabase 11개가 자동 재개됐다. 검수 PG/S3 외 서비스는 수동 시작·중지·삭제하지 않았다. 시작 후 전체 컨테이너 ID와 타 컨테이너의 상태가 유지됐다.
- 기존 65파일의 해시가 2026-11-10의 전체 2,726건·타입·린트 통과 기록과 일치했다. 그 전체 검사를 이번에 새로 실행한 것은 아니다. 제품 소스와 기존 미커밋 변경은 수정하지 않았다.

### 준비 상태의 의미

`/api/v1/live`는 200이다. `/api/v1/ready`는 **503**을 반환한다. 현재 `apps/api/src/composition.ts`의 `businessReady`가 명시적으로 false이기 때문이다. DB는 CONNECTED, Auth/Storage는 CONFIGURED이며 이 값들을 전체 업무 준비 완료로 바꾸지 않았다. 모니터나 배포 검증에서 503을 조용히 무시하거나 준비 완료로 표시하면 안 된다.

## 지속 실행과 수명

일회 shell 백그라운드 프로세스는 명령 종료 후 유지되지 않은 사실을 확인했다. 종료된 두 실행 기록은 삭제하지 않고 별도 보관했다. 현재는 Mac의 **현재 로그인 세션에만 등록된 임시 launchd 서비스**가 기존 검수 실행기를 관리한다.

- 서비스: `com.outfoot.ui23.local-user-test-20261110`
- 로그인 자동 시작용 LaunchAgent 파일을 설치하지 않았다. 로그아웃·재부팅 뒤 자동 기동을 보장하지 않는다.
- 잠자기 설정을 바꾸거나 절전 방지 프로세스를 남기지 않았다. Mac이 잠들거나 OrbStack을 종료하면 테스트에 사용할 수 없다.
- 임시 서비스의 정상 중지 → 실행 표식 정리 → 프로세스 부재 → 같은 서비스 재시작 → `/live` 200까지 실제 확인했다.
- 비정상 종료 뒤에는 소유·프로세스·소켓 확인 없이 실행 표식이나 잠금 폴더를 삭제하지 않는다. 자동 재생성하거나 `prepare`/`recreate`를 실행하지 않는다.

## 상태 확인

Mac 터미널에서 실행한다.

```sh
cd /Users/bernanking/Documents/outfoot_analysis_mvp
node --experimental-transform-types --no-warnings tools/ui-review/cli.ts status
launchctl list com.outfoot.ui23.local-user-test-20261110
```

정상 실행 중이면 기존 서비스를 그대로 사용한다. 같은 주소에 두 번째 서버를 띄우지 않는다. `diagnose`는 읽기 전용 진단이며 기존 Docker 엔진이 실행 중이어야 자원 소유를 확인할 수 있다.

```sh
node --experimental-transform-types --no-warnings tools/ui-review/cli.ts diagnose
```

## API만 정상 중지

```sh
launchctl remove com.outfoot.ui23.local-user-test-20261110
```

명령 반환 직후에는 종료가 진행 중일 수 있다. 아래 확인에서 서비스가 없고 `runtime:null`이 된 뒤 중지 완료로 판단한다. PG/S3와 자료는 유지한다.

```sh
launchctl list com.outfoot.ui23.local-user-test-20261110
node --experimental-transform-types --no-warnings tools/ui-review/cli.ts status
```

**서비스를 등록한 상태에서 실행기만 직접 종료하지 않는다.** 임시 서비스 관리자가 다시 시작할 수 있다. PG/S3까지 종료해야 한다면 먼저 위 API 서비스 종료를 확인하고, 기존 도구가 정확한 소유를 확인하는 `cli.ts stop`을 별도로 사용한다. `docker compose down`, 볼륨 삭제, 다른 서비스 중지는 이 안내에 포함하지 않는다.

## 같은 환경 재개

1. 현재 임시 서비스와 API가 없는지 먼저 확인한다. 살아 있으면 재개하지 않는다.
2. OrbStack이 중지됐다면 기존 다른 서비스의 자동 재개 영향과 현재 허용 범위를 확인하고 시작한다.
3. 기존 파일/컨테이너/볼륨/인증서 소유 확인이 통과할 때만 기존 PG/S3를 재개한다. 실패하면 중단하고 원인을 확인한다.

```sh
cd /Users/bernanking/Documents/outfoot_analysis_mvp
node --experimental-transform-types --no-warnings tools/ui-review/cli.ts up
```

4. 위 단계가 성공하고 이전 `runtime.json`, `control.sock`, `serve.lock`이 정상 정리된 상태에서 임시 서비스를 한 번 등록한다. 다음은 이번에 실제 검증한 명령이다.

```sh
launchctl submit \
  -l com.outfoot.ui23.local-user-test-20261110 \
  -o /Users/bernanking/Documents/outfoot_analysis_mvp/.local/local-user-test-2026-11-10/launchd-stdout.log \
  -e /Users/bernanking/Documents/outfoot_analysis_mvp/.local/local-user-test-2026-11-10/launchd-stderr.log \
  -- /usr/bin/env \
  PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin \
  HOME=/Users/bernanking \
  /usr/local/bin/node --experimental-transform-types --no-warnings \
  /Users/bernanking/Documents/outfoot_analysis_mvp/tools/ui-review/cli.ts serve
```

5. `status`로 실행기·API·PG/S3와 `/live` 응답을 확인한 뒤 브라우저에서 로그인 화면을 연다. 오류 또는 실행 결과 불명일 때 같은 명령을 반복하지 않는다.

## 만료와 미완료 검수

- 검수 CA·PostgreSQL·S3 인증서는 **2026-11-16 08:47:58 KST (2026-11-15 23:47:58 UTC)**까지 유효하다. 이후 기동/엄격 TLS 검사는 실패한다. 갱신은 별도 검토가 필요하며 검증을 끄거나 경고를 우회하지 않는다.
- 실제 사용자 로그인용 계정 접근 방법, iOS Safari·Android Chrome·태블릿 접속 방법, 합성 업로드/논리 제거 범위는 아직 정하지 않았다. LAN/외부 공개·방화벽·인증·TLS 설정을 임의 확대하지 않았다.
- 실제 OS 파일 선택·카메라·HEIC·업로드 성공, VoiceOver의 C01/그룹 오류·제출 안내·사진별 행동 이름 실제 발화, Safari 다중 폭/상태와 실기기 3대 검수는 남는다.
- 방문 화면 1440px 기준 높이 4,438px와 약 3,500px 목표의 차이는 기존 제품 판단 항목이다. 이번 서버 재개로 해소하거나 목표를 변경하지 않았다.
- 기존 상세 증거와 Task23의 완료 경계는 [UI 검수 기록](37_UI_REVIEW_LOCAL.md)을 따른다. M07/M08 원격 배포·운영 데이터 이전·실제 분석은 별도 범위다.
