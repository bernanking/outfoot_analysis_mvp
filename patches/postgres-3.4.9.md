# Postgres.js 3.4.9 Node 연결 단절 보완 (M02B 구현 선택)

실제 PG17.11 / Node24.15.0에서 진행 중 `sql.begin` backend를 종료하자 `Immediate.nextWrite`가 null socket으로 쓰며 프로세스가 종료됐다. catch 가능한 query 오류만으로 처리되지 않았다. 2026-10-16 npm 최신도3.4.9다.

- 원본: [Postgres.js](https://github.com/porsager/postgres),3.4.9,Unlicense(public domain),Node>=12,런타임 전이 의존 없음.
- 근거: [issue1208](https://github.com/porsager/postgres/issues/1208), [PR1209](https://github.com/porsager/postgres/pull/1209), [PR1215](https://github.com/porsager/postgres/pull/1215). 아직 정식 릴리스 수정으로 취급하지 않는다.
- 범위: Node ESM/CJS `connection.js`의 닫힌 소켓 write 거부·전송 버퍼/결과 초기화, `index.js`의 닫힌 transaction queue 거부. API/SQL·prepare·재시도 정책은 바꾸지 않는다. upstream 두 수정안의 동작을 작은 명시 변환으로 적용한다.
- `postgres-3.4.9.json`은 원본/적용 후 SHA256. 모든 파일 검증 후 적용하고 이미 적용된 파일은 그대로 둔다. 다른 버전/내용이면 중단한다. `npm ci`의 root postinstall 또는 `node scripts/patch-postgres.mjs`. install scripts를 끈 경우 명시 적용이 필요하다.
- 앱 prebuild/prestart는 검사만 수행한다. production build는 수정된 ESM driver를 Node artifact에 포함한다. 실행 중 파일 변경·네트워크 다운로드·uncaughtException 무시를 하지 않는다.
- 기존 Supabase 소스/마이그레이션/실행 중 프로세스에는 변경 없음. npm 의존을 공유하는 로컬 Node 검사 도구도 이 패치를 사용하므로 M02A SQL 검사와 전체 회귀를 다시 실행한다. 기존 Deno runtime의 연결 장애 보완 완료를 주장하지 않는다.
- 회귀: 격리DB `pg:test-api`의 진행 쿼리 강제 종료, 이전 transaction의 늦은 query/commit 거부, 재연결/역할 복원/pool 종료. 패치 전 프로세스 종료를 관찰했고 패치 후 결과는 실행 문서에 기록한다.
- 제거: 공식 수정 릴리스가 제공되면 같은 DB 단절 회귀를 먼저 확인한 뒤 버전·lockfile·패치/스크립트·빌드 의존을 함께 정리한다. 이 보완이 드라이버의 모든 결함을 해결한다는 의미는 아니다. M06/M07에서 장시간·TLS·재시작/COMMIT 응답 유실 검증을 추가한다.
