# T13 AI 로컬 실행·검증

## Railway M05와 기존 Supabase 절차 구분

새 Node Worker의 AI 실행은 [M05 문서](33_NODE_WORKER_LOCAL.md)를 따른다. 아래는 기존 Edge/HMAC/nonce/Vault/cron 절차이며 M05에서 실행·설정 변경하지 않는다. 별도 Node 프로세스는 DB polling으로 SUMMARY_ONLY mock을 처리하고 SENDING 이후 UNKNOWN은 자동 재호출하지 않는다. 새 발도장 결과에 따른 AI STALE·최종확정 차단과 원본 보존은 유지한다. 실제 OpenAI·운영 승인·원격 주기 검증은 아니다.

T15 보완(2026-10-16): 전체 입력 구성 함수를 최종확정 트랜잭션에서도 재사용합니다. `analysis_input_version`은 확정만의 업무 version 변화로 AI가 즉시 STALE이 되지 않게 하며 실제 입력·프롬프트/지식/새 발도장 종결 변화는 계속 해시를 바꿉니다. AI worker claim/recovery/finish/retry는 상담→작업 잠금 순서로 통일했고 dispatch/서명/nonce/Vault/임대/전송 경계는 유지합니다. 실제 API/임상 승인 범위는 바꾸지 않았습니다. [T15 저장·확정·검증](22_FINAL_REPORTS_LOCAL.md), [최신 실행 수치](15_TASKS.md).

2026-10-15. SUMMARY_ONLY 합성 mock과 실제 로컬 업무 API·DB를 검증합니다. 실제 AI/이미지 분석·임상 평가·원격 배포를 하지 않습니다. [T10A 로컬 절차](20_FOOTPRINT_JOBS_LOCAL.md)의 DB 보존·파일 로그 보호·순차 검사 원칙을 유지합니다.

## 실행

1. 기존 로컬 Supabase를 유지하고 `npx supabase migration up --local`로 추가 마이그레이션만 적용합니다. reset은 하지 않습니다.
2. `npm run ai:configure-local`은 실제 로컬 주소와 APP_ENV=local을 확인하고 AI_RUNNER_KEY를 생성/재사용하여 Git 제외 함수 `.env`(0600)와 Vault에 저장합니다. AI_MOCK_ENABLED=true, cron은 기본 비활성입니다. 비밀값을 출력하지 않습니다.
3. `npm run functions:serve`로 기존 보호 래퍼를 실행합니다. 환경키 변경 뒤에는 재시작합니다. 발도장과 AI는 같은 Edge 진입점에서 각자 인증·실행 함수를 사용합니다.
4. `npm run ai:check-local`은 AI cron이 비활성이고 진행 중 AI 작업이 없는지 확인한 뒤 임시 합성 기관·Auth 직원·상담·질문지·방문·PNG를 생성합니다. 실제 직원 API/내부 서명 경로/DB를 검사하고, 잠시 AI cron을 활성화하여 실제 1분 주기 호출을 확인합니다. 자신의 자료만 정리하고 cron을 원래 상태로 돌립니다. 발도장 선택 회귀에 만든 발도장 작업도 정리합니다.
5. 발도장 `jobs:check-local`, 질문지/방문/파일 회귀와 pgTAP/Data API 검사는 각각 순차 실행합니다. 합성 자료가 남은 상태에서 seed 개수를 검사하지 않습니다.
6. 개발 중 AI 주기를 계속 사용할 때만 `npm run ai:configure-local -- --enable`을 실행합니다. 비활성화는 옵션 없이 같은 명령을 사용합니다. 검증 후 이번에 실행한 함수 프로세스만 종료합니다.

Vault 이름은 `outfoot_ai_runner_key`/`outfoot_ai_endpoint`, cron은 `outfoot-ai-worker`, endpoint는 로컬 Kong의 `/functions/v1/api/v1/internal/ai-jobs/run`입니다. `ai-run-v1\n<Unix초>\n<UUID nonce>`의 HMAC-SHA256, 발급90초·미래5초 허용, DB 일회 nonce 소비를 사용합니다. 발도장과 키·서명 목적·nonce 표가 다릅니다. pg_net에는 키 원문 대신 서명만 전달합니다.

## 합성 승인과 계약

신뢰하는 DB 운영자가 합성임을 확인한 현재 상담 version만 `ai_synthetic_approvals`에 등록합니다. 웹·직원 API·worker는 이 표를 수정할 수 없습니다. 이름이 합성이라는 이유나 브라우저 자기 선언으로 자동 승인하지 않습니다. local/staging+명시 활성+해당 version 승인 모두 필요하고 production에서는 mock을 거부합니다. 승인은 임상 승인이나 방문 COMPLETE의 의미 변경이 아닙니다. 검사 도구의 임시 승인은 종료 시 지워지므로 일반 상담은 미구성으로 보일 수 있습니다.

시나리오는 SUCCESS, INPUT_INCOMPLETE, NOT_CONFIGURED, FAILED, REFUSED, INVALID_STRUCTURE, INVALID_EVIDENCE, OUTCOME_UNKNOWN, INJECTION입니다. INJECTION은 합성 지시문을 데이터로 유지하는 경계를 단위 fixture로 확인하고, 실제 로컬 연결에서는 같은 fixture 공급자의 초안 경로를 확인합니다. 실제 LLM의 명령문 거부 성능 검사가 아닙니다.

SUMMARY_ONLY만 요청하며 CARE_SUPPORT·클라이언트 prompt/입력/출처/발도장 참조는 거부합니다. 같은 요청 키와 내용은 원본 작업을 반환하고 다른 내용은409입니다. 수동 재시도는 실패/불명 작업의 retryOf와 acknowledgeDuplicate=true가 필요하며 요청자·확인 시각·AI_JOB_RETRIED 감사를 기록합니다. 원본·입력·raw를 덮지 않습니다.

## 중단 검사 해석

T10A와 같은 최초 포함3회·임대120초·대기60/300초입니다. DB 선점은 SKIP LOCKED, 전송/저장은 lockToken과 살아 있는 임대의 CAS입니다. 공급자를 호출하는 동안 DB 트랜잭션을 유지하지 않습니다.

| 지점 | 실제 로컬 DB + mock 검사 |
| --- | --- |
| NOT_SENT 중단 | 임대/대기 시각을 검사 행에서 이동, 회수·재선점 후 mock 호출 합계1회 |
| SENDING 커밋 뒤 중단 | 경계 예외 주입, 호출0회·회수 UNKNOWN·자동 재호출0회 |
| mock 응답 뒤 저장 전 중단 | 저장 경계 예외, 호출1회·회수 UNKNOWN·자동 재호출0회·늦은 저장 거부 |

이는 OS 프로세스 강제 종료·실제120초 대기·실제 외부 네트워크 장애 검사가 아닙니다. 실제 1분 cron 검사는 별도로 수행하며 수동 내부 호출 성공으로 대신하지 않습니다. DB 임대는 외부 중복 호출/과금까지 막지 않습니다.

## 남은 범위

최종확정/고객 공개/인쇄는 T15, 승인 전문자료와 모델·실제 호출·비용·의미/안전 평가는 T14, 실제 브라우저·프로세스 중단·부하와 원격 E2E는 T17입니다. T18A는 승인 후 원격 마이그레이션/함수 배포·HTTPS endpoint·별도 staging 키/Vault·로그 보호·주기/복구를 검증한 뒤 cron을 활성화합니다. 이번 로컬 설정 도구를 원격 설정으로 재사용하지 않습니다. O07 동의·원시 응답 보존기간은 미정이며 실제 환자 자료는 사용하지 않습니다.

## T16 연결 · 2026-10-16

관리자 감사/불변 이력 조회와 논리삭제가 연결됐습니다. 삭제 전 NOT_SENT 작업은 ACCESS_REVOKED로 종결하고 SENDING은 실제 응답/만료 불명 원칙을 보존합니다. 확정 개정과 원본을 삭제/덮어쓰기하지 않으며 일반 조회·인쇄는 차단합니다. T16은 D31 A안의 제한된 실패 수집·실제 Auth/Chrome 검증까지 마쳐 로컬 구현·검증 범위 DONE입니다. 다음 작업은 대기합니다. 이번 종료에서는 기존 실행기/최종확정 경로를 변경하지 않았고 전용 통합·cron/인쇄 재검증은 이전 근거와 구분합니다. [전체 경계와 회귀 기록](23_ADMIN_RECORDS_LOCAL.md).
