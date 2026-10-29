# M06A 로컬 Docker 실행·검증

## M06C 후속 완료 · 2026-10-18

[독립 DB/Auth/파일/합성 키 복원](36_RESTORE_LOCAL.md)을 완료해 M06C 및 부모 M06을 로컬 범위 DONE으로 닫았다. 원본과 두 복원 대상의 소유 자료0/각5서비스exit0·각6볼륨 보존, 민감 백업 정리를 확인했다. 아래 M06A/B 검사와 수치는 당시 증거이며 이번에 전부 재실행하지 않았다. 원래 M06 조건은 세 단계 증거로 유지하며 M07/M08 원격·운영/실자료 승인과 O13/O16은 남는다.

상태: **DONE — 로컬 Docker 실행 기반 범위**(2026-10-17). M06A 종료 당시 부모M06 IN_PROGRESS·M06B/C TODO였다. 이후 M06B 로컬 전체 검증은 [별도 기록](35_CONTAINER_E2E_LOCAL.md)으로 DONE이며 M06C는 TODO다. M05의 이전 수치와 아래 이번 실행 결과를 합산하지 않는다. 원격 Railway·실자료·임상/운영 승인은 포함하지 않는다.

## 구성과 변경 이유

기존 Node API·Vue 정적 웹과 별도 Worker의 production ESM을 다단계 이미지로 만든다. `deploy/docker/Dockerfile`의 `api`/`worker` target은 각각 exec Node PID1이며 호스트 소스·node_modules·dist bind mount가 없다. `npm ci`가 루트 lockfile 및 postgres3.4.9 postinstall 보완을 적용하고 다시 checksum을 검사한다. API bundle이 사용하는 `supabase/functions/api`의 순수 SQL 모듈은 build 입력에만 포함한다. 기존 Supabase 구현·migration은 삭제/이동하지 않는다.

`npm prune --omit=dev --workspace`만으로 다른 workspace 개발 모듈이 빠지지 않는 것을 실제 이미지에서 발견했다. `runtime-deps.mjs`가 이미 npm ci로 설치한 정확한 production 의존 관계만 복사한다. 새로운 resolve/install은 하지 않으며 workspace source·불필요한 source map을 제외한다. Worker는 bundle과 zod만 필요하다. 런타임에 migration/fixture/장애 주입/Docker CLI/owner 설정을 넣지 않는다. 업로드 제한·DB/Auth/Worker pool·임대/전송 상태 머신은 기존 구현을 재사용한다.

| 대상 | 고정 이미지/버전 | 검증 범위 |
|---|---|---|
| 웹/API·Worker build/runtime | Node24.22.0-bookworm-slim, manifest `sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5` | 공식 manifest: linux/amd64·arm64/v8·ppc64le. 실제 build/run은 arm64만; 호스트 Node24.15.0 유지 |
| 새 PG | PostgreSQL17.11-bookworm, `sha256:3645570cccdfa447589da9f57dd740faa29b30938e861289a5574b6ca6b03826` | 별도 클러스터·TLS·기존 업무11/role7 명시 적용 |
| 새 S3 | SeaweedFS4.48, `sha256:4e61d15fd35994cb1e43e1e553dff106794841fd9a99ade2fc8c8bfce4d7872d` | 별도 볼륨·native TLS·합성 객체. Railway 지원과 동일시하지 않음 |

기존 Better Auth1.7.10·AWS SDK3.1152.0·postgres3.4.9 및 단일 root lockfile을 유지했다. 새 npm 패키지/업무 migration은 없다. Docker29.8.2·Compose5.5.0/OrbStack, Chrome155.0.8059.82에서 검사했다.

## 격리·준비·실행

명령은 저장소 루트에서 실행한다. 먼저 `target.ts`에 고정한 Node/PG/S3 이미지를 `docker pull`로 받는다. 로컬 애플리케이션 이미지는 다음과 같이 만든다.

```sh
npm run container:build
npm run container:up
npm run container:prepare
npm run container:start
npm run container:status
npm run container:check
npm run container:check-lifecycle
npm run container:check-browser
npm run container:check-images
npm run container:check-config
npm run container:finish
```

**빌드 입력 · 2026-10-26(UI 재설계 Task 5 후속, 재검토 P3)** — 공개 설정 `OUTFOOT_SYNTHETIC_ENVIRONMENT`(검수 환경 띠 표시용 불리언, 비밀값 아님) 하나를 추가했다. `deploy/docker/Dockerfile` build 단계가 `npm ci` 뒤 `ARG`(기본 `false`)로 받아 `npm run web:build-node`에 넘기고, `apps/web/vite.node.config.ts`가 값이 정확히 `true`일 때만 화면 맨 위 띠를 켠다. 값은 이미지를 만들 때 정해지며 컨테이너 실행 환경변수로는 바뀌지 않는다. `npm run container:build`(로컬 합성 검수 이미지)는 api·worker 두 target에 같은 명시 `true`를 넘겨 build 단계를 공유하고, 인자 없이 만든 이미지(운영 기본)는 `false`다. 최종 api/worker 단계에는 선언하지 않는다. 이번 변경은 코드·정적 검사(`tools/container-local/build-input.test.ts`)까지다. 보존 중인 M06 이미지·컨테이너·볼륨은 이 변경 전에 만든 그대로이며 다시 만들지 않았다. 실제 이미지와 브라우저에서 띠가 보이는지(true)·안 보이는지(false)는 UI 재설계 계획 Task 23 전 환경 준비에서 확인한다.

기존 이미지에서 앱 코드만 새로 빌드했다면 `container:recreate-apps`로 소유가 확인된 API/Worker만 교체한다. 일반 앱 시작에는 migration/seed/계정·bucket 생성이 없다. `prepare`만 새 대상에 기존 역할/업무 migration의 이력·checksum을 확인해 적용하고 제한 연결 계정·bucket/CORS·설정을 준비한다. 기존 M02A/M04A 도구를 임의 대상으로 우회 호출하지 않는다.

재개는 `container:up` 후 `container:start`로 한다. `start`와 `recreate-apps`는 소유/클러스터 확인 후 DB 연결 및 제한 S3 계정의 두 공간 읽기 준비를 최대60초 확인한다. 이 로컬 준비 단계는 객체를 쓰지 않으며 production에 포함되지 않는다. 마지막 재개 검사에서 S3 준비 전에 API가 시작해 exit1로 안전하게 거부한 사실을 발견하여 이 대기를 추가했다. 이후 같은 대상의 재개→실제12개 검사→API healthy→`finish` exit0을 다시 확인했다. API 자체의 시작 실패나 쓰기 재시도 규칙은 완화하지 않았다.

`.local/container-m06a`는 Git/Docker 제외 0700, manifest/설정/합성 키는0600이다. 프로젝트 `outfoot-m06a-<소유 표식>`·Compose 내용 checksum·컨테이너 ID/이미지·label·전용 bridge·6개 volume label·실제 loopback port·PostgreSQL system identifier를 대조한다. 일반 이름이나 localhost만으로 쓰지 않는다. 부분 준비 후 대상이 불명확하면 중단한다. 임의 endpoint 허용 옵션은 없다. 도구 오류는 안전한 코드만 출력하며 `docker inspect` 전체나 `compose config`를 보고서에 붙이지 않는다.

앱은 UID/GID1000, read-only rootfs, cap_drop ALL, no-new-privileges, tmpfs32MiB(noexec/nosuid), pids128·memory512MiB·CPU1의 **로컬 검증값**이다. root 준비 helper는 network none에서 이 도구의 설정만 UID1000/0600 volume에 복사하고 제거된다. 앱은 root나 설정 소유자 검사 우회를 사용하지 않는다. PG bootstrap/migrator와 API/Auth/collector/verifier/Worker 계정은 분리된다. Worker volume에는 DB Worker 설정만 있고 Auth·S3·전화번호 키가 없다.

Compose는 API/PG/S3만 동적 host port를127.0.0.1에 공개한다. Worker 포트는 없다. 내부 bridge는 이 플랫폼에서 host published port를 제공하기 위해 `internal:false`이며 host network/privileged/socket mount는 없다. 외부 송신 차단이나 운영 네트워크 격리를 보장하는 구성은 아니다. Seaweed 단일 프로세스의 내부 master/filer 포트는 이 전용 검증 network 안에만 있으며 운영 저장소 구성으로 재사용하지 않는다.

## TLS·서명 URL·상태의 경계

- PG는 `hostssl`+SCRAM, runtime `verify-full`과 이번 도구의 7일 CA를 사용한다. 실제 PG 접속의 ssl=true를 확인한다. 호스트 준비 도구는 소유가 확인된 loopback port와 인증서의 postgres 이름을 검증한다. API/Worker는 `postgres` 서비스명을 인증서와 대조한다. 기존 local-only 예외는 여전히 loopback만 허용한다.
- S3 서버 통신은 native HTTPS `s3:8334`, 브라우저 서명용 주소는 HTTPS127.0.0.1의 실제 host port다. 신뢰 서버 설정의 `publicEndpoint`로 별도 signer를 만들어 **서명하기 전** 주소를 정한다. 이미 서명한 URL 변경, 브라우저 endpoint 지정, Supabase fallback은 없다. Node는 전용 CA를 신뢰하고 인증서 검증을 끄지 않는다.
- 브라우저 harness는 별도 임시 profile과 이번 S3 leaf의 정확한 SPKI만 허용한다. 전역 ignore-certificate-errors나 OS 신뢰 저장소 변경은 없다. 이 방식은 로컬 self-signed 시험 예외이며 실제 HTTPS/공인 인증서·원격 proxy 검증은 M07이다. CORS는 웹 origin의 GET/HEAD이며 인증을 대신하지 않는다. 업무 업로드는 기존 Node 제한 경로, 조회는 제한 signed GET이다.
- 인증 웹은 loopback HTTP 예외로 실행하며 운영 쿠키 Secure/HTTPS 정책 검증은 완료하지 않았다. local session1시간/update60초·login100/60초는 fixture 설정이고 운영 승인이 아니다.
- `OUTFOOT_BIND_HOST` 미설정은 기존127.0.0.1, 명시한0.0.0.0만 추가 허용한다. 컨테이너 내부 bind와 호스트 외부 공개는 별개다.
- Node GET `/api/v1/live`는 process-only 200/no-store이며 내부 healthcheck host에서도 동작한다. 업무·Auth·health·ready 경로의 고정 Origin/Host 검사는 유지한다. DB 장애에도 live200인 것은 의도된 동작이다. `/health`는 기존 각 의존성 probe, `/ready`는503/businessReady=false를 유지한다. 별도 Worker·실제 공급자·임상 준비를 추측하지 않는다.
- `container:status`는 실행/exit/health와 Worker별 마지막 제한 JSON poll 시각/결과를 보여 준다. 중지 후 poll은 historicalOnly이며 현재 준비 상태가 아니다. 로그가 없는 경우 unknown으로 두고 빈 큐/정상 처리로 만들지 않는다. 공개 실행 endpoint는 추가하지 않았다.

로컬 CA 만료 후에는 실패를 무시하거나 TLS를 끄지 않는다. 소유 확인된 이 로컬 대상의 인증서·설정 갱신 절차를 준비해 재검증해야 한다. 원격 인증서/비밀값 공급과 정책은 M07 책임이다.

## 종료와 S3 조사

API는 신규 요청 중지·진행 소켓 정리 후 SDK/Auth/업무 pool을 닫는다. Worker는 신규 선점을 멈추고 기존10초 drain/pool2초 경계를 유지한다. Compose30초가 이를 감싸며 SIGINT/SIGTERM을 exec PID1에 전달한다. 지연 주입은 이번 합성 상담의 결과 저장 trigger에만 적용하고 즉시 제거한다. 종료를 위해 dispatch/lease/결과를 되돌리지 않는다.

과거 M04B/M05 S3 exit137은 그대로 보존한다. 이번 최종 종료/정리에서는 API/Worker2/PG/S3 모두 exit0이었다. 이번 이미지 entrypoint와 PID1=weed를 확인했다. Seaweed4.48 공식 소스는 종료 hook을 순차 실행하고 volume의 heartbeat 중지 후 기본10초 기다린다. 따라서 기존 Docker10초 한도는 전체 정상 종료 시간을 보장하지 못한다. 이번 소유 인스턴스는 약25초 뒤 exit0을 관찰했다. 30초로 변경한 것만으로 원인을 완전히 해결했다거나 임의 부하에서도 충분하다고 주장하지 않는다. S3 정지 중 probe NOT_CONNECTED와 재시작 후 기존 합성 이미지의 바이트 일치를 확인했다. 재시작 직후 GET에서 InternalError500을 관찰해 검증 도구의 읽기만45초 한도 재확인으로 구분했다. 최종 반복에서는 재확인0회로 읽혔다. production 쓰기 재시도나 상태/권한 완화는 추가하지 않았으며 bucket/누락객체 probe 성공이 모든 객체의 즉시 읽기를 보장하지 않는다. 같은 볼륨 재시작은 독립 복원/내구성 증거가 아니다.

## 검증 기록과 미실행

아래는 이번에 실제 실행한 최종 통과 결과다. 초기 부분 검사10개와 최종12개, 첫 전체1,235와 최종1,236, 반복한 Chrome/종료 검사는 중복 합산하지 않는다.

| 구분 | 이번 검사 | 증거/한계 |
|---|---|---|
| 실제 이미지 통합 | `container:check` 12 | 실세션·질문지/방문·업로드/READY·TLS서명·두 Worker/mock·같은 키·API재시작·실제 DB stop/start 뒤 두 작업 재개·실제 제한 SQL 거부 |
| 종료/오류 | `container:check-lifecycle` 8 | INT/TERM·미완료 HTTP header·진행 결과 transaction·production mock차단·시작실패·S3 stop/restart·fixture정리. 최종 정상 종료25,303ms·같은볼륨 객체 바이트 확인 |
| 실제 Chrome | `container:check-browser` 6 | 로그인/새로고침·UI 업로드/사진·별도 Worker 발도장/AI·실패/대상전환/로그아웃. 최종 이미지 재검사·실제 screenshot 시각 확인 완료, 임시 profile/이미지 정리 |
| 단위/전체 | `npm test` 전체1,236 통과 | 신규 bind/live/Origin3·서명2·import1·대상9는 전체에 포함. 기존 M05 1,221과 합산하지 않음 |
| 설정 오류/실제 TLS | `container:check-config` 4 | 잘못된 role·0644 설정·내부 평문·미신뢰CA 거부, Auth미연결/기존CONFIG_INVALID 업무500·정상종료. 일회 container/volume 제거 |
| 이미지/문맥/로그 | `container:check-images` 3 | API6,960/Worker841개 파일 검사, canary/.local/.git 제외·source map/개발패키지/비밀 설정 미포함·메타데이터/로그 검사·PORT8081 실제 health/종료 |
| 기타 | 타입·lint·양쪽 웹/API/Worker build·patch·Deno·diff 통과 | 호스트 loopback/권한/Origin/종료·기존 Supabase S3/분석 계약은 전체 테스트·Deno 회귀로 확인 |

원래 M05 Worker65의 A/B/C SIGKILL·120초 실제 임대 대기 전부를 이번 컨테이너 검사로 복사하지 않는다. 상태 머신/SQL은 그대로이며 대표 polling·동시 Worker·실제 DB 중지/복구·SIGTERM drain을 이번에 확인한다. 전체 원본/확정/삭제 경합·장시간/복수 process 부하·다중 페이지 인쇄는 M06B, 독립 DB/Auth/파일/합성 키 복원은 M06C다. M02A45·M02B25+3·M03Auth26/계정29/archive32·M04A27/Chrome8·M04B34·이전 Supabase pgTAP/Data API는 이번 수치에 포함하지 않는다. 새 도구는 기존 스택 DB를 건드리지 않으며 기존 계약/SQL/기능 단위·Deno 회귀로 호환을 확인한다.

## 보안 공지와 공식 근거

이번 `npm audit --json` 조회 성공 결과는 high4/moderate1, 총5개 패키지(miniflare/sharp/source-map-js/undici/wrangler)다. 범위 밖 npm 자동 업그레이드는 하지 않았다. 이 패키지들은 build 도구 의존으로 설치되지만 새 API/Worker runtime의 외부 패키지에는 없다. source map 처리·이미지/HTTP 도구 등 실제 취약 경로의 전체 도달성은 별도 분석 대상이며, package 부재만으로 전체 안전을 선언하지 않는다. Node 내장 fetch/undici는 별도의 기반 런타임이므로 npm package 부재와 혼동하지 않는다.

처음 호스트와 같은 Node24.15.0을 시험했으나 공식 후속 보안 수정 릴리스를 확인해 새 이미지에24.22.0을 고정했다. 호스트 Node/기존 서비스는 바꾸지 않았다. 2026-10-14 공지된10월21일 예정24.x HIGH 보안 릴리스도 M07 전 재확인·최소 업데이트·회귀 게이트다. Docker Scout 미설치로 OS 전체 CVE 스캔은 미실행이다. 0건이나 운영 안전으로 기록하지 않으며 원격 배포 전에 이미지 전체 검사/조치가 필요하다.

- [Node24.22.0 공식 릴리스](https://nodejs.org/en/blog/release/v24.22.0), [6월 보안 수정](https://nodejs.org/en/blog/vulnerability/june-2026-security-releases), [10월 보안 릴리스 예고](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases)
- [Node 공식 Docker 이미지·지원 variant/architecture·MIT](https://github.com/nodejs/docker-node), [Node 라이선스와 포함 third-party](https://github.com/nodejs/node/blob/v24.22.0/LICENSE). Debian 구성 패키지는 각 라이선스이며 glibc Bookworm 기반이다. 새 native 모듈 설치는 추가하지 않았다. 지원 manifest의 아키텍처 목록과 실제 arm64 실행 증거는 다르다.
- [PostgreSQL17 TLS](https://www.postgresql.org/docs/17/ssl-tcp.html), [PostgreSQL 라이선스](https://www.postgresql.org/about/licence/)
- [Seaweed4.48 라이선스(Apache2.0)](https://github.com/seaweedfs/seaweedfs/blob/4.48/LICENSE), [volume 종료 대기](https://github.com/seaweedfs/seaweedfs/blob/4.48/weed/command/volume.go), [시그널 hook](https://github.com/seaweedfs/seaweedfs/blob/4.48/weed/util/grace/signal_handling.go)
- [Docker stop의 TERM/대기/KILL](https://docs.docker.com/reference/cli/docker/container/stop/), [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/). 여기서는0600/동일UID 보존을 위해 소유 확인된 read-only 설정 volume을 명시적으로 준비하며 secrets 기본 mount의 권한을 가정하지 않는다.

## 원래 완료 조건의 분담

| 기준 | M06A | 남은 책임/차단 |
|---|---|---|
| RM-01 실행/HTTP/종료 | 이미지·비root·정적/API 구분·생존/준비 분리 | M07 실제 architecture/HTTPS/proxy/재시작 |
| RM-02 PG/권한/불변 | 새 클러스터11/7 이력·checksum·제한 역할/TLS·직접 SQL 거부, 기존 단위 | M06B 전체 SQL/경합, M06C 복원, M07 실제 권한 |
| RM-03 인증/감사 | 실제 로그인/세션/로그아웃·대표 직원 생성, 기존 단위 | 전체계정·실패감사/경합 M06B, 운영O13/세션/제한·이전방식 M07/M08 |
| RM-04 파일 | 실제 bounded업로드·READY·TLS서명/CORS·원본바이트·S3재시작 | 전체공개링크/권한/교체 M06B, 파일/키복원 M06C, Railway/O16 M07/M08 |
| RM-05 작업 | 두 별도Worker·주기/mock·중복요청·DB재개·drain | 긴/강제중단·부하 M06B, Railway종료 M07, 단일실행주체 M08 |
| RM-06 전체 업무 | 대표 상담→분석까지만 | M06B 최종/개정/과거인쇄/삭제·브라우저 종합, T17/T04B |
| RM-07 복원/전환 | 같은볼륨재시작만 | M06C 독립 DB/Auth/파일/키 복원·불일치/누락, M07 리허설, M08 최종동기화·새쓰기복귀 |

AT-10 파일 업로드·11 좌우/품질의 대표 흐름, AT-16/38 작업 중복과 mock 주기, AT-26 제한 DB와 runtime경계, AT-39 민감 로그, AT-40 Node production/기존 Deno 호환의 해당 부분만 연결한다. AT-21 인쇄·20 삭제·28/29/31~33 전체 중단 경계·34~37 확정 경합을 이 대표 검사로 전체 통과시키지 않는다. D30/D31/D33/D34, 불변 원본·현재 권한·CURRENT/STALE·O07/O13/O16은 유지한다.

## 정리·재개

소유 HMAC fixture manifest로 기관·파일 key를 특정해 DB/S3 개별 자료를 정리한다. 전체 bucket 비우기나 volume삭제/prune/down-v는 없다. 정리 중 제한 immutable trigger를 transaction 안에서만 임시 해제하고 재활성화한다. 실패 시 성공으로 숨기지 않고 manifest를 남겨 대상을 확인한 뒤 `cleanup`으로 재시도한다. setup 도중 실패에도 동일 cleanup을 실행한다.

schema/bucket/volume·private 재개 설정/합성 키와7일 CA는 이 대상 재현용으로 보존한다. 일회 계정·상담·파일·작업·세션·실패 trigger·Chrome profile·canary는 정리하고 stop한다. 이는 기존 운영 키가 아니다. 원래 M02A DB·M04A S3·Auth PoC의 중지 상태, 기존 Supabase/Vite와 사용자 브라우저는 보존한다. 기존 Supabase cron 상태는 미확인 그대로다.

로컬 OpenSSL이 기본 serial 파일을 저장소 루트 `.srl`에 만든 것도 확인했다. 이번 합성 S3 인증서와 serial 일치를 확인한 파일만 제거하고 `-CAserial`을 private 인증서 디렉터리로 명시했다. 별도 일회 합성 인증서 생성으로 private 경로와 루트 잔여 없음까지 확인·정리했다. 이 도구 보완 뒤 타입/린트와 대상 검증9개를 확인했으며 전체1,236에 중복 합산하지 않는다.

최종 `container:finish` exit0: 업무 migration11/role7 checksum 일치, 합성 기관/직원/세션/두 작업 QUEUED·RUNNING/비활성 trigger/주입 function 각각0, 두 bucket 객체0, fixture manifest0. 일회 설정 오류 container/volume·Chrome profile·canary·screenshot을 제거했다. 소유 target의 container5개 모두 exit0, 재개용 volume6개만 보존했다. 새 PG/S3의 현재 호스트 포트는 status에서 조회하며 하드코딩하지 않는다.

기존 `outfoot-m02a-ce08ca6e`/`outfoot-m03a-aa3c5864`는 exit0 중지, `outfoot-m04a-d42a2002`는 이전 exit137 중지를 유지했다. 기존 Supabase 스택/edge runtime 실행 및 원래 Vite/함수 PID4개를 보존했다. 이번 대상 이외 DB/계정/파일/설정에 쓰지 않았다. 확인된 정리 실패·남은 일회 자원은 없다. private 재개 설정/CA/합성 보호 키와 비밀 없는 검사 로그는 재현용으로 보존하며 실제 환자/운영 키가 아니다. 위는 M06A 종료 당시 기록이다. 이후 M06B 인계/검증/정리는 [M06B 기록](35_CONTAINER_E2E_LOCAL.md)에서 완료했으며 다음 M06C/M07/M08은 시작하지 않는다.
