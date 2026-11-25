# Runtime private M1 implementation

2026-11-10. Scope: the pure input/policy portion of the reviewed [design](2026-11-09-runtime-private-design.md#8-독립-설계-리뷰-반영--2026-11-09). No entrypoint, file writer, environment variable mode, DB connector, credentials, handshake, deployment, commit or push.

## Fixed local contract

- New server-only modules under packages/server-adapters/src/runtime-private, deliberately not exported by the package barrel or imported by production entrypoints.
- Raw bundle and independently supplied target manifest are Uint8Array UTF-8 JSON. Limit each input to 262,144 bytes, each future config-file section to 65,536 encoded bytes, container depth to 32. Reject duplicate decoded keys at every level, invalid UTF-8/JSON, BOM, dangerous prototype keys, unpaired surrogates and non-finite numbers. All errors have fixed messages and no raw cause.
- Bundle envelope: version 1, service api or worker, environment staging, deploymentId and database. API additionally requires auth, storage and phoneKeys. Worker rejects those fields. No inline/file-source mixing or inferred settings.
- Independent manifest: same envelope identity, source {id, revision}, database target/CA/complete expected migrations (no password), role fixed by service. API additionally pins HTTPS origin and the storage endpoint/publicEndpoint, region, configurationId, buckets and path-style choice. Separate argument and strict schema prevent an embedded manifest being used as a default. The caller must establish actual provenance/approval; the parser cannot prove it.
- New-mode DNS accepts lower-case ASCII multi-label hostnames, each label 1–63 characters, total <=253, with a final label beginning with a letter. IP literals, alternate numeric/hex IP forms, single labels, trailing dot, uppercase and normalization are rejected. Host equals the manifest exactly. Existing local file parser behavior is untouched.
- CA is optional, but if present must be a bounded PEM certificate string and match the manifest byte-for-byte. This is configuration validation, not CA/SAN/handshake verification.
- Pure start policy accepts a service/ingress combination and current-generation synthetic dependency observations. API requires database/auth/storage/phoneKeys/services, worker database. Unknown/missing/false/timeout/throw/target mismatch/pending observations block both direct and fixed-https. Stopping blocks. Result is POLICY_SATISFIED or BLOCKED, never READY/approval. No actual probe or listener/polling occurs.
- M1 success does not enable private mode or repair the old direct composition path. M2 filesystem and M3 real composition/TLS are later work.

## Sequence and evidence

1. Raw JSON tests RED, implementation GREEN.
2. Bundle/manifest/DNS tests RED, implementation GREEN. Reuse existing configuration contracts as compatibility oracles in tests, without instantiating their drivers in production.
3. Pure dependency policy tests RED, implementation GREEN.
4. Focused tests, whole suite, typecheck/lint and API/Worker builds; record all outcomes. Full npm test regenerates ignored API dist. No running app is restarted.
5. Author review, preserved-change hashes, parent-coordinated independent review.

Rulings: continue the explicitly requested existing main checkout with its 49 pending files; no new worktree/commit. Keep the implementation pure by using strict schemas and compatibility tests rather than importing effect-capable DB/Storage factories. No new packages. Provenance remains the caller's trust boundary; synthetic data never creates authorization. Phone key verification is pure and does not save a key.

## 구현 결과 · 2026-11-10

- 구현: json.ts(유한 raw JSON), input.ts(API/Worker·target schema), policy.ts(순수 시작 조건). 모두 packages/server-adapters/src/runtime-private 아래에 두었다. package barrel/entrypoint에는 추가하지 않았다.
- 테스트: json.test.ts 34건, input.test.ts 56건, policy.test.ts 87건, boundaries.test.ts 3건, 합계180건. fixture는 fixtures.test.data.ts로 기존 Docker의 *.test.* 제외 규칙에 들어간다.
- RED 증거: parser stub에서34건 실패, input stub에서56건 실패, permissive policy stub에서85건 실패/2건 통과. 구현 후177건 통과. 추가 범위 검사 중 test URL의 parent 경로 계산 오류1건을 수정한 뒤180건 통과했다. 이 경로 오류는 제품 결함으로 기록하지 않는다.
- 최종 전체2,653건: API170 + web1398 + Worker5 + core393 + contracts147 + questionnaire34 + adapters212 + Auth 실험5 + storage3 + scripts156 + PG tools49 + container15 + UI tools66. 전부 통과했다.
- 최종 typecheck/lint, API/Worker build, web build와 web:build-node 및 두 웹 번들 비밀 검사 통과. 두 웹 빌드의500kB chunk 경고는 남았으며 이번 순수 서버 설정 범위에서 UI 분할을 바꾸지 않았다.
- 전체 npm test는 Git 제외 API dist를 재생성하고 기존 합성 loopback/TLS 단위 시험을 포함한다. 이번 새 M1의 실제 DB adapter TLS handshake 또는 원격 인증 검증을 했다는 뜻은 아니다. 실행 중 앱/DB/Docker는 재시작하지 않았다.
- 순수 정책의 PASSED 관찰값은 외부에서 전달된 데이터일 뿐 실제 probe 증명이 아니다. POLICY_SATISFIED를 실제 READY/사용자 승인으로 사용하지 않는다. generation/target/provenance 바인딩, 유효 role/ACL·PUBLIC/default privileges 조사, M2 FD/anchor/FIFO 및 M3 startup/TLS 연결이 남았다.
- 스키마는 기존 parser 계약보다 새 private 모드에 한해 엄격하다. 현행 API/Worker/Auth/Storage parser와 합성 양성 호환 시험을 했고 기존 local file 동작은 수정하지 않았다. 실제 인증서 PEM의 유효성은 검사하지 않으며 CA 문자열과 신뢰 manifest 일치만 검사한다.
- 설치·새 dependency·환경 변수·보안 권한·실제 credential·파일 writer·원격 연결·배포·커밋·푸시 없음. 테스트의 정적 가짜 값은 실제 계정이나 키로 등록하지 않았다.

## 독립 검토 범위

이번 새 runtime-private 폴더8파일과 이 명세에 한정해 raw JSON 중복/byte/UTF-8, strict schema와 caller provenance 경계, DNS/대상/CA·migration 비교, 필수 dependency failure의 ingress 독립성, 고정 오류/비밀 비노출을 확인한다. 기존 entrypoint·adapter source는 해시 동일하다. author review와 자동검사는 완료했으며 독립 검토의 최종 판정은 별도다. M2/M3를 이 검토의 구현 범위에 포함하거나 실제 보안 경계 완료로 해석하지 않는다.

최종 보존: HEAD20467a7, 미커밋58파일(전체 untracked 개별 파일 기준). 기존49파일 중 진행 문서5개만 갱신했고 나머지44파일은 시작 해시와 동일하다. 새 파일은 코드/테스트/fixture8개와 본 계획1개다. 임시 caffeinate PID5394는09:43:05 KST에 시작했고09:55:48 KST에는 이미 없음을 확인했다. 실행 세션 연결이 종료되어 정확한 종료 시각·중간 지속 여부는 확인하지 못했으며 추가 신호는 보내지 않았다.

## 독립 검토와 M2 후속

M1 한정 독립 정적 검토에서 P1/P2/P3 없음으로 전달됐다. manifest provenance는 호출자 책임, POLICY_SATISFIED는 실제 READY/승인이 아님, DNS 제한은 새 경로만 적용, 후속 writer 출력 byte 상한과의 일치는 유지 조건이다. 이 결과를 기록하고 [M2 읽기 전용 파일 경계](2026-11-10-runtime-private-m2.md)를 구현했다. M1 제품/테스트8파일은 해시 동일하게 보존했다.
