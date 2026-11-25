# Runtime private M3 최소 연결 설계 · 2026-11-10

## 현재 상태와 범위

M1 순수 입력·정책 검사와 M2 읽기 전용 파일 경계는 구현됐다. M2 독립 정적 검토는 명시된 신뢰 전제에서 결함 없음으로 전달됐다. 이 문서는 다음 구현 범위를 나누는 설계이며 M3 제품 코드는 아직 추가하지 않았다.

이번 후속 검증은 M2 회귀 7건을 더한 파일 테스트 44건이다. 제품 코드 변경 없이 상위 조상 교체/권한 변화, 반복 짧은 읽기, 부분 읽기 오류, 동시 다중 읽기와 close를 확인했다. 전체 검증 수치는 M2 기록에 남긴다.

## 보존하는 신뢰 모델

- M2는 trusted ancestor와 비적대적 동일 UID/root가 전제다. openat 기반 경로 sandbox, 확장 ACL, mount 교체, provider filesystem은 입증하지 않는다.
- marker와 receipt는 일치·metadata 증거다. 파일 생성 주체, 승인 또는 manifest 출처를 증명하지 않는다. cleanup 결과는 삭제 권한이 아니다.
- 여러 파일을 하나씩 읽어도 전체 원자적 snapshot이 되지 않는다. 같은 marker 아래 다른 시점의 파일 조합을 허용하는 설계로 연결하지 않는다.
- close는 진행 중인 읽기를 기다리고 FD 정리를 시도한다. OS I/O 취소나 시간 제한이 아니며, Promise.race만으로 취소·정리 완료를 주장하지 않는다.
- M1의 POLICY_SATISFIED는 순수 정책 결과다. 실제 probe·TLS·DB 권한·서버 READY 또는 사용자 승인이 아니다.
- DNS-only는 새 경로에만 적용한다. 실제 adapter SAN/CA 양·음성 handshake 검증은 여전히 필요하다.

## 연결 방법 비교와 권고

1. 기존 파일 loader를 그대로 재사용하는 writer 연결: 기존 조립 변경은 작지만 파일 중복과 다중 파일 일관성·부분 쓰기·게시·복구 문제가 즉시 생긴다. 현재 승인/검증 범위를 넘으므로 먼저 하지 않는다.
2. 단일 bundle을 읽고 검증된 메모리 설정을 전달: M1/M2를 좁게 결합하고 다중 파일 재읽기를 피한다. 실제 API/Worker 조립이 구조화된 설정을 받도록 하는 후속 변경이 필요하다.
3. 다중 파일을 완성한 뒤 세대 전체를 게시: writer와 불변 게시 프로토콜·실패 보존·실제 파일시스템 보장이 필요하다. 지금 최소 구현에 비해 복잡하며 same-UID/root 문제 자체를 해결하지 않는다.

**권고는 2번의 준비 단계만 M3A로 먼저 구현하는 것이다.** 이는 구현 담당자의 제안이며, 실제 writer 또는 배포 방식이 확정됐다는 뜻이 아니다. M3A는 읽기·M1 검증·메모리 snapshot 반환에서 끝낸다. 실제 환경은 연결하지 않는다.

## M3A: 가장 작은 다음 구현

제안 파일은 packages/server-adapters/src/runtime-private/snapshot.ts와 snapshot.test.ts다. 기존 package barrel, EnvReader, process.env, API/Worker entrypoint는 변경하지 않는다.

제안 인터페이스:
- loadPrivateSnapshot({parent, identity, manifestBytes})는 검증된 API 또는 Worker bundle의 깊은 읽기 전용 값을 반환한다.
- identity는 M2의 실행 generation/service/deployment/target 계약이다. manifestBytes는 호출자가 별도 신뢰 경로에서 확보한 manifest의 raw bytes다. 두 입력의 출처/승인을 helper 자체가 만들거나 인증하지 않는다.
- 반환값에는 READY, 승인 token, start 함수, 삭제 함수가 없다. 이 helper의 성공만으로 listener 또는 Worker polling을 시작하면 안 된다.

처리 순서:
1. unknown/잘못된 옵션을 거부하고 identity/manifest 입력을 호출 시점에 복사한다. manifest raw byte 상한을 먼저 확인한다. 동시 변경 가능한 SharedArrayBuffer 입력을 받지 않는 방향을 시험으로 고정한다.
2. M2 openPrivateReadScope로 이미 준비된 scope를 연다. 고정 이름 bundle.json 하나만 읽는다. database/auth/storage/phone-keys 개별 파일을 다시 읽지 않는다.
3. M1 validatePrivateBundle로 raw bundle와 별도 manifest를 대조한다. service, deployment와 DB target은 호출자의 expected identity 및 read receipt와도 정확히 대조한다.
4. 모든 검증과 reader.close 성공 후에만 메모리 snapshot을 반환한다. 실패·close 실패는 고정 PRIVATE_SNAPSHOT_INVALID이며 경로·cause·credential·비밀 hash는 출력하지 않는다.
5. 반환값은 깊게 동결하고 입력 객체/배열/byte buffer와 alias를 공유하지 않는다. 재시도·자동 재생성·기존 파일 쓰기·삭제는 없다. 메모리의 완전한 비밀 삭제는 보장하지 않는다.

단일 bundle 방식도 M2의 파일 읽기 신뢰 전제를 강화하지 않는다. bundle와 독립 manifest의 대조는 내용 일관성이지 동시 두 파일의 원자적 snapshot이나 manifest provenance 증명이 아니다. helper는 manifest를 bundle로부터 만들어서는 안 된다.

### M3A 테스트 우선 순서

- [ ] 합성 API/Worker bundle을 실제 test-owned0700 scope에 넣고, M2 reader와 M1 validator를 통과한 값만 반환하는 양성 테스트부터 작성한다. 실제 자격정보는 읽지 않는다.
- [ ] 다른 generation/service/deployment/host/port/database/identityToken/systemId, invalid DNS/CA/migration/origin/phone key를 거부한다. manifest 누락·조작·duplicate key/UTF-8/byte 초과도 검사한다.
- [ ] 개별 설정 파일이 없거나 상충해도 읽지 않음을 확인한다. 필수 API 항목 누락/Worker API 항목 혼합은 M1 규칙대로 거부한다.
- [ ] 지연된 read 동안 호출자 options/manifest buffer 변경이 결과를 바꾸지 않게 한다. 반환 snapshot의 중첩 변경도 거부하고 원본 입력에 영향이 없어야 한다.
- [ ] open/read/validation/close 실패마다 고정 오류와 FD 정리를 검사한다. I/O가 영원히 완료되지 않는 경우 helper의 close가 시간 제한을 제공한다고 주장하지 않는다.
- [ ] AST/import 경계와 실제 합성 호출에서 writer·network·credential 생성·process.env 쓰기·entrypoint 자동 활성화가 없음을 확인한다. 새 테스트→실패 확인→최소 구현→통과 순서로 진행한다.
- [ ] 관련 전체 테스트·타입·린트·빌드와 비밀 번들 검사를 수행하고, 원래 코드/설정 보존을 확인한다. 실제 TLS/DB/provider 검증과 합산하지 않는다.

## M3B 이후: 준비와 시작의 분리

현행 apps/worker/src/composition.ts는 DB probe 후 compose 안에서 startPolling을 호출한다. 새 private 경로는 준비된 DB/store와 명시적 start를 분리해야 하며, M3A 반환을 직접 composeWorker에 넘겨 즉시 polling시키지 않는다. 기존 기본 파일 모드의 동작을 조용히 바꾸지 않는다.

현행 API direct 조립은 DB 불가 시 진단 handler를 반환할 수 있다. 새 private 모드는 direct/fixed-https 모두 DB/Auth/Storage/phone/service 준비 완료를 확인한 뒤에만 listener를 연다. API-only와 web wrapper를 모두 시험한다. 현재 index의 signal handler는 compose 이후에 설치되므로 새 경로는 준비 단계 취소도 다뤄야 한다.

M3B의 후속 필수 조건:
- 실행기가 소유한 같은 generation과 target으로 얻은 실제 probe만 사용한다. 외부 JSON의 PASSED 값 또는 M1 정책 통과를 실제 probe 대신 쓰지 않는다.
- false/throw/timeout/missing/target mismatch와 시작 중 SIGINT/SIGTERM은 listener/poll0이다. 종료 뒤 늦게 성공한 promise는 시작하지 못하며 나중에 생긴 owned 자원도 닫는다.
- timeout은 실행 허가를 취소하는 것과 실제 I/O/자원을 닫는 것을 구분한다. adapter의 cancellation·connection/statement timeout과 최종 process 종료 정책을 시험하기 전 보장을 넓히지 않는다.
- 실제 adapter TLS는 expected DNS 전달 및 SAN 일치/다른 DNS/IP-only/잘못된 CA/만료의 양·음성 handshake를 로컬 합성 인증서로 시험하는 별도 범위다. Mac Node와 배포 Node 차이를 기록한다.
- 자원 정리 실패에도 다른 owned 자원 정리를 시도한다. 원인 원문을 공개 로그에 넣거나 실패를 성공으로 바꾸지 않는다.
- 기존 ingress/AI/mock/환경 모드는 자동 변경하지 않는다. actual private activation은 배포 환경·manifest provenance·권한·TLS 입증과 별도 승인 전 차단한다.

## writer와 DB 준비는 별도 검토

실제 writer의 출력 위치·exclusive 생성/게시·다중 파일 불변성·최종 직렬화 byte 상한·build/cache/log canary·generation 기반 cleanup은 M3A에 넣지 않는다. 실제 파일 생성/삭제와 credential 처리 전 안전 모델과 승인 범위를 확정한다. 같은 경로 chmod/chown, tmp fallback, stale lock 삭제, 자동 재생성은 허용하지 않는다.

DB 계획기의 순수 snapshot 비교는 독립 후속으로 가능하지만 실제 DB inventory/DDL/apply와 연결하지 않는다. role 상속/admin/inherit/set, ACL/PUBLIC/default privilege, ledger·TLS·대상 검증은 별도 구현·증거가 필요하다.

## 이번 종료 기준

M2 검토 결과와 추가 회귀를 기록하고 M3A 범위·실패 시험표를 마련하는 데까지다. M3A 구현, runtime writer, 실제 서버 연결/삭제, 자격증명 생성, 원격 생성·활성화·배포·커밋·푸시는 수행하지 않는다. M07/Task23 전체와 기존 UI 미검증 항목은 완료로 바꾸지 않는다.
