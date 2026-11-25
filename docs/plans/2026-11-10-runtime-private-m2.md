# Runtime private M2 file boundary

M1 independent static review reported no P1/P2/P3. Manifest provenance is caller-owned, POLICY_SATISFIED is not READY, DNS restrictions affect only the new path, and the later writer must use the same serialized byte limits. M1 existing files remain unchanged.

## Bounded scope

M2 implements a read-only helper for an already prepared synthetic private scope, and a pure cleanup-record matcher. No production loader/entrypoint, runtime writer, credential, deletion executor, DB/TLS connection or deployment is added.

- Caller supplies a canonical absolute trusted parent (no dot components or symlinks), and independently established expected generation/service/deployment/DB target identity. Anchor name equals the generation. Parent and anchor must be owner-only0700; every ancestor must be a directory owned by root or the process UID and not group/other writable.
- Open/pin parent and anchor directory FDs, check lstat/fstat identity and recheck the ancestor chain before/after file reads. Node has no openat API here: this is not a hostile same-UID/root or fully race-proof filesystem sandbox. Extended ACL, provider filesystem and mount guarantees require separate evidence before activation.
- scope.json is a fixed small generation/target marker. Pin its inode/metadata and compare its exact strict decoded identity before and after every data read. It is not itself proof of operator approval.
- Fixed file names only. bundle.json/manifest.json use262144 bytes; database.json/auth.json/storage.json/phone-keys.json use65536 bytes. Worker cannot request API-only sections. No user filename, root fallback, chmod/chown or symlink traversal.
- File open uses O_NOFOLLOW and O_NONBLOCK, then checks actual FD regular type, current UID,0400/0600 mode and nlink1. Reads use an explicit byte cap plus one sentinel byte, not readFile. Require pre/post FD+path identity, size, mtime/ctime agreement and exact byte length.
- Close owned FDs on every error and idempotent scope.close; fixed errors with no paths, raw causes, values or secret hashes.
- Read receipts contain metadata and generation/target identity, not bytes/hashes, and do not claim creation. Pure cleanup matching additionally requires a caller-owned exclusive-creation record in UNPUBLISHED state, unchanged anchor, exact generation/target/name/dev/ino/UID/mode/nlink/size/times. It only reports MATCHED_UNPUBLISHED_RECORD or PRESERVE; it cannot authorize or perform deletion. Future writer must establish that record from its own exclusive FD, not input JSON.
- Test fixtures are short-lived, clearly synthetic directories under the user's canonical home. Only those test-created fixtures are removed by the harness. No actual private configuration files are opened.

## Execution

RED filesystem/cleanup tests, implement, GREEN; adversarial link/FIFO/metadata/growth/truncation/generation tests; full suite/type/lint/builds; final preservation checks and independent review.

## 구현·검증 결과 · 2026-11-10

- 새 제품 모듈은 files.ts(read-only scope), file-contract.ts(고정 이름/상한/identity·metadata), cleanup.ts(순수 advisory 일치)다. 테스트는 files.test.ts37건 + cleanup.test.ts29건 = 새66건이며 M1 포함246건이다.
- 실제 OS 합성 검사:0700 parent/anchor와 소유/조상 권한, final/ancestor symlink, hardlink,0400/0600와 불허 mode, directory/FIFO, 정확한65,536/262,144 raw byte 경계, generation/marker/anchor 교체.
- syscall 지점에 통제된 동작을 넣어 읽는 중 성장/절단/동일 크기 변경/교체/hardlink·marker 변화를 검사했다. UID 대역과 FD close 실패는 실제 소유권 변경 없이 시험했다. FIFO는 별도 Node child의2.5초 제한 아래 hang 없이 거부됐다.
- 모든 descriptor가 read-only flags로 열리고, error/close 시 FD 정리를 시도하며 scope.close가 active read 종료를 기다리는지 확인했다. 마지막 marker FD close 중 shutdown이 도착하는 경합을 실패 재현했고 결과 반환 직전 closed 검사로 보완했다.
- cleanup은 실제 합성 파일 receipt를 비교해도 파일을 지우거나 바꾸지 않는다. 동일 UID/mode/nlink/dev/ino/size/mtime/ctime·generation/target과 exclusive UNPUBLISHED 생성 기록 조건을 검사한다. decimal metadata는32자리로 제한한다. 입력 기록의 진실성이나 exclusive 생성 사실을 자체 입증하는 기능은 아니다.
- RED/GREEN: 기본 파일22건 실패→통과, cleanup23건 실패/1건 통과→24건 통과, 과대 decimal4건 실패→29건 통과. 추가 adversarial·FD/종료 검사 후66건 통과. 초기 구현의 size bigint/string 비교와 Node normalize의 trailing slash 보존 차이를 진단·수정했다.
- 최종 전체2,719건(API170/web1398/Worker5/core393/contracts147/definitions34/adapters278/Auth실험5/storage3/scripts156/PGtools49/container15/UItools66) 통과. 전체 typecheck/lint·API/Worker·양쪽 web build/번들 비밀 검사 통과. 기존500kB web chunk 경고는 남았다.
- 전체 npm test는 Git 제외 API dist와 기존 합성 loopback/TLS 단위 검사를 포함한다. 새 M2가 실제 DB/TLS나 provider 조건을 검증했다는 뜻은 아니다. 테스트가 만든 임시 디렉터리만 정리했으며 전용 prefix 잔여0을 확인했다.
- 기존 실제 설정/credential/자료·DB/Docker를 읽거나 변경하지 않았다. 원격 연결·신규 계정/키·파일 writer·삭제 executor·환경 변수/권한·활성화·커밋·푸시 없음.

## 독립 검토와 남은 경계

이번5개 source/test 파일과 본 명세에 한정해 parent/anchor/FD 경로 고정, bounded read와 metadata 변경 탐지, FIFO/close 경합, cleanup이 권한이 아닌 기록 비교라는 점을 검토한다. readonly FD와 고정 file names는 실제 시험했지만 Node openat 부재를 해결한 완전한 path sandbox가 아니다. Extended ACL·동일 UID/root·provider mount/네트워크 FS는 승인된 실행환경에서 따로 입증해야 한다.

M2는 scope identity의 일치를 검사하며 DNS/실제 승인·설정 내용의 유효성을 대신 검사하지 않는다. M3는 독립 manifest와 M1 검사, 실제 probe·generation 바인딩, writer exclusive 생성/최종 출력 byte 상한, trusted filesystem 및 실제 TLS 시험을 함께 연결해야 한다. cleanup matcher 결과만으로 삭제하면 안 된다. 현재 entrypoint/barrel과 기존 loader는 그대로다.

최종 보존: HEAD20467a7, 기존58파일 중 문서6개만 갱신하고 나머지52파일은 해시 동일하다. 새 파일6개(제품3·테스트2·본 계획1)로 총64파일 미커밋이다. 임시 caffeinate PID8772는10:02:27 KST에 시작했고10:16:25 KST에 해당 프로세스만 종료하여 PID 부재와 실행 세션 종료143을 확인했다.

## 독립 검토 후 보강 · 2026-11-10

독립 정적 검토는 **명시된 신뢰 전제에서 결함 없음**으로 전달됐다. 한계는 그대로 유지한다: openat/확장 ACL·동일 UID/root·mount 교체 미보장, close는 OS I/O 취소나 시간 제한 아님, receipt/marker는 provenance 아님, 다중 파일 전체 snapshot은 제공하지 않음.

검토 후보 7건을 files.test.ts에 추가했다. 상위 조상의 inode 교체·권한 변경 각1, 반복 짧은 read1/7/4096bytes 각1, 부분 읽기 후 EIO1, 동시 다중 read와 close1이다. 기존37+새7 = 파일 테스트44건이며 M2 전체73건, M1 포함253건이다. **새 결함이나 제품 수정은 없었다.**

동시 읽기 테스트의 첫 작성에서 promise 호출 순서와 실제 FD 도달 순서가 같다고 가정해 timeout이 났다. 결과 완료 순서에 의존하지 않도록 테스트만 수정했고44건이 통과했다. 이 실패 테스트가 남긴 자체 합성 fixture1개는 내용·소유·고정 파일 목록을 확인한 뒤 정리했으며 최종 잔여0이다.

첫 전체 검증 호출은 실행 연결이 끊겨 결과가 불확실했다. 재연결 후 해당 로그가 없고 npm/vitest 프로세스도 없음을 확인한 뒤 한 번 실행했다. 최종 전체 **2,726건**(adapters285, 다른 묶음은 직전과 동일)과 typecheck/lint가 종료0이다. 전체 npm test는 Git 제외 API dist와 기존 합성 loopback/TLS 테스트를 재생성·실행한다. 실제 DB/원격 TLS 입증이 아니다. 제품 코드가 동일하여 별도 API/Worker/양쪽 웹 빌드는 이번 회차에 추가 재실행하지 않았고 직전 회차 결과와 구분한다.

다음 범위는 [M3 최소 연결 설계](2026-11-10-runtime-private-m3-design.md)다. 단일 bundle 읽기와 별도 manifest 검증만 연결하는 M3A를 권고하며 아직 구현하지 않았다. writer·삭제·서버/probe·credential·원격 활성화는 실행하지 않는다.
