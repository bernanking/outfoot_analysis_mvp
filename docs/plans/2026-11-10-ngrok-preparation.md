# ngrok 고정 주소 준비 · 2026-11-10

## 취소 · 2026-11-12 사용자 결정

**ngrok 외부 테스트 연결 작업을 취소한다.** [D35](../02_DECISIONS.md#d35-local-railway-20261112)에 따라 로컬 테스트 후 Railway M07/T18A로 바로 진행한다. 아래 “다음”, sidecar·Traffic Policy·token·공개 절차는 과거 계획이며 더 실행하지 않는다. [대체 작업 순서](2026-11-05-remaining-work-plan.md#local-to-railway-20261112).

기존 실행 파일·저장된 token·설정·준비 증거는 보존한다. 이번 취소는 이 자료의 조회·삭제·token 폐기나 서비스 조작 지시가 아니다. 관리자 IP·로그인 감사·자료 보호 요구는 Railway 계획에서 유지한다. 최신 실행 상태를 새로 조회하지 않았으며 인터넷 공개를 실행하지 않았다.

이전 준비 상태(2026-11-10 기록): **공식 실행 파일·대시보드 로그인·사용자의 전용 token 직접 저장 확인. 보안 통합과 활성화는 미완료. 인터넷 공개 없음.**

## 사용자 직접 저장 후 확인 · 2026-11-10

사용자가 저장 완료를 알린 뒤 `auth.yml`의 존재·소유자·mode 0600과 상위 폴더 mode 0700, symlink가 아님을 메타데이터만으로 확인했다. token 내용을 읽거나 출력하지 않았으며 인증/endpoint 생성 시험도 하지 않았다. 다음은 [비활성 ADMIN 요청 접근 연결과 남은 공개 차단](2026-11-10-admin-request-access.md)이다. 아래 도우미 준비 시점의 “파일 없음”은 이전 이력이다.

현재 원본 연결 권고는 별도 합성 앱 컨테이너의 loopback listener와 그 network namespace를 공유하는 ngrok sidecar다. 기존 Mac loopback API를 그대로 신뢰하는 안은 배제한다. 앱/agent에 host network·published port·Docker socket·privileged를 주지 않는다. 이 경계는 호스트/Docker 관리자 또는 앱 자체 실행권 침해에 대한 암호학적 격리가 아니다.

공식 CLI 3.39.13에서 Unix upstream 또는 agent→origin client certificate 설정의 근거는 확인하지 못했다. 공식 SDK의 Unix 지원을 CLI 지원으로 간주하지 않는다. `upstream-tls-verify`는 ngrok가 서버를 검증하는 단방향 TLS이고, 원본 서버가 ngrok를 인증하는 증거가 아니다.

Free Traffic Policy의 remove-headers 후 `x-outfoot-edge-client-ip: ${conn.client_ip}` 추가가 후보이다. 중복 입력 제거 없이 add만 하면 안전하지 않다. remove-headers는 현재 요청당 1 TPU이므로 무료 포함 credit 한도와 실제 계정 정책 수용을 확인해야 한다. 이 설정은 아직 적용하지 않았다.

출처: [공식 Docker](https://ngrok.com/docs/using-ngrok-with/docker), [Docker namespace 공유](https://docs.docker.com/engine/network/#container-networks), [Compose network_mode](https://docs.docker.com/reference/compose-file/services/#network_mode), [TPU 가격](https://ngrok.com/docs/pricing-limits/traffic-policy-unit-pricing).

## 연결 token 저장 승인 후 준비 · 2026-11-10 후속

사용자가 OUTFOOT 테스트 연결 token 발급·Mac 프로젝트 전용 비공개 보관을 승인했다. 무료 플랜은 도메인별 Authtoken ACL을 제공하지 않는 것을 공식 요금표와 UI 양쪽에서 확인했다. 일반 연결 token을 승인 범위에서 사용하되 특정 domain에만 제한된 자격증명이라고 설명하지 않는다. 유료 변경은 하지 않는다.

현재 도구로 비밀 입력을 자동 완료하는 경로를 사용할 수 없어 **새 token은 아직 발급하지 않았고 실제 auth.yml도 없다**. 대신 사용자가 직접 실행할 로컬 저장 도우미를 Git 제외 준비 폴더에 만들었다:

- `save-ngrok-token.command`: 사용자가 직접 여는 실행 파일. agent가 실행하거나 Terminal을 열지 않았다.
- `save_ngrok_token.py`: 숨김 입력으로 token 값만 받고, 기존 파일·symlink·다른 사용자가 읽을 수 있는 디렉터리면 거부한다. 새 auth.yml을 소유자 전용으로 생성하며 endpoint 없이 inspector/원격 관리가 꺼진 비활성 전체 설정을 쓴다.
- token은 셸 인수·환경변수·출력·로그에 넣지 않는다. 입력 TTY가 없으면 파일을 만들지 않고 중단한다. ngrok 실행은 `config check`만 사용하고 stdout/stderr를 그대로 표시하지 않는다.
- 합성 단위 검사 6건 통과. 별도 합성 PTY 시험으로 입력 미노출·0600 저장·실제 ngrok의 오프라인 설정 구문 검사 통과를 확인했다. 실제 token이나 외부 endpoint를 사용한 인증 시험은 아니다.

사용자 최소 절차: ngrok 대시보드에서 OUTFOOT용 새 Authtoken을 만들어 Copy → Finder에서 준비 폴더를 열고 `save-ngrok-token.command` 직접 실행 → 숨김 입력에 token 값만 붙여넣고 Enter → 결과 메시지만 전달. token을 채팅에 붙여넣지 않는다. macOS 경고가 나타나면 우회하지 말고 그대로 알린다. 파일 저장 후에도 서버는 공개되지 않는다.

준비 폴더: `/Users/bernanking/Documents/outfoot_analysis_mvp/.local/ngrok-preparation-2026-11-10/`.
공식 CLI는 `ngrok config add-authtoken TOKEN --config FILE`을 지원하지만 직접 secret을 명령줄에 쓰면 기록/인수에 남을 수 있어 이 도우미는 공식 YAML의 `agent.authtoken` 필드에 비공개로 저장한다. 현재 agent 3.39.13 CLI에는 브라우저 OAuth 로그인 명령이 없다. 별도 ngrok MCP OAuth는 다른 통합/권한 설정이므로 자동으로 추가하지 않았다.

[공식 시작 절차](https://ngrok.com/docs/start), [v3 설정](https://ngrok.com/docs/gateway/agent/config/v3), [무료 token ACL 한계](https://ngrok.com/docs/pricing-limits/how-ngrok-charges)

## Google 가입 후 상태 확인 · 2026-11-10 후속

사용자는 Google 간편 로그인으로 ngrok 가입을 완료했다고 알렸다. 연결된 Mac Chrome에서 로그인된 대시보드와 무료 제공 domain `twine-decline-lining.ngrok-free.dev`를 읽기 전용 확인했다. Google 계정 주소·비밀번호를 전달받거나 새 로그인을 실행할 필요가 없다.

다음은 이 domain을 쓰는 OUTFOOT 테스트 전용 ngrok authtoken을 발급해 해당 Mac 프로젝트 전용 비공개 설정에 보관하는 단계다. 토큰 발급·지속 보관은 구체적 사용자 승인 전 실행하지 않는다. 공식 credential ACL의 정확한 `bind:<domain>` 제한을 우선 확인하며, 해당 플랜에서 불가능하면 무제한 token으로 조용히 대체하지 않는다. 계정 전체 API key를 요구하지 않는다.

이번 후속에서는 token 표시·발급·저장·터널 생성·공개·보안 설정 변경을 하지 않았다. 이전 절의 로그인 미확인 기록은 최초 준비 당시 상태다. 관리자 IP/세션/프록시/파일 검증과 실제 공개 승인은 그대로 남아 있다. [ngrok credential 계약](https://ngrok.com/docs/api-reference/credentials/create)

## 요청과 보존

사용자는 도메인 없는 반복 테스트 방식으로 “ngrok 으로 준비해줘.”라고 선택했다. 고객 질문지와 시술자 로그인은 기기·장소 제한 없이, 시스템관리자는 `115.91.92.252` 한 IPv4 주소에서만 접근한다. 추후 정확한 주소를 추가할 수 있게 한다. 기존 단일 조직·역할·관리자 전체 계정/상담 관리와 자료를 보존한다.

기존 합성 검수 API/PG/S3·계정·비밀번호·자료는 이번 준비에서 읽거나 변경하지 않았다. ngrok 사용 선택을 실제 공개, 토큰 생성/저장, 계정 가입, 보안 설정 변경 전체의 승인으로 확대하지 않는다. 실제 고객/건강 자료와 AI 호출은 범위 밖이다.

## 확인·준비한 것

- Mac arm64. PATH 및 표준 위치에 ngrok 실행 파일/설정 파일이 발견되지 않았다. 계정이 없다는 뜻은 아니다.
- 연결 가능한 ngrok 플러그인은 발견되지 않았다.
- 사용자 Chrome에서 공식 대시보드는 로그인 화면으로 이동했다. 로그인된 세션·고정 dev domain은 확인되지 않았다. 가입·SSO·토큰 화면은 조작하지 않았다.
- 공식 macOS 다운로드 링크의 단일 실행 파일을 `.local/ngrok-preparation-2026-11-10/`에만 준비했다. 이 경로는 Git 제외임을 확인했다. Homebrew 설치, sudo, PATH 변경, LaunchAgent/서비스 등록, 자동 시작은 하지 않았다.
- 실행 파일: **ngrok 3.39.13**, arm64. Apple `codesign --verify --strict` 통과. 서명 주체 `Developer ID Application: ngrok, Inc. (TEX8MHRDQ9)`.
- 공식 배포 ZIP SHA-256: `514967480546b968e87e9ec47efd513ce5012e11000957f9696a05c73b05b908`.
- 실행 파일 SHA-256: `686c32f1d6aff864eb2f221dedc97302d7b1cf863c6b71e57eb8010d65284321`.
- 토큰·endpoint·upstream·공개 hostname이 없는 `disabled.yml`을 별도 작성하고 `ngrok config check --config ...` 통과를 확인했다. 사용자 환경변수를 상속하지 않는 빈 HOME으로 버전/도움말/설정 검사만 실행했다.
- 해당 비활성 파일은 원격 관리·자동 업데이트 확인·로컬 inspector/API·inspection DB·콘솔/파일 로그를 끄는 옵션을 담는다. **실제 ngrok 세션에 적용한 보안 설정이 아니라 오프라인 구문 검사용 파일**이다.
- `ngrok http`, `start`, `service`, `config add-authtoken`, API/계정 변경 명령은 실행하지 않았다.

## 이번 확인에서 중요한 기본값

1. ngrok의 HTTPS upstream은 **기본으로 인증서를 검증하지 않는다**. 공개 URL의 HTTPS와 원본 검증은 다르다. 후속 실행은 실제 HTTPS 게이트웨이 이름/SAN·전용 CA를 맞추고 `--upstream-tls-verify`와 `--upstream-tls-verify-cas`를 명시해야 한다. TLS 검증 해제나 OS 전체 신뢰 저장소 변경으로 대체하지 않는다.
2. 기본 local inspector는 요청을 메모리에 보존할 수 있으며 `inspect_db_size: -1`로 끌 수 있다. `web_addr: false`는 local inspector/API를 끈다. 이 설정과 별개로 클라우드 Traffic Inspector의 Full Capture를 켜지 않는지 확인해야 한다. 로컬 inspector를 껐다고 사업자 메타데이터 처리까지 없다고 설명하지 않는다.
3. `remote_management` 기본값은 true다. 이번 준비는 비활성 설정 파일에서 false로 검증했으며, 실제 설정도 원격 stop/restart/update 권한을 불필요하게 열지 않도록 검토한다.
4. ngrok는 X-Forwarded-For와 X-Forwarded-Proto에 값을 append하고, X-Forwarded-Host는 클라이언트가 보내면 그대로 남길 수 있다. 단순히 헤더가 있다는 이유로 믿으면 안 된다. 현재 앱 ingress는 엄격한 단일 Host/Proto 계약이고 정규화 때 IP 헤더를 제거하므로 **아직 ngrok 원본 IP를 ADMIN 검사에 전달할 수 없다**.

## 다음 로컬 구현 설계

### 신뢰 프록시와 공개 원본 분리

현재 사용자의 호스트 권한으로 실행 중인 검수 API를 그대로 공개하지 않는다. 별도 비루트 앱/게이트웨이 실행 대상으로 기존 데이터와 분리한 합성 환경을 준비하고, connector 이외의 원본 직접 경로를 차단하는 구성을 검증한다. 실제 컨테이너/네트워크·인증서/자격증명 생성·설정은 구체적 승인 후다.

후보는 edge에서 클라이언트의 전달/내부 문맥 헤더를 먼저 제거한 뒤, ngrok `conn.client_ip`와 고정 canonical host/proto를 내부 전용 헤더로 새로 넣는 정책이다. `add-headers`만으로 덮어썼다고 가정하지 않는다. 이 동작은 기본적으로 append하므로 remove-headers를 선행해야 한다. 정책의 CEL·실행 순서·요금·헤더 실제 결과는 계정/합성 endpoint에서 별도 검증한다.

앱은 이 헤더를 모든 연결에서 믿지 않는다. 승인된 connector/게이트웨이만 도달하는 경로와 TLS를 먼저 입증하고, 확인된 IP를 Request에 연결된 내부 문맥으로 전달한다. 직접 요청·임의 헤더·중복 값·IPv6·누락·origin 변경·경로 alias는 실패 시 거부한다. `UNKNOWN`을 허용으로 바꾸지 않는다.

### ADMIN 역할별 접근

`admin-network.ts`의 순수 판정은 아직 런타임과 분리돼 있다. 인증 원장에서 확인한 ADMIN에만 네트워크 제한을 적용한다. 시술자 로그인이나 공개 질문지에 IP 제한을 걸지 않는다.

로그인 세션 발급 전, 기존 세션 사용 시, `/me`, 일반 환자/상담/파일 API, 관리자 계정/기록 API 모두에서 현재 역할과 정책을 확인해야 한다. `/admin` 밖의 PATCH·DELETE도 포함한다. 허용망에서 얻은 관리자 쿠키를 불허망으로 옮겨도 거부해야 하며, 화면은 이전 관리자 자료를 정리해야 한다. 역할/상태 변경 경합, 잠금 방지/비공개 복구, 관리자 최종 확정 권한이 추가되지 않는지도 시험한다.

### 고정 주소 하나와 파일

ngrok 무료 제공 domain은 1개다. 파일 때문에 임의로 두 번째 무료 고정 도메인이 있다고 전제하지 않는다. 웹/API와 파일 다운로드를 같은 HTTPS hostname의 분리된 경로로 처리하는 게이트웨이를 우선 검토한다. 기존 S3 signer는 origin-root publicEndpoint와 path-style 서명을 지원하므로 저장소 계약을 유지할 가능성이 있으나 아직 통합 검증하지 않았다.

파일 경로는 승인된 final bucket의 정확한 객체 경로에 대한 서명 GET만 허용한다. root/list/PUT/DELETE·quarantine·저장소 관리 경로는 차단한다. 서명된 Host·경로·query를 변형하지 않고, 원본 S3에는 별도 TLS server name/CA 검증을 유지해야 한다. signed GET을 HEAD로 바꾸는 등 서명 method 변경도 임의 허용하지 않는다. S3 서명 검증은 API 권한 확인 후 발급이라는 기존 계약과 함께 검사한다.

관리자에게 발급한 URL도 다른 IP에서 즉시 막아야 한다면 60초 bearer signed URL만으로 충족하지 않는다. 별도 최종 다운로드 권한 경계 또는 승인된 잔여 사용 범위가 필요하다. 이를 관리자 API 차단 완료로 숨기지 않는다.

### 합성 테스트 항목

- 고객 질문지/시술자는 불허 관리자 IP에서도 정상, ADMIN은 허용 IP만 로그인/업무/파일 URL 발급 가능.
- 기존 관리자 세션 이동, 역할/활성 상태/정책 revision 변경, /admin 외 관리자 작업, 위조 forwarding 헤더, IPv6/미확인 주소 차단.
- ngrok 첫 방문 안내 이후 `/q#token` 보존, QR·모바일 Safari/Chrome·PC, 재로그인과 쿠키 Secure/Origin 검사.
- final 객체만 정상 다운로드, 잘못된/만료/변형된 서명·bucket list·quarantine·write 거부, query/토큰/비밀번호 로그 수집 없음.
- 로그인/질문지/업로드 요청률·크기·누적 저장량, 무료 사용량 소진 및 Mac 잠자기/종료 때 안내/복구.

## 다음 확인과 승인

1. 사용자의 ngrok 기존 계정 로그인 또는 무료 계정 생성 여부를 확인한다. 비밀번호·authtoken을 채팅으로 요청하지 않는다.
2. 로그인 후 본인 계정의 고정 dev domain/무료 플랜·정책 한도를 읽기 전용 확인한다. 가입/약관·새 계정 정보 제출, 전용 authtoken 발급 및 로컬 보관 범위는 별도 승인받는다. 계정 전체 API key는 필요하지 않다.
3. 정확한 hostname, 공개 합성 앱/파일 경로, 관리자 `/32`, origin/TLS/프록시 정책, ngrok의 요청/접속 메타데이터 처리, 테스트 기간과 종료, 비공개 복구/원복을 묶어 실제 변경 직전 승인받는다.
4. 무료 트래픽 한도·첫 방문 안내를 수용하는지와 공개 기간을 확인한다. 유료 플랜으로 자동 전환하지 않는다.
5. 합성 통합 검수와 실제 허용망/불허망 검증을 통과하기 전 공개 URL을 배포하지 않는다. 현재 다운로드와 설정 구문 검사만으로 공개 준비 완료를 선언하지 않는다.

## 공식 근거

- [macOS 배포](https://ngrok.com/download/mac-os)
- [v3 설정과 inspector/remote management 기본값](https://ngrok.com/docs/gateway/agent/config/v3)
- [HTTPS 원본 검증·전달 헤더 계약](https://ngrok.com/docs/gateway/endpoints/http)
- [Add Headers](https://ngrok.com/docs/gateway/traffic-policy/actions/add-headers), [Remove Headers](https://ngrok.com/docs/gateway/traffic-policy/actions/remove-headers)
- [Traffic Inspector 수집](https://ngrok.com/docs/obs/traffic-inspection/http-requests)
- [무료 제공 domain·한도·첫 방문 경고](https://ngrok.com/docs/pricing-limits/free-plan-limits)
