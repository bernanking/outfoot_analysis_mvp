# OUTFOOT Claude Code 진입 문서

현재 M06A/B/C와 부모 M06은 **DONE — 로컬 통합·Docker·독립 복원 검증 범위**입니다. [M06C 복원·증거·제한·안전한 재개](docs/36_RESTORE_LOCAL.md), [M06B 증거](docs/35_CONTAINER_E2E_LOCAL.md), [M06A 실행](docs/34_DOCKER_LOCAL.md)을 따릅니다. 복원 대상은 정리 후 실행 차단 상태이며 원본/복원 자료·볼륨/private 설정을 보존합니다. M07/M08 원격·운영 설정·실자료 이전은 별도 승인 전 시작하지 않습니다. 기존 업무/실행 경계와 미정 정책은 유지합니다.

## 전환 중 적용 기준 · 2026-10-16

D32에 따라 Railway 전환을 진행하며 기존 Cloudflare/Supabase 구현과 새 Node/PostgreSQL을 구분합니다. [AGENTS.md](AGENTS.md)·[전환 기준](docs/24_RAILWAY_TRANSITION.md)·[실행 계획](docs/plans/2026-10-16-railway-migration.md)을 따릅니다. M02 DONE, M03은 **DONE — 로컬 인증 전환 범위**(D34), M04는 **DONE — 로컬 파일 전환 범위**입니다. D33의 실제 Node 인증·계정관리/D31·합성 archive는 [M03 기록](docs/30_AUTH_ARCHIVE_LOCAL.md), registry·파일/해시·READY/웹은 [M04B 기록](docs/32_NODE_MEDIA_LOCAL.md)을 따릅니다. M05는 **DONE — 로컬 Worker 전환 범위**([실행/검증](docs/33_NODE_WORKER_LOCAL.md))이며 M07 이후·운영 설정/실제 계정·감사·파일 이전·원격 전환은 별도 미완료 게이트이며 현재 요청 없이 진행하지 않습니다. [Node/DB 절차](docs/26_NODE_POSTGRES_LOCAL.md)·고정 드라이버 보완·[대상 확인](docs/25_POSTGRES_LOCAL.md)을 유지하고 기존 DB·설정·자료·원격 환경을 보존합니다.

이 저장소의 공통 기준은 [AGENTS.md](AGENTS.md)입니다. 작업 시작 시 반드시 읽고 따릅니다. 같은 정책을 이 파일에 복제하지 않습니다.

처음에는 [README.md](README.md), [결정 기록](docs/02_DECISIONS.md), [개발 작업](docs/15_TASKS.md)을 읽습니다. 구현·검토 대상에 맞는 문서를 추가로 읽습니다.

검토를 요청받았다면 사용자가 수정까지 요청하지 않은 경우 변경하지 말고 다음을 우선 점검합니다.

1. MVP 범위와 확정·제안·보류 구분
2. 기관·담당자 권한 및 환자 링크의 노출 범위
3. 환자 원본과 AI 원본의 보존, 입력 변경 후 결과의 유효성
4. 질문지 분기, 중복 제출, 분석 재시도와 동시 저장
5. 실제 측정값과 목업·추정·미측정의 구분

발견사항은 영향, 재현 조건, 해당 파일, 수정 제안 순으로 정리합니다. Codex와 동시 수정하지 않습니다. 현재 사용자 요청이 이미 수정을 허용했다면 그 범위 안에서 진행합니다.
