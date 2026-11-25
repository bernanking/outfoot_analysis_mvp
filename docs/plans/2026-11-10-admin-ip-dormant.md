# 관리자 IP 판정 준비와 도메인 없는 테스트 접속

**2026-11-12 D35 반영:** ngrok 외부 연결은 취소됐다. 아래 이력의 ngrok edge 실제 헤더 치환·sidecar 등 ngrok 전용 잔여는 후속 대상에서 제외하고, 관리자 IP 정책은 로컬 검증 후 Railway 경로에서 유지한다. [사용자 결정 D35](../02_DECISIONS.md#d35-local-railway-20261112).

작성: 2026-11-10. 범위: 합성 로컬 판정 모듈과 공개 방식 조사. **인터넷 공개·접근 제한 활성화·설치·계정/자격정보 변경은 하지 않았다.**

## 사용자 입력과 현재 범위

- 관리자 허용 주소: `115.91.92.252` 하나, IPv4 `/32`와 같은 정확한 한 주소. 추후 주소 추가 예정이며 고정 IP 여부는 미확인이다.
- 테스트 도메인은 없다. 고객 질문지 링크와 시술자 로그인은 기기·장소 제한 없이 공개할 요구를 유지한다.
- `PRACTITIONER`/`ADMIN`, 현재 단일 organization, 관리자 전체 계정·상담 관리, 기존 원답/최종 확정 권한을 변경하지 않는다.
- 테스트는 합성 자료만이다. 실제 고객 정보·건강 자료·실제 AI 호출·시술자 비밀번호 재설정·운영 배포는 포함하지 않는다.

## 구현: 실행과 분리된 순수 주소 판정

`apps/api/src/admin-network.ts`와 대응 `admin-network.test.ts`만 새로 추가했다. 진입점·프록시·인증·환경변수·실행 중 서버에 import하거나 연결하지 않았다. **현재 관리자 접속을 실제 차단하는 기능은 아직 아니다.**

- 허용목록은 정확한 IP 문자열 배열이다. `/32`·`/128`을 포함해 CIDR 문법 자체는 받지 않는다. 더 넓은 범위가 조용히 허용되는 일을 막는다.
- Node IP 파서와 주소 정규화를 사용한다. 축약/대문자 IPv6와 OS의 IPv4-mapped IPv6는 같은 주소로 비교한다. IPv4-compatible·NAT64는 자동으로 IPv4와 같다고 보지 않는다.
- 비어 있거나 잘못된 목록, 정규화 뒤 중복, 공백·포트·zone ID·복수 헤더 값은 실패한다. 설정 오류에는 `DENIED`, 접속 주소를 판정할 수 없으면 `UNKNOWN`을 돌려준다. 후속 ADMIN 권한 검사는 둘 다 거부해야 한다.
- 허용목록은 생성 시 스냅샷으로 고정하며 변경 시 새 정책이 필요하다. 정렬·정규화한 주소 집합의 revision을 각 결과에 포함한다. 이 해시는 승인이나 주소 출처를 증명하지 않는다.
- 사용자 IP는 모듈 기본값이나 실행 설정에 내장하지 않았다. 승인 입력을 사용하는 테스트로만 확인했다.
- 원문 헤더나 Request를 받지 않으며, 문자열의 출처는 검증하지 않는다. 외부에서 허용 IP 문자열을 그대로 넘기면 매칭되는 것은 당연하므로 **이 모듈만으로 헤더 위조 방어를 주장하지 않는다.**

후속 통합은 [전체 접근 계획](2026-11-10-public-access-admin-ip-plan.md)의 신뢰 ingress, ADMIN 로그인 발급/기존 세션/일반 업무 API/파일 경계, 잠금 방지 순서를 따른다. `/admin` 경로만 막는 것으로 대체하지 않는다. IPv6 접속은 별도 정확한 IPv6 주소 승인 전 거부하며, 단일 IPv4 정책의 mapped 표현은 동일 주소로 취급한다.

## 검증

- deny-only 골격으로 실행한 첫 검사에서 허용/정규화/UNKNOWN 동작 27건이 실제 실패했다. 이후 구현으로 새 54건 통과.
- 최종 `npm test`: 전체 **2,780건 통과**, 실패 0. API/Worker 빌드와 기존 합성 loopback·파일 테스트를 포함한다.
- 전체 `npm run typecheck`, `npm run lint`: 통과. 초기 명시 반환 타입 누락은 보완한 뒤 재검사했다.
- 작업 전 811개 기존 파일의 SHA-256을 비교해 문서 갱신 전 변경 0을 확인했다. 이후 바꾸는 기존 파일은 이 작업 기록을 넣는 문서뿐이다.
- 실제 허용/불허 인터넷, 헤더 위조, Workers 경유, 관리자 로그인/세션, 원격 파일 업로드·다운로드 검증은 **미실행**이다.
- 독립 읽기 전용 코드 검토: 이 두 파일의 순수 판정 범위에서 P1/P2/P3 결함 없음으로 보고됐다. 별도 Node 합성 assertion 1,604개로 희소 배열·최대 길이 IPv6·압축/mapped 경계를 확인했다(전체 테스트 2,780건에 합산하지 않음). 실제 ingress/인증 연결 검증은 아니다. M07/Task23 전체 완료나 공개 안전성 승인이 아니다.

## 도메인 없는 HTTPS 선택

### 짧은 1회 합성 검수: Cloudflare Quick Tunnel

계정·도메인 없이 임시 HTTPS를 제공하지만 재생성 때 주소가 달라지고 종료하면 기존 주소는 작동하지 않는다. 가동률 보장 없음, 동시 처리 중 요청 200개, SSE 미지원이다. 고객/시술자에게 이메일 제한은 걸지 않는다. [공식 조건](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

새 주소가 정해질 때 웹/API canonical origin, 로그인·Secure 쿠키, 질문지 링크, 파일의 최종 서명 주소·CORS/CSP를 함께 맞춰야 한다. 이전 origin을 wildcard로 계속 허용하거나 서명 후 URL을 바꾸지 않는다. 기존 사진 저장소의 loopback 주소는 원격 기기에서 동작하지 않으므로 앱 화면만 공개했다고 테스트 준비 완료가 아니다.

Quick Tunnel에는 사용자 소유 zone처럼 WAF/Access 정책을 모두 설정할 수 있다고 가정하지 않는다. 원본은 격리된 connector만 접근할 수 있어야 하며 기존 호스트 사용자 권한 검수 프로세스를 그대로 공개하지 않는다. CF-Connecting-IP만 받았다는 이유로 신뢰하지 않는다. 공식 Worker·Pseudo IPv4 예외와 직접 접속/중복·위조 헤더를 실제 검증해야 한다. [Cloudflare 헤더 계약](https://developers.cloudflare.com/fundamentals/reference/http-headers/)

### 반복적인 로컬 테스트: ngrok 제공 고정 dev domain

무료 계정에 배정되는 도메인 1개는 재시작 후 유지되고 HTTPS가 포함된다. 무료 한도는 월 송신 1GB·HTTP 2만 건이며 일반 브라우저 첫 방문에는 경고 화면이 있다. 통과 후 7일간 같은 도메인 경고를 숨긴다. `/q#token` 유지와 스마트폰 브라우저 흐름은 실검증해야 한다. 무료 일회 $5 크레딧 소진·정책 사용량 제한도 확인해야 하므로 모든 보호 기능이 무제한 무료인 대안은 아니다. [무료 제한](https://ngrok.com/docs/pricing-limits/free-plan-limits), [요금](https://ngrok.com/pricing)

ngrok의 원본 IP 계약은 Cloudflare와 다르다. X-Forwarded-For를 append하므로 지정된 신뢰 경계에서 마지막 provider 값을 읽는 규칙을 확인해야 한다. edge restrict-ips는 연결 source IP를 검사하지만, 공유 로그인·일반 업무 API의 ADMIN 역할 검사를 대신하지 않는다. 본문/헤더 Full Capture는 켜지 않는다. [헤더](https://ngrok.com/docs/gateway/endpoints/http), [IP 정책](https://ngrok.com/docs/gateway/traffic-policy/actions/restrict-ips), [수집 항목](https://ngrok.com/docs/obs/traffic-inspection/http-requests)

### 운영 유사성 우선: 별도 Railway 스테이징

Railway 제공 `*.up.railway.app` 주소와 HTTPS를 사용하면 도메인 구매 없이 고정 주소를 만들 수 있다. 하지만 Mac 공개가 아니라 코드·실행환경·DB·저장소를 클라우드에 배포하는 별도 작업이다. 기존 로컬 요청에서 자동 전환하지 않는다. Hobby는 월 최소 US$5이며 사용량에 따라 초과 청구된다. 전체 월 한도와 별도 테스트 자격증명, 신규 DB·저장소/리전·백업 범위를 승인해야 한다. [도메인](https://docs.railway.com/networking/domains/working-with-domains), [요금](https://docs.railway.com/pricing/plans)

도메인을 구매/제공한다면 관리형 Cloudflare Tunnel의 고정 호스트도 가능하다. Cloudflare 계정과 그 계정에 등록한 도메인/DNS 권한이 필요하며 등록업체·이름·갱신료가 정해지기 전 비용을 확정하지 않는다. [관리형 Tunnel 요건](https://developers.cloudflare.com/tunnel/get-started/)

## 공개 전 구체적으로 확인할 사항

1. 짧은 임시 주소, ngrok 고정 dev domain, 별도 클라우드 스테이징 중 방식을 선택한다. 실제 운영 유사성이 중요하다면 변경 없는 주소와 상시 실행 여부가 핵심이다. 로컬 터널은 Mac·인터넷·잠자기 상태에 의존한다.
2. 허용 IPv4가 관리자 접속 위치의 실제 공인 IP인지, 고정인지 확인한다. 바뀌면 관리자만 차단하고 자동 허용 추가나 전체 허용 복구는 하지 않는다. 비공개 복구 경로와 원복을 먼저 준비한다.
3. 공식 tunnel 프로그램 설치/실행, 지정된 격리 앱과 파일 다운로드 경로만의 공개, 정확한 origin·관리자 IP 정책·프록시/TLS/CORS/CSP 변경, 외부 사업자의 합성 요청/접속 메타데이터 처리를 묶어 구체적 승인을 받는다. DB·저장소 관리 포트는 공개하지 않는다.
4. 공개 기간/종료 시각·합성 입력 범위·보존/정리 방법을 정한다. 민감 자료를 입력하지 말라는 안내만으로 실제 자료 수집을 방지했다고 보지 않는다. 익명 남용·업로드 누적량·속도 제한을 검증한다.
5. ngrok은 계정과 전용 authtoken의 승인된 로컬 저장이 추가로 필요하다. 토큰을 채팅으로 받거나 출력하지 않는다. Cloudflare 고정 Tunnel도 전용 token/DNS 권한 범위를 확인한다. 비용·구독은 별도 최종 조건 승인 전 결제하지 않는다.
6. 실제 허용망/불허망·휴대폰/PC에서 관리자 로그인과 세션 이동, 고객 질문지·시술자 흐름, 파일 권한을 모두 검증한 후 URL을 배포한다. 이미 발급한 60초 signed URL의 잔여 사용과 다운로드된 사본의 회수 불가능성을 별도로 설명한다.

현재 승인된 것은 IP 값 제공과 테스트 준비이며, 이 조사나 순수 모듈 완성이 설치/보안 설정 변경/공개 실행을 대신하지 않는다.
