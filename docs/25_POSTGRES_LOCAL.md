# M02A 표준 PostgreSQL 로컬 적용·검증

2026-10-16. **M02A 종료 당시 DONE(독립 DB 적용 기반), M02 IN_PROGRESS/M02B 대기 기록. 현재 M02B까지 완료해 M02 DONE이며 [후속 실행/검증](26_NODE_POSTGRES_LOCAL.md)을 따릅니다.** 기존 Supabase/Cloudflare/Node 업무 경로와 자료를 보존했습니다. 검사는 합성 SQL 자료만 사용하며 인증·업무 API·Storage·Worker·Railway 배포 완료가 아닙니다.

## 실행과 대상 확인

```sh
docker pull postgres:17.11-bookworm
npm run pg:up
npm run pg:map
npm run pg:migrate
npm run pg:test
npm run pg:status
npm run pg:stop
```

전용 컨테이너/명명 볼륨과 OS가 선택한 `127.0.0.1` 포트를 사용합니다. 기존 Supabase 안에 DB만 추가하지 않습니다. 이번 대상은 `outfoot-m02a-ce08ca6e`, 최초 포트32776, DB명 `outfoot_m02a`입니다. 재개 때 포트가 바뀌면 pg:up 출력의 포트를 따릅니다. 연결 문자열·비밀번호는 출력하지 않습니다.

`.local/postgres-m02a`는 Git 제외·디렉터리0700, state/secret/bootstrap 파일0600입니다. 기존 .env·Supabase 키는 읽지 않습니다. bootstrap SQL에도 새 자격증명이 있으므로 출력/공유하지 않습니다. 재개용 설정으로 보존하며 일시적인 fixture 계정과 구분합니다.

도구는 임의 URL/호스트 옵션 없이 고정 상태 파일만 사용합니다. Docker 전체 컨테이너 ID·image ID·M02A/무작위 소유 표식·볼륨 표식/마운트·loopback 포트를 대조합니다. 이어 컨테이너 소켓에서 읽은 클러스터 system identifier와 TCP의 bootstrap nonce/DB명/PG17을 비교한 뒤 DDL을 허용합니다. localhost/이름 접두사만으로 허용하지 않으며 미확인/불일치는 중단합니다. Docker·자격증명·DB 원장을 모두 변조할 수 있는 관리자를 방어하는 장치는 아닙니다.

pg:test는 자체 advisory lock으로 검사 중복을 막고, 기존 업무 행이 하나라도 있으면 **TARGET_NOT_EMPTY**로 중단합니다. 선점 함수가 전체 큐를 읽으므로 미래 업무 자료가 있는 DB에 검사를 강행하지 않습니다. 강제 종료 뒤 남은 fixture도 자동 삭제하지 않습니다.

## 마이그레이션과 복구

[객체/원본별 매핑](../db/postgres/legacy-map.md), [442문장 원장](../db/postgres/legacy-map.json), [새 SQL](../db/postgres/migrations)을 함께 검토합니다. 기존26개 파일의 이름·순서·checksum과 문장별 이유/담당/대상까지 비교합니다. 새 baseline은 파생본이며 원본26개 파일을 재실행하지 않습니다.

`outfoot_migrations.applied`는 새 파일명·SHA-256·시각을 영구 기록합니다. 적용 파일의 삭제/변경, 적용된 순서 앞쪽 삽입은 거부합니다. 전용 연결의 session advisory lock(17002,1)이 검사부터 마지막 적용까지 유지되며 경쟁 실행은 MIGRATION_BUSY로 종료합니다. 파일별 DDL과 원장 행을 한 트랜잭션으로 저장하고 실패하면 함께 롤백합니다. 앞서 커밋된 파일은 유지합니다.

프로세스 중단은 미커밋 DDL/원장 행을 롤백하고 연결 종료 후 lock을 해제합니다. 실제 SIGKILL 검사는 전용 자식의 statement timeout1.5초로 서버 종료까지 확인합니다. 일반 도구는 statement15초/lock5초 제한입니다. 실패한 미적용 파일은 수정 후 재실행하고 이미 적용한 파일은 후속 migration으로 고칩니다. 비트랜잭션 작업은 현재 없으며 명시적 BEGIN/COMMIT/ROLE 전환·CREATE DATABASE/VACUUM을 파일에서 거부합니다. 앱 시작 자동 migration은 없습니다.

준비 중 CREATING/불완전 상태가 남으면 자동 초기화·볼륨 삭제하지 않습니다. 도구가 만든 ID·표식·파일을 확인하고 원인을 해결합니다. 자격증명/상태를 잃은 볼륨을 이름만으로 채택하지 않습니다. 데이터와 설정을 보존한 수동 복구가 필요합니다.

## 권한과 미연결 기능

| 주체 | 현재 경계 |
| --- | --- |
| outfoot_bootstrap | 새 로컬 클러스터 초기화·대상 확인·합성 fixture 준비/정리 전용 superuser. 앱 연결 금지 |
| outfoot_migrator | 전용 LOGIN/NOINHERIT, owner로 명시 SET ROLE 가능. 적용 도구 전용 |
| outfoot_owner | NOLOGIN 업무 객체·SECURITY DEFINER·원장 소유. superuser/BYPASSRLS/CREATEROLE/CREATEDB 없음 |
| outfoot_api | NOLOGIN, 기존 최소 열/RLS·제한 helper 실행. 소유자/Worker 전환·DDL·원시 감사/AI 응답·임대 토큰 접근 불가 |
| outfoot_worker | NOLOGIN, 선점/전송/완료/전송 전 재시도 함수8개만. 직접 테이블·nonce/HTTP 권한 없음. 실제 Worker 미구현 |
| outfoot_auth | NOLOGIN, 업무/실행 권한 없음. 인증 선택 전에 schema·collector·계정 정책을 만들지 않음 |

PUBLIC의 schema/table/sequence/함수와 앞으로 생성할 객체의 default privileges를 회수합니다. 빈 search_path·전용 함수 owner를 유지하고 runtime을 owner의 구성원으로 만들지 않습니다. 검사 중만 무작위 자격증명의 별도 LOGIN으로 해당 runtime 역할에 접속하고 끝에 삭제합니다. 소유자 fixture 작성과 제한 역할 검사를 구분합니다.

RLS의 서버 행 접근 정책만으로 기관 격리를 주장하지 않습니다. 현재 기관/직원/담당 판단은 api-core와 SQL 양쪽의 기존 책임을 유지합니다. admin_records의 SQL은 전달된 직원 ID의 현재 권한을 검사하지만 그 ID가 요청자라는 인증은 M03입니다. 원답·방문·파일·작업·최종본 guard를 그대로 재현했습니다. 직원(ID순)→기관/환자(해당 경로)→상담→작업, 선점의 상담 SKIP LOCKED→작업 순서를 유지합니다. 기존 기관 잠금이 없는 경로의 한계까지 해결했다고 주장하지 않습니다.

회차 비재사용은 삭제를 포함한 max(sequence)+1과 환자 잠금이라는 기존 서버 SQL 규칙입니다. active-only 유일 인덱스를 임의로 전체 행 제약으로 바꾸지 않았습니다. M02A 당시 M02B로 이관한 원래 할당 SQL은 이후 [M02B](26_NODE_POSTGRES_LOCAL.md)에서 연결·검증했습니다. 전체 입력 해시/CURRENT 재계산도 api-core+어댑터 책임이며 SQL만으로 STALE 확정 차단 전체를 검증한 것이 아닙니다.

Auth 감사 함수/훅/collector는 미생성, admin_records의 audit/logins는 `0A000 AUTH_NOT_CONNECTED`로 거부합니다. 부분 이력을 전체 수집/실패0건으로 반환하지 않습니다. auth_password_failures의 불변 저장 구조만 보존하고 실제 사건 이전·수집·최근 로그인은 M03입니다. 원본에도 auth.users FK는 없었습니다.

파일 참조·좌우·품질/슬롯·작업 스냅샷/해시/출처를 유지했습니다. Storage 바이트·서명·READY 외부 검증·이전 resolver는 M04입니다. pg_cron/net/Vault·내부 nonce/dispatch는 M05로 이관했습니다. 작업 SQL 보존은 외부 공급자 호출·중복 과금 차단·예약 실행의 완료가 아닙니다.

## 이번 검증

| 구분 | 결과 |
| --- | --- |
| 실제 독립 PG17.11 | **45시나리오 통과**. 최초2개 적용·재실행0개, drift/누락 거부, 동시 migration 거부·자식 SIGKILL 복구, 중간 실패/원장 롤백 |
| 객체/권한 | 원본26/문장442, 실제 테이블·인덱스·정책·트리거·명시 제약·최종 함수 본문, owner/RLS/search_path/PUBLIC/default 권한, 실제 제한 LOGIN의 권한 상승·DDL·원본/감사 변경·비허용 함수 차단 |
| 합성 SQL 업무 | 원답/방문·동시 append·version·기관 FK·전화번호 형식, 파일 READY/좌우/품질/슬롯, 삭제 중복키/감사 실패 롤백/강등/회차, 최종 원본·새 초안·삭제 후 과거 내용, 양쪽 작업 동시 선점·상담 잠금·회수/상한/UNKNOWN/늦은 결과·원본 불변 |
| 전체 회귀 | **1,134건** = Node31 + 웹490 + core325 + 계약98 + 질문지34 + 기존 스크립트148 + 새 도구 단위8. DB45와 합산하지 않음 |
| 빌드/정적 | 전체 타입(도구 포함)·린트·웹 빌드/번들 비밀값3파일·별도 Node 빌드·Deno2.1.4·git diff --check |
| 문서 정합성 | 관련15문서의 로컬 링크235개 대상 존재 확인, M02A DONE/M02 IN_PROGRESS/M02B 대기와 원본 매핑 재대조 |
| 미실행 | 기존 Supabase db:test/db:check-access·seed·업무 통합·cron·실제 Auth/Storage/Worker·브라우저·원격/Railway/실제 자료 이전·복원 전체 흐름·Node22/26. 기존 경로를 변경하지 않았고 범위 밖 |

Node31에는 실제 HTTP19·설정7·production5가 포함됩니다. 이전 M01/T16 수치를 이번 통과로 재사용하지 않았습니다. pgTAP 대신 기존 postgres3.4.9와 Node assert로 실제 SQL/SQLSTATE/권한/경합을 검사했습니다. 새 패키지나 이번 lockfile 변경은 없고 M01 변경은 보존했습니다. SQL45는 이름 붙인 시나리오 수이며 내부 assert 수가 아닙니다. fixture의 SQL용 JSON과 합성 암호문은 실제 Zod/API/암호화 성공 증거가 아닙니다.

마지막 오류 출력 경계 보완 뒤 PG45·도구 단위8·도구 타입/린트를 다시 확인했습니다(위 수치와 중복 합산하지 않음). 중지→재개 후 같은 클러스터 확인과 재적용0개를 검증했고 포트는32777로 바뀌었습니다. 최종 중지 뒤 pg:test는 쓰기 전에 TARGET_MISMATCH/exit1로 거부했습니다. 이는 의도한 음성 검사이며 SQL45 실행 성공과 구분합니다. 새 DB 로그에서 두 전용 자격증명의 원문이 없고, 로컬 설정은 디렉터리0700/파일0600 및 Git 제외임을 확인했습니다. 모든 로그 보안을 일반적으로 보장하는 검사는 아닙니다.

초기 실패를 최종 결과와 구분합니다. sandbox Docker/listen 제한은 권한 재실행했습니다. 도구 tsconfig 경로, JSON의 드라이버 이중 직렬화, 숫자 포함 제약명 검사기를 수정했습니다. backend 강제 종료 시 기존 postgres.js의 소켓 오류가 발생해 실제 자식 SIGKILL+서버 종료 확인으로 중단 검사를 바꿨습니다. 기존 웹500kB 초과 청크 경고는 유지합니다.

## 정리와 M02B 연결

검사 실행별 무작위 기관 ID·합성 표식의 행만 역참조 순서로 정리합니다. runtime 삭제 권한이나 불변 트리거를 해제하지 않습니다. 임시 LOGIN·연결·자식·주입 제약·probe도 정리합니다. 중단 잔여가 있으면 다음 검사는 중단하고 자동 전체 삭제하지 않습니다.

종료 확인은 새 DB 업무 행0, QUEUED/RUNNING0, 임시 LOGIN·실패 주입 제약·probe0, 적용 원장2개입니다. 새 기준 컨테이너는 **중지 상태**이며 볼륨과0600 재개 설정은 후속 작업용으로 보존합니다. 재개는 pg:up, 재확인은 pg:status이며 볼륨 삭제 기능은 없습니다. 기존 Supabase·Vite 프로세스는 유지했고 기존 DB의 읽기 전용 확인에서도 활성 cron0·AI/발도장 QUEUED/RUNNING 각각0입니다. 기존 DB·계정·파일·설정에 쓰기/이전/초기화를 하지 않았고 원격 자료는 미확인입니다. 이번 검증 임시 로그는 정리했으며 정리 실패는 없습니다.

M02B는 SQL 어댑터·트랜잭션/제한 연결 계정·pool 종료, 설정/DB 연결/Auth/업무 readiness 분리, 같은 출처 Vue 정적 제공·API 오류/SPA fallback 분리를 담당합니다. DB 적용 성공으로 Node health를 업무 준비 완료로 바꾸지 않습니다. 인증/담당 HTTP 경계 M03/M06, Storage M04, 실제 Worker M05, Docker/전체 복원 M06, Railway M07은 남습니다. 이 문단은 M02A 당시 인계이며 이후 M02B 구현·검증은 [별도 기록](26_NODE_POSTGRES_LOCAL.md)에 보존합니다.

## 공식 자료

- [공식 Postgres 이미지](https://hub.docker.com/_/postgres?tab=description)17.11-bookworm, 이번 digest `sha256:3645570cccdfa447589da9f57dd740faa29b30938e861289a5574b6ca6b03826`. PASSWORD_FILE·PG17 데이터 디렉터리를 사용합니다. DB 전용 컨테이너 준비는 M06 앱 Docker 완료가 아닙니다.
- 본체 [PostgreSQL License](https://www.postgresql.org/about/licence/), Docker 빌드 스크립트 [MIT](https://github.com/docker-library/postgres/blob/master/LICENSE). Debian 등 이미지의 전체 구성요소가 MIT라는 뜻은 아닙니다.
- [PG17 역할](https://www.postgresql.org/docs/17/sql-createrole.html)·[기본 권한](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html)·[advisory lock](https://www.postgresql.org/docs/17/functions-admin.html)·[내장 SHA](https://www.postgresql.org/docs/17/functions-binarystring.html)를 대조했습니다. 추가 업무 확장 없이 실제 적용했고 plpgsql만 설치돼 있습니다.
- 기존 [Postgres.js](https://github.com/porsager/postgres)3.4.9/Unlicense를 재사용했습니다. Node24.15.0 TypeScript 실행+tsc 검사이며 새 앱 런타임 의존을 추가하지 않았습니다.
