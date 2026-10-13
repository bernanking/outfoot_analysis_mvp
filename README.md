# OUTFOOT 족부 상담 분석 MVP 개발 문서

문서 버전: 1.2 · 작성일: 2026-09-22 · 갱신: 2026-10-13 · 상태: T01·T01A·T04·T04A 완료·T02 로컬 구현·검증 완료·T03 로컬 구현 범위 완료(2026-10-05, 원격 검증·운영 승인 아님, 남은 검수는 후속 작업으로 이관)·T05 환자 관리 로컬 구현 범위 완료(2026-10-05, 원격 검증·운영 승인 아님, 남은 항목은 후속 작업으로 이관)·T04B 통합 테스트 단계로 연기(D27)·실제 발도장·AI 분석 후순위(D28)·원격 중간 검수 우선, AWS 이전 계획 없음(D29)·T06 상담 접수·질문지 링크 로컬 구현 범위 완료(2026-10-07, 원격 검증·운영 승인 아님, 남은 항목은 T07·T08·T16·T17·T18A·T18B로 이관)·T07 공개 질문지 로컬 구현 범위 완료(2026-10-08, 원격 검증·AT 전체 통과·운영 승인 아님)·T08 방문상담 로컬 구현 범위 완료(2026-10-13)·T09 비공개 파일 IN_PROGRESS(검토 보완 완료·재검토 추가 결함 없음, AT-27 결정 대기·종료 아님)

이 저장소는 지금까지의 대화와 클라이언트 질문지 원문을 정리한 개발 문서와 TypeScript·Vue 3 웹, Supabase Edge Function 골격을 포함합니다. 실제 Cloudflare·Supabase 원격 자원과 승인된 임상 분석 기준은 포함하지 않습니다. Codex와 Claude Code가 같은 요구사항을 읽고 단계별로 개발하도록 작성했습니다.

## 먼저 알아둘 결정

- 핵심 흐름: 상담 접수 → 환자 사전질문 → 대면 상담 → 좌우 발도장 등록·분석 → 시술자 보완 → AI 종합분석 → 시술자 최종확정 → 회차별 조회.
- 사용자: 시술자, 환자, 관리자. AI는 시술자 업무지원 기능입니다.
- 사전질문: `NAIL`, `PAIN_INSOLE`, 두 유형 함께. 두 유형 함께는 세 번째 독립 유형이 아닙니다.
- 발도장 분석: **OpenCV / OpenAI API / 병행 방식 및 자동 산출 항목 모두 실제 샘플 검증 후 결정**합니다. 일반 A4 네 점 사진과 실제 접촉 발도장은 구분합니다.
- 개발 기준(2026-10-02 D25): TypeScript, Vue 3·Vite·PrimeVue 웹을 Cloudflare 정적 호스팅으로 제공하고, 업무 데이터는 Supabase PostgreSQL, 직원 인증은 Supabase Auth, 파일은 Supabase Storage 비공개 버킷, 업무 API는 Supabase Edge Functions를 씁니다. 운영도 이 구성으로 하며 AWS 이전 계획·일정은 없습니다(2026-10-06 D29, 사용자 증가·고도화 때 재검토. 2026-10-02 D26의 "AWS 이전 후보"를 대체, [이전 경계](docs/19_PLATFORM_MIGRATION.md)는 참고 자료). 2026-09-22의 Workers API·D1·R2 계획은 대체되었습니다.
- 디자인: PrimeVue에 OUTFOOT 자체 테마를 적용하고 토스의 명료한 정보계층과 입력 원칙을 참고합니다. 공식 TDS 자산을 직접 이식하지 않습니다.
- 초기 데이터: 합성 데이터와 mock AI만 사용합니다. 실제 환자정보와 유료 AI 호출은 별도 승인·운영 기준 확정 후 연결합니다.
- 개발 우선순위(2026-10-06 D28): 실제 발도장 분석(T11·T12)과 실제 AI API 연동·분석(T14)은 후순위로 미룹니다. 먼저 상담·질문지·파일·결과·관리 기능을 연결하고, 필요한 합성 더미 데이터와 mock 분석 응답을 생성해 테스트합니다. T10·T10A·T13의 계약·작업 실행·실패 처리는 mock으로 검증하며, 더미 결과를 실제 분석 성공이나 임상 검증으로 기록하지 않습니다. [작업 순서와 테스트 방식](docs/15_TASKS.md#권장-구현-순서)을 따릅니다.
- 원격 중간 검수 우선(2026-10-06 D29): ① T06~T09 → ② T10·T10A·T13·T15·T16(mock 분석) → ③ 로컬 배포 전 검증 → ④ 원격 중간 검수 환경 배포(T18A) → ⑤ 원격 전체 흐름·고객 중간 검수(T17 + T04B, 합성 데이터·mock 분석) → ⑥ 실제 분석(T11·T12·T14, 중간 검수 뒤 같은 스테이징을 실제 공급자 검증용으로 확장해 원격 재검증, 구현 제안 P36) → ⑦ 운영 전환·인계(T18B). 중간 검수 완료는 "원격 업무 흐름 중간 검수 완료(mock 분석 기준)"이며 실제 분석 정확도·AI 품질·임상 검증·실제 환자 운영 승인이 아닙니다. 실제 환자 정보는 O07 충족과 운영 전환 뒤에만 다룹니다([검수](docs/14_ACCEPTANCE_TESTS.md#원격-업무-흐름-중간-검수-mock-분석-기준)).
- 기술구조·상태값·문항 세부 선택지는 본 문서의 구현 제안입니다. 확정된 고객 요구사항과 혼동하지 않습니다.
- T01 개발환경, T04 공통 레이아웃·로그인·오류 화면, T04A 전체 정적 화면과 페이지 연결, T01A 기술 전환 기반 정리(Supabase 골격·Cloudflare 정적 설정), T02 로컬 DB 기본 구조(마이그레이션·RLS 기본 차단·Data API 역할 권한 회수·합성 seed·DB 검사, 로컬 구현·검증 범위)를 완료했습니다. 원격 배포·호스팅 확인은 T18A에 남아 있으며, 실제 연결 기능의 업무 권한은 아래 T03 이후 구현 범위를 따릅니다. T03 1단계(2026-10-03)로 직원 로그인(Supabase Auth, 아이디→내부 인증 이메일 매핑 P20·P24), 함수의 토큰 검증과 업무 DB 현재 값 확인(`GET /me`), 서버 DB 직접 연결·전용 역할(P23), 웹 로그인·로그아웃·세션 복원·라우터 가드를 로컬에서 구현·검증했습니다. T03 후속(2026-10-03~05)으로 관리자 계정관리(목록·등록·사용 중지·다시 사용·역할 변경·비밀번호 초기화, 실제 `/admin/users` 화면)와 계정 차단(ban)·세션·토큰 효과를 로컬에서 구현·검증했고, Codex 검토·재검토 반영과 최종 통합 확인을 마쳐 2026-10-05 T03을 로컬 구현 범위 완료로 닫았습니다. 원격 확인(T18)·파일 URL 거부(T09)·담당 업무 허용(T05·T06·T08)·E2E(T17) 등은 해당 작업으로 이관했고 O13·P29 결정은 대기입니다. T04B 클라이언트 화면 피드백은 2026-10-02 결정(D27)으로 주요 기능 개발 뒤 통합 테스트 단계에서 받아 반영합니다. 그때까지 현재 화면은 고객 확정본이 아닌 구현 제안 상태로 두고 기능을 연결합니다. T05(2026-10-05)로 환자 검색·등록·수정·전화번호 중복 후보·상세·상담 회차 조회를 실제 API·DB에 연결했고(전화번호 암호화·조회 해시, 구현 제안 P31~P34), 검토 보완을 거쳐 로컬 구현 범위 완료로 닫았습니다. 상담 연결·감사 조회·실제 서버 미재현 경로·원격·키 운영은 T06~T08·T16·T17·T18로 이관했습니다. 직원 화면은 실제 로그인이 필요합니다. 환자 관리·사용자 관리·상담 접수·링크 관리·실제 상담의 사전답변·방문상담은 실제 연결이며, 사진은 T09에서 연결했고 분석·최종결과·관리 기록은 후속 연결 전입니다. 별도 합성 상담 ID의 화면은 시안으로 표시합니다. 공개 질문지는 직원 로그인 없이 아래 T07 경로로 연결됩니다. T06(2026-10-06)으로 상담 접수·기관 내 목록·접수 상세·담당자 지정·변경·회차·질문지 링크 발급·재발급·폐기를 실제 API·DB·화면에 연결했습니다(구현 제안 P37~P39, 2026-10-07 로컬 구현 범위 완료로 종료 · 커밋 `0b2c65f`). T07(2026-10-07)로 버전된 고정 질문지 v1(공유 정의 패키지)·분기·서버 재검증·공개 질문지 조회·원자적 제출·같은 제출 키 재전송·동시 제출·재발급 경합·모바일 작성 화면을 실제 API·DB·화면에 연결했습니다(구현 제안 P40~P42, 2026-10-08 로컬 구현 범위 완료). T06 검토 보완(2026-10-06): 상담 배정과 계정관리의 직원 행 잠금 순서 통일, 접수 요청 키 재전송을 최초 접수 정보로 판정(후속 마이그레이션), 결과를 모르는 접수 요청 고정, 담당자 목록 실패·빈 목록 구분. 재검토 보완(2026-10-07): 접수 처리 중 환자 변경 확인과 늦은 결과의 대상 분리, 잠금 순서 검사의 실패 경로 종료 보장, 잠금 검사의 실행별 연결 격리, 키 조회 전 거부(400·403·404)의 문서 설명 정정, 질문지 링크 상태 화면 테스트의 시각 고정(날짜 의존 제거). 발급한 링크에서는 공개 질문지 작성·제출이 가능합니다(합성 정보만 사용). T07은 검토 보완·재검토를 거쳐 2026-10-08 로컬 구현 범위 완료로 닫았습니다. 남은 항목은 T08·T09·T16·T17·T18A·T18B와 결정 항목에 연결했고, T08은 원답·방문 확인·개정 저장·충돌·주의 후보·목록 필터를 구현하고 최종 화면 보완 후 2026-10-13 로컬 구현 범위 완료로 종료했습니다. 원격 검증·AT 전체 통과·운영 승인은 아닙니다. 자세한 상태는 [작업 목록](docs/15_TASKS.md)을 따릅니다.

## 로컬 실행

Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`이 필요합니다(jsdom 30.1.1 기준). 현재 검증 환경은 Node.js 24.15.0입니다.

```bash
npm install
npm run dev
```

기본 주소는 `http://localhost:5173`입니다. 직원 화면은 로그인(아래 로컬 Supabase와 `apps/web/.env.local`)이 필요하고, 로그인 뒤 환자 관리(`/patients…`, T05), 상담 목록·접수·접수 상세(`/consultations`·`/consultations/new`·`/consultations/:id/intake`, T06)와 사용자 관리(`/admin/users`, 관리자)는 실제 API에 연결되어 있고, 실제 상담의 사전답변·방문상담(`/consultations/:id/questionnaire`·`/visit`, T08)도 실제 API에 연결됩니다. 사진(`/consultations/:id/media`)은 실제 비공개 Storage에 연결했고, 분석·최종결과는 실제 상담에 시안값을 넣지 않고 연결 예정으로 안내하고, 별도 합성 상담·관리 기록 화면은 시안입니다(상단 배지·메뉴 하단에 구분 표시). 화면이 부르는 업무 API는 `/me`, 환자 `/patients…`, 상담 `/consultations…`·`/consultation-assignees`, 관리자 계정관리 `/admin/users…`, 파일 `/consultations/:id/media…`·`/media/:id…`입니다. 환자·상담 화면에는 합성 정보만 입력합니다. 환자 질문지 시안(`/q/preview-…`)은 로그인 없이 열리고, 발급한 실제 링크(`/q#…`)는 T07(2026-10-07)부터 공개 질문지 API(`/public/questionnaire/open`·`/submit`, 토큰은 본문)에 연결된 작성·제출 화면이며 T09의 `/public/questionnaire/media/*`로 N14 사진을 첨부합니다(합성 정보만 입력, 동의 안내는 O07 전이라 없음).

서버 골격과 정적 호스팅은 다음으로 확인합니다. 원격 자원을 만들거나 바꾸지 않습니다.

```bash
npm run functions:check   # Edge Function을 Deno로 타입 검사(npx로 deno 2.1.4 실행, 프로젝트 의존성 아님. 고정된 Supabase CLI 2.119.0의 Edge Runtime v1.77.1이 쓰는 Deno 버전)
npm run cf:preview        # 웹 빌드 후 Cloudflare 정적 제공을 로컬(wrangler dev --local)로 실행
```

로컬 Supabase(DB·Auth·Storage·함수)는 컨테이너 런타임이 필요합니다. Supabase 공식 문서는 macOS에서 OrbStack을 권장하고 Docker Desktop·Rancher Desktop·Podman·Colima도 지원합니다(상업적 사용 시 각 도구의 라이선스 조건 확인). 설치 후 다음 순서로 실행합니다.

```bash
# 터미널 1: 준비와 로컬 Supabase 기동
docker info > /dev/null && echo "컨테이너 런타임 준비됨"
cp -n supabase/functions/.env.example supabase/functions/.env   # 없을 때만 복사(합성 값, Git 제외)
npx supabase start          # 첫 실행 시 여러 이미지를 내려받습니다. 성공 출력에 로컬 자격증명이 표시됩니다(아래 주의)

# 터미널 2: 함수 실행(끝낼 때 이 터미널에서 Ctrl+C)
npm run functions:serve

# 터미널 3: 상태 확인 요청
curl -i http://127.0.0.1:54321/functions/v1/api/v1/health

# 정리(터미널 1): 기본 stop은 컨테이너를 멈추고 로컬 DB 데이터는 보존합니다
npx supabase stop
```

**출력 주의:** `npx supabase start`의 성공 출력과 `npx supabase status` 출력에는 로컬 자격증명(publishable·secret 키, DB 접속 문자열 등)이 표시됩니다. 원문 출력을 화면 공유·로그·작업 보고·Git에 그대로 남기지 않고, 검증 보고에는 기동 여부·HTTP 상태 코드·응답의 연결 상태 값처럼 필요한 정보만 적습니다. 키나 토큰을 확인하려고 따로 출력하지 않습니다.

**데이터 보존:** 기본 `npx supabase stop`은 로컬 데이터를 보존합니다. `npx supabase stop --no-backup`과 `npx supabase db reset`은 로컬 데이터를 지우므로 필요할 때 따로 판단해 실행합니다.

웹이 함수를 부를 때는 `.env.example`을 참고해 `apps/web/.env.local`에 `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`(publishable 공개 키만), `VITE_AUTH_EMAIL_DOMAIN`을 넣습니다. 함수 비밀값 `supabase/functions/.env`에는 `AUTH_JWT_ISSUER`와 관리자 계정관리용 `AUTH_EMAIL_DOMAIN`(웹 `VITE_AUTH_EMAIL_DOMAIN`과 같은 값), 환자 전화번호 보호 키 `PATIENT_PHONE_ENCRYPTION_KEY`·`PATIENT_PHONE_LOOKUP_KEY`(서로 다른 무작위 32바이트 base64, 예: 각각 `openssl rand -base64 32`로 만들어 이 파일에만 적음, 없으면 환자 경로는 `CONFIG_INVALID`)가 있어야 합니다(`.env.example` 참고). Auth Admin API용 서버 키는 Supabase가 함수에 자동 주입하며 웹에 넣지 않습니다. 비밀값은 Git에 넣지 않습니다.

로컬 직원 로그인(T03, 합성 계정만)은 다음 순서로 준비·확인합니다. 비밀번호는 실제로 쓰는 값을 재사용하지 말고, 명령 출력·작업 보고에 남기지 않습니다.

```bash
# 합성 직원 4명(admin.park, practitioner.kim·lee, 비활성 practitioner.choi)의 Auth 사용자를 만들거나 갱신해 업무 사용자와 연결(재실행 가능)
LOCAL_STAFF_PASSWORD='<10자 이상 영문+숫자 합성 비밀번호>' npm run auth:setup-local
# 함수 실행 중(npm run functions:serve)에 실제 로그인 토큰으로 /me·토큰 변조·역할/상태 변경 반영·가입 차단·메일 미발송을 검사
LOCAL_STAFF_PASSWORD='<같은 값>' npm run auth:check-local
# 관리자 계정관리·ban·세션 효과 검사(임시 합성 기관·관리자를 스스로 만들고 끝나면 지움, seed 비밀번호 불필요)
npm run auth:check-admin-local
# 선택: 인증 서버 컨테이너를 잠시 멈춰 부분 실패·재시도까지 확인(끝나면 재개)
npm run auth:check-admin-local -- --with-auth-outage
# 환자 검색·등록·수정·중복 후보·버전 충돌·기관 경계·역할 변경 후 조회 검사(임시 합성 기관을 만들고 끝나면 지움)
npm run patients:check-local
# 선택: functions serve 출력을 파일로 남긴 경우 그 로그에 합성 이름·전화번호가 없는지도 확인
npm run patients:check-local -- --functions-log <함수 로그 파일>
# 상담 접수·회차·담당자·권한·질문지 링크 수명주기 검사(임시 합성 기관을 만들고 끝나면 지움, 같은 로그 옵션 사용 가능)
npm run consultations:check-local
# 상담 배정과 계정관리의 직원 행 잠금 순서 검사(16경우, 교착 여부. 함수 서버 불필요, 임시 합성 기관만 쓰고 지움. 중단되면 이 실행의 검사 연결만 정리한 뒤 지우고 미완료로 끝남, 연결 이름에 실행 식별자 포함)
npm run consultations:check-locks
# 공개 질문지 열기·제출·재전송·동시 제출·재발급 경합·만료·폐기·게이트웨이 로그 토큰 검사(T07, 임시 합성 기관만 쓰고 지움, 같은 로그 옵션 사용 가능)
npm run questionnaires:check-local
npm run dev   # http://localhost:5173/login 에서 아이디(예: practitioner.kim)와 위 비밀번호로 로그인
```

```bash
npm run typecheck
npm run lint
npm test
npm run build   # 빌드 후 웹 번들 비밀값 검사 포함
```

로컬 Supabase가 실행 중일 때 DB를 검사합니다. 마이그레이션은 `supabase/migrations`, 합성 seed는 `supabase/seed.sql`입니다.

```bash
npx supabase migration up   # 아직 적용하지 않은 마이그레이션만 로컬 DB에 적용(데이터 유지)
npm run db:test             # pgTAP: RLS·권한·제약 검사
npm run db:check-access     # Data API로 업무 테이블 직접 조회·변경이 거부되는지 확인(키는 출력하지 않음)
# npx supabase db reset     # 로컬 DB를 지우고 마이그레이션·seed를 처음부터 적용(로컬 데이터 삭제, 필요할 때만)
```

## 파일을 넣는 방법

1. PC의 문서 폴더 안에 `outfoot_analysis_mvp` 폴더를 준비합니다.
2. ZIP 안의 `outfoot_analysis_mvp` **내부 파일과 폴더**를 그 안에 넣습니다. 같은 이름의 폴더가 두 번 중첩되지 않게 합니다.
3. 기존 파일이 있다면 덮어쓰기 전에 비교하거나 별도 사본을 남깁니다.
4. VS Code에서 `outfoot_analysis_mvp` 폴더 자체를 엽니다.
5. `npm install` 후 위 로컬 실행 명령으로 개발 화면을 확인합니다.

## 문서 읽기 순서

| 순서 | 문서 | 용도 |
| --- | --- | --- |
| 1 | [확정 사항과 보류 사항](docs/02_DECISIONS.md) | 과거 요구와 최신 합의의 충돌 해소 |
| 2 | [PRD](docs/01_PRD.md) | 목적, MVP 범위, 기능 요구 |
| 3 | [업무 흐름과 권한](docs/03_FLOWS_PERMISSIONS.md) | 상태 전이, 역할별 허용 동작 |
| 4 | [화면 명세](docs/04_SCREENS.md) | 메뉴, 화면, 입력·오류 상태 |
| 5 | [사전질문지](docs/05_QUESTIONNAIRES.md), [대면 상담](docs/06_VISIT_FIELDS.md) | 문항, 분기, 원문 매핑 |
| 6 | [디자인](docs/07_DESIGN_SYSTEM.md), [구조](docs/08_ARCHITECTURE.md) | UI 원칙과 기술 제안 |
| 7 | [데이터](docs/09_DATA_MODEL.md), [API](docs/10_API_CONTRACT.md) | 저장 구조와 인터페이스 |
| 8 | [발도장](docs/11_FOOTPRINT_ANALYSIS.md), [AI](docs/12_AI_ANALYSIS.md) | 미정 기술의 경계와 분석 규약 |
| 9 | [보안·운영](docs/13_SECURITY_OPERATIONS.md), [검수](docs/14_ACCEPTANCE_TESTS.md) | 실제 운영 전 충족 조건 |
| 10 | [개발 작업](docs/15_TASKS.md), [폴더 구조](docs/16_PROJECT_STRUCTURE.md), [에이전트 협업](docs/17_AGENT_WORKFLOW.md) | 구현 순서와 작업 방식 |
| 11 | [프론트 화면별 내용 구성](docs/18_FRONTEND_SCREEN_CONTENT_PLAN.md) | 정적 화면의 내용·행동·상태와 클라이언트 검토 항목 |
| 12 | [플랫폼 이전 경계](docs/19_PLATFORM_MIGRATION.md) | Supabase 전용 기능 기록, 운영비 항목, Supabase→AWS 교체 관계·인증 이전 쟁점(참고 자료, 현재 이전 계획 없음 D29) |

전체 문서를 매 작업마다 다시 읽을 필요는 없습니다. 처음에는 핵심 문서를 읽고 이후에는 해당 작업과 관련된 문서만 읽습니다.

## 다음 작업 요청 예시

```text
AGENTS.md, README.md, docs/02_DECISIONS.md, docs/01_PRD.md,
docs/08_ARCHITECTURE.md, docs/15_TASKS.md, docs/16_PROJECT_STRUCTURE.md를 읽어줘.
현재 변경을 보존하면서 T09 비공개 파일 구현을 검토해줘. 원답·방문 개정 불변과 N14·PV09 연결, 권한·부분 실패·서명 URL 로그 보호를 포함해. T09 종료 승인 전에는 T10에 착수하지 마.
화면은 구현 제안 상태이며 클라이언트 피드백은 통합 테스트 단계(T04B, D27)에서 받아.
합성 상담 사례는 기존 seed·fixture를 재사용해 부족한 것만 추가하고, 원격 중간 검수(T18A·T17, D29)에서도 쓸 수 있게 로컬 주소 고정 같은 가정을 두지 마.
실제 환자정보, 유료 API 호출, Cloudflare·Supabase 원격 자원 생성·배포는 이번 작업에 포함하지 않아.
발도장 분석은 구현체 미정 상태를 유지하고 실제 측정값처럼 보이는 가짜 수치는 만들지 마.
완료 후 변경 파일, 실행 방법, 검증 결과, 남은 문제를 정리해줘.
```

## 문서와 원본의 관리

원본 자료는 [참고자료 안내](references/README.md)에 따라 넣습니다. 최신 사용자 지시가 본 문서와 충돌하면 해당 지시와 영향받는 문서를 먼저 갱신합니다. 원본 자료 속 예시 점수·의학적 표현을 곧바로 구현 기준으로 삼지 않습니다.

공식 계약 산출물은 화면설계서, 시스템 소스코드, 데이터베이스 설계서 3종입니다. 이 문서 세트는 개발을 위한 작업 기준이며 최종 산출물 완료를 의미하지 않습니다.

## T08 로컬 방문 상담 (2026-10-13, 로컬 구현 범위 완료)

T07 종료 커밋은 `e374d9c`입니다(로컬, 푸시 없음). T08은 직원 원답 조회·방문 확인값·시술자 확인 유형·명시적 개정 저장·충돌 처리·주의신호 후보·목록 필터를 연결했습니다(P43~P45 구현 제안). 질문지 원답과 방문 기록은 별개이며, 처음 저장할 때 제출을 확인한 뒤 방문상담으로만 전이합니다. 실제 발도장·AI 분석은 착수하지 않았습니다. `npm run visits:check-local`은 실행 중인 로컬 Supabase·Edge Runtime에 합성 임시 기관만 만들어 검사하고 정리합니다. 마이그레이션은 기존 데이터를 보존하며 순서대로 적용합니다. 검증 범위·미검증·후속 항목은 [T08 기록](docs/15_TASKS.md#t08-상담-작업방문-기록--2026-10-08)을 따릅니다.

## T09 로컬 파일 (2026-10-13, 검토 대기·미커밋)

T08 종료 커밋은 `b49b8c9`입니다. T09는 private Storage 업로드·완료 검증·사진/좌우 발도장·수동 품질/미제공 기록, N14 사진 첨부와 제출 원본 조회를 연결했습니다. P46~P48 제안이며 같은 기관 담당 외 다운로드의 S08/AT-27 문구 정합성은 확인 대기입니다. 실제 분석·AI는 연결하지 않았습니다.

기존 데이터를 보존한 로컬 마이그레이션 적용 후 `npm run functions:serve`와 웹을 실행합니다. 이 함수 명령은 로컬 Kong proxy access/error 로그 비수집을 준비·검사한 뒤 그 실행에만 파일 설정을 넣습니다(기존 로그 삭제 없음). Kong 재생성/reload 뒤에는 함수를 다시 기동해야 합니다. 원격에 이 설정을 검증 없이 적용하거나 파일 기능을 켜지 않습니다. `npm run storage:check-logging`은 읽기 검사, `npm run media:check-local`은 생성한 합성 데이터/객체만 쓰고 정리하는 실제 통합 검사입니다. 임시 env는 정상 종료·기동 오류 때 제거되며 강제 SIGKILL/시스템 종료 뒤 남은 임시 파일은 운영 비밀값 취급 절차로 확인해야 합니다.

서명 업로드2시간·완료 예약30분·다운로드60초의 차이, 원본 보존·고아 정리 후보·메모리 재시도 한계와 직접 실행 결과는 [T09 기록](docs/15_TASKS.md#t09-비공개-파일n14pv09-연결--2026-10-13)을 따릅니다. T09 변경은 검토 후 종료 판단 대상이며 지금은 로컬 구현 범위 완료(DONE)로 닫지 않습니다.
