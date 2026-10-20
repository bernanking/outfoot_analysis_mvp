# M03D 합성 과거 인증 감사와 이전 경계

2026-10-17. 상태 **M03D DONE**, **M03 DONE — 로컬 인증 전환 범위**(D34). 실제 Supabase 자료·계정·해시·세션·과거 감사를 읽거나 이전하지 않았다. 원격 자료 존재와 export 권한은 미확인이다. [계획](plans/2026-10-17-m03d.md), [기존 Node 계정관리](29_NODE_ACCOUNTS_LOCAL.md), [전환 전체](24_RAILWAY_TRANSITION.md)를 함께 읽는다.

## 보존 모델과 의미

| 원천/필드 | 확인된 기존 구현 | M03D 최소 모델 |
|---|---|---|
| Supabase 성공 | `auth.audit_log_entries`의 login·created_at·actor_id. 기존 조회의 현재 app_users 조인은 당시 기관의 증거가 아님 | SUPABASE/AUTH_LOG, LOGIN_SUCCEEDED/SUCCESS_ONLY. 별도 당시 귀속 근거가 없으면 UNKNOWN/null로 보존·기관 조회 제외 |
| D31 제한 실패 | `auth_password_failures`의 사건 UUID·occurred_at·수집 당시 target/org | SUPABASE/PASSWORD_HOOK, PASSWORD_MISMATCH/CONFIRMED_PASSWORD_MISMATCH. 시도 행위자는 항상 null/UNVERIFIED |
| Node 현재 사건 | `staff_auth_audit.events`, 성공 원자 저장·불일치 독립 저장 | 그대로 NODE_BETTER_AUTH. archive를 이 테이블에 재발생 사건처럼 넣지 않음 |
| 원본 식별 | 공급자 UUID가 서로 다른 환경·스트림에서 같을 수 있음 | `(sourceSystem,sourceInstance,stream,eventId)` 유일. sourceInstance는 승인 inventory가 식별할 환경/인스턴스의 불변 UUID, URL·계정명 아님 |
| 내부 식별·시각 | 원본 사건 ID와 저장소 ID, 발생·전달 시각 혼동 금지 | 별도 내부 UUID, occurredAt와 importedAt. 원본 수집시각은 이번 최소 모델에서 제외하며 수입시각으로 대신 채우지 않음 |
| 행위자/대상/귀속 | 대상 확인은 실제 시도 행위자 확인이 아님 | actorUserId/targetAuthId/targetUserId/organizationId·AT_EVENT 또는 UNKNOWN. 현재 매핑으로 보충하지 않음 |
| 알 수 없는 종류 | 원문을 노출하지 않음 | UNKNOWN/UNKNOWN, actor null. 원시 종류 문자열도 저장하지 않음 |
| 검증 출처 | 실제 과거 운영 기록 아님 | dataOrigin=SYNTHETIC, 변환 synthetic-v1. 저장·DTO·화면에서 유지 |

`authArchive.ts`의 strict Zod 계약은 UUID·ISO 날짜·허용 조합·중복 사건·1~100건 배치와 매핑을 검증한다. SQL은 승인된 정확한 JSONB 내용 해시와 타입/제약을 다시 확인한다. 최대 입력131072byte. 사건/출처/원래 귀속/시각과 완료 원장은 UPDATE/DELETE 불변이며 올바른 정정 절차 없이 재수입으로 고치지 않는다. 정정·보존기한·파기 기능은 미구현이다.

**의도적으로 제외:** 원시 Auth payload/전체 로그, 비밀번호/해시/토큰/토큰 해시, 내부 이메일·입력 로그인 아이디, IP/UA, 제공자 오류문, 현재 표시 이름, 당시 확인할 수 없었던 행위자/귀속/결과. 최소 정규화 기록이며 전체 원본 로그의 완전한 사본이 아니다. SHA-256은 내용 일치 검사이고 원본 제공자의 진위를 증명하지 않는다.

## 수입·원장·권한

업무 migration **0008_auth_archive.sql**, role **0004_archive_importer.sql**만 추가했다. 적용된0001~0007/role0001~0003·Supabase 원본 이력/체크섬은 수정하지 않았다. 새 패키지·영구 LOGIN·새 비밀 설정은 없다.

- `archive_approvals`: 소유 확인된 합성 도구가 생성한 배치/fixture/hash 승인. importer/API/Auth는 등록하거나 읽지 못한다.
- `archive_events`: native와 분리한 최소 사건. 현재 app_users에 귀속 FK/조인을 걸어 과거 의미를 바꾸지 않는다.
- `archive_batches`: 배치/fixture/hash/schemaVersion/transformVersion/출처/수입시각·COMPLETED·검사/신규/중복 건수. 본문·자격증명을 복제하지 않는다.
- 세 표 RLS 활성·직접 권한 없음. 제한 함수는 outfoot_owner 소유 SECURITY DEFINER·search_path=pg_catalog·PUBLIC EXECUTE 회수. NOLOGIN `outfoot_archive_importer`만 import/status 실행. API는 기존 현재 관리자 검사 함수로 제한 조회만 한다. Auth/collector는 archive를 쓰거나 수입하지 못한다.

`archive-fixture.ts`는 기존 대상 확인(소유 표식·컨테이너/볼륨/클러스터·실제 포트)을 재사용한다. 도구 내부에서 만든 객체와 생성 당시 내용을 WeakMap으로 대조한 뒤만 승인한다. 파일명·synthetic 자기 선언으로 승인하지 않는다. 임의 파일 입력, 공개 HTTP 수입, 관리자 업로드, 실제 자료를 켜는 환경 옵션은 없다. 임시 연결 역할은 랜덤 이름/비밀번호로 만들고 importer만 SET ROLE 할 수 있게 하며 끝나면 제거한다. 비밀값은 출력·웹 번들·Git에 넣지 않는다.

1. `approve`는 합성 fixture의 별도 준비다. 이를 실자료 수입 승인으로 해석하지 않는다.
2. `execute(batch,false)` dry-run: 승인/내용/충돌 검사만 하고 사건/원장에 쓰지 않는다.
3. `execute(batch,true)` 명시 적용: 전용 advisory transaction lock(17003,44) 아래 사건과 완료 원장을 한 transaction으로 저장한다. 부분 완료는 없다. 외부 요청/업무 잠금을 유지하지 않는다.
4. 같은 원본 식별·같은 내용은 중복, 다른 내용은 PT409 ARCHIVE_CONFLICT. 같은 배치의 변경 내용은 승인 해시에서 거부한다. 같은 계정의 별도 사건·다른 인스턴스/스트림의 같은 UUID는 별도다.
5. 중단/COMMIT 결과 불명: 일단 `archive_status(batchId)`로 기본 DB의 COMPLETED/ABSENT를 확인한다. ABSENT를 네트워크 장애만으로 추정하지 않는다. 정확히 같은 승인 배치만 명시 재시도한다. 완료 재전송은 원장 결과를 반환하고 새 사건/수입시각을 만들지 않는다. 자동 쓰기 재실행은 없다.
6. 검증 정리는 이번 fixture UUID에 한정해 bootstrap transaction에서 불변 trigger를 잠시 해제하고 제거·복원한다. 지연 FK를 immediate로 전환해 pending trigger 때문에 정리가 실패하지 않게 했다. 이는 합성 검사 전용이며 업무 삭제 API가 아니다.

승인 없는 실제 자료 수입기는 존재하지 않는다. 검증 도구가 비정상 종료되어 부모 메모리의 fixture 문맥을 잃으면 임의 파일을 받아 재구성하지 말고, 남은 승인/원장과 자체 생성 증거를 확인한 전용 복구/정리를 해야 한다. 이번에는 DB backend 중단 후 재개와 별도 importer 프로세스의 완료 배치 재전송을 구분해 검사했다.

## 관리자 조회·최근 로그인

기존 `/api/v1/admin/records/audit/search`에 `source=AUTH_ARCHIVE`와 명시적 `archive` DTO를 추가했다. 별도 HTTP 수입 경로는 없다. DTO는 원본 시스템/인스턴스/스트림/사건 ID·수입시각·당시 수집 범위·SYNTHETIC/AT_EVENT만 포함한다. 원시 metadata와 private targetAuthId는 반환하지 않는다. 과거 표시 이름을 현재 이름으로 만들어 채우지 않는다.

현재 활성 직원/기관 ADMIN 검사와 기관별 당시 귀속 필터를 그대로 재사용한다. UNKNOWN 귀속은 기관 관리자에게 보이지 않는다. 현재 계정이 다른 기관으로 이동해도 원래 귀속은 바뀌지 않는다. 과거 사건은 상담 재개·관리자 권한 확대·계정 연결 근거가 아니다.

정렬과 cursor는 `(occurredAt,internalId,source)`이고 화면 key도 source+internalId다. 원본 UUID와 내부 UUID는 다르다. native/archive 내부 UUID·시각까지 같게 만든 합성 주입으로 source tie-break를 검사한다. 알 수 없는 사건은 UNKNOWN/빈 summary로 표시한다.

화면은 과거 합성/원본 출처와 발생·수입시각을 나눠 표시한다. 기존 필터/페이지·오류·세션 세대 보호를 유지했다. 최근 로그인은 **NODE_LOGIN_AUDIT의 native 성공 발생시각만** 사용한다. archive의 과거 성공/수입시각은 합치지 않는다. `authenticationCoverage=PASSWORD_FAILURES`는 현재 D31 제한 범위, archive.coverage는 해당 과거 기록의 범위이며 전체 실패 수집을 뜻하지 않는다.

## 계정 이전 매핑 계약

manifest v1은 sourceInstance/targetInstance/manifestId/SYNTHETIC와 `(userId,organizationId,oldAuthId,newAuthId,evidenceId)`를 가진다. 업무 UUID·기관·역할·담당 원장은 유지하고 auth_user_id의 동일 ID 유지 또는 명시 ID 변경을 표현한다. 별도 새 사용자 체계나 실제 계정 생성/해시 수입기를 만들지 않았다.

합성 source/target inventory에 대해 누락·중복·다대일·다른 기관·아이디 불일치·기존 다른 대상 충돌을 거부한다. 아이디가 같다는 이유만으로 채택하지 않고 모든 명시 ID/기관이 일치해야 한다. 로그인 아이디는 비교용 메모리 inventory에만 있으며 manifest/감사/원장에 저장하지 않는다. evidenceId는 승인된 inventory 검증 자료를 가리킬 자리이며 UUID 자체가 증거 진위 확인을 뜻하지 않는다. 실제 inventory 증거 형식/검토자는 M07/M08에서 결정한다.

manifest 내용 식별은 `migrationManifestSchema.parse()`로 필드 순서를 정한 JSON의 SHA-256(배열 순서 포함)이다. schemaVersion·전체 매핑·증거 참조·원천/대상 식별이 바뀌면 hash가 달라진다. 이것은 합성 도구에서만 계산·대조했다. 실제 매핑 값/선택을 저장하지 않았고 archive의 당시 귀속을 현재 mapping으로 갱신하지 않는다.

| 선택 | 필요한 실제 증거 | 결정 시점/영향 |
|---|---|---|
| A: 호환 ID/hash 보존 후 재로그인 | 승인 inventory/export 권한·알고리즘/파라미터·정확한 라이브러리 검증/재해싱·ID 충돌·복원 결과 | M07/M08 이전 전 별도 승인. M03A 합성 호환 실험은 실제 Supabase 이전 성공 아님 |
| B: 업무 UUID 보존·명시 Auth ID mapping·재설정 | 대상 매핑·본인 전달/초기 비밀번호·강제 변경 정책(O13)·복구 방법 | 같은 시점 별도 승인. 사용자 비밀번호 전달/운영 정책을 임의 확정하지 않음 |

기존 세션은 그대로 이동한다고 가정하지 않는다. 원격 실제 자료·hash·export 가능성은 미확인이다.

## 실제 전환·복귀 계획과 승인 게이트

| 단계 | 선행 증거·행동 | 완료/차단·복구 책임 |
|---|---|---|
| M06/M07 배포 전 | 운영 세션/갱신·분산 요청 제한·HTTPS/신뢰 proxy/쿠키·보안 공지·전체 업무/backup restore 검사 | 명시 정책/검증 없으면 원격 운영 차단. M04 파일 착수의 역방향 선행조건은 아님 |
| M07/M08 inventory | 별도 권한/승인으로 원격 계정/감사/파일 존재·export 가능성, 당시 귀속 근거와 누락을 확인 | 미확인을 없음으로 바꾸지 않음. O15 A/B·mapping 검토, O13·O07 별도 결정 |
| 초기 복사 | 승인된 백업·복원 연습, 검토된 mapping/content hash·출처로 dry-run/검증 | 실제 importer는 그때 별도 구현/검토. 원본 보존·잘못된 귀속은 거부/격리, 임의 수정 금지 |
| 최종 동기화 | 승인된 시간 창에서 기존 계정 변경/로그인/수입의 쓰기 경계를 제어하고 마지막 사건·계정 차이를 검증 | 중단 시간·공지·동의는 사용자 결정. 동시 양방향 계정 쓰기/이중 수입 금지 |
| 전환 | 새 환경 확인 후 세션 폐기·재로그인, 도메인/쿠키 범위 전환, 단일 활성 Worker·쓰기 원장 확인 | 원격 배포/실자료 이전/운영 전환은 각각 별도 승인. 실패 시 신규 쓰기 개방 전 검증된 옛 환경 유지 |
| 새 쓰기 이후 | 신규 계정·비밀번호 초기화·역할/상태·새 native 감사/파일/업무 변경을 별도 추적 | 옛 주소로만 돌아가면 새 변경을 잃음. 승인된 역동기화와 호환 검증 또는 전진 복구 선택 |
| 복귀 불가/불명 | 옛 플랫폼이 새 hash/ID·변경을 표현 못함, 검증 안 된 차이, 감사/파일 불일치 | 자동 복귀 금지. 쓰기 중지·보존·사용자 확인 후 전진 복구/명시 재설정. 새 데이터 폐기·백업 삭제 자동 수행 금지 |

## 재현과 검증 기록

```sh
npm run pg:up
npm run pg:prepare-auth
npm run api:build
npm run web:build-node
npm run auth:check-archive-node
npm run auth:check-archive-browser
# DB 검사끼리는 fixture 정리 확인 후 순차 실행
npm run auth:check-accounts-node
npm run auth:check-node
npm run pg:test
npm run pg:test-api
npm run pg:stop
```

새 importer 도구는 실행 중 자체 fixture 준비→승인→dry-run→명시 적용→상태/재시도→정리 전체를 검사한다. 기존 Supabase용 db:test/db:check-access/seed는 실행하지 않는다.

아래는 이번 실행 결과다. 과거 M03A1160/35, M03B1172/26, M03C1180/29/Chrome11은 당시 근거로 보존하고 합산하지 않는다.

## 이번 실행 증거와 종료

| 구분 | 이번 결과 | 정확한 범위 |
|---|---|---|
| 전체 테스트 | 1,188 통과 | Node43, 웹499, core329, contracts110, 질문지34, adapters8, PoC5, scripts152, PG tools8. 개별/반복 실행과 중복 합산하지 않음 |
| 실제 새 PG/Auth/Node HTTP | M03D32 통과 | 정상 수입/조회·현재 관리자·타기관·UNKNOWN, dry-run/중복/충돌/동시, 역할/원본 불변, 실제 backend 중단·재개, 별도 importer 프로세스 재전송, 매핑/hash, 최근 로그인/세션/authVersion 불변 |
| 기존 실제 Auth/계정관리 | M03C29·M03B26 통과 | 기존 관리 API·PENDING/세션·D31 회귀. 정상 흐름은 기존 도구의 업무 API, 서버 fixture는 초기 합성 계정만 |
| PG/production 회귀 | PG45, DB·production25 + 기본3 통과 | 원본 mapping·권한/불변 SQL, 실제 pool/상태·정적 웹·장애·종료. 기존 Supabase pgTAP/Data API 건수 아님 |
| 실제 Chrome | Chrome155.0.8059.82: 신규 archive7 + 기존 인증7, production 시작/종료3 통과 | 별도 headless 프로필. 최근 로그인 불변·출처/상세·filter/page·응답 실패·강등·늦은 응답/로그아웃, 실제 production Vue/JS. 상세 screenshot도 직접 렌더링 확인 |
| 정적/호환 | 전체 typecheck·lint·기존/Node 웹 build·Node API build·웹 번들 비밀값·import/코어 경계·postgres 패치·Deno·diff 검사 통과 | 새 패키지/lockfile 변경 없음. 큰 웹 chunk 경고 유지 |
| 보안 공지 | npm audit 5건(high4/moderate1) 유지 | miniflare/sharp/source-map-js/undici/wrangler. 자동 upgrade 없음, 배포 전 검토 게이트. 전체 보안 보장 아님 |

합성 실패 주입은 event/ledger CHECK 제약, DB backend 종료, 같은 native/archive 내부 UUID·시각 강제 충돌, 역할/상태 변경, Chrome 응답 폐기/지연으로 구분했다. 실제 기존 자료 수입·hash 호환 확인이나 실제 네트워크 COMMIT 응답 유실 실험은 아니다. 응답 유실은 완료 응답 폐기 후 조회/재전송과 별도 프로세스 재전송이다. DB backend 중단과 importer 프로세스 강제종료를 혼동하지 않는다.

초기 검증에서 도구의 JSON 이중 직렬화 때문에 승인 해시가 달랐고 명시 json parameter로 수정했다. 첫 정리에서 지연 FK pending trigger 오류가 발생해 자기 fixture만 소유/개수 확인 후 정리하고, immediate 제약으로 수정한 생성→검사→정리→자동 종료 전체를 다시 통과했다. 두 실패를 성공 건수에 더하지 않았다. 최종 대조에서 양쪽 inventory의 아이디 누락을 일치로 보지 않도록 strict inventory/P24 검증을 보완했고, 공용 스키마의 순환 초기화는 지연 스키마로 처리했다. 보완 후 전체 테스트·빌드·실제32/Chrome을 다시 확인했다.

미실행: 실제 Supabase Auth/DB 변경 검사·pgTAP/Data API·seed·실제 자료/export, M03A 후보35 재실험, 별도 계정관리 Chrome11 재실행(변경 화면은 감사 표시뿐, 실제 관리 API29·기존 인증 Chrome7은 재실행), 실제 importer 강제종료/실제 COMMIT 전송 단절, 원격/TLS/proxy·다중 브라우저·전체 파일/분석/최종확정 E2E·전체 백업복원·원격 cron·실제 공급자/유료 호출. 해당 기존 증거를 이번 통과로 옮기지 않는다. 상담 불변 이력의 업무 projection·링크는 그대로 유지했고 PG45와 core 회귀로 확인했으며 이번에 실제 이력 전체 브라우저 E2E를 했다고 주장하지 않는다.

종료 확인: 기준 PG17.11의 업무/Auth 사용자·세션·native 감사·관리 요청/소유·archive 사건/원장/승인·QUEUED/RUNNING 모두0, 비활성 trigger·m03d 실패 제약/함수·임시 역할·검증 연결·m03d 임시 private 파일0. 기준 컨테이너 `outfoot-m02a-ce08ca6e`는 중지, 스키마8개/role4개·볼륨·영구0600 재개 설정은 보존했다. 재개는 `npm run pg:up` 후 `npm run pg:prepare-auth`, 실제 포트는 다시 확인한다(이번 최종32786을 고정하지 않음). PoC DB/기존 Supabase/Vite/자료/설정은 변경하지 않았다. 기존 Supabase cron/작업 DB는 이번에 조회하지 않았고 새 PostgreSQL의 예약 실행은 M05 미연결이다.

## 완료 기준과 다음 작업

| 범위 | 구현/근거 | 후속 미완료 게이트 |
|---|---|---|
| M03A 후보/합성 이전 비교 | 이전 PoC35·격리 검증 완료, 이번에 이유 없이 반복하지 않음 | 실제 export/hash 증거·A/B 선택 별도 |
| M03B 로그인/세션/D31 | 기존 구현 재사용·이번 Auth26/Chrome 기존7 회귀 | 운영 수명/요청 제한·TLS/proxy·전체 업무 M06/M07 |
| M03C 계정관리·관리자 감사 | 기존 원자 관리·최근 로그인·이번 실제29 회귀 | 실제 계정/과거 사건 이전 아님 |
| M03D archive/매핑/계획 | 합성 archive·불변 수입/원장·현재 관리자 조회·매핑 계약·전환 계획 | 실제 계정/과거 감사 이전·운영은 별도 승인 |
| 실제 운영 전환 | 미실행, 원격 자료 미확인 | M08 최종 동기화/새 쓰기 복귀 계획·별도 승인·O13/O07 |

RM-03의 로컬 인증/귀속/수입 경계만 확인한다. AT-01 관리자 시술자 생성/비활성·23 기존 토큰 사용 중지·24 역할 변경·25 아이디 매핑/공개 가입 차단·26 직접 DB API 우회 관련 회귀를 연결하며 전체 AT·원격·실제 계정 이전 완료로 판정하지 않는다. 기존 상담 불변 이력 링크와 업무 projection은 그대로 유지하고 실제 상담/파일/분석 전체 E2E는 M04/M05 이후 M06이다.

**M04 인계:** 현재 DB 세션·직원/기관/담당 권한을 재사용하고 D30에 따라 같은 기관 활성 직원의 원본 조회, 관리자/현재 담당자의 변경, 삭제/종결·공개 링크 범위를 검사한다. 불변 파일 식별자·기존 분석 snapshot/hash를 보존하고 물리 위치 registry를 별도로 연결한다. 파일 보호/조건부 쓰기·실제 Buckets 호환성은 M04/M07 책임이다. 이번에는 착수하지 않았다.
