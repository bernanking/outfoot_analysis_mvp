# Task23 전체 미커밋 변경 독립 재검토 요청

검토 결과 반영: 부모가 전달한 방문5파일 한정 Claude 정적 검토는 필수 수정할 중요 결함 없음이다. 이후 제품 코드 수정 없이1280 긴 문구/오류/조회 전용 합성 응답 검수를 통과했다. 이번 요청을 계속 새 세부 개선으로 확장하지 않는다. 필수 실제 검수와 높이 제품 판단은 docs/37_UI_REVIEW_LOCAL.md 최신 종료표로 분리하며 전체Task23 완료로 해석하지 않는다.

최신 후속 범위: 첫 화면 진입/가로 배치는 2026-11-09-visit-density-plan.md 마지막 절의5파일, 총32파일·전체2,353건이다. 원래 P3 6파일은 계속 동일하며 별도 검토한다. 현재1440 높이4,438px/목표 미달,7폭 진입 링크 검증 완료, Safari·VoiceOver 설치 확인만 했다. 아래30/31파일·2,343/2,347건 기록은 각 이전 회차 증거다.

범위 고정 추가 기록: 직전 P3의 6파일(useConsultationWork.ts, ConsultationWorkspace.vue, ContextBar.vue, workspaceReview.test.ts, global.css, globalCss.test.ts)은 후속 배치 작업 중 수정하지 않았다. 아래2,343건/30파일은 P3 검토 시점의 증거다. 이후 방문 배치4파일과 밀도 계획1파일이 추가 변경되어 현재 전체31파일·2,347건이며, 별도 검토 범위는 2026-11-09-visit-density-plan.md를 따른다. P3 검토와 방문 배치 검토를 섞어 새 범위로 반복 확대하지 않는다. 아래 ‘검토 시작 시 동시 수정 없음’은 검토 대상 파일에 적용하며, 전체 npm test/API 빌드 실행은 화면 검수 담당과 겹치지 않게 조정한다.

갱신: 2026-11-09. 이전 독립 검토를 거친 뒤 새 P3 세 항목(조회 알림 범위·hover·최신 초점 의도)을 보완한 후속 요청문이다. 이번 후속 보완의 독립 검토 완료를 뜻하지 않는다. 검토가 시작되면 구현자는 동시 수정을 하지 않는다.

## 요청

OUTFOOT Task23 관련 현재 변경 전체를 수정 없이 독립 검토해 주세요. AGENTS.md, docs/02_DECISIONS.md, docs/15_TASKS.md의 최신 절, docs/37_UI_REVIEW_LOCAL.md, docs/plans/2026-11-09-confirmation-topics-plan.md를 먼저 읽어 주세요.

기준 HEAD는 `20467a716032009b1f226e59522e080607adb80c`입니다. HEAD 대비 작업 트리 diff와 아래 untracked 파일도 함께 확인해 주세요. 이 요청문 포함 총 30파일이며 이후 변경이 보이면 검토 기준을 다시 확인해 주세요. 과거 검토 통과를 최신 전체 변경의 통과로 재사용하지 마세요.

파일 수정·커밋·푸시·배포는 하지 마세요. 실제 Docker/OrbStack 시작·정지·삭제, 자격증명 생성/재설정, 업무 API 쓰기·실제 업로드도 하지 마세요. 비밀값이 있는 private 환경 설정이나 브라우저 프로필을 출력하거나 전달하지 마세요. 저장소 소스와 문서를 중심으로 검토하고, 테스트를 실행한다면 기존 합성 테스트 명령만 사용해 주세요. 외부 에이전트에 재전달하지 마세요.

## 이번 후속 검토의 핵심

이번 실제 코드 수정은 useConsultationWork.ts, ConsultationWorkspace.vue, ContextBar.vue, workspaceReview.test.ts, global.css, globalCss.test.ts의 좁은 변경입니다. 명시 조회와 background 갱신 구분, 방문 외 문구/빈 구분자, aria-disabled hover 제외, pointerdown과 focusin에 따른 최신 초점 의도를 확인해 주세요. 새 6건은 수정 전 실패했고 전체2,343건·타입·린트·양쪽 빌드와 실제 Chrome 후속6경로가 통과했습니다. 기존에 해소된 범위는 이력으로 참조하되, 이번 변경의 의미 있는 실제 회귀와 별도 UI 잔여를 구분해 주세요.

독립 고정 바/첫 화면 검수 결과와 전체 완료 기준은 docs/37_UI_REVIEW_LOCAL.md 최신 표를 따릅니다. 650키보드 표본의 가림 없음과 첫 입력360/1440 미달은 서로 다른 결과입니다. 높이·첫 화면·실기기 항목을 이 작은 보완의 완료로 덮지 마세요.

### 직전 회차의 검토 범위

useConsultationWork.loadText의 진행/성공/실패가 기존 정보 줄 status에 정확히 표시되는지, 저장 성공과 조회 성공을 혼동하지 않는지 확인해 주세요. ConsultationWorkspace의 reloadFromUI와 UI 전용 reloadWorkKey가 두 재조회 버튼의 중복 실행을 막고, 사라진 버튼만 같은 경로에서 안전하게 대체하는지 검토해 주세요. 다른 곳으로 갔다가 BODY로 초점을 풀어도 사용자 이동 의도를 보존해야 합니다. 남는 버튼·저장 잠금·초안/충돌 버전·인증/경로 이탈 계약도 확인해 주세요.

실제 Chrome에서 세 경로의 기존 BODY 초점을 재현했습니다. 후속 18경로와 추가 폭 3경로, 관련 101건·전체 2,337건을 통과했습니다. 합성 GET 실패/PUT 충돌은 서버 전 검사 장치이며 서버 업무 쓰기는 0건입니다. 낭독기 실제 발화는 확인하지 않았습니다. 루트 npm test는 API 빌드를 포함해 Git 제외 산출물을 다시 만듭니다.

## 이전 보완 범위와 증거

재조회는 새 해시 이동 의도가 아닙니다. ConsultationWorkPanel의 pendingHashNavigation이 최초 비동기 로드/실패 후 재시도/명시적 해시 변경/같은 해시 재클릭을 살리고, 완료된 해시를 clean/dirty/충돌 재조회에서 다시 실행하지 않는지 확인해 주세요. 자동 회귀 4건과 실제 Chrome 5개 폭 10경로, 360/1440 명시 취소·같은 해시 반복을 확인했습니다. 저장 자동화 기능은 없으며 문구는 ‘저장 성공’으로, 시간순 추가 문서의 이전 기록 방향은 ‘위’로 고쳤습니다. 전체 변경 범위를 읽되 이미 해소된 지적을 새 발견과 구분해 주세요.

추가 보완: 정보 줄 재조회 버튼은 조회 중 aria-disabled/aria-busy로 초점을 유지하고 재클릭/Enter/Space 이벤트를 막습니다. 저장 중 native disabled는 유지합니다. 강제 focus 복원은 하지 않으며 다른 조작으로 이동한 초점을 건드리지 않습니다. ContextBar.vue와 workspaceReview.test.ts도 최신 검토 범위입니다.

실제 Chrome 추가 증거: 5개 폭 clean/dirty 10경로 모두 재조회 버튼 초점을 유지했습니다. 360/1440에서 GET만 2초 늦춘 성공/합성 실패/다른 조작 이동 6경로도 통과했고 Enter/Space 반복으로 중복 조회가 생기지 않았습니다. 합성 지연/실패이며 실제 서버 장애가 아닙니다. 정보 줄 외 재조회 버튼의 제거/초점 경계까지 이번 6경로로 일반화하지 마세요.

## 특히 확인할 경계

1. **주제별 안전정보 접기**: 원래 문항/주의 순서, 상세 필드, 미확인 수와 필수 상태, 현재 임시값과 서버 저장 상태 구분. keyed DOM 이동·초점 없는 입력·정정 캐시·같은 해시 반복 이동·오류 자동 펼침이 상호 충돌하지 않는지.
2. **초기화·저장 경계**: 입력 resetGeneration과 topicResetGeneration 분리. 같은 문서의 저장 성공은 접기 유지, 명시 취소/현재 값 재시작/새 문서는 초기화. 버전 충돌·결과 불명·권한 변경·이탈 보호·원답과 payload 불변성.
3. **초점 복귀**: 방문 변경 취소/충돌 뒤 재시작의 disabled/제거된 버튼 대신 안정적인 상태에 복귀. 모바일 더보기 닫힘, 비동기 다음 틱·경로 변경·해제된 컴포넌트 경계, 저장 성공의 초점 비탈취. 관리자 인라인 확인도 대상 사용자 변경·취소·재진입에서 다른 화면의 초점을 빼앗지 않는지.
4. **CSS 범위와 접근성**: 라벨의 label-for/aria-labelledby/설명 연결·필수 표시·코드 유지, 일반 라벨 block 규칙이 체크/라디오 행과 다른 화면을 덮지 않는지. 점수·발가락·공개 파일 입력·오류 링크의 넘침/조작 높이, 중첩/열린 상태·긴 문구. DOM 단위 테스트만으로 시각·낭독기 통과를 주장하지 않는지.
5. **기존 준비 도구 보완**: PostgreSQL 초기 socket-only 서버를 준비 완료로 오인하지 않는 TCP 대기, TLS localhost SAN 보완이 CA/호스트 검증을 약화하지 않는지. 기존 도구의 소유·실패·복구·자료 보존 경계와 실제 원인 테스트를 함께 읽어 주세요.
6. **검증 범위/기록**: .local lint 제외가 실제 소스를 누락시키지 않는지. Task23·높이 목표·Safari/낭독기/실기기를 미완료로 구분하는지. 테스트 수/브라우저 합성 이벤트/실제 서버 행동을 혼동하는 문구가 있는지.

## 구현자가 직접 확인한 증거

- 최종 `npm test`: 2,343건(웹 1,388, UI 도구 66 포함), `npm run typecheck`, `npm run lint`, 기존 웹 빌드, Node 합성 띠 true 웹 빌드, 번들 비밀값 검사 및 diff 공백 검사 통과. >500kB 번들 경고는 기존과 동일하게 남습니다.
- 이번 상태/초점 회귀 14건·관련 101건, 실제 Chrome 18+3경로를 확인했습니다. 검사 장치의 합성 PUT 충돌 6건은 서버 전 응답했고 실제 업무 쓰기는 없습니다.
- 이전 라벨 회차는 회귀 4건 추가. 관련 폼/CSS 60건. 실제 Chrome 5개 폭의 기본/오류 화면과 긴 문구 줄바꿈, 오류 이동 15건·라벨 코드/필수 클릭 10건. 360/1440 정정 입력·이유 오류 이동 추가 확인.
- 앞선 변경 취소 보완은 클릭·Enter·Space 9경로와 다음 Tab을 실제 Chrome에서 확인했습니다. 같은 문서 저장 성공의 접기 유지는 합성 통합 응답 테스트이며 실제 서버 저장 성공 증거가 아닙니다.
- 파일 확인 창 검수에서 삭제 시도 2건은 서버 전 차단했으며, 재조회 해시 검수의 업무 쓰기 시도는 0건이다. 서버 업무 쓰기는 모두 0건. DB에서 A/B/C·고정 원답·사용자 상태와 건수 보존 확인. 실제 데이터·외부 배포·자격증명 재생성 없음. Docker 기본 bridge ID 변경은 엔진 재개 회차의 관찰이며 사용자 정의 네트워크와 원본 자원은 보존했습니다.

## 미완료·이번 검토가 승인하지 않는 것

현재 1440px 기본 높이는 5,038px로 목표 3,000~3,500px 미달입니다. 라벨만 실제 적용했고 추가 여백 축소는 임시 탐색 결과일 뿐입니다. 파일 선택/교체/삭제 확인 창의 합성 응답·Chrome 취소/키보드 범위는 확인했습니다. 전체 고정 바 가림/첫 화면 행동, 남은 소수 경계, OS 선택 창·카메라·Safari·낭독기·실기기와 실제 업로드 성공은 남아 있습니다. Task23 전체 DONE이나 운영 준비 완료로 판단하지 마세요.

## 결과 형식

확인된 발견사항을 P1/P2/P3, 파일:줄, 재현 조건, 실제 영향, 최소 수정 방향 순서로 주세요. 추측/미재현 위험은 확인된 결함과 구분하고 실행한 테스트와 실행하지 못한 검증을 밝혀 주세요. 발견 없음이면 그 범위와 남은 검증 공백을 써 주세요. 차단 시 정확한 행동·대상·이유·이미 확인한 범위를 보고하고 우회하지 마세요.

## 변경 파일

- `README.md`
- `apps/web/src/components/admin/AdminUsersPanel.task22.test.ts`
- `apps/web/src/components/admin/AdminUsersPanel.vue`
- `apps/web/src/components/work/ConnectedVisitForm.test.ts`
- `apps/web/src/components/work/ConnectedVisitForm.vue`
- `apps/web/src/components/work/ConsultationWorkPanel.test.ts`
- `apps/web/src/components/work/ConsultationWorkPanel.vue`
- `apps/web/src/components/workspace/ConsultationWorkspace.vue`
- `apps/web/src/components/workspace/context.ts`
- `apps/web/src/components/workspace/ContextBar.vue`
- `apps/web/src/components/workspace/workspaceReview.test.ts`
- `apps/web/src/components/workspace/WorkActionBar.vue`
- `apps/web/src/components/workspace/actionBar.test.ts`
- `apps/web/src/components/workspace/useConsultationWork.ts`
- `apps/web/src/styles/global.css`
- `apps/web/src/styles/globalCss.test.ts`
- `docs/15_TASKS.md`
- `docs/37_UI_REVIEW_LOCAL.md`
- `docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md`
- `docs/plans/2026-11-05-remaining-work-plan.md`
- `docs/plans/2026-11-08-ui-review-preparation-plan.md`
- `eslint.config.js`
- `scripts/eslint-boundaries.test.mjs`
- `tools/ui-review/safety.ts`
- `tools/ui-review/target.ts`
- `docs/plans/2026-11-09-confirmation-topics-plan.md`
- `tools/ui-review/postgres-readiness.test.ts`
- `tools/ui-review/postgres-readiness.ts`
- `tools/ui-review/tls.test.ts`
- `docs/plans/2026-11-09-ui-review-request.md`

검증 부작용: 루트 `npm test`는 API 패키지의 빌드를 먼저 실행하여 Git에서 제외한 API 빌드 산출물을 재생성합니다. 테스트·타입 검사·린트·웹 빌드는 소스 변경이나 실제 업무 API 실행과 구분하며, 읽기 전용 검토라도 이 로컬 산출물 변경을 예상해야 합니다.
