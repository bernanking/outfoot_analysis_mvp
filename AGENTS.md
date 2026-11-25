# OUTFOOT 개발 에이전트 지침

현재 M06A/B/C와 부모 M06은 **DONE — 로컬 통합·Docker·독립 복원 검증 범위**입니다. [M06C 복원·증거·제한·안전한 재개](docs/36_RESTORE_LOCAL.md), [M06B 증거](docs/35_CONTAINER_E2E_LOCAL.md), [M06A 실행](docs/34_DOCKER_LOCAL.md)을 따릅니다. 복원 대상은 정리 후 실행 차단 상태이며 원본/복원 자료·볼륨/private 설정을 보존합니다. M07/M08 원격·운영 설정·실자료 이전은 별도 승인 전 시작하지 않습니다. 기존 업무/실행 경계와 미정 정책은 유지합니다.

이 저장소의 공통 지침입니다. Codex와 Claude Code 모두 같은 문서 기준으로 작업합니다.

## 우선순위

플랫폼의 상위 지침과 접근 통제를 준수합니다. 프로젝트 업무 기준은 최신 사용자의 명시적 결정 → `docs/02_DECISIONS.md`의 확정 사항 → 해당 기능 문서 → 참고자료 순서로 적용합니다. 제안과 미정 사항을 고객 확정으로 바꾸지 않습니다.

## 시작과 종료

1. `README.md`, `docs/02_DECISIONS.md`, `docs/15_TASKS.md`와 해당 작업 문서를 읽습니다.
2. 현재 변경사항과 실행환경을 확인합니다. 타인의 파일을 덮어쓰거나 작업 트리를 초기화하지 않습니다.
3. 한 번에 작업 ID 한 개 또는 직접 연관된 작은 묶음을 구현합니다.
4. 의미 있는 검증을 수행하고 결과를 기록합니다. 실행하지 않은 테스트를 통과로 보고하지 않습니다.
5. 기능·계약이 바뀌면 관련 문서와 작업 상태를 같은 변경에서 갱신합니다.
6. 결과 보고는 변경 이유, 파일, 검증, 남은 제한, 다음 작업을 한국어로 간단히 정리합니다.

## 구현 원칙

- 사용자 지정 언어는 TypeScript입니다. 웹과 서버 계약을 같은 타입 기준으로 관리합니다.
- 단일 저장소·TypeScript·Vue 3·Vite·루트 npm lockfile을 유지합니다. **기존 구현**은 Cloudflare 정적 웹 + Supabase PostgreSQL/Auth/Storage/Edge Functions이고, 새 Node/PostgreSQL 인증·파일·별도 Worker는 M05까지 로컬 연결했습니다. Railway 배포·운영 전환은 완료하지 않았습니다. **전환 목표**는 Railway + PostgreSQL이며 Supabase의 인증·파일·함수 의존도 대체합니다(2026-10-16 D32, D25·D29의 플랫폼 부분 대체). 웹 정적 파일+Node API 같은 출처·별도 Worker·비공개 S3 호환 Buckets는 검증할 기본안이고 인증은 D33의 Better Auth 1.7.10+PostgreSQL 세션을 채택했습니다. 전환 중 기존 환경을 보존하며 [구조](docs/08_ARCHITECTURE.md)·[전환 기준](docs/24_RAILWAY_TRANSITION.md)·[단계 계획](docs/plans/2026-10-16-railway-migration.md)의 승인된 작업 범위만 구현합니다.
- 업무 규칙은 런타임 중립 `packages/api-core`에 둡니다. 플랫폼 SDK·Deno·Node 전용 API는 현재 `supabase/functions/*`·`apps/api`·`apps/worker`·`packages/server-adapters`(SQL/Auth/Storage/Worker 어댑터)과 웹 `services/`의 각 책임 범위에만 둡니다. 서버 비밀값을 쓰는 어댑터는 웹으로 import하지 않습니다. Railway 운영 후 AWS 여부·시점은 미정이며 표준 Node/Docker·DB/스토리지 경계·백업 복원만 준비합니다. AWS 인프라·이중 배포·과도한 추상화는 추가하지 않습니다. D29의 mock 중간 검수 우선·실제 분석 보류 원칙은 유지합니다.
- DB 구조·RLS·GRANT는 버전된 마이그레이션으로만 관리합니다. 기존 `supabase/migrations` 이력은 보존하고 M02A의 `db/postgres/migrations`·원본 매핑·전용 도구는 독립 로컬 DB에만 사용합니다([절차](docs/25_POSTGRES_LOCAL.md)). M02B의 API 연결 역할은 별도 `db/postgres/role-migrations`와 원장으로 관리합니다([절차](docs/26_NODE_POSTGRES_LOCAL.md)). 새 인증은 M03에서 로컬 연결했으며 전체 백업·복원/원격 검증은 후속입니다. 기존 DB에 새 경로를 적용하지 않습니다. 서버 비밀값(secret·service_role 키, DB 접속, AI 키, 환자 전화번호 보호 키)은 웹 번들·Git·로그에 넣지 않습니다.
- 역할은 `PRACTITIONER`, `ADMIN`이며 환자는 상담 한 건의 질문지 링크로 접근합니다. AI 계정을 만들지 않습니다.
- 기관 경계·직원 사용 상태·작업별 권한을 API와 파일 다운로드 모두에서 검사합니다. 파일 원본 조회는 같은 기관의 사용 중 직원에게 허용하고, 변경은 관리자·현재 담당자로 제한합니다(2026-10-13 D30). 공개 질문지 링크는 해당 링크의 허용 파일 범위만 접근합니다.
- 환자 원답, 방문 확인값, 분석 원본, 시술자 최종본을 덮어쓰지 않습니다.
- 두 상담 유형의 복합 선택을 지원합니다. 발·발가락은 `L1`, `R1`처럼 명확히 매핑합니다.
- 발도장 기술 선택과 수치 산출은 보류입니다. `NOT_CONFIGURED`, `NOT_MEASURABLE`, `NOT_PROVIDED`와 성공을 구분합니다.
- 부족한 이미지에서 길이·압력·아치 지표·점수·정상 판정을 만들어내지 않습니다.
- AI 출력은 비신뢰 입력으로 취급하고 구조, 근거 참조, 허용값을 검증합니다.
- 오래된 입력으로 생성한 분석은 최신 결과로 확정할 수 없습니다.
- 예제·목업은 합성 데이터로 표시하고 실제 API 성공으로 기록하지 않습니다.
- 불명확한 임상 기준·동의문구를 만들어 운영 승인된 것처럼 사용하지 않습니다.
- 일반 상담 준비·화면 개발은 보류 사항과 분리해 진행합니다. 필요한 세부 구현 선택은 제안 기본값으로 기록하고 진행합니다.

## 화면 디자인

- 신규·수정 화면은 [디자인 시스템](docs/07_DESIGN_SYSTEM.md#방향)의 Adobe Spectrum 2 기준과 OUTFOOT 하늘색 팔레트를 적용합니다. 색상·모서리의 공통값은 `apps/web/src/styles/spectrum.css`, 부품 스타일은 `apps/web/src/styles/global.css`, PrimeVue 매핑은 `apps/web/src/app/primevue.ts`에서 관리합니다.
- 버튼·입력·알림·상태 배지·검색·목록은 기존 공통 부품과 토큰을 사용합니다. 화면에서 필요한 새 색상 역할은 공통 팔레트에 정의합니다. 화면을 검증할 때 데스크톱·태블릿·모바일 배치, 키보드 포커스 및 상태 문구를 확인합니다.
- 단일 선택 드롭다운은 공통 `UiSelect`를 사용합니다. 필드의 접근 가능한 이름과 오류 안내를 연결하고 선택값의 자료형과 비활성화 조건을 유지합니다.

## 범위와 실행 경계

- `docs/01_PRD.md`의 제외 기능을 임의 추가하지 않습니다.
- 패키지 도입 시 현재 공식 문서와 라이선스·호환성을 확인하고 lockfile을 남깁니다.
- 루트 npm lockfile 하나를 사용합니다. 비밀값과 환자 파일은 Git에 넣지 않습니다.
- 실제 Railway·Cloudflare·Supabase·AWS 원격 자원 변경, 유료 호출, 운영 데이터 변경은 현재 사용자 요청의 허용 범위를 확인합니다. 이미 승인된 범위는 반복해서 묻지 않습니다.
- 접근 통제·자동 승인 거절을 우회하지 않습니다. 자격증명 원문을 출력하지 않습니다.
- Codex와 Claude가 같은 파일을 동시에 수정하지 않도록 순차 작업합니다.
- 사용자 또는 적용되는 별도 지침의 요청 없이 하위 에이전트를 만들지 않습니다.

## 주요 문서

- [업무·권한](docs/03_FLOWS_PERMISSIONS.md)
- [데이터](docs/09_DATA_MODEL.md) / [API](docs/10_API_CONTRACT.md)
- [분석 보류 정책](docs/11_FOOTPRINT_ANALYSIS.md) / [AI](docs/12_AI_ANALYSIS.md)
- [보안·운영](docs/13_SECURITY_OPERATIONS.md) / [검수](docs/14_ACCEPTANCE_TESTS.md)
- [작업 기록](docs/15_TASKS.md) / [협업](docs/17_AGENT_WORKFLOW.md)
- [구조](docs/08_ARCHITECTURE.md) / [플랫폼 이전 경계](docs/19_PLATFORM_MIGRATION.md)
