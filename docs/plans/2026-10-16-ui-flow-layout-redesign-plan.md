# 직원·환자 화면 흐름과 레이아웃 재설계 구현 계획

## 1번 UI 작업 종료 경계 정리 · 2026-11-09

이번에는 제품 코드를 더 수정하지 않았다. 전달받은 Claude의 **방문5파일 한정 정적 검토에는 필수 수정할 중요 결함이 없다**는 결과를 기록한다. 이는 전체32파일·Safari·낭독기·실기기 통과 판정이 아니다. 직접 추가한 Chrome1280 검수는 긴 원답+오류 이동3건, 긴 원답+조회 전용 표시/제목 초점/저장 행동 없음으로 모두 통과했다. 읽기 GET 응답2건만 브라우저에서 합성한 검사이며 실제 서버 권한·원답은 바꾸지 않았다. 가로 넘침0·활성 조작 높이44px 이상·업무 쓰기0이다.

현재 구현과 승인된 Chrome 보완 묶음은 검증을 마쳤다. 같은 제품 코드의 최종 전체2,353건·타입·린트·양쪽 빌드 결과를 유지하며 이번에는 불필요하게 재실행하지 않았다. 코드 해시 동일성을 확인했다. **기존1번/Task23 전체 완료는 아직 아니다.** 남은 필수 실검수와 높이 제품 판단을 분리했고, 이를 통과나 면제로 표시하지 않는다. 반복적인 작은 개선은 여기서 멈추고 아래 정해진 잔여에만 집중한다. 상세 완료표는 docs/37_UI_REVIEW_LOCAL.md 최신 절을 따른다.

## 짧은 첫 화면 진입·확인/관찰 가로 배치 · 2026-11-09

첫 화면의 ‘오늘 달라진 점으로 이동’ 링크를 추가했다. 클릭·Enter로 편집 가능한 첫 입력에 바로 초점을 두고 고정 바 사이로 이동하며, 잠긴 입력이면 구역 제목으로 이동한다. 저장·해시·이력·원답·안전 상태는 바꾸지 않는다. 실제 Chrome 360/768/820/1024/1279/1280/1440의7폭에서 링크 노출·클릭·Enter·다음Tab을 확인했다. 조회 전용 계정 계약은 단위 테스트, 브라우저 대체 경로는 DOM에서 입력만 비활성화한 합성 검사이며 실제 시술자 역할 검수와 다르다.

확인 카드의 실제 내용 너비680px 이상에서만 원답 최소220px를 유지하며 확인/메모 열을 넓혔다. 작은 카드와 휴대폰은 기존 배치를 유지한다. 관찰은 태블릿 이상에서2열로 한정했다. 3열 실험은1024에서 높이가428px 늘어 폐기했다. 문항·읽기 순서·기본 접기·필수 상태·44px 조작 높이를 유지한다.

최종 전체 **2,353건**(웹1,398·UI 도구66), 관련114건·새6건, 타입·린트·양쪽 웹 빌드·번들 검사 통과. 새6건 중5건의 수정 전 실패와1건의 기존 미지원 정의 보호를 확인했다. 5폭 오류 이동15건·긴 라벨/원답·650키보드 표본, 두 폭 정정값, 추가 경계 폭 검증에서 넘침·고정 바 초점 가림 없음. 신규 테스트의 타입 오류1건은 수정 후 전체 검증을 다시 통과했다.

1440 높이는4,490→**4,438px**. 진입 링크 때문에360/820은52px 길어지지만 첫 작업 접근성을 우선했다. 약3,500px 목표에는938px가 남는다. 첫 입력 자체는360/1024에서 여전히 화면 아래이며 명시적 이동 링크로 접근한다. 추가 내용 숨김·단계 분할·목표 변경 없음, **Task23 IN_PROGRESS**.

기존31파일 보존, ConfirmationItem.vue 추가 변경으로 총32파일·HEAD20467a7 유지. 직전 P3 6파일은 해시 동일하다. 업무 쓰기·자격증명 변경·커밋·푸시 없음. npm test는 Git 제외 API 산출물을 재생성했고 소유 검수 API만 재시작했다. Safari27/safaridriver·VoiceOver Utility10 설치는 확인했지만 실제 Safari/낭독기 검수는 실행하지 않았다. 아래는 이전 회차 이력이다.

## 첫 화면·방문 카드 밀도 개선 · 2026-11-09

저장 기록 제목/상태, 유형 제목/원선택, 환자 원답/사전 점수를 줄바꿈 가능한 묶음으로 배치하고 방문 카드의 반복 여백만 줄였다. 문구·원답·입력 순서·필수 상태·기본 접기·44px 조작 높이·저장/권한/초점 로직은 유지했다. 전역 CSS와 직전 재조회 P3의 6파일은 수정하지 않았다.

실제 Chrome 1440 높이는 **5,038→4,490px**(548px 감소), 첫 입력은 y570~662로 하단 바(top831) 위에 온전히 보인다. 768/820도 첫 입력 전체가 보이며 360/1024는 여전히 스크롤이 필요하다. 첫 입력 전체 노출은 측정 지표이며 기존 ‘대표 행동 또는 첫 입력’ 기준을 새로 강화하지 않는다. 목표 약3,500px 이하에는 990px가 남아 **Task23 IN_PROGRESS**다. 추가 정보 숨김·구역 분할·목표 변경은 하지 않았다.

새 회귀4건을 실패시킨 뒤 관련108건·전체 **2,347건**(웹1,392·UI 도구66), 타입·린트·양쪽 웹 빌드·번들 검사를 통과했다. 5개 폭의 기본/오류/긴 문구, 오류 이동15건·라벨 클릭10건, 두 폭 정정값/이유 이동, 기본 접기 Tab/Shift+Tab650표본의 가림0을 확인했다. 활성 조작 높이 최소44px이며 모든 조작 너비44px나 낭독기 통과를 뜻하지 않는다. 실제 Safari·실기기·최신 시술자 실행은 미완료다.

기존30파일을 보존하고 전용 계획1파일을 추가한 총31파일, HEAD20467a7 유지. 서버 업무 쓰기·자격증명 변경·커밋·푸시 없음. npm test는 Git 제외 API 산출물을 재생성했고 소유 확인된 검수 API만 새 빌드로 재시작했다. 상세는 [밀도 개선 계획](2026-11-09-visit-density-plan.md)과 docs/37_UI_REVIEW_LOCAL.md의 최신 판정을 따른다. 아래는 이전 회차 이력이다.

## 재조회 P3 범위 정리·첫 화면 독립 검수 · 2026-11-09

방문 외 명시 조회는 ‘공통 상담 정보’로 알리고 백그라운드 갱신은 사용자 재조회처럼 알리지 않도록 구분했다. 빈 구분자와 aria-disabled hover 우선 문제를 수정했고, 초점은 빈 곳의 포인터 조작·원래 버튼 재진입 등 가장 최근 의도를 따른다. 새 회귀 6건을 먼저 실패시킨 뒤 보완했고 전체 **2,343건**(웹 1,388·UI 도구 66)·타입·린트·양쪽 웹 빌드·번들 검사가 통과했다. Chrome 360/1440의 hover·빈 곳 클릭·버튼 복귀 6경로도 통과했다.

독립 검수에서는 5개 폭에서 기본 접기 폼의 Tab 65회·Shift+Tab 65회씩 총 650개 초점 표본에 고정 바 가림이 없었다. 첫 주호소 입력칸은 820×1180에서 온전히 보이지만 360×800은 화면 아래, 1440×900은 하단 행동 바에 일부 가린다. 관리자 사용자 화면 1024/1440도 페이지 가로 넘침이 없었다. 따라서 다음 핵심은 작은 재조회 동작의 반복 확장이 아니라 **첫 화면 구성과 높이 목표**다. 높이 1440 기준 **5,038px**, 목표 약3,500px 이하 미달을 유지한다.

Task23 **IN_PROGRESS**. 이번 보완 묶음은 구현·자동·해당 Chrome 확인을 마쳤고 나머지 완료 조건은 docs/37_UI_REVIEW_LOCAL.md의 최신 표로 분리한다. 기존 자료·30파일 미커밋·HEAD 20467a7을 보존했으며 업무 쓰기·자격증명 생성·커밋/푸시 없음. npm test는 Git 제외 API 산출물을 재생성했다. 아래는 이전 회차 이력이다.

## 재조회 상태·충돌/STALE 초점 보완 · 2026-11-09

재조회 진행·성공이 status에 나타나지 않고 STALE 경고/하단 행동 바/충돌 뒤 재조회에서 초점이 BODY로 빠지는 것을 실제 Chrome으로 재현했다. 기존 정보 줄의 status에 진행·성공·실패와 현재 입력 상태를 함께 표시한다. 대기 버튼은 aria-disabled/aria-busy로 초점을 유지하며 재실행을 차단한다. 성공으로 누른 버튼이 사라진 경우에만 정보 줄 상태로 초점을 연결하고, 사용자 초점 이동·경로/인증 변경 뒤에는 개입하지 않는다.

회귀 **14건** 추가, 최종 전체 **2,337건**(웹 1,382·UI 도구 66)·타입·린트·기존/Node true 웹 빌드·번들 검사 통과. Chrome 360/1440의 세 재조회 경로×성공/합성 실패/Shift+Tab 이동 18경로와 768/820/1024 상태 배치 3경로를 확인했다. 중복 GET·서버 업무 쓰기 0건이며 충돌용 PUT은 브라우저에서만 합성 409 응답했다. 이는 실제 서버 충돌/장애나 낭독기 발화 검증이 아니다.

기존 자료·미커밋 변경을 보존했고 총 30파일·HEAD 20467a7 유지, 새 자격증명·커밋·푸시·배포 없음. 루트 npm test는 Git 제외 API 빌드 산출물을 재생성했다. Task23 **IN_PROGRESS**이며 높이 목표·고정 바 잔여·실제 업로드/OS 선택 창·Safari·낭독기·실기기는 남는다. 아래는 이전 회차 이력이다.

## 정보 줄 재조회 버튼 초점 보완 · 2026-11-09

재조회 시작과 동시에 native disabled가 되어 Chrome 초점이 BODY로 빠지는 원인을 확인했다. 정보 줄의 재조회 버튼은 조회 중 aria-disabled/aria-busy로 상태를 표시하고 클릭·Enter·Space 재실행을 막되 Tab 초점을 유지한다. 저장 중 native disabled 잠금은 그대로이며 비동기 완료 후 초점을 강제로 복원하지 않아 사용자가 다른 곳으로 옮긴 초점을 빼앗지 않는다.

회귀 4건 추가(의도한 실패 2건·기존 보호 2건), 최종 전체 **2,323건**(웹 1,368·UI 도구 66)·타입·린트·기존/Node true 웹 빌드·번들 검사·공백 검사 통과. 실제 Chrome 5개 폭 clean/dirty 10경로에서 재조회 버튼 초점 유지와 해시 비재실행·접기 계약을 확인했다. 기존 미커밋 26파일을 보존하고 ContextBar·workspaceReview 2파일을 더해 총 28파일, HEAD 20467a7·커밋/푸시 없음이다.

Task23 **IN_PROGRESS**. 높이 5,038px/목표 미달, 고정 바·첫 화면 행동의 남은 범위, OS 선택 창·카메라·실제 업로드 성공, Safari·낭독기·실기기는 여전히 남는다. 아래는 이번 보완 전까지의 기록이다.

## 재조회 해시 P3 보완·파일 확인 창 검수 · 2026-11-09

독립 검토의 재조회 해시 재실행을 자동 회귀와 실제 Chrome에서 재현한 뒤, 최초/명시적 해시 이동이 데이터 도착을 기다릴 때만 이어가도록 보완했다. 같은 문서 저장·충돌·권한·payload 계약은 변경하지 않았다. 재조회로 새 초안을 적용하면 기본 접기를 복원하고, 미저장/충돌 초안의 접기 선택은 유지하며 명시 재시작에서만 초기화한다.

새 회귀 4건, 전체 **2,319건**(웹 1,364·UI 도구 66)·타입·린트·기존/Node true 웹 빌드·번들 검사 통과. 실제 Chrome 5개 폭·변경 유무 10경로에서 이전 해시를 다시 열거나 초점을 옮기지 않는 것을 확인했고, 360/1440의 명시 취소·동일 해시 반복 이동도 유지했다. 360/1440 파일 확인 창은 합성 목록과 고정 이미지로 취소·재선택·교체·삭제 대상·키보드·초점 복귀를 확인했다. 삭제 확정 2건은 서버 전 차단했으며 서버 업무 쓰기는 0건이다.

재조회 버튼의 로딩 중 disabled 전환에 따른 Chrome BODY 초점은 별도 잔여 항목이다. OS 파일 선택 창·실제 카메라·실제 업로드 성공·Safari·낭독기·실기기는 통과로 표시하지 않는다. 1440px 높이 5,038px/목표 3,000~3,500px 미달도 유지한다. Task23 **IN_PROGRESS**, 26파일 미커밋·HEAD 20467a7 유지. 아래는 이전 회차 이력이다.

## 일반 라벨 배치 개선·독립 검토 준비 · 2026-11-09

방문 폼의 일반 라벨만 자연스러운 한 줄 흐름으로 바꾸고 좁으면 줄바꿈하게 했다. 문항 코드·필수 표시·입력 연결·오류 설명을 보존했으며, 체크 행·정정값·원답·안전정보 접기 정책은 바꾸지 않았다. 여백 축소나 추가 숨김은 적용하지 않았다.

회귀 4건 추가, 최종 전체 **2,315건**(웹 1,360·UI 도구 66)·타입·린트·기존/Node true 빌드·번들 검사 통과. 실제 Chrome 5개 폭의 기본/오류 배치·긴 라벨 줄바꿈, 오류 이동 15건·코드/필수 클릭 10건과 360/1440의 정정 라벨·이유 오류 이동을 확인했다. 가로 넘침 0·활성 조작 최소 높이 44px·원답/안전 상태 유지, 서버 업무 쓰기 0건이다.

1440px 높이는 5,263→**5,038px**(225px 감소), 360px는 7,796→7,295px다. 목표 3,000~3,500px에는 미달이며 Safari·낭독기·실기기·파일 확인 창 등 잔여를 유지한다. 전체 미커밋 변경의 독립 검토 요청문을 `2026-11-09-ui-review-request.md`에 준비했으며 직접 외부 전달하지 않았다. Task23 IN_PROGRESS, 총 26파일 미커밋·HEAD 20467a7 유지. 아래 수치는 각 이전 회차 이력이다.

## 변경 취소 초점 복귀 보완 · 2026-11-09

변경 취소 후 버튼 비활성화·충돌 비교 버튼 제거로 초점이 BODY로 빠지는 문제를 보완했다. 명시 재시작이 실제 적용된 뒤에만 하단 상태 문구로 초점을 옮기고 모바일 더보기를 닫는다. 저장 성공·조회에서는 초점을 옮기지 않으며 저장값·접기 초기화·권한 계약은 유지한다.

회귀 6건 추가, 전체 **2,311건**(웹 1,356·UI 도구 66)·타입·린트·기존/Node true 빌드·번들 검사 통과. 실제 Chrome 360/768/1440의 클릭·Enter·Space 취소 9경로에서 상태 초점·다음 Tab·모바일 메뉴 닫힘을 확인했다. 5개 폭 배치, 서버 업무 쓰기 0건과 A/B/C·원답 보존도 재확인했다. Safari·낭독기·실기기 통과를 주장하지 않는다.

현재 1440px 높이는 5,263px로 목표 미달이다. 제품에 반영하지 않은 1440px CSS 실험에서는 라벨 한 줄 배치 5,038px, 여백 조정 포함 4,826px였으며 여전히 목표 3,500px에 부족하다. 안전정보를 더 숨기거나 목표를 임의로 낮추지 않았다. 다음은 좁은 폭·오류 상태까지 검증한 작은 배치 개선과 큰 구조 변경을 구분해 검토한다. Task23 IN_PROGRESS, 총 25파일 미커밋·HEAD 20467a7 유지. 아래 기록은 각 회차 당시 이력이다.

## 승인 후 환경 재개·P3 Chrome 재검증 · 2026-11-09

사용자 승인 후 OrbStack을 한 번 시작했다. 설정에 따라 기존 Supabase 11개가 자동 재개됐으며 이를 수동으로 조작하지 않았다. 소유·ID·포트·볼륨·TLS를 확인한 기존 검수 PG/S3 두 개만 명시적으로 재개했다. 원본 컨테이너 30개·볼륨 24개·태그 20개와 기본 bridge를 제외한 네트워크 ID 6개를 보존했다. Docker 기본 bridge ID는 과거 기록과 달라 별도 기록했으며 네트워크 생성·삭제·설정 변경은 하지 않았다.

실제 격리 Chrome 관리자 화면에서 360/1440px 같은 해시 3회 반복, 초점 없는 합성 클릭의 항목·정정값 보존, 명시 변경 취소의 기본 접기 복원을 확인했다. 5개 폭 기본 배치의 가로 넘침은 없고 활성 조작 높이는 최소 44px이다(모든 조작 너비가 44px라는 뜻은 아니다). 1440px 방문 높이를 새로 측정한 결과 5,263px로 목표는 여전히 미달이다. 저장 성공 후 접기 유지는 합성 통합 테스트 증거이며 실제 서버 저장은 하지 않았다.

제품 코드는 직전 전체 2,305건·타입·린트·양쪽 빌드 통과 시점과 동일하다. 이번 서버 업무 쓰기·자격증명 생성/재설정은 0건이며 A/B/C·원답·사용자 상태 보존을 DB에서 재확인했다. 변경 취소 뒤 초점이 body로 돌아가는 동작은 잔여 접근성 항목으로 기록한다. Safari·낭독기·실기기·파일 확인 창 등 남은 범위를 완료로 처리하지 않는다. Task23 IN_PROGRESS, 총 23파일 미커밋·HEAD 20467a7 유지. 아래 차단 기록은 승인 전 회차의 이력이다.

## 2026-11-09 P3 후속 보완

초점 없는 항목 이동·같은 해시 재클릭·저장 후 접기 유지 P3를 실패 회귀 후 보완했다. 입력 resetKey와 주제 reset 신호를 분리하며 명시 재시작/새 문서는 초기화한다. 전체2,305건·타입·린트·기존/Node 빌드 통과. 실제 앱 Chrome 재검증은 OrbStack Stopped/Docker 소켓 부재로 차단돼 전체 시작·자원 변경은 하지 않았다. 이전5,263px을 새 실측으로 적지 않는다. Task23 IN_PROGRESS. 상세는 docs/37_UI_REVIEW_LOCAL.md의 최신 기록을 따른다.


## 2026-11-09 주제별 접기 보완 결과

사용자가 안전정보 주제별 접기·미확인/주의 필수 상태 상시 표시를 승인했다. [전용 계획](2026-11-09-confirmation-topics-plan.md)대로 구현했고 실제 Chrome 다중 폭·키보드/오류/기존 원답 링크·정정 캐시와 전체2,297건·타입·린트·기존/Node 빌드를 검증했다. 기존 입력/저장/임상 기준은 유지한다. 현재1440 방문 높이5,263px로 목표3,000~3,500px은 미달이다. Task23 4단계와 전체 UI 검수는 계속 IN_PROGRESS. 이번 새 브라우저 증거는 관리자 계정이며 시술자 재로그인·Safari·낭독기·실기기 검증은 아니다. 파일 확인 창·소수 경계·첫 화면/전체 가림·실기기 등 잔여 기준을 유지한다. 상세는 [검수 기록](../37_UI_REVIEW_LOCAL.md#안전정보-주제별-접기-검수--2026-11-09)을 따른다. 아래 이전 회차의 추가 접기 미승인 문구와5,814px 수치는 당시 이력이다.


> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 승인된 설계([재설계 문서](2026-10-16-ui-flow-layout-redesign.md))대로 직원 홈·상담 작업 공간(6단계)·목록·환자 질문지·관리자 화면을 재구성하고, 설계에 포함된 API 4개(단계 진행 요약, 작업함 건수, 관리 확인 필요 건수, QR 촬영 진입)를 추가한다.

**Architecture:** 화면은 `apps/web`의 Vue 3 컴포넌트를 공통 부품(입력·선택·패널·확인 대화상자·상태 배지) 위에 다시 배치한다. 서버는 런타임 중립 `packages/api-core`에 경로·서비스를 추가하고 계약은 `packages/contracts`에 둔다. 단계 진행 요약·관리 확인 필요는 **기존 서비스를 조합**해 새 SQL 없이 만들고, 작업함 건수만 상담 저장소 포트에 집계 메서드를 추가해 Railway 전환 후 PostgreSQL 어댑터에 구현한다. 권한 판단은 모두 기존 서비스가 그대로 수행한다.

**Tech Stack:** TypeScript 6, Vue 3.5 + Vue Router 5 + Pinia 4, PrimeVue 4.5.5 + OUTFOOT 토큰(`apps/web/src/styles/global.css`), Zod 4, Vitest 5 + @vue/test-utils 2.5, Node 24(로컬 검증 기준). QR 생성 라이브러리 1개 추가(Task 17에서 라이선스·버전 확인 후 결정).

**Spec:** `docs/plans/2026-10-16-ui-flow-layout-redesign.md` (2026-10-16 사용자 승인. API 4항목 포함. 착수: D32 Railway 전환 완료 후)

## Global Constraints

- 착수 조건: D32 Railway 전환이 **로컬 통합(M06)까지 완료**된 뒤. 원격 검증 환경 배포(M07/T18A)와 그 뒤의 원격 업무 흐름·고객 중간 검수(T17·T04B) 전에 끝내는 것을 권장(새 화면으로 고객 검토). 2026-10-18 기준 M06 DONE·M07 TODO. 정확한 착수 시점은 사용자 확인.
- 권한·원본 보존·버전 충돌(409)·결과 불명 시 입력 고정·최종확정 조건·D25~D32 결정을 바꾸지 않는다(설계 10절 목록).
- 질문 문구·선택지·주의 후보 기준·동의 문구를 바꾸지 않는다(O03·O04·O05·O07). 관리자 최종확정 불가(O11), 자동 재배정 없음(P38).
- 화면 문구에 결정·작업 코드(`O\d\d`, `P\d\d`, `T\d\d`), 시스템 용어(`업무 DB`, `API`, `Auth`, `SUMMARY_ONLY`, `CURRENT`, `STALE`)를 쓰지 않는다. 기술 정보는 `<details data-tech>` 접힘 영역의 본문 안에서만(summary 문구도 규칙 적용).
- 상태 색: 회색=대기, 청록=진행, 초록=완료, 주황=사람이 확인할 것, 빨강=오류·위험, 점선 중립=판정 불가. 모든 상태에 글자를 함께 표시.
- 조작 영역 44px 이상(환자 질문지 48px), `:focus-visible` 3px 청록 유지, 대표 버튼은 화면·패널마다 1개.
- 모달(기존 `UiDialog`·`UiConfirmDialog`·`UiSidePanel`)은 모두 `#app` 밖의 공통 모달 층(`#modal-root`)에만 렌더하고, 맨 위 모달만 키보드·포인터로 조작합니다(Task 4·7, 최종 검토 R1). 표시 순서(z-index)·inert·키 처리·테스트의 최상위 판단은 DOM 순서가 아니라 모달 순서 하나를 기준으로 합니다(재검토 N1).
- 반응형 경계: `>=1280px` 3열 작업 공간 / `1024~1279px` 가로 단계 막대 + 요약 패널 / `768~1023px` 같은 구조·표 압축 / `<=767px` 한 열·단계 선택 메뉴·카드 목록. 경계는 `(width >= Npx)` 범위 문법으로 한 경계만 사용.
- 기기별 대상(2026-10-20 사용자 결정, 설계 2·5·8절): 위 네 구간을 모두 맞추는 것은 **시술자 화면**입니다. 태블릿은 `768~1023px` 구간이며 **세로 820px**을 기준 폭으로 확인합니다(글자 붙은 메뉴 막대 72px·6칸 단계 막대·한 열 본문, Task 10). **관리자 화면**(관리 메뉴 3개·관리자 홈의 ‘관리 확인 필요’ 카드)은 PC 최적화로, `<768px` 카드 전환·아래 필터 패널을 만들지 않고 표는 자기 영역 안에서만 가로 스크롤합니다(Task 19·22).
- 사진 올리기 행동은 화면 폭이 아니라 **입력 방식**으로 고릅니다(설계 2·9절): 터치 기기 `(hover: none) and (pointer: coarse)`는 `[사진 촬영]`·`[이미지 업로드]`, 그 밖(PC)은 `[이미지 업로드]`·`[휴대폰으로 촬영 (QR)]`. 판별은 `useTouchInput()`(Task 13) 하나로만 하고, 컴포넌트가 각자 `matchMedia`·사용자 에이전트로 추측하지 않습니다.
- 디자인 캔버스 시안(설계 15절)은 확인용 정적 시안입니다. 시안의 가상 예시 이름(김서연 등)·주소는 코드·테스트에 옮기지 않고 테스트는 기존 합성 자료(‘합성 환자 다’ 등)를 씁니다. 시안에서 숨긴 검수 환경 띠·‘합성 mock’ 표시는 실제 앱에서 그대로 표시합니다(Task 5·14).
- 새 패키지는 공식 문서·라이선스·호환성 확인 후 루트 lockfile 1개에 반영(AGENTS.md). 커밋·푸시는 사용자 요청 시에만. 현재 협업은 Codex 구현·Claude 검토(사용자 변경 결정, 동시 수정 금지). 이전 Claude 실행 기록은 당시 증거로 보존.
- 완료 확인: 시술자 화면 360·768·820·1024·1440, 관리자 화면 1024·1440 캡처를 설계·시안과 비교, 1440·820·360 첫 화면에 첫 할 일, 방문상담 1440 높이 약 3,500px 이하, 페이지 전체 가로 스크롤 없음(2026-10-20 갱신).

## Review Focus

1. **작업별 권한(2026-10-18 Codex 지적 3)** — 화면은 작업마다 서버 권한값으로만 행동을 보이거나 감춥니다: 방문 저장 `work.permissions.canSave`, 파일 변경 `media.canEdit`, 분석 요청 `jobs.canRequest`, 최종결과 작성·확정 `finalReports.canEdit`. 관리자는 방문 저장·파일 변경이 허용되고(docs/03 권한표·D30) 최종결과 작성·확정만 불가(O11)이며, 담당 외 시술자는 모두 조회 전용입니다. → Task 10·13·15에 ‘관리자 방문 저장 가능’, ‘관리자 파일 변경 가능’, ‘관리자 최종확정 불가’, ‘담당 외 시술자 전부 조회 전용’ 사례를 각각 테스트로 고정.
2. **원답 없는 상담·미지원 질문지 버전(최종 검토 R4)** — 목록·작업함·환자 회차 행은 건수(`safetyFlagCount`)만 받고, 현재 서버는 미제출과 미지원 버전 모두 `null`을 보내므로 사유를 붙이지 않고 중립 ‘판정 불가’로만 표시합니다. 사유는 서버가 보낸 제출 원답(`work.submission`)이 있는 상담 작업 공간(정보 줄·요약 패널)에서만 구분합니다: 제출 없음 ‘판정 불가 · 원답 없음’, 제출은 있으나 정의 버전 미지원 ‘판정 불가 · 지원하지 않는 질문지’(방문 입력 비활성 + 링크 관리 안내). → Task 2(목록 5사례 + 작업 공간 3사례)·Task 10·Task 19에 테스트.
3. **저장하지 않은 변경이 있는 채 단계 목록·홈·로그아웃으로 이동** — 기존 이탈 확인 대화상자가 그대로 열려야 함(단계 이동도 라우터 이동). 작업 공간은 단계 경로마다 새로 마운트하므로, **다른 단계에서 방문상담으로 이동한 뒤** 편집·저장·이동하는 경우도 같은 보호를 받아야 합니다(최종 검토 R2). → Task 10에 테스트 추가.
4. **1024/1280 경계 폭(1023.5px·1279.5px 등)** — 단계 목록과 가로 막대가 동시에 보이거나 둘 다 숨지 않아야 함. → Task 10에 테스트 추가(클래스 기준) + Task 23 캡처.
5. **PC와 휴대폰(QR)에서 같은 상담의 파일을 동시에 바꿀 때** — PC 화면은 ‘목록 다시 확인’ 후 반영, 버전 충돌은 기존 409 안내로 표시하고 덮어쓰지 않음. → Task 13·17에 테스트 추가.
6. **입력 방식 판별이 작업 중에 바뀔 때(2026-10-20)** — 태블릿에 키보드·트랙패드를 붙이거나 떼면 `(hover: none) and (pointer: coarse)` 결과가 바뀝니다. 버튼 구성은 즉시 따라 바뀌되, 이미 고른 파일의 **올리기 전 확인 창은 그대로 남고 확인 전 전송은 0회**여야 합니다(확인 여부는 고른 순간에 정해짐). PC로 판별된 기기에서도 `[이미지 업로드]`로 올리기는 막히지 않습니다. → 테스트 담당을 둘로 나눕니다(V3-B): **Task 13** — 입력 방식 판별·변경 구독·언마운트 시 해제(`useTouchInput.test.ts`), 기기별 버튼·입력 구성(`MediaSlotCard.test.ts`), 판별 변경 시 카드 행동 전환(`MediaPanel.test.ts` ‘판별값에 따라 카드의 행동을 바꾸고…’). **Task 17 Step 4a** — 고른 순간의 확인 여부 고정, 판별이 바뀐 뒤에도 후보·확인 창 유지, 확인 전 전송 0회(`MediaPanel.test.ts` 터치 ④ 두 사례). Task 13은 확인 창을 만들지 않으며, 같은 검사를 두 Task에서 중복해 완료 처리하지 않습니다.

---

## 최종 검토 보완 기록 (R1~R7, 2026-10-19)

Codex 최종 검토의 지적 7건을 보완했습니다. 이전 ‘재검토 F1~F11’과 구분하려고 R 번호를 씁니다. 모두 **아직 구현하지 않은 계획의 결함·누락**이며 현재 서비스에서 장애가 난 것은 아닙니다. 이 보완은 새 업무 정책 승인이나 구현 착수 승인이 아닙니다.

| 번호 | 보완 내용 | 위치 |
| --- | --- | --- |
| R1 | 모든 모달을 `#app` 밖 공통 모달 층에 Teleport하고, 모달마다 층(`.modal-layer`)을 따로 둡니다. 배경 `#app`과 아래 층은 inert, 맨 위 층만 조작. 닫은 뒤 아래 층 inert 해제가 반영된 다음 초점 복귀. 기존 `UiDialog`도 같은 층으로 옮기고 `persistent` 의미 유지 | Task 4(공통 모달 층·`UiDialog`·`UiConfirmDialog`), Task 7(`UiSidePanel`), 테스트 하네스 5, Task 23 |
| R2 | 작업 공간은 **단계 경로마다 재마운트**(현행 `ConsultationWorkPanel :key="route.path"`와 같음). 편집 상태·진행 요청·이동 보호는 그 경로 인스턴스가 소유하며, ‘한 번 만들어 재사용’ 방식은 쓰지 않습니다 | Task 10 ‘편집기의 수명과 이동 보호’ |
| R3 | `ConfirmationItem`에 확인 메모 입력을 둡니다. 원답대로 확인·값 정정 모두 입력 가능, 주의 후보 항목을 확인할 때만 필수(현행 `validateVisitPayload`와 같은 기준). 정정 이유와 별개 | Task 12 |
| R4 | 목록은 `null` 건수를 중립 ‘판정 불가’로만 표시, 사유는 작업 공간에서 `work.submission`으로만 구분 | Task 2·10·19, Review Focus 2 |
| R5 | 입력 ID는 현행 접두사(`visit-`·`additional-`·`confirmed-`, 확인 칸 `confirm-reason-`·`confirm-note-`)를 유지하고 오류 요약은 오류 키별로 해당 영역의 ID로 연결 | Task 6(그룹 부품 `id`), Task 12 |
| R6 | `UiScoreSelect`·단일 `UiChoiceGroup`에 `clearable`(‘선택 해제’)을 두어 현행 `select`의 ‘선택하지 않음’과 같은 해제 가능성을 유지. 0은 유효값, `undefined`가 미입력 | Task 6·12·20 |
| R7 | Teleport되는 패널·확인 창·기존 `UiDialog`를 찾는 테스트는 모두 `bodyGet`·`bodyFind`·`bodyButton`으로, 기존 소비 테스트도 같은 규칙으로 옮김. Teleport를 끄거나 stub하지 않음 | 테스트 하네스 5, Task 4·7·10·13·15·17·22 |

## 재검토 보완 기록 (N1~N3, 2026-10-19)

R1~R7 보완분에 대한 Codex 재검토(판정 ‘수정 후 착수’, R2·R4·R5·R6 해소)에서 남은 3건입니다. R·F 기록과 구분하려고 N 번호를 씁니다. 모두 **아직 구현하지 않은 계획 코드의 결함**이며 현재 서비스의 장애가 아닙니다. 이 보완은 문서 보완이며 구현 착수 승인이나 최종 승인이 아닙니다(Codex 재검토 대기).

| 번호 | 남은 문제(재검토) | 보완 | 위치 |
| --- | --- | --- | --- |
| N1 (R1·R7) | 모든 층이 같은 z-index라 ‘DOM의 마지막 층 = 마지막에 연 층’을 가정. 미리 마운트된 `UiSidePanel`은 닫혀 있어도 Teleport 위치가 먼저 정해져, 형제 패널을 B → A로 열면 논리 최상위(A)와 DOM 마지막(B, inert)이 어긋나고 `bodyButton`도 B를 고름 | `modalLayerAttrs(id)`가 층마다 `z-index = 50 + 모달 순서 깊이`·`data-modal-depth`·`inert`를 함께 줌. `bodyButton`은 깊이가 가장 큰 층(`topModalLayer()`)에서 고름. 표시·inert·키 처리·테스트 도우미가 같은 모달 순서를 기준으로 함. `restoreFocus`는 돌아갈 요소가 inert·분리 상태면 남은 최상위 층으로 | Task 4(`modalStack.ts`·층 CSS·`UiDialog`·`UiConfirmDialog`), Task 7(`UiSidePanel`·형제 패널 회귀 3건), 테스트 하네스 `dom.ts`, Task 23 ⑥ |
| N2 (R3) | 필수 표시를 `draftCautions.includes(field.question)`으로 계산해 `C07_DETAIL`·`C10_DETAIL`까지 필수로 표시했으나 검증기는 확인 항목 ID(`flagIds.has(id)`)로 판단 | 필수 판정만 `draftCautions.includes(field.id)`로. 펼침·정렬·출처 표시는 `field.question` 그대로 | Task 12(인터페이스·`ConnectedVisitForm` 코드·회귀 2건), 설계 6절 ③ |
| N3 (R1) | 처리 중(`busy`)에는 버튼이 모두 비활성이라 Tab 처리 후보가 0개일 때 기본 Tab 동작을 막지 않음 | 패널에 `tabindex="-1"`, 후보 0개면 Tab·Shift+Tab을 막고 패널에 초점. 초점이 있던 버튼이 비활성화되면 패널로, 처리가 끝나면 취소 버튼으로. 처리 중 Esc·취소로 닫지 않는 계약과 맨 위 층만 키 처리하는 규칙 유지 | Task 4(`UiConfirmDialog`·테스트 2건·아래 층 키 무시 1건), Task 23 ⑦ |

## 재검토 보완 기록 (N4·N5, 2026-10-19) — 보완 완료, 재검토 대기

N1~N3 보완분에 대한 Codex 재검토(판정 ‘수정 후 착수’: N2 해소, N3 원래 결함 해소, R1 부분 해소, R3·R7 해소, R2·R4·R5·R6 회귀 없음)에서 남은 2건과 Task 23⑥ 증거 구분입니다. N1~N3·R1~R7·F1~F11 기록은 그대로 두고 후속 보완으로 잇습니다. 모두 **아직 구현하지 않은 계획 코드·검증 절차의 결함**이며 현재 서비스의 장애가 아닙니다. Codex 승인이나 구현 착수 승인이 아닙니다.

| 번호 | 남은 문제(재검토) | 보완 | 위치 |
| --- | --- | --- | --- |
| N4 (N1의 후속) | `closeModal`이 ‘순서에 없음’과 ‘뺐지만 돌아갈 곳 없음’을 모두 `null`로 돌려, `restoreFocus`가 무조건 남은 최상위로 초점을 옮김. 위 층 입력 중 아래 층을 닫거나, 처음부터 닫혀 있던 형제 패널이 언마운트될 때 입력 초점이 패널로 이동(입력 손실은 없음) | `closeModal`은 순서에 없으면 `null`, 뺐으면 `{ returnFocus }`. `restoreFocus`는 `null`이면 아무것도 안 하고, nextTick 뒤 ① 현재 초점이 조작 가능한 위치면 보존 ② 연 버튼이 조작 가능하면 복귀 ③ 아니면 모달 순서의 최상위 층(`data-modal-depth` 최대)으로. 세 소비처 호출 형태는 그대로 | Task 4(`modalStack.ts`·인터페이스·중복 정리 회귀 1건), Task 7(형제·중첩 회귀 3건), 설계 9절 |
| N5 (N3의 후속) | Task 23⑦이 ‘보류 → 실패 → 같은 창에서 정상 Tab → 취소로 닫기’였으나, 현행 삭제 처리는 네트워크·5xx면 결과 불명 대기(취소 비활성·‘닫고 나중에 확인’), 4xx면 창이 닫힘 | ⑦을 ⑦-1 일반 Tab 순환 / ⑦-2(선택) 409로 창 닫힘 / ⑦-3 처리 중 초점 → 네트워크 실패 → 대기 유지·재확인·종료로 분리. 가로채기 설치 시점·미전송 증거·대기 상태 정리 방법 명시. Task 22에 현행 대기 조건(`AdminRecordsPanel.vue:81`) 이전 규칙과 회귀 2건, `UiConfirmDialog`에 `cancelDisabled`(기본 false) 추가 | Task 23 ‘모달 층 실제 브라우저 절차’, Task 22, Task 4(`UiConfirmDialog`·테스트 1건) |
| ⑥ 증거 구분 | 형제 패널 역순은 부품 검사로 타당하나 ‘요약 패널 → 내부 QR’ 설명만으로 실제 역순이 보장되지 않음 | (가) 부품 검사·(나) 실제 화면 검사·(다) 저장소 밖 검증 전용 하네스로 구분. DOM 순서·깊이를 먼저 기록하고 역순이 성립할 때만 역순 화면 검사로 기록 | Task 23 ‘모달 층 실제 브라우저 절차’ ⑥, Task 7 주석 |

**Task 23 실행 전 문서 정합성 보완(2026-10-19)** — 최종 검토(‘바로 착수’)의 P3 문서 충돌 2건입니다. 코드 결함이나 서비스 장애 수정이 아닙니다. ① Task 23 ‘모달 층(실제 브라우저)’ 표의 ‘취소로만 닫고’ 문장을 상세 ⑦ 절차와 맞춤(일반 검사 `취소`·Esc / ⑦-2 서버 미전송 409 오류 대역 / ⑦-3 `[닫고 나중에 확인]`). ② ⑦ 종료에서 차단 중 로그아웃을 빼고(Node 로그아웃은 `POST /api/v1/auth/logout`이라 변경 요청 차단 규칙과 충돌), ‘⑦ 종료 절차’ 7단계로 정리. 미전송 증거 문장도 409 `fulfillRequest`와 일치하게 고침.

## 사용자 결정 반영 기록 (U1~U5, 2026-10-20~21) — 반영 완료, 재검토 대기

디자인 캔버스 시안(설계 15절)을 검토한 사용자 결정 5건입니다. 앞의 R·N 기록은 그대로 두고 잇습니다. 화면 배치·버튼 구성·표시 문구를 바꾸며 권한·업무 규칙·서버 계약·원본 보존 규칙은 바꾸지 않습니다. U5의 신규 합성 초안 문구 1건은 Task 5·V3-A에 한정합니다. 새 패키지도 없습니다. 이 기록은 구현 착수 승인이 아닙니다.

| 번호 | 사용자 결정 | 계획 반영 | 위치 |
| --- | --- | --- | --- |
| U1 | 시술자 화면은 PC·휴대폰에 더해 **태블릿**도 대응(세로 820px 우선) | `768~1023px`: 글자 붙은 메뉴 막대 72px(모든 직원 화면), 6칸 단계 막대(짧은 이름 + 상태 글자), 한 열 본문, 요약·주의 오른쪽 패널, 한 줄 하단 행동 바, ⑥ 미리보기를 작성 칸 아래로. 홈 작업함 3열, 목록 4열 압축 표 | Global Constraints, Task 8(`shortLabel`), Task 10, Task 15, Task 18, Task 19, Task 23(820×1180) |
| U2 | **관리자 화면은 PC 최적화** | 관리 메뉴 3개는 `DataList :cards="false"`(카드 전환 없음, 표 영역 안 가로 스크롤)·`FilterBar more-layout="inline"`(아래 패널 없음). 캡처 비교는 1024·1440만. 관리자가 여는 홈·상담·환자 화면은 시술자와 같은 반응형 | Global Constraints, Task 19, Task 22, Task 23 |
| U3 | 발도장·사진 올리기: **휴대폰·태블릿은 사진 촬영 + 이미지 업로드, PC는 이미지 업로드 + QR** | 입력 방식 판별 `useTouchInput()`(Task 10의 `useMediaQuery` 위). `MediaSlotCard`에 `touch`·`qr` 속성: 터치는 `capture="environment"` 입력과 일반 입력 두 개, PC는 일반 입력 + QR. 두 입력 모두 `accept="image/jpeg,image/png,image/webp"`. 올리기 전 확인은 촬영 화면과 **터치 기기의 ④**에 적용(PC ④는 현행대로 바로 진행). QR 버튼(요약 패널·촬영 요약 카드·카드)은 PC에서만, 터치 기기는 ④ 이동 링크 | Global Constraints, Review Focus 6, Task 12·13·17·18·23 |
| U4 | 시안 예시 자료는 실제처럼(‘합성 환자’ 같은 말 없이), 검수 환경 띠·mock 표시는 **시안에서만** 숨김 | 시안 자료를 코드·테스트에 옮기지 않음. 실제 앱의 띠·‘합성 mock’ 표시·합성 테스트 자료 유지 | Global Constraints, 설계 2·9·15절 |
| U5 (2026-10-21) | 사용자 유형은 **시술자·관리자·환자**뿐 — 화면에 ‘직원’이라는 말이 없어야 함(감사 기록 ‘직원 업무’ 지적) | 감사 빠른 분류 ‘직원 업무’ → ‘시술자·관리자 업무’(조건 `actorType: "STAFF"` 그대로 — 현행 감사 계약에는 시술자/관리자를 나누는 조건이 없음). 문구 검사기에 ‘직원’ 추가(템플릿 + 스크립트·라벨 문자열), 현행 화면 문구 교체 목록. 문서·코드의 내부 용어 `STAFF`·‘직원 화면’은 유지 | Task 5, Task 17, Task 22, 설계 2·8·9·15절 |

## U1~U5 재검토 보완 기록 (V1~V3, 2026-10-22) — 보완 완료, 재검토 대기

U1~U5 반영분에 대한 Codex 재검토에서 확인된 3건입니다. 앞의 R·F·N·U 기록은 그대로 두고 잇습니다. 모두 **아직 구현하지 않은 계획의 테스트·검수 기준·작업 책임 설명의 결함**이며 실제 서비스 장애 수정이 아니고, Codex의 최종 승인도 아닙니다. 설계 문서·제품 코드·테스트·설정은 바꾸지 않았습니다.

| 번호 | 지적 | 보완 | 위치 |
| --- | --- | --- | --- |
| V1 (P2) | 조회 전용 촬영 화면 테스트가 화면 전체 문자열에 `/사진 촬영\|이미지 업로드/`가 없기를 요구했으나, 같은 Task가 요구하는 제목 “환자 · 회차 · 발도장·사진 촬영”의 ‘사진 촬영’과 겹쳐 올리기 행동을 정확히 숨겨도 실패 | 문자열 부정 검사를 없애고 정확한 버튼 이름(`사진 촬영`·`이미지 업로드`·`휴대폰으로 촬영 (QR)`)과 Task 13 선택자(`capture-input`·`upload-input`, 조회 전용은 모든 `input[type="file"]`)로 셈. 터치·PC × 편집 가능·조회 전용 4사례를 하나의 표로 정리(편집 가능 사례가 선택자의 대조군). 제목은 `h1[data-test="capture-title"]`로 조회 전용에서도 유지 확인. 제목 문구·`canEdit` 기준은 바꾸지 않음 | Task 17 Step 2(`CapturePage.test.ts`), Step 4(`capture-title`) |
| V2 (P3) | Task 23 ‘입력 방식’ 행이 ④·요약 패널·촬영 요약 카드 모두에 `[사진 촬영]`·`[이미지 업로드]`를 요구했으나, 요약 두 곳은 업로드 입력이 아니라 ④ 이동 링크(터치)·QR 진입(PC)을 두는 설계 | 화면별 기준으로 분리: ④ 올리기 가능한 카드 / 요약 패널 / 촬영 요약 카드 / 촬영 전용 화면. 행동 표시는 기존 조건(파일 유무·서버 권한값)을 따름. 단일 판별 조건·실제 `matchMedia` 값 기록·‘미검증’ 규칙, 촬영 화면은 기기와 관계없이 확인, ④는 고른 순간 터치일 때만 확인, 후보·확인 창 유지를 그대로 두고, 쓰기 없이 확인하도록 PC ④ 파일 선택은 브라우저 검수에서 제외(단위 테스트로 확인). 요약 패널에 업로드 기능을 추가하지 않음 | Task 23 Step 2 표 ‘입력 방식(U3, V2 화면별 기준)’ |
| V3-A (P3) | 실행 순서 설명이 “서버 변경은 Task 9·16·21뿐”, “Task 5는 서버가 아니라 Node 웹 빌드 설정”이라 했으나 U5에서 Task 5에 api-core 합성 초안 문구 변경이 추가됨 | Task 5의 서버 쪽 변경을 신규 합성 결과 문구 1건과 그 테스트 기대값으로 한정한 예외로 명시. 저장된 AI 원본·결과·해시·확정본 불변, 계약·권한·업무 규칙·SQL 추가 없음, Task 9·16·21 책임과 Node 웹 빌드 설정 유지 | ‘실행 순서와 의존 관계’ |
| V3-B (P3) | Review Focus 6이 “Task 13에 테스트 추가”로만 연결됐으나 확인 창 관련 검사는 Task 17 Step 4a에 있음 | Task 13(판별·구독 해제·버튼 구성 전환)과 Task 17 Step 4a(고른 순간 확인 여부 고정·후보/확인 창 유지·확인 전 전송 0회)로 나눠 연결. Task 17 Step 4a 테스트에 있던 버튼 구성 검사 한 줄은 Task 13 검사와 중복이라 주석으로 바꿈 | Review Focus 6, Task 17 Step 4a(`MediaPanel.test.ts` 터치 ④ 사례) |

검증 구분(V1~V3): ① **계획 원문 실행** — 없음(대상 컴포넌트·테스트 파일이 아직 없어 계획의 Vitest 사례는 실행할 수 없음). ② **검증용 대역** — 기존 설치 패키지(JSDOM)로 파일 없이 메모리에서: 옛 정규식이 제목 문자열과 겹치는 것을 문자열로 재현하고, 새 검사 논리(정확한 버튼 이름·입력 선택자·제목 선택자)를 4사례 DOM 대역과 일부러 틀리게 만든 대역(조회 전용인데 버튼이 남은 경우 등)에 적용해 기대대로 통과·실패하는지 확인. 실제 컴포넌트 테스트 통과로 기록하지 않습니다. ③ **추가 하네스** — 없음.

## Task 23 검증 절차 분리 기록 (V4, 2026-10-22) — 보완 완료, 재검토 대기

V1~V3 재검토(판정 ‘바로 착수’, V1·V2·V3-A·V3-B 해소) 뒤 남은 P3 문서 경계 1건입니다. **검증 절차의 분리**이며 코드 결함 수정·서비스 장애 수정·운영 승인이 아닙니다. 설계 문서·제품 코드·테스트·설정은 바꾸지 않았습니다.

| 번호 | 지적 | 보완 | 위치 |
| --- | --- | --- | --- |
| V4 (P3) | Task 23 Step 2는 ‘폭별 캡처 비교(조회만)’이고 Task 0의 쓰기 차단을 재사용하는데, 같은 표의 ‘휴대폰 촬영(실기기)’·‘태블릿(실기기)’ 행이 실제 업로드를 요구함. 그대로면 차단 때문에 업로드를 검증하지 못하거나, 차단을 풀어 기준선 자료를 바꿀 수 있음 | Step 2 머리에 쓰기 차단 유지(업로드 예약·전송·완료 경로 포함, 풀지 않음)를 명시. ‘입력 방식’ 행은 선택 → 미리보기·대상 확인 → 취소까지와 업로드 요청 0건 증거로 한정(PC ④ 선택 제외 유지). 실기기 두 행은 조회 표에서 빼고 연결 행으로 바꾼 뒤, **Step 2b 실기기 쓰기 검증**을 별도 절로 신설: 실행 당시 승인된 로컬 합성 쓰기 범위만, 기준선 A·B와 다른 검증 전용 합성 상담·계정, 사람 신체가 아닌 합성 검증 대상만, 준비·관찰(쓰기 없음)·업로드 확인·소유 확인과 논리제거 정리·기록의 책임, 실기기 관찰과 서버 업로드 결과 구분, 미실행 사유 기록(흉내·단위 테스트로 대신하지 않음). 물리삭제·버킷 비우기·기존 자료 삭제는 정리 방법에서 제외 | Task 23 Step 2(머리 문단·‘입력 방식’ 행·실기기 연결 행), Step 2b(신설), Task 17 Step 4a 참조 문장 |

유지: ⑥·⑦ 모달 검증의 가로채기·미전송 증거·대기 보존·종료 절차는 바꾸지 않았습니다. V1 4사례와 `capture-title`·`capture-target` 구분, V2 화면별 기준과 PC ④ 선택 제외, V3 Task 5 예외와 Task 13·17 분담은 그대로입니다. Task 13의 조회 전용 카드 테스트(문자열 부정 검사)는 현재 확인된 결함이 아니므로 이번 보완 범위에 넣지 않았고, 구현 중 행동 버튼·입력 선택자로 정리할 수 있는 개선 가능 사항으로만 남깁니다.

---

## 실기기 검증 경계 보완 기록 (V5·V6, 2026-10-22) — 보완 완료, 재검토 대기

V4 재검토는 ‘바로 착수’이며 조회·쓰기 회차 분리는 해소됐습니다. 아래는 Task 23 실행 전에 정리할 P3 문서 항목으로, 사용자 요청에 따라 Codex가 보완했습니다. 제품 코드·계약 변경이나 실제 서비스 장애 수정·실기기 검증 통과·운영 승인이 아닙니다. 기존 R·F·N·U·V1~V4 기록과 모달 ⑥·⑦ 절차는 보존합니다.

| 번호 | 남은 문제 | 보완 | 위치 |
| --- | --- | --- | --- |
| V5 (P3) | ‘서버 쓰기 없음’ 관찰 단계에 세션·감사를 저장하는 로그인이 포함됨. PC로 판별된 태블릿 ④에서 파일을 고르면 확인 없이 업로드가 시작됨 | 로그인은 준비 단계로 이동. 관찰은 ‘인증 준비 후 파일 업무 쓰기 없음’으로 한정. 매 선택 직전 실제 판별값이 true일 때만 ④에서 선택하고, false면 선택하지 않거나 항상 확인하는 촬영 전용 화면으로 이동. 열린 후보의 판별 전환 검사는 새 파일 선택 없이 수행 | Task 23 Step 2b ①·②·③ |
| V6 (P3) | 파일 목록에서 상담 ID·기관을 직접 확인하도록 읽힐 수 있으나 현행 `MediaAsset`·목록 DTO에는 해당 필드가 없음 | 기관은 `/me.organization.id`, 상담은 조회 응답·요청 경로, 파일은 예약 응답의 `asset.id`와 같은 상담의 목록에서 대조. 종류·좌우·상태·MIME은 현행 파일 DTO를 사용. 기록한 생성 근거로 논리제거하며 계약 확장·DB 직접 조회는 하지 않음 | Task 23 Step 2b ①·③·④·⑤ |

함께 정리한 문서 표기: U 기록 제목·기간·건수를 U1~U5·2026-10-20~21·5건으로 맞추고 표를 U1→U5 순으로 정렬했습니다. 사용자 결정 내용은 바꾸지 않았습니다. 이번 확인은 문서·현행 서비스/계약의 읽기 대조이며, 테스트·빌드·DB·서버·브라우저·실기기 실행은 하지 않습니다.

## 실기기 검증 실행 전 정리 기록 (V7·V8, 2026-10-22) — 보완 완료, 재검토 대기

Codex가 보완한 V5·V6에 대한 Claude 검토(사용자 요청, 판정 ‘바로 착수’, V5·V6 해소, 회귀 없음)에서 Task 23 Step 2b 실행 전에 정리하라고 한 P3 두 건입니다. 실기기 검증 절차의 실행 가능성을 보완한 것이며 코드 결함·서비스 장애 수정이나 실기기 검증 통과·운영 승인이 아닙니다. 설계 문서·제품 코드·계약은 바꾸지 않았고, 선택 제안 두 건(감사 기록의 `consultationId`를 소유 근거로 추가, 상담 응답 필드 경로 표기)은 이번에 반영하지 않았습니다.

| 번호 | 지적 | 보완 | 위치 |
| --- | --- | --- | --- |
| V7 (P3) | ③이 기기 3대에서 `[사진 촬영]`·`[이미지 업로드]` 각 1회 이상(6회 이상)을 요구했으나, 발도장은 좌우마다 활성 파일 하나만 허용(`footprint_slot_occupied`)되고 채워진 칸은 `[교체]`만 보임. 예시대로 두 휴대폰이 같은 쪽에 올리면 교체로 이어져 이전 파일이 REPLACED가 되고, REPLACED는 논리제거 대상이 아니라(`not_removable`) ④로 정리할 수 없는 잔여가 생김 | 실행 전 고정하는 칸 배정표(발도장 좌우는 서로 다른 휴대폰 1회씩, 나머지는 여러 장 가능한 전체 발 사진·발톱 사진). 이 회차에서 `[교체]` 사용 금지. 배정 칸이 이미 찬 경우·PENDING 점유(30분) 처리. 실수로 생긴 REPLACED는 예상된 잔여로 기록하고 다른 방법으로 지우지 않음 | Task 23 Step 2b ③·④·⑤ |
| V8 (P3) | ①·②가 실제 `matchMedia` 값 기록과 ‘고르기 직전 판별값이 true일 때만’ 선택을 요구했으나, 실기기에서 그 값을 읽는 방법이 없음 | 판별 근거를 (가) 원격 검사 도구로 읽은 값, (나) 올리기 가능한 카드의 행동 구성(`[사진 촬영]` 있음 = `useTouchInput()` 참)으로 명시하고 쓴 근거를 기록. 고르기 직전 재확인, 근거가 없으면 ④ 대신 촬영 전용 화면. 판별 전환 관찰 중 버튼 변화는 확인 창을 취소한 뒤 카드에서 확인 | Task 23 Step 2b ①·②·⑤ |

검증: 읽기 대조만 했습니다(현행 api-core `media.ts`의 `active`·`footprint_slot_occupied`·`remove()`, `packages/contracts/src/media.ts`의 `mediaLimits`). 테스트·빌드·메모리 실행·DB·서버·브라우저·실기기 실행은 하지 않았습니다.

---

## Task 1~7 구현 재검토 보완 기록 (2026-10-26) — 보완 완료, Codex 재검토 대기

미커밋 Task 1~7 구현에 대한 Codex 재검토(판정 ‘수정 후 다음 묶음 진행’)의 3건입니다. P2는 아직 커밋하지 않은 Task 4 구현의 상태 수명 결함이며 실제 운영 장애로 기록하지 않습니다(라우트 전환은 `:key="route.path"`가 일부 경로를 막음). Codex 최종 승인이 아니며 Task 8 이후는 시작하지 않았습니다. Task 0의 기준선 캡처 보류와 `BASELINE_COMMIT=0785c3a`는 그대로입니다.

| 번호 | 지적 | 보완 | 위치 |
| --- | --- | --- | --- |
| P2 | 파일 삭제 확인 대상(`removeTarget`)을 `clearPrivate()`가 비우지 않아, 같은 화면에서 상담 A→B로 바뀌면 A에서 연 확인 창이 남고 확인하면 **B의 접근으로 A의 파일 ID** 삭제를 보냄(공개 링크 토큰 교체도 같음). 세션 종료 뒤 재로그인하면 확인 창이 되살아남 | 대상에 고른 때의 접근 사본·접근 키·세대(`epoch`)를 함께 저장(`RemoveTarget`)하고 `clearPrivate()`가 대상을 비움(상담·공개 링크·세션 경계·언마운트가 모두 이 함수를 지남). 확인할 때 `ownerCurrent(세대)`와 접근 키 일치를 보고, 고른 때의 접근과 ID·버전만 보냄(최신 버전·다른 파일로 바꾸지 않음). `canEdit` 검사(`change()`)·서버 권한 검사·결과 불명/같은 요청 재확인 흐름은 그대로. 대상 선언을 `clearPrivate`보다 앞에 두어 감시자·초기화 실행 순서와 무관하게 함. 접근 키 계산은 `accessKey()` 하나로 묶어 기존 접근 전환 감시자도 같은 함수를 씀 | `apps/web/src/components/media/MediaPanel.vue`(상태 선언부, `clearPrivate`, `askRemove`·`confirmRemove`, 접근 전환 감시자, 확인 창 템플릿), `MediaPanel.test.ts` ‘삭제 확인 대상의 수명’ 6건 |
| P3 | Node 웹 빌드는 `OUTFOOT_SYNTHETIC_ENVIRONMENT`를 읽지만 Docker build가 이 입력을 넘기지 않고, Task 5 기록은 연결을 미뤘다고 적음 | Dockerfile build 단계에서 `npm ci` 뒤 `ARG OUTFOOT_SYNTHETIC_ENVIRONMENT=false`를 선언해 `web:build-node` 호출에 넘김. `container:build`(로컬 합성 검수 이미지)는 api·worker 두 target에 같은 명시 `true`를 넘겨 build 단계를 공유. 최종 단계에는 선언하지 않고 비밀값을 넣지 않음. 정적 연결 검사 3건, 설정 설명을 docs/34·docs/26에 추가. Task 5 기록을 정정하고 실제 이미지·브라우저 띠 확인은 Task 23 Step 1b(환경 준비 전제)로 둠 | `deploy/docker/Dockerfile`, `package.json` `container:build`, `tools/container-local/build-input.test.ts`(신규), `docs/34_DOCKER_LOCAL.md`, `docs/26_NODE_POSTGRES_LOCAL.md`, 이 문서 Task 5 기록·Task 23 Step 1b |
| P3 | `PreviewPages.test.ts`가 삭제 정보 모달을 연 채 배경 `select`를 ACTIVE로 바꿈(실제로는 `#app`이 inert라 할 수 없는 조작) | 모달 안 `닫기`로 먼저 닫고 body 기준으로 모달 없음과 `#app` inert 해제를 확인한 뒤 필터를 바꿈. 건수·삭제 정보·필터 기대는 그대로. 비슷한 누락을 읽기 전용으로 찾음: 모달이 열린 채 배경을 바꾸는 사례는 이 건뿐(나머지는 모달 안 버튼으로 먼저 닫거나, 최상위 모달 층을 찾는 `button()` 보조 함수를 씀) | `apps/web/src/pages/PreviewPages.test.ts` |

검증(이번 회차 직접 실행):
- RED: P2 새 6건 중 3건 실패. A→B 전환과 공개 토큰 교체는 `removeMedia`가 **새 접근 + 이전 파일 ID**로 1회 호출됐고(인자: 상담 `…104` + 파일 `…f1`, 토큰 `…Other` + 파일 `…901`), 재로그인 뒤에는 확인 창이 다시 보였습니다(`alertdialog`가 null이 아님). 선택자 오류가 아니라 잘못된 호출·상태입니다. 나머지 3건(창을 연 채 화면 이탈, 정상 확인, 편집 불가로 바뀐 뒤 확인)은 현행 코드에서도 통과하는 보호 사례입니다. P3 Docker 정적 검사는 3건 중 2건 실패(ARG 없음, build-arg 없음)했고, Node 빌드 설정 검사 1건은 Task 5에서 이미 연결돼 통과했습니다.
- GREEN: `MediaPanel.test.ts` 26건, `PreviewPages.test.ts` 10건, `build-input.test.ts` 3건 통과.
- 저장소 전체: `npm run typecheck`(작업공간 10개 + `db/postgres` + `tools/container-local`) 오류 0, `npm run lint -- --max-warnings=0` 통과. `npm test`는 종료 코드 0으로 vitest 1,275건(api 46·web 718·worker 5·api-core 331·contracts 113·questionnaire-definitions 34·server-adapters 25·storage-local 3)과 node 시험 183건(auth-poc 5·scripts 155·db 도구 8·container-local 15), 합계 1,458건 실패 0이었습니다. `npm test` 안에서 `apps/api`의 `npm run build`도 실행됐습니다. 이전 1,449건은 재사용하지 않았습니다(+6 MediaPanel, +3 빌드 입력).
- 구분: 위는 실제 컴포넌트 테스트(jsdom), 서비스 대역(`services/media` 모의), 정적 파일 검사입니다. 실행하지 않은 것: 루트 `npm run build`·`web:build-node`(이번 허용 목록에 없음), Docker 이미지 빌드·컨테이너/서버 시작, 브라우저·실기기 확인(금지 범위). 환경 띠 true/false 실제 렌더 확인은 Task 23 Step 1b에 남습니다.

---

## 파일 구조

| 경로 | 책임 | 비고 |
| --- | --- | --- |
| `apps/web/src/styles/global.css` | 입력 기본 스타일 전역 적용, 레이아웃·단계·패널 클래스 | 수정 |
| `apps/web/src/app/environment.ts` | 검수 환경 띠 표시 여부(공개 설정) | 신규 |
| `apps/web/src/app/workSteps.ts` | 6단계 정의, 단계 경로, 상담 상태별 기본 단계, 단계 상태 글자 | 신규 |
| `apps/web/src/app/workQueue.ts` → `packages/contracts/src/workQueue.ts` | 작업함 묶음 계산(서버·웹 공용) | 신규(contracts) |
| `apps/web/src/components/ui/UiField.vue` | 라벨·도움말·오류 연결 | 신규 |
| `apps/web/src/components/ui/UiChoiceGroup.vue` | 칩·카드·버튼형 단일/복수 선택 | 신규 |
| `apps/web/src/components/ui/UiScoreSelect.vue` | 0~10 점수 버튼 | 신규 |
| `apps/web/src/components/ui/UiToeSelect.vue` | 왼발/오른발 발가락 선택 | 신규 |
| `apps/web/src/app/modalStack.ts` | 공통 모달 층(`#modal-root`)·열린 모달 순서·배경 inert·초점 복귀(R1) | 신규(Task 4) |
| `apps/web/src/components/ui/UiDialog.vue` | 기존 대화상자를 공통 모달 층으로 이동(`persistent` 의미 유지) | 수정(Task 4) |
| `apps/web/src/components/ui/UiConfirmDialog.vue` | 위험 행동 확인(alertdialog) | 신규 |
| `apps/web/src/components/ui/UiSidePanel.vue` | 오른쪽 패널(Sheet) | 신규 |
| `apps/web/src/test/dom.ts`·`files.ts`·`setup.ts` | Teleport 조회(`bodyGet`·`bodyFind`·`bodyButton`·`topModalLayer`)·앱 루트(`appRoot`)·파일 선택·모달 층 초기화 | 신규·수정(Task 4) |
| `apps/web/src/components/workspace/useConsultationWork.ts` | 방문 편집 상태·저장·이동 보호(경로 인스턴스 소유, R2) | 신규(Task 10) |
| `apps/web/src/components/ui/UiEmptyState.vue` | 빈 상태 + 다음 행동 | 신규 |
| `apps/web/src/components/ui/UiEnvironmentBanner.vue` | 검수 환경 띠 | 신규 |
| `apps/web/src/components/workspace/*` | ContextBar · StepRail · SummaryPanel · WorkActionBar · ConsultationWorkspace | 신규 |
| `apps/web/src/components/work/*` | 단계 화면(사전답변·방문·촬영·분석·최종) 재배치 | 수정 |
| `apps/web/src/components/media/MediaSlotCard.vue` | 좌우 발도장·사진 카드 | 신규 |
| `apps/web/src/app/useMediaQuery.ts`, `useTouchInput.ts` | 화면 조건 구독(해제 포함) · 터치 입력 판별(사진 촬영/QR 선택, U3) | 신규(Task 10·13) |
| `apps/web/src/components/lists/FilterBar.vue`, `DataList.vue` | 목록 공통 | 신규 |
| `apps/web/src/pages/HomePage.vue`, `CapturePage.vue` | 홈, 휴대폰 촬영 | 신규 |
| `apps/web/src/layouts/StaffLayout.vue`, `router/index.ts` | 메뉴·경로 재구성 | 수정 |
| `packages/contracts/src/workSteps.ts`, `workQueue.ts`, `adminAttention.ts` | 신규 응답 계약 | 신규 |
| `packages/api-core/src/modules/workspace/*` | 단계 요약·작업함·관리 확인 경로 | 신규 |
| 상담 저장소 PostgreSQL 어댑터(전환 후 위치) | `queueCounts` SQL | Task 0에서 실제 경로 확정 |

---

## 테스트 하네스 (모든 Task 공통, 2026-10-18 Codex 검토 반영)

계획의 테스트 예제가 쓰는 도우미 함수는 **아직 코드에 없습니다**. 아래 규칙대로 각 Task의 Step 1 **전에** 정의합니다.

1. 각 도우미는 해당 테스트 파일에 이미 있는 비동기 `open()` 계열 함수(Pinia + `signInForTest` + 메모리 라우터 + `flushPromises`)를 확장해 만들고 **async**로 둡니다. 계획 예제의 호출은 모두 `await`로 씁니다.
2. 정의 직후, 그 파일의 기존 테스트를 실행해 그대로 통과하는지 확인합니다.
3. 새 테스트의 **최초 실패가 `ReferenceError`·`TypeError`가 아닌 기대값 불일치**(요소 없음·호출 횟수·문구)인지 실패 메시지로 확인합니다. 하네스 오류면 하네스부터 고칩니다.
4. 응답 fixture는 계약 스키마로 `parse`해서 만듭니다. 잘못된 fixture가 조용히 통과하지 않게 하기 위해서입니다.
5. **모달은 모두 Teleport됩니다(최종 검토 R1·R7).** Task 4부터 기존 `UiDialog`(이탈 확인·임시 비밀번호·계정 관리·삭제 확인·사진 보기 등)와 `UiConfirmDialog`, Task 7부터 `UiSidePanel`이 `#app` 밖 `#modal-root`에 렌더되므로 `wrapper.find`·`wrapper.text()`·`wrapper.findAll("button")`으로는 찾을 수 없습니다. 규칙:
   - 조회는 공용 `bodyGet`·`bodyFind`(선택자), `bodyButton(label)`(최상위 모달 층의 버튼 — 최상위는 DOM의 마지막 층이 아니라 모달 순서 깊이 `data-modal-depth`가 가장 큰 층, `topModalLayer()`, 재검토 N1)으로 합니다. **없음 확인도** `expect(bodyFind('[role="dialog"]')).toBeNull()`로 바꿉니다(`wrapper.find(...).exists()`는 Teleport 뒤 항상 거짓이라 검사가 비게 됨).
   - 모달을 여는 테스트는 `attachTo: appRoot()`로 마운트합니다. `appRoot()`는 실제 화면처럼 `<div id="app">`을 body에 만들어 배경 inert를 관찰할 수 있게 합니다.
   - 정리 순서: 각 테스트 파일의 afterEach에서 **래퍼를 먼저 unmount**(현행 `mounted` 배열 관례) → `document.body.innerHTML = ""`. 공통 `src/test/setup.ts`의 afterEach는 안전망으로 `resetModalStackForTest()`(순서·`#app` inert·`#modal-root` 제거)만 합니다. 언마운트 뒤 잔여가 없다는 검사는 안전망에 맡기지 않고 Task 4·7의 모달 테스트가 `openModalCount() === 0`·`#app` inert 없음으로 직접 고정합니다.
   - 포커스·inert 검사를 통과시키려고 Teleport를 끄거나 `global.stubs: { teleport: true }`로 바꾸지 않습니다.
   - **JSDOM 한계**: JSDOM 30은 `inert`의 포커스·포인터 차단을 구현하지 않습니다(2026-10-19 메모리 실행: inert 안 버튼에 `focus()`하면 그대로 초점이 감). 그래서 JSDOM 테스트는 DOM 구조(모달 층 위치, `inert` 속성과 조상, 초점 복귀 호출 순서, Esc 전파)만 검증하고, 실제 키보드 Tab·포인터 차단은 Task 23의 실제 브라우저 확인으로 검증합니다.
6. **역할이 필요한 테스트**는 기존 `open()` 계열에 `role` 인자를 더해 `signInForTest(pinia, role)`로 넘기고, 테스트 안에서 `useSessionStore(pinia).isAdmin`으로 실제 역할을 확인합니다(현행 `open()`은 기본 시술자 로그인).
7. **파일 선택**은 첫 파일 입력을 고르는 현행 `choose(wrapper)` 대신, 대상 카드의 입력을 받는 공용 `chooseFile(input)`을 씁니다(카드가 여러 개이므로).
8. 서비스 mock은 실제 서비스 함수 이름 그대로 둡니다. 파일 조회는 `fetchMediaBlob`, 업로드는 `prepareMediaUpload`(로컬 검사만) → `requestMediaUpload` → `transferMediaFile` 또는 `putMediaFile` → `completeMediaUpload`를 씁니다.

| 도우미 | 정의 위치 | 확장할 기존 함수 | 형태 |
| --- | --- | --- | --- |
| `reportsResponse`·`content`·`savedDraft`·`revision` | `apps/web/src/test/finalReportFixtures.ts`(신규) | contracts 스키마 | 아래 코드 |
| `mountPanel(overrides)` | `components/work/FinalReportsPanel.test.ts` | 그 파일의 `open()` | `listFinalReports`를 `reportsResponse(overrides)`로 mock하고, Task 10 이후에는 `global.provide`로 `[workspaceKey]: workspaceFixture(workFixture({ patientName: "합성 환자 다", sequence: 1 }))`를 넣어 마운트(작업 응답 자체가 아니라 아래 `WorkspaceInfo` 객체). 확정·결론 전환 확인 창이 Teleport되므로 `attachTo: appRoot()`. `{ wrapper, pinia, auth, api }` 반환 |
| `openWithFootprints(sides, canEdit?, role?)`·`assessUsable`·`versionConflict` | `components/media/MediaPanel.test.ts` | 그 파일의 `open()`·`button()` | 아래 코드 |
| `mountCapture(options)`·`button` (`chooseFile`·`bodyGet`은 아래 공용 파일) | `pages/CapturePage.test.ts`(신규) | `MediaPanel.test.ts`의 mock 목록·`open()`·`choose()`·`button()`·`beforeEach`(URL stub 포함) | 아래 코드 |
| `mountWorkspace(options)` | `components/workspace/workspaceTest.ts`(신규) | `ConsultationWorkPanel.test.ts`의 `fixture`·`withVisit`·`open` | 가짜 `getConsultationWork`·`getWorkSteps`, 앱 라우터(`createAppRouter(createMemoryHistory())`), `{ wrapper, router, api }` |
| `mountAnswers()`·`mountVisitForm(options)`·`lastDraft(wrapper)`·`draftWith(options)`·`visitSubmission` | 각 컴포넌트 테스트 파일 | `ConsultationWorkPanel.test.ts`의 `fixture`·`withVisit` | 컴포넌트 단독 마운트. `mountVisitForm`은 `'onUpdate:draft': (draft) => wrapper.setProps({ draft })`로 v-model처럼 연결하고 `options`(`patientTypes`·`confirmedTypes`·`answers`(제출 원답에 덧붙일 값)·`fields`·`additionalAnswers`·`confirmations`·`errors`·`disabled`)로 초안·제출을 만듭니다. `visitSubmission`은 합성 제출(발톱+통증, `PublicQuestionnaire.test.ts`의 `fillAll`과 같은 고정 응답 — C03 등 필수 공통 문항 포함, C05 `["출혈", "고름"]`·C09 주의 후보), `visitSubmissionWith(answers)`는 같은 제출에 `answers`를 덧붙인 것(재검토 N2 사례용), `draftWith(options)`는 같은 규칙의 초안. `lastDraft`는 `wrapper.emitted("update:draft")!.at(-1)![0]` |
| `mountAnalysisStep(options)` | `components/work/AnalysisStep.test.ts` | `AiJobsPanel.test.ts`의 `job`·`response`·`open` | 발도장·AI 응답과 단계 요약을 함께 mock |
| `mountIntakeDetail`·`mountConsultationList`·`mountPatientDetail` | `ConsultationsPage.test.ts`·`PatientsPage.test.ts` | 각 파일의 `openApp`·`withSafetyCounts` | 경로 push 후 대기 |
| `mountLayout(options)` | `layouts/StaffLayout.test.ts` | 그 파일의 `mountLayout`(이미 있음, 역할 옵션만 추가) | — |
| `mountHome(options)`·`mountAdmin(path)`·`mountRecords()` | 각 신규·기존 테스트 파일 | `StaffLayout.test.ts`의 `mountLayout`, `AdminUsersPanel.test.ts`의 `openUsers`, `AdminRecordsPanel.test.ts`의 `open` | 서비스 mock은 실제 이름(`getWorkQueueSummary`·`searchConsultations`·`getAdminAttention`·`searchAdminRecords`·`searchAuditRecords`). 사용자 패널·삭제 확인·감사 상세가 Teleport되므로 모두 `attachTo: appRoot()`로 마운트하고 `{ wrapper, api, router }`를 반환 |
| `openAtStep(title, options)`·`openWithState(state)`·`submitWithServerFieldError(id)` | `components/questionnaire/PublicQuestionnaire.test.ts` | 그 파일의 `open`·`fillStep`·`fillAll`·`click` | 단계 제목까지 `다음`을 눌러 이동 |
| `fakeStore(overrides)` | `packages/api-core/src/modules/consultations/consultations.test.ts` | 그 파일의 `setup()`이 만드는 저장소 | `queueCounts`·`search`를 `vi.fn`으로 덮어쓰는 형태 |

```ts
// apps/web/src/test/finalReportFixtures.ts — 계약 스키마로 검증한 합성 fixture
import { finalReportRevisionSchema, finalReportsResponseSchema, type FinalDecision, type FinalReportContent, type FinalReportsResponse } from "@outfoot/contracts";
export const finalId = "00000000-0000-4000-8000-000000000015";
const staffId = "00000000-0000-4000-8000-000000000031";
const hash = "a".repeat(64);
const configuration = { promptVersion: "synthetic-prompt-v1", knowledgeVersion: "synthetic-knowledge-v1", schemaVersion: "ai-draft-v1", promptContentHash: hash, knowledgeContentHash: hash, status: "SYNTHETIC_TEST_ONLY" } as const;
// 분석 근거 없는 의료기관 우선·보류 종결용 basis(analysisOrigin NONE이면 ai·footprint null, sourceRunId null이어야 함)
export const basisWithoutAnalysis = { inputHash: hash, consultationVersion: 3, analysisInputVersion: 3, visitVersion: 1, configuration, dataOrigin: "SYNTHETIC", analysisOrigin: "NONE", ai: null, footprint: null, practitionerSupplement: "NOT_STORED" } as const;
export function content(decision: FinalDecision = "REFER_MEDICAL", overrides: Partial<FinalReportContent> = {}): FinalReportContent {
  return { decision, internalConclusion: "합성 내부 메모", customer: { summary: "합성 고객 요약", direction: "", precautions: "합성 고객 주의 안내", followUpDate: null, followUpReason: "합성 추후 확인 사유" }, closureReason: "합성 종결 사유", revisionReason: "", sourceRunId: null, ...overrides };
}
export function savedDraft(decision: FinalDecision = "REFER_MEDICAL", overrides: Partial<FinalReportContent> = {}, meta: { version?: number; baseRevisionId?: string | null; consumedBy?: string | null } = {}) {
  return { version: meta.version ?? 1, baseRevisionId: meta.baseRevisionId ?? null, content: content(decision, overrides), basis: basisWithoutAnalysis, savedBy: staffId, savedAt: "2026-10-15T00:30:00.000Z", consumedBy: meta.consumedBy ?? null };
}
const revisionId = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
export function revision(n: number, body: FinalReportContent = content()) {
  return finalReportRevisionSchema.parse({ id: revisionId(n), consultationId: finalId, revision: n, previousRevisionId: n === 1 ? null : revisionId(n - 1), content: body, basis: basisWithoutAnalysis,
    identity: { organizationName: "합성 기관", patientName: "합성 환자 다", consultationAt: "2026-10-15T00:00:00.000Z", sequence: 1, concernTypes: ["PAIN_INSOLE"], finalizerName: "합성 시술자" },
    finalizedBy: staffId, finalizedAt: "2026-10-15T01:00:00.000Z", contentHash: hash });
}
/** n개 확정 개정(최신이 현재). */
export function withRevisions(n: number): Pick<FinalReportsResponse, "currentRevisionId" | "revisions"> {
  const revisions = Array.from({ length: n }, (_, index) => revision(n - index));
  return { currentRevisionId: revisions[0]?.id ?? null, revisions };
}
export function reportsResponse(overrides: Partial<FinalReportsResponse> = {}): FinalReportsResponse {
  return finalReportsResponseSchema.parse({ consultationId: finalId, version: 3, canEdit: true, mockEligible: true, currentRevisionId: null, currentInputHash: hash, draft: null, blockingReasons: ["NO_DRAFT"], revisions: [], ...overrides });
}
```

`parse`가 실패하면 그 시점의 실제 스키마를 보고 **값만** 고칩니다. 스키마는 바꾸지 않습니다.

```ts
// apps/web/src/test/dom.ts — Teleport로 #modal-root에 렌더되는 모달·패널·QR 조회용(재검토 F6, 최종 검토 R1·R7). Task 4에서 만듭니다.
import { DOMWrapper } from "@vue/test-utils";
export function bodyFind(selector: string): DOMWrapper<Element> | null {
  const element = document.body.querySelector(selector);
  return element ? new DOMWrapper(element) : null;
}
export function bodyGet(selector: string): DOMWrapper<Element> {
  const found = bodyFind(selector);
  if (!found) throw new Error(`body에서 찾지 못함: ${selector}`);
  return found;
}
/** 실제 화면과 같은 앱 루트. 모달을 여는 테스트는 mount(..., { attachTo: appRoot() })로 씁니다. */
export function appRoot(): HTMLElement {
  const existing = document.getElementById("app");
  if (existing) return existing;
  const element = document.createElement("div");
  element.id = "app";
  document.body.append(element);
  return element;
}
/** 실제 최상위 모달 층: 모달 순서 깊이(data-modal-depth)가 가장 큰 층. DOM의 마지막 층이 아닐 수 있습니다(재검토 N1). */
export function topModalLayer(): HTMLElement | null {
  const layers = [...document.querySelectorAll<HTMLElement>("#modal-root > .modal-layer")];
  return layers.reduce<HTMLElement | null>((top, layer) => !top || Number(layer.dataset.modalDepth) > Number(top.dataset.modalDepth) ? layer : top, null);
}
/** 최상위 모달 층에서 글자가 같은 버튼. 아래 층의 같은 이름 버튼은 고르지 않습니다. */
export function bodyButton(label: string): DOMWrapper<HTMLButtonElement> {
  const top = topModalLayer();
  const found = [...(top?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((button) => button.textContent?.trim() === label);
  if (!found) throw new Error(`맨 위 모달에서 버튼을 찾지 못함: ${label}`);
  return new DOMWrapper(found);
}

// apps/web/src/test/setup.ts에 추가(기존 afterEach에 한 줄) — 안전망. 잔여 검사는 Task 4·7 테스트가 직접 합니다.
// import { resetModalStackForTest } from "../app/modalStack";
// afterEach(() => { setStaffAuthForTest(null); window.localStorage.clear(); resetModalStackForTest(); });

// apps/web/src/test/files.ts — 대상 입력을 지정하는 파일 선택(재검토 F6)
import { flushPromises, type DOMWrapper } from "@vue/test-utils";
export async function chooseFile(input: DOMWrapper<Element>, name = "synthetic.png"): Promise<File> {
  const file = new File(["synthetic image"], name, { type: "image/png" });
  Object.defineProperty(input.element, "files", { value: [file], configurable: true });
  await input.trigger("change"); await flushPromises();
  return file;
}
```

```ts
// MediaPanel.test.ts에 추가 — vi.mock 목록에 fetchMediaBlob: vi.fn(), getMediaDownload: vi.fn()이 없으면 추가
const footprintIds = { LEFT: "00000000-0000-4000-8000-0000000000f1", RIGHT: "00000000-0000-4000-8000-0000000000f2" } as const;
// 현행 open(props)에 role 인자를 더해 signInForTest(pinia, role)로 넘기도록 함께 수정합니다. Task 4부터 대화상자가 Teleport되므로 마운트는 attachTo: appRoot()입니다(R1·R7).
async function openWithFootprints(sides: Array<"LEFT" | "RIGHT">, canEdit = true, role: StaffRole = "PRACTITIONER") {
  const list = syntheticMediaList(sides.map((side) => syntheticMediaAsset({ id: footprintIds[side], mediaType: "FOOTPRINT", laterality: side, status: "READY" })), canEdit);
  list.slots = list.slots.map((slot) => sides.includes(slot.laterality) ? { ...slot, state: "FILE", mediaId: footprintIds[slot.laterality], reason: null } : slot);
  api.listMedia.mockResolvedValue(list);
  return { ...(await open({}, role)), ids: footprintIds, api };   // api = 파일 범위의 vi.mocked(media)
}
const versionConflict = () => new ApiError(409, "VERSION_CONFLICT");
async function assessUsable(wrapper: VueWrapper, side: "LEFT" | "RIGHT" = "LEFT") {
  await wrapper.get(`[data-slot="FOOTPRINT-${side}"] input[value="USABLE"]`).setValue(true);
  await button(wrapper, "품질 기록 저장").trigger("click"); await flushPromises();
}
```

```ts
// pages/CapturePage.test.ts — 서비스 mock은 MediaPanel.test.ts의 목록 + consultationWork
vi.mock("../services/consultationWork", () => ({ getConsultationWork: vi.fn() }));
export const captureId = syntheticMediaConsultationId;   // 모든 촬영 테스트·기대 경로에 이 값만 사용
async function mountCapture({ canEdit = true, authenticated = true } = {}) {
  const pinia = createPinia(); setActivePinia(pinia);
  const auth = authenticated ? await signInForTest(pinia) : null;
  vi.mocked(getConsultationWork).mockResolvedValue(workFixture({ patientName: "합성 환자 다", sequence: 1, createdAt: "2026-10-02T09:00:00.000Z" }));
  api.listMedia.mockResolvedValue(syntheticMediaList([], canEdit));
  const router = createAppRouter(createMemoryHistory());
  await router.push(`/capture/${captureId}`); await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [pinia, router] } });
  await flushPromises();
  return { wrapper, router, api, pinia, auth: auth! };
}
// chooseFile·bodyGet·bodyButton·appRoot는 apps/web/src/test/files.ts·dom.ts에서 import합니다.
```

`workFixture`는 `ConsultationWorkPanel.test.ts`의 `fixture`를 `apps/web/src/test/workFixtures.ts`로 옮겨 공용으로 씁니다. 이 이동은 Task 10 Step 1에서 하고, 원래 파일은 새 위치를 import하도록 바꿉니다. 같은 파일에 작업 공간 공통 정보 대역을 둡니다(타입은 Task 10의 `WorkspaceInfo`):

```ts
// apps/web/src/test/workFixtures.ts — 단계 컴포넌트 단독 테스트용(공통 정보만). 방문 편집기는 실제 useConsultationWork를 mountWorkspace로 사용
export function workspaceFixture(work: ConsultationWorkResponse, overrides: Partial<WorkspaceInfo> = {}): WorkspaceInfo {
  return {
    work: ref(work), steps: ref(null),
    definitionSupported: computed(() => !work.submission || !!definitionByVersion(work.submission.definitionVersion)),
    reloadSteps: vi.fn(async () => undefined), ...overrides,
  };
}
```

---

### Task 0: 착수 조건 확인과 기준선 캡처

**Files:**
- Modify: `docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md` (이 절의 확인 결과 기록)

**Interfaces:**
- Produces: 상담 SQL 원본 경로(`CONSULTATION_SQL`, 2026-10-18 기준 `supabase/functions/api/database.ts`), 기준선 합성 상담 ID, 기준선 캡처 폴더

- [x] **Step 1: 전환 상태 확인**

Run: `grep -n "M06" docs/15_TASKS.md docs/24_RAILWAY_TRANSITION.md | head`
Expected: M06이 DONE(로컬 통합 완료). 아니면 중단하고 사용자에게 보고.

- [x] **Step 2: 어댑터 위치 확인**

Run: `sed -n 1,12p packages/server-adapters/src/postgres/stores.ts && grep -n "order by l.created_at desc, l.id desc" supabase/functions/api/database.ts`
Expected(2026-10-18 확인): Node 어댑터 `packages/server-adapters/src/postgres/stores.ts`는 SQL을 복제하지 않고 `supabase/functions/api/database.ts`의 `createPostgresConsultationStore`를 재수출합니다. **SQL 원본은 `supabase/functions/api/database.ts`** 하나이며 Node·Deno가 함께 씁니다. 이 구조가 바뀌었으면 실제 원본 경로를 이 절에 `CONSULTATION_SQL=<경로>`로 적고 Task 16에서 사용합니다(새 SQL 사본을 만들지 않음).

- [x] **Step 3: 기준선 테스트·빌드**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: 모두 통과. 실패하면 이 계획 착수 전 원인을 따로 보고.

- [ ] **Step 4: 기준선 캡처(조회만)** — 2026-10-26 사용자 결정으로 **보류**(아래 실행 기록, Task 23 전 수행)

**기준선 합성 상담 준비(2026-10-18 Codex 지적 17, 재검토 F9)**: M06 검증 자료는 정리된 상태이므로 비교용 합성 상담 **두 건**을 **업무 API 흐름으로** 만듭니다(DB 직접 쓰기 금지, D29 더미 원칙). 이 준비 단계만 쓰기 요청을 허용하고, 캡처 단계는 쓰기를 차단합니다.
- **A. 방문상담 기준선**: 합성 시술자로 로그인 → 합성 환자 등록 → 상담 접수 → 질문지 링크 발급 → 공개 질문지에서 `PublicQuestionnaire.test.ts`의 `fillAll`과 같은 고정 응답(발톱+통증·인솔)으로 **제출**. 방문 기록은 저장하지 않은 초기 상태로 둡니다. 직원 화면 캡처에 씁니다.
- **B. 공개 질문지 기준선**: A와 같은 방식으로 상담을 접수하고 링크만 **발급**합니다(제출하지 않음 — 제출된 링크는 공개 질문지가 `SUBMITTED`로 답해 작성 화면을 볼 수 없음). 발급 직후 화면에만 보이는 링크로 공개 질문지 단계를 캡처하며, **토큰은 기록·보고·파일에 남기지 않습니다**. 링크가 만료(72시간)됐거나 원문을 다시 볼 수 없으면 접수 단계에서 재발급합니다(이전 링크는 폐기됨). 공개 질문지 열기(`POST /public/questionnaire/open`)는 조회 성격이므로 캡처 단계의 쓰기 차단 목록에서 이 경로만 허용하고, 제출·사진 업로드 경로는 차단합니다.
- 두 상담의 환자·상담 ID와 응답 세트 이름을 이 절에 기록하고(토큰 제외), Task 23에서 같은 상담·같은 조건으로 다시 캡처합니다.

**2026-11-09 실제 합성 준비/부분 캡처:** 독립 outfoot-ui23-5991dbcf에서 A 환자 `f4c6af66-a509-471b-bc14-8d3b53c41229`, 상담 `20e4a56c-27b5-4b06-af45-63b7fa603f39`; B 환자 `63359c2e-a456-4b64-a9ea-931d324ed074`, 상담 `4aa9d07f-8904-461a-a7bf-d4cf39ff80a6`를 업무 API로 준비했다. 응답 세트는 `PublicQuestionnaire.fillAll BOTH first-choice v1`이며 A 제출1건·방문 없음, B 미제출을 유지한다. 토큰은 기록하지 않는다. 기준선0785c3a 기존13화면52배치와 공개 첫2단계4배치를 같은 API에서 캡처했다. 당시 없는 home/capture는404로 제외했다. 실제 방문 높이는9,142px이며 약12,000px 예상치를 실제 결과로 쓰지 않는다. 상세 증거·남은 범위는 [최신 검수 기록](../37_UI_REVIEW_LOCAL.md#task23-실제-chrome-검수-중간-기록--2026-11-09)을 따른다. 전체 공개 단계의 기준선 비교·상호작용이 끝난 것은 아니므로 Step4 전체 체크는 남긴다.


합성 시술자·관리자 계정으로 아래 경로를 고정 화면 크기(1440×900, 1024×768, 768×1024, 360×800, 배율 1)에서 전체 페이지 캡처해 `$CLAUDE_JOB_DIR/tmp/baseline/`에 저장(저장소에 넣지 않음). 쓰기 요청은 브라우저 요청 가로채기로 차단.
경로: `/consultations`, `/patients`, `/patients/:id`, `/consultations/:id/{intake,questionnaire,visit,media,analysis,result}`(상담 A), `/admin/users`, `/admin/records/consultations`, `/admin/records/audit`, `/q/preview-form`, 상담 B의 발급 링크(`/q#…`, 360·768).
Expected: 방문상담 1440 높이 약 12,000px 기록(재설계 전 기준).

**Task 0 실행 기록 (2026-10-26)** — 착수는 2026-10-26 사용자 요청(“Task 0 진행해줘”). 호스트 Node 24.15.0·npm 11.12.1, 작업 트리 깨끗한 상태의 커밋 `0785c3a`에서 실행했습니다.

| 단계 | 결과 | 근거 |
| --- | --- | --- |
| Step 1 전환 상태 | 통과 — M06 DONE(로컬 통합·Docker·독립 복원 검증 범위), M07 대기 | `docs/24_RAILWAY_TRANSITION.md` ‘M06C 및 M06 로컬 완료 · 2026-10-18’ |
| Step 2 SQL 원본 | 변경 없음 — `CONSULTATION_SQL=supabase/functions/api/database.ts`. Node 어댑터 `packages/server-adapters/src/postgres/stores.ts`는 재수출만 하며, 기준 질의(`order by l.created_at desc, l.id desc`)는 `database.ts:413` | 읽기 확인 |
| Step 3 기준선 검사 | 통과 — `typecheck` 0, `lint` 0, `test` 0, `build` 0(종료 코드). 테스트 1,239건(vitest 8개 작업 공간 1,059 + node 테스트 180), 실패 0. 빌드는 기존 500kB 초과 묶음 경고와 웹 번들 비밀값 검사 통과 | 실행 로그(저장소 밖 작업 임시 폴더) |
| Step 4 기준선 캡처 | **보류**(2026-10-26 사용자 결정 ‘기준 커밋 고정, 캡처는 나중’) | 아래 |

Step 4 보류 사유와 이후 절차:
- M06A 로컬 대상(`outfoot-m06a-d1f0ab1a`, `.local/container-m06a`)의 자체 CA·PostgreSQL·S3 인증서가 **2026-10-24 10:17 UTC에 만료**(생성 시 7일)됐습니다. `docs/34_DOCKER_LOCAL.md`는 만료 뒤 TLS를 끄거나 실패를 무시하지 않고 갱신 절차를 준비해 재검증하도록 정하지만, 현행 `tools/container-local/target-factory.ts`에는 갱신 기능이 없고 대상 종류도 `source`·`restore`·`restore-history`로 고정돼 있습니다. M06C 복원 대상 두 개는 실행 차단 상태로 보존하므로 쓰지 않았고, 대상·볼륨·인증서·설정은 이번에 바꾸지 않았습니다(읽기 확인만).
- 대상의 합성 자료는 M06 종료 때 정리돼 기관·직원이 0건입니다. 기존 준비 도구(`tools/container-local/fixture.ts`)는 기관과 첫 관리자만 소유 확인된 DB 경로로 만들고 나머지는 업무 API로 만듭니다. 위 기준선 준비의 ‘DB 직접 쓰기 금지’ 문장과 이 부트스트랩의 관계는 환경 작업 때 함께 정리합니다(이번에는 아무것도 만들지 않음).
- **기준 코드 고정**: `BASELINE_COMMIT=0785c3a`(재설계 전 화면 코드, 이 계획 착수 시점의 HEAD). 이후 Task 1~22의 변경과 섞지 않습니다.
- **캡처 시점**: Task 23 Step 2 전에 로컬 실행 환경을 준비하는 별도 작업(인증서 갱신 또는 UI 검증 전용 대상 — 실행 당시 사용자 승인·Codex 검토)을 먼저 끝내고, `BASELINE_COMMIT`을 별도 git 작업 트리로 빌드해 위 경로·크기·기준선 A·B 조건으로 캡처합니다. 개선 후 화면과 **같은 환경·같은 합성 조건**에서 찍으므로 비교 조건이 맞습니다. 새 업무 마이그레이션이 생기면 이전 커밋 빌드가 같은 DB에서 동작하는지 먼저 확인합니다.
- **보관 위치**: 작업 임시 폴더(`$CLAUDE_JOB_DIR/tmp`)는 작업이 지워지면 함께 사라지므로, 캡처는 Git 제외 경로 `.local/ui-baseline/`(0700)에 둡니다. 저장소·Git에는 넣지 않습니다.
- 방문상담 높이의 ‘약 12,000~12,200px’은 2026-10-16 조회 측정값이며, 보류분 캡처의 실측값으로 대체해 기록합니다.

---

### Task 1: 입력 기본 스타일 전역 적용

**Files:**
- Modify: `apps/web/src/styles/global.css:151-157`
- Test: `apps/web/src/styles/globalCss.test.ts` (신규)

**Interfaces:**
- Produces: 모든 `input`(체크·라디오 제외)·`select`·`textarea`가 클래스와 무관하게 44px·토큰 테두리를 가짐

- [x] **Step 1: 실패 테스트 작성**

```ts
// apps/web/src/styles/globalCss.test.ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./global.css", import.meta.url), "utf8");

describe("입력 기본 스타일", () => {
  // 선택자 문자열 하나에 의존하지 않고, 범위 제한 없는 규칙이 실제 속성을 갖는지 검사합니다(2026-10-18 Codex 지적 15).
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
  const unscoped = rules.filter((rule) => /^:where\(input:not\(\[type="checkbox"\]\)/.test(rule.selector) && !/^:where\(\./.test(rule.selector));
  it("입력·선택·장문 기본 규칙이 특정 클래스 범위 밖에서도 실제 높이·테두리를 준다", () => {
    expect(unscoped.length).toBeGreaterThan(0);
    const base = unscoped.find((rule) => !rule.selector.includes(":hover"))!;
    expect(base.selector).toMatch(/select/); expect(base.selector).toMatch(/textarea/);
    expect(base.body).toMatch(/min-height:\s*var\(--control-height\)/);
    expect(base.body).toMatch(/border:/);
  });
  it("예전의 클래스 범위 제한 규칙은 남아 있지 않다", () => {
    expect(rules.some((rule) => /^:where\(\.field-grid, \.filter-bar/.test(rule.selector) && /input/.test(rule.selector))).toBe(false);
  });
});
```

- [x] **Step 2: 실패 확인**

Run: `npm run test --workspace @outfoot/web -- src/styles/globalCss.test.ts`
Expected: FAIL (첫 정규식 불일치)

- [x] **Step 3: 규칙 범위 변경**

`global.css` 151~156행의 선택자 `:where(.field-grid, .filter-bar, .stacked-label, .action-row, .preview-tools-field) :where(input:not([type="checkbox"]):not([type="radio"]), select, textarea)`를 아래로 바꾼다(속성 본문은 유지). hover 규칙도 같은 방식으로 바꾼다.

```css
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea) {
  /* 기존 151행 본문 그대로: width·min-height: var(--control-height)·border·radius·padding·background·color */
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):hover:not(:disabled) { border-color: var(--color-control-hover); }
```

- [x] **Step 4: 통과·회귀 확인**(화면 44px 실측은 Task 23)

Run: `npm run test --workspace @outfoot/web`
Expected: PASS(기존 테스트 포함). 이어서 `npm run dev` 화면에서 최종결과·관리자 필터 선택 상자 높이 44px 확인(Task 23 캡처에 포함).

- [x] **Step 5: 검토 준비** — 변경 파일을 정리하고 커밋은 사용자 요청 시.

**Task 1 실행 기록 (2026-10-26)** — 변경: `apps/web/src/styles/global.css`(입력 기본 규칙 2개의 범위 제한 제거, 파일 입력 제외, 설명 주석), `apps/web/src/styles/globalCss.test.ts`(신규). 계획 코드와 달라진 점:
- 계획의 `readFileSync(new URL("./global.css", import.meta.url))`는 웹 테스트(jsdom)에서 `TypeError: The URL must be of scheme file`로 단언 전에 실패했습니다. `./global.css?raw` 가져오기는 Vitest가 기본 설정에서 CSS를 처리하지 않아 빈 문자열이었습니다(실측). 그래서 `resolve(process.cwd(), "src/styles/global.css")`로 읽습니다(웹 작업 공간에서 실행하는 기준, 경로가 틀리면 바로 실패). **Task 5의 `uiCopy.test.ts`(`new URL("..", import.meta.url).pathname`)도 같은 문제가 있으므로 Task 5 실행 때 같은 방식으로 바꿉니다.**
- 원문을 실제로 읽었는지 확인하는 테스트 1건을 더했습니다. 빈 입력이면 ‘예전 규칙이 없다’는 부정 검사가 RED 단계에서 통과하는 것을 실제로 봤기 때문입니다.
- 테스트가 CSS 주석을 걷어 낸 뒤 규칙을 나눕니다. 규칙 앞 주석이 선택자 문자열에 섞여 판정이 흔들리지 않게 하려는 것입니다.
- 검증: 최종 테스트가 수정 전 CSS에서 2건 실패·수정 후 3건 통과, `npm run test --workspace @outfoot/web` 44파일·505건 통과, 저장소 전체 typecheck·lint·build 통과·`npm test` 1,242건(vitest 1,062 + node 180) 실패 0. 브라우저 화면의 44px 실측은 하지 않았습니다(Task 23).

---

### Task 2: 원답 없는 상담을 ‘판정 불가’로 표시

**Files:**
- Modify: `apps/web/src/components/consultations/consultationFormat.ts:48-50`
- Modify: `apps/web/src/components/consultations/consultationFormat.test.ts:33-35`
- Modify: `apps/web/src/components/work/ConsultationWorkPanel.vue:221` (Task 10에서 정보 줄로 옮기기 전 임시 반영)

**Interfaces:**
- Produces:
  - `safetyBadge(item): { label: string; tone: "warning" | "success" | "neutral" | "unavailable" }` — **건수만 있는 곳**(상담 목록·홈 작업함·환자 회차 행) 공용. `safetySummary`는 `safetyBadge(item).label`을 반환하도록 유지(기존 호출부 호환).
  - `workSafetyBadge(work: Pick<ConsultationWorkResponse, "submission" | "safetyFlags">)` — **상담 작업 공간 전용**(정보 줄·요약 패널, 이 Task에서는 `ConsultationWorkPanel.vue:221`).

**판정 불가의 근거(최종 검토 R4)**: 현재 `supabase/functions/api/database.ts:162`의 `withSafetyCounts`는 제출 원답이 없을 때와 제출 정의 버전을 지원하지 않을 때 **모두** 두 건수를 `null`로 보냅니다(`supported = safetySubmission !== null && definitionByVersion(...) !== undefined`). 그래서 건수만으로는 사유를 알 수 없고, 목록에서 ‘원답 없음’이라고 단정하면 미지원 버전 상담을 잘못 안내합니다. 목록 행의 링크 상태(`questionnaireLink.state`)·상담 상태로 사유를 추측하지도 않습니다(서버가 확인한 근거가 아니며, 환자 회차 행에는 링크 상태도 없음). 목록에서 사유까지 보여 주려면 목록 응답에 사유 필드를 더하는 계약 변경이 필요한데, 이는 승인된 API 4항목 밖이므로 이번 범위에 넣지 않습니다(필요하면 별도 결정). 기존 필터 도움말(`ConsultationListPanel.vue:147` “원답 미제출·지원하지 않는 질문지 버전은 판정 불가”)과 필터 값 `UNAVAILABLE`의 의미와도 일치합니다.

- [x] **Step 1: 실패 테스트로 기대값 변경**

```ts
// consultationFormat.test.ts (기존 31~38행 ‘주의신호 요약’ describe 교체 + 추가)
import { questionnaireV1 } from "@outfoot/questionnaire-definitions";
import { safetyBadge, safetySummary, workSafetyBadge } from "./consultationFormat";

describe("목록 주의 표시(건수만 있는 곳)", () => {
  it.each([
    ["미제출(건수 null)", { safetyFlagCount: null, unreviewedSafetyFlagCount: null }, { label: "판정 불가", tone: "unavailable" }],
    ["미지원 버전(서버가 같은 null을 보냄)", { safetyFlagCount: null, unreviewedSafetyFlagCount: null }, { label: "판정 불가", tone: "unavailable" }],
    ["지원 버전·후보 0건", { safetyFlagCount: 0, unreviewedSafetyFlagCount: 0 }, { label: "주의 없음", tone: "neutral" }],
    ["미확인 후보", { safetyFlagCount: 3, unreviewedSafetyFlagCount: 2 }, { label: "주의 미확인 2", tone: "warning" }],
    ["모두 확인", { safetyFlagCount: 3, unreviewedSafetyFlagCount: 0 }, { label: "주의 모두 확인 3", tone: "success" }],
  ] as const)("%s", (_name, counts, expected) => {
    expect(safetyBadge(counts)).toEqual(expected);
  });
  it("건수가 없으면 사유를 단정하지 않는다(‘원답 없음’을 붙이지 않음)", () => {
    expect(safetySummary({})).toBe("판정 불가");
    expect(safetySummary({ safetyFlagCount: null, unreviewedSafetyFlagCount: null })).not.toContain("원답 없음");
  });
});
describe("작업 공간 주의 표시(서버가 보낸 제출 원답으로 구분)", () => {
  const flag = (reviewStatus: "UNCONFIRMED" | "CONFIRMED") => ({ questionId: "C05", label: "합성 주의", values: ["출혈"], reviewStatus, note: "" });
  it("제출이 없으면 ‘원답 없음’, 제출은 있으나 정의 버전이 없으면 ‘지원하지 않는 질문지’, 지원 버전이면 건수", () => {
    expect(workSafetyBadge({ submission: null, safetyFlags: [] })).toEqual({ label: "판정 불가 · 원답 없음", tone: "unavailable" });
    expect(workSafetyBadge({ submission: { definitionVersion: "unsupported-v0" } as never, safetyFlags: [] })).toEqual({ label: "판정 불가 · 지원하지 않는 질문지", tone: "unavailable" });
    expect(workSafetyBadge({ submission: { definitionVersion: questionnaireV1.version } as never, safetyFlags: [] })).toEqual({ label: "주의 없음", tone: "neutral" });
    expect(workSafetyBadge({ submission: { definitionVersion: questionnaireV1.version } as never, safetyFlags: [flag("UNCONFIRMED"), flag("CONFIRMED")] })).toEqual({ label: "주의 미확인 1", tone: "warning" });
  });
});
```

- [x] **Step 2: 실패 확인**

Run: `npm run test --workspace @outfoot/web -- src/components/consultations/consultationFormat.test.ts`
Expected: FAIL (`safetyBadge`·`workSafetyBadge` 없음)

- [x] **Step 3: 구현**

```ts
// consultationFormat.ts 48~50행 교체
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { definitionByVersion } from "@outfoot/questionnaire-definitions";
export type SafetyTone = "warning" | "success" | "neutral" | "unavailable";
export type SafetyBadge = { label: string; tone: SafetyTone };
/** 건수만 있는 목록용. null·누락은 미제출·미지원 버전·이전 응답을 구분할 수 없으므로 중립 ‘판정 불가’입니다(R4). */
export function safetyBadge(item: { safetyFlagCount?: number | null; unreviewedSafetyFlagCount?: number | null }): SafetyBadge {
  if (item.safetyFlagCount == null || item.unreviewedSafetyFlagCount == null) return { label: "판정 불가", tone: "unavailable" };
  if (item.safetyFlagCount === 0) return { label: "주의 없음", tone: "neutral" };
  if (item.unreviewedSafetyFlagCount > 0) return { label: `주의 미확인 ${item.unreviewedSafetyFlagCount}`, tone: "warning" };
  return { label: `주의 모두 확인 ${item.safetyFlagCount}`, tone: "success" };
}
export function safetySummary(item: { safetyFlagCount?: number | null; unreviewedSafetyFlagCount?: number | null }): string {
  return safetyBadge(item).label;
}
/** 작업 공간용. 서버가 보낸 제출 원답(work.submission)과 정의 버전 지원 여부로만 사유를 구분합니다. */
export function workSafetyBadge(work: Pick<ConsultationWorkResponse, "submission" | "safetyFlags">): SafetyBadge {
  if (!work.submission) return { label: "판정 불가 · 원답 없음", tone: "unavailable" };
  if (!definitionByVersion(work.submission.definitionVersion)) return { label: "판정 불가 · 지원하지 않는 질문지", tone: "unavailable" };
  const unconfirmed = work.safetyFlags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length;
  return safetyBadge({ safetyFlagCount: work.safetyFlags.length, unreviewedSafetyFlagCount: unconfirmed });
}
```

`ConsultationWorkPanel.vue:221`의 주의 배지 식(`!work.submission ? '주의신호 미확인' : definition ? … : '주의신호 판정 불가'`)을 `workSafetyBadge(work)`의 `label`·`tone`으로 바꾼다(`unavailable`은 Task 10 전까지 `UiStatusBadge`의 `neutral`로 표시).

- [x] **Step 4: 통과 확인**

Run: `npm run test --workspace @outfoot/web`
Expected: PASS. 기존 목록·환자 회차 테스트의 ‘주의신호 미확인’ 기대값이 건수 없는 사례에서 실패하면 ‘판정 불가’로, 작업 화면 테스트는 ‘판정 불가 · 원답 없음’ 또는 ‘판정 불가 · 지원하지 않는 질문지’로 갱신(의도된 변경). 목록 기대값에 ‘원답 없음’을 넣지 않습니다.

- [x] **Step 5: 검토 준비**

**Task 2 실행 기록 (2026-10-26)** — `consultationFormat.ts`(현행 54행 부근의 `safetySummary`를 `safetyBadge`·`workSafetyBadge`로 교체), `ConsultationWorkPanel.vue`(배지를 `workSafetyBadge`로, `unavailable`은 중립 배지, 쓰이지 않게 된 `pendingCautions` 삭제), 테스트 3개 파일(계획 사례 + 목록 ‘원답 없음’ 미포함·작업 화면 미제출 사례 확인). 검증: RED(함수 없음 7건) → 단위 10건 통과, 웹 511건, 저장소 전체 typecheck·lint·build 통과·`npm test` 1,248건 실패 0.

---

### Task 3: 최종 결론 기본값 제거

**Files:**
- Modify: `apps/web/src/components/work/FinalReportsPanel.vue:31,80`
- Test: `apps/web/src/components/work/FinalReportsPanel.test.ts`

**Interfaces:**
- Produces: 편집 상태 `EditContent = Omit<FinalReportContent, "decision"> & { decision: FinalDecision | null }`. 저장 요청은 `decision !== null`일 때만 생성.

- [x] **Step 1: 실패 테스트**

```ts
it("새 작성본은 결론이 선택되지 않은 상태로 시작하고, 고르기 전에는 초안 저장을 보내지 않는다", async () => {
  const { wrapper, api } = await mountPanel({ draft: null, canEdit: true });   // 기존 테스트 하네스 사용
  await flushPromises();
  expect(wrapper.find('[data-test="decision"] input:checked').exists()).toBe(false);
  await wrapper.find('[data-test="save"]').trigger("click");
  expect(api.saveFinalDraft).not.toHaveBeenCalled();
  expect(wrapper.text()).toContain("결론을 먼저 선택해 주세요");
});
```

- [x] **Step 2: 실패 확인**

Run: `npm run test --workspace @outfoot/web -- src/components/work/FinalReportsPanel.test.ts`
Expected: FAIL (기본값 ‘보류’로 저장 요청 발생)

- [x] **Step 3: 구현**

```ts
type EditContent = Omit<FinalReportContent, "decision"> & { decision: FinalDecision | null };
function blank(): EditContent {
  return { decision: null, internalConclusion: "", customer: { summary: "", direction: "", precautions: "", followUpDate: null, followUpReason: "" }, closureReason: "", revisionReason: "", sourceRunId: null };
}
const decisionError = ref("");
async function send(recover = false, finalize = false) {
  if (!recover && edit.value && edit.value.decision === null) { decisionError.value = "결론을 먼저 선택해 주세요."; return; }
  decisionError.value = "";
  // 기존 send 본문: 요청 본문 생성 시 { ...edit.value, decision: edit.value.decision as FinalDecision }
}
```

결론 입력은 Task 15에서 `UiChoiceGroup`(`data-test="decision"`)으로 바꾸므로, 이 Task에서는 기존 `<select>`에 `<option :value="null" disabled>결론 선택</option>`을 첫 항목으로 추가해 테스트 선택자를 `select` 기준으로 맞춘다(`expect(select.element.value).toBe("")`).

- [x] **Step 4: 통과 확인**

Run: `npm run test --workspace @outfoot/web -- src/components/work/FinalReportsPanel.test.ts`
Expected: PASS

- [x] **Step 5: 검토 준비**

**Task 3 실행 기록 (2026-10-26)** — `FinalReportsPanel.vue`(편집 상태 `EditContent`, 새 작성본 결론 `null`, 결론 없이 저장하면 “결론을 먼저 선택해 주세요.”(선택 상자 아래 `field-error`, `aria-describedby` 연결), 비활성 안내 항목 ‘결론 선택’, 선택 상자 `data-test="decision"`), 테스트(신규 1건 + 기본값에 기대던 기존 3건은 저장 전에 결론 선택). 계획 코드와 달라진 점: 테스트는 현행 하네스 `open()`과 선택 상자 기준이며, `:value="null"` 안내 항목의 DOM 값이 글자로 읽혀 `value === ""` 대신 ‘안내 항목 선택·비활성’으로 확인합니다. 검증: 수정 전 동작에서 실패 확인 → 9건 통과, 웹 512건, 저장소 전체 통과·`npm test` 1,249건 실패 0.

---

### Task 4: 공통 모달 층과 위험 행동 확인 대화상자·파일 삭제 확인

이 Task가 **첫 모달 부품**을 만들므로 공통 모달 층(`app/modalStack.ts`)도 여기서 만들고, 기존 `UiDialog`를 같은 층으로 옮깁니다(최종 검토 R1). 계획 이전 판은 `#app` 전체를 inert로 만들면서 확인 창과 기존 `UiDialog`를 `#app` 안에 두었고, 사이드 패널 안에서 연 확인 창은 inert인 패널 하위에 놓였습니다(Codex 메모리 검사로 확인). 이번 구조는 모든 모달을 `#app` 밖 `#modal-root`의 **형제 층**으로 렌더해 그 문제를 없앱니다.

**Files:**
- Create: `apps/web/src/app/modalStack.ts`, `apps/web/src/app/modalStack.test.ts`
- Create: `apps/web/src/components/ui/UiConfirmDialog.vue`, `apps/web/src/components/ui/UiConfirmDialog.test.ts`
- Create: `apps/web/src/test/dom.ts`, `apps/web/src/test/files.ts`(테스트 하네스 절의 코드)
- Modify: `apps/web/src/components/ui/UiDialog.vue`(공통 모달 층, props·emit·`persistent` 의미 유지), `apps/web/src/test/setup.ts`(안전망 `resetModalStackForTest()`), `apps/web/src/app/stickyFocus.ts:19,21`·`stickyFocus.test.ts`(대화상자 판별에 `[role="alertdialog"]`·`.modal-layer` 추가), `apps/web/src/styles/global.css:268`(`.modal-layer`, 배경의 `z-index`를 층으로 이동)
- Modify(테스트 이전, Step 4): 기존 `UiDialog` 소비 테스트 — `pages/WorkPage.test.ts`, `pages/PreviewPages.test.ts`, `pages/WorkSessionEnd.test.ts`, `pages/WorkDraft.test.ts`, `components/consultations/ConsultationsPage.test.ts`, `components/work/FinalReportsPanel.test.ts`, `components/work/ConsultationWorkPanel.test.ts`, `components/patients/PatientsPage.test.ts`, `components/admin/AdminRecordsPanel.test.ts`, `components/admin/AdminUsersPanel.test.ts`, `components/media/MediaPanel.test.ts`(사진 크게 보기), 그 밖에 Step 4 검색에 걸리는 파일
- Modify: `apps/web/src/components/media/MediaPanel.vue:170,228`
- Test: `apps/web/src/components/media/MediaPanel.test.ts`

**Interfaces:**
- Produces:
  - `app/modalStack.ts`: `modalHost(): HTMLElement`(없으면 body 직속 `#modal-root`를 만들어 반환, `#app` 밖), `openModal(id: symbol): void`(순서 끝에 넣고 그때의 초점 요소를 기억, `#app`에 `inert`), `closeModal(id: symbol): ClosedModal | null`(순서에서 빼고 남은 모달이 없으면 `#app` inert 해제. **재검토 N4**: 순서에 없던 모달이면 `null`, 실제로 뺐으면 `{ returnFocus }` — 열 때 기억한 초점 요소, 없으면 `null`), `restoreFocus(closed: ClosedModal | null): Promise<void>`(`null`이면 아무것도 하지 않음. 아니면 nextTick 뒤 ① 지금 초점이 조작 가능한 위치면 그대로 ② 연 버튼이 조작 가능하면 연 버튼 ③ 아니면 남은 최상위 층의 `tabindex="-1"` 대상), `isTopModal(id): boolean`(반응형), `modalDepth(id): number`(열린 순서 0부터, 닫힘 -1), `modalLayerAttrs(id)`(재검토 N1), `openModalCount(): number`, `resetModalStackForTest(): void`.
  - **층 구조(모든 모달 공통)**: `<Teleport :to="modalHost()"><div class="modal-layer" v-bind="modalLayerAttrs(id)">배경 + 패널</div></Teleport>`. `modalLayerAttrs(id)`는 `style.zIndex = 50 + 모달 순서 깊이`, `data-modal-depth`, 맨 위가 아니면 `inert`를 함께 돌려줍니다(재검토 N1). **표시 순서·inert·Esc/Tab/바깥 클릭 처리·테스트 도우미 `bodyButton`이 모두 같은 모달 순서(`isTopModal`·`modalDepth`)를 기준**으로 하며, ‘나중에 연 층이 DOM 뒤에 생긴다’는 가정은 쓰지 않습니다(미리 마운트된 `UiSidePanel`은 닫혀 있어도 Teleport 위치가 먼저 정해짐). 중첩해서 열어도 DOM에서는 `#modal-root` 아래 형제 층이므로 위 층이 아래 층의 inert를 상속하지 않고, 위 층의 키·클릭 이벤트가 아래 층으로 전파되지 않습니다. 맨 위 층만 inert가 없고, 아래 층과 `#app`은 inert입니다.
  - 열기·닫기 순서: 열 때 `onBeforeMount`(대화상자)·`open` 감시(사이드 패널)에서 `openModal` → 첫 렌더부터 맨 위 층. 닫을 때 `closeModal`(순서 제거, 마지막이면 `#app` inert 해제) → nextTick(아래 층의 inert 해제가 DOM에 반영) → `restoreFocus`(위 층을 연 버튼, 마지막이면 원래 초점). 세 소비처(`UiDialog`·`UiConfirmDialog`·`UiSidePanel`)는 모두 `restoreFocus(closeModal(id))` 한 가지 형태로만 부르며, 처음부터 닫혀 있던 패널의 언마운트·중복 정리는 `closeModal`이 `null`을 돌려 초점을 건드리지 않습니다(재검토 N4).
  - `<UiConfirmDialog title target confirm-label tone="danger" :busy :confirm-disabled :cancel-disabled @confirm @cancel>` — `target: Array<{ label: string; value: string }>`(대상 정보), 기본 slot = 영향 설명. 열리면 **취소 버튼**에 포커스(취소가 막혀 있으면 첫 조작 요소), Esc·취소 = `cancel`, 처리 중(`busy`)이나 `cancelDisabled`이면 닫지 않음(`cancelDisabled`는 재검토 N5 — Task 22의 결과 불명 대기에서 현행 ‘취소 비활성’을 유지하기 위한 것, 기본 false). 바깥 클릭으로 닫지 않음. `data-test` 등 나머지 속성은 `inheritAttrs: false`로 `role="alertdialog"` 패널에 붙입니다(Teleport 루트에는 속성이 상속되지 않음).
  - `UiDialog`(기존 props `title`·`persistent`, emit `close` 그대로): 같은 층 구조. `persistent`는 지금처럼 **바깥 클릭만** 막고 Esc·닫기 버튼은 그대로(`TemporaryPasswordDialog.vue:27`의 임시 비밀번호 전달, `FinalReportsPanel.vue:96`의 `:persistent="busy"`). 소비처가 넘기는 나머지 속성(`AdminRecordsPanel.vue:81`의 `busy` 등)은 `role="dialog"` 패널에 붙입니다.
  - 맨 위가 아닌 층은 Esc·Tab·바깥 클릭을 처리하지 않습니다(브라우저에서는 inert가 막고, JSDOM에서는 이 조건이 막음).

- [x] **Step 1: 실패 테스트(공통 모달 층)**

```ts
// apps/web/src/app/modalStack.test.ts — JSDOM은 inert의 실제 포커스·포인터 차단을 구현하지 않으므로
// DOM 구조(층 위치·inert 속성과 조상)·Esc 전파·초점 복귀 호출만 검사합니다. 실제 차단은 Task 23 브라우저 확인.
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import UiConfirmDialog from "../components/ui/UiConfirmDialog.vue";
import UiDialog from "../components/ui/UiDialog.vue";
import { appRoot, bodyFind, bodyGet, topModalLayer } from "../test/dom";
import { closeModal, openModalCount, restoreFocus } from "./modalStack";

const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = ""; });
// 실제 화면처럼 대화상자 안의 버튼이 확인 창을 엽니다(계정 관리 → 위험 행동 확인과 같은 중첩).
const Nested = defineComponent({
  components: { UiDialog, UiConfirmDialog },
  props: { persistent: { type: Boolean, default: false } },
  setup() { return { dialog: ref(false), confirm: ref(false), closed: ref(0) }; },
  template: `<button id="opener-a" type="button" @click="dialog = true">계정 관리</button>
    <UiDialog v-if="dialog" title="계정 관리" :persistent="persistent" @close="dialog = false; closed++">
      <button id="opener-b" type="button" @click="confirm = true">사용 중지…</button>
      <input id="dialog-input" aria-label="합성 입력">
      <UiConfirmDialog v-if="confirm" title="사용 중지할까요?" confirm-label="사용 중지" :target="[{ label: '계정', value: '합성 시술자' }]" data-test="confirm-layer" @cancel="confirm = false" @confirm="confirm = false" />
    </UiDialog>`,
});
async function openDialog(props: { persistent?: boolean } = {}) {
  const wrapper = mount(Nested, { attachTo: appRoot(), props }); mounted.push(wrapper);
  const opener = bodyGet("#opener-a"); (opener.element as HTMLElement).focus();
  await opener.trigger("click"); await flushPromises();
  return wrapper;
}
async function openConfirm() {
  const opener = bodyGet("#opener-b"); (opener.element as HTMLElement).focus();
  await opener.trigger("click"); await flushPromises();
}
// 층이 없으면(예: Teleport 전 구조) TypeError가 아니라 기대값 불일치로 실패하도록 먼저 확인합니다(하네스 규칙 3).
const layerOf = (selector: string) => { const layer = bodyGet(selector).element.closest(".modal-layer"); expect(layer, `${selector}의 모달 층`).not.toBeNull(); return layer!; };

describe("공통 모달 층", () => {
  it("모달은 #app 밖 #modal-root의 자기 층에 렌더되고, 배경 #app만 inert다", async () => {
    await openDialog();
    const layer = layerOf('[role="dialog"]');
    expect(layer.parentElement?.id).toBe("modal-root");
    expect(document.getElementById("app")!.contains(layer)).toBe(false);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    expect(layer.closest("[inert]")).toBeNull();
    expect(document.activeElement?.textContent).toBe("계정 관리");          // 제목에 첫 초점(현행 UiDialog)
  });
  it("대화상자 안에서 연 확인 창은 아래 대화상자의 하위가 아닌 형제 층이고, 아래 층만 inert다", async () => {
    await openDialog(); await openConfirm();
    const confirm = bodyGet('[role="alertdialog"]');
    expect(confirm.attributes("data-test")).toBe("confirm-layer");              // 나머지 속성은 패널에 붙음
    expect(confirm.element.closest("[inert]")).toBeNull();                      // 위 층은 inert 조상이 없음
    expect(layerOf('[role="dialog"]').hasAttribute("inert")).toBe(true);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(2);
    expect(document.activeElement?.textContent).toBe("취소");
    const confirmLayer = confirm.element.closest<HTMLElement>(".modal-layer")!;
    expect(Number(confirmLayer.style.zIndex)).toBeGreaterThan(Number((layerOf('[role="dialog"]') as HTMLElement).style.zIndex));   // 표시 순서 = 모달 순서(재검토 N1)
    expect(topModalLayer()).toBe(confirmLayer);
  });
  it("아래 층에서 일어난 Tab·Esc는 처리하지 않는다(맨 위 층만 키 처리, 재검토 N3)", async () => {
    await openDialog(); await openConfirm();
    const lower = bodyGet('[role="dialog"]').element;
    for (const key of ["Tab", "Escape"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      lower.dispatchEvent(event);
      expect(event.defaultPrevented, key).toBe(false);
    }
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  });
  it("위 확인 창의 Esc는 그 창만 닫고 아래 대화상자로 전파되지 않으며, 초점은 확인 창을 연 버튼으로 돌아온다", async () => {
    const wrapper = await openDialog(); await openConfirm();
    await bodyGet('[role="alertdialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[role="alertdialog"]')).toBeNull();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(wrapper.vm.closed).toBe(0);
    expect(layerOf('[role="dialog"]').hasAttribute("inert")).toBe(false);       // 아래 층이 다시 맨 위
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);   // 아래 대화상자가 열려 있어 유지
    expect(document.activeElement?.id).toBe("opener-b");
  });
  it("아래 층의 바깥 영역을 눌러도 닫히지 않는다(맨 위 층만 처리)", async () => {
    await openDialog(); await openConfirm();
    await layerOf('[role="dialog"]').querySelector<HTMLElement>(".dialog-backdrop")!.click(); await flushPromises();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  });
  it("마지막 모달을 닫으면 #app inert를 풀고 처음 연 버튼으로 초점이 돌아간다", async () => {
    await openDialog();
    await bodyGet('[role="dialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-a");
    expect(openModalCount()).toBe(0);
  });
  it("persistent 대화상자는 바깥 클릭으로 닫히지 않고 Esc로는 닫힌다(임시 비밀번호 전달 의미 유지)", async () => {
    await openDialog({ persistent: true });
    await bodyGet(".dialog-backdrop").trigger("click"); await flushPromises();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    await bodyGet('[role="dialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  it("순서에 없던 모달을 정리해도(중복 정리·처음부터 닫힘) 순서와 현재 입력 초점이 바뀌지 않는다(재검토 N4)", async () => {
    await openDialog();
    const input = bodyGet("#dialog-input").element as HTMLInputElement; input.focus();
    const stale = Symbol("stale");
    expect(closeModal(stale)).toBeNull();                  // 실제로 뺀 항목이 없음
    await restoreFocus(closeModal(stale)); await flushPromises();
    expect(openModalCount()).toBe(1);
    expect(document.activeElement).toBe(input);            // 남은 최상위 층으로 끌어가지 않음
  });
  it("모달이 열린 채 화면이 언마운트되면 순서·#app inert·층이 남지 않는다", async () => {
    const wrapper = await openDialog(); await openConfirm();
    expect(openModalCount()).toBe(2);
    mounted.splice(mounted.indexOf(wrapper), 1); wrapper.unmount(); await flushPromises();
    expect(openModalCount()).toBe(0);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0);
  });
});
```

```ts
// UiConfirmDialog.test.ts
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { appRoot, bodyButton, bodyGet } from "../../test/dom";
import UiConfirmDialog from "./UiConfirmDialog.vue";

const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = ""; });
describe("위험 행동 확인", () => {
  it("대상 정보와 영향을 보여 주고 취소에 첫 포커스를 둔다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "파일을 삭제할까요?", confirmLabel: "파일 삭제", target: [{ label: "파일", value: "발도장 · 왼쪽" }] }, slots: { default: "원본은 보존됩니다." } });
    mounted.push(wrapper); await flushPromises();
    expect(bodyGet('[role="alertdialog"]').attributes("aria-labelledby")).toBeTruthy();
    expect(bodyGet('[role="alertdialog"]').text()).toContain("발도장 · 왼쪽");   // Teleport되므로 wrapper.text()가 아님
    expect(document.activeElement?.textContent).toContain("취소");
  });
  it("Esc와 취소는 cancel, 확인은 confirm, 처리 중에는 닫지 않는다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [], busy: true } });
    mounted.push(wrapper); await flushPromises();
    await bodyGet('[role="alertdialog"]').trigger("keydown", { key: "Escape" });
    expect(wrapper.emitted("cancel")).toBeUndefined();
    await wrapper.setProps({ busy: false });
    await bodyGet('[role="alertdialog"]').trigger("keydown", { key: "Escape" });
    expect(wrapper.emitted("cancel")).toHaveLength(1);
    await bodyGet('[data-test="confirm"]').trigger("click");
    expect(wrapper.emitted("confirm")).toHaveLength(1);
  });
  // 재검토 N3: JSDOM에서는 키 이벤트 차단(defaultPrevented)과 focus() 호출 결과만 검사합니다. 실제 Tab 이동은 Task 23 브라우저 확인.
  it("처리 중이라 누를 요소가 없으면 Tab·Shift+Tab을 막고 초점을 패널에 두며, Esc로 닫지 않는다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [] } });
    mounted.push(wrapper); await flushPromises();
    const panel = bodyGet('[role="alertdialog"]').element as HTMLElement;
    expect(document.activeElement?.textContent).toBe("취소");
    await wrapper.setProps({ busy: true }); await flushPromises();
    expect(document.activeElement).toBe(panel);                     // 초점이 있던 취소 버튼이 비활성화되면 패널(tabindex="-1")로
    for (const shiftKey of [false, true]) {
      const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
      panel.dispatchEvent(event);
      expect(event.defaultPrevented, `shift=${shiftKey}`).toBe(true);
      expect(document.activeElement).toBe(panel);
    }
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(wrapper.emitted("cancel")).toBeUndefined();               // 처리 중 Esc·취소로 닫지 않는 기존 계약
  });
  it("처음부터 처리 중이면 패널에 초점을 두고, 처리가 끝나면 취소 버튼으로 돌려 Tab 순환을 이어 간다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [], busy: true } });
    mounted.push(wrapper); await flushPromises();
    const panel = bodyGet('[role="alertdialog"]').element as HTMLElement;
    expect(document.activeElement).toBe(panel);
    await wrapper.setProps({ busy: false }); await flushPromises();
    expect(document.activeElement?.textContent).toBe("취소");
    (bodyGet('[data-test="confirm"]').element as HTMLElement).focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    panel.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe("취소");        // 마지막 → 첫 요소로 순환
  });
  it("cancelDisabled이면 취소·Esc로 닫지 않고 첫 조작 요소에 초점을 둔다(재검토 N5 — 결과 불명 대기용)", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [], cancelDisabled: true, confirmDisabled: true }, slots: { default: '<button id="recover" type="button">같은 요청으로 결과 확인</button>' } });
    mounted.push(wrapper); await flushPromises();
    expect(bodyButton("취소").attributes("disabled")).toBeDefined();
    expect(document.activeElement?.id).toBe("recover");
    bodyGet('[role="alertdialog"]').element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(wrapper.emitted("cancel")).toBeUndefined();
  });
});
```

- [x] **Step 2: 실패 확인**

Run: `npm run test --workspace @outfoot/web -- src/app/modalStack.test.ts src/components/ui/UiConfirmDialog.test.ts`
Expected: FAIL (`modalStack`·`UiConfirmDialog` 없음, 하네스 `dom.ts`는 이 Task에서 먼저 만듦)

- [x] **Step 3: 구현**

```ts
// apps/web/src/app/modalStack.ts — 열린 모달(UiDialog·UiConfirmDialog·UiSidePanel)의 공통 층과 순서(최종 검토 R1)
import { nextTick, shallowRef } from "vue";
type Entry = { id: symbol; returnFocus: HTMLElement | null };
const HOST_ID = "modal-root";
const stack = shallowRef<readonly Entry[]>([]);
/** 모든 모달이 Teleport할 독립 영역. body 직속이라 #app의 inert를 상속하지 않습니다. */
export function modalHost(): HTMLElement {
  let host = document.getElementById(HOST_ID);
  if (!host) { host = document.createElement("div"); host.id = HOST_ID; document.body.append(host); }
  return host;
}
function syncBackground(): void {
  const app = document.getElementById("app");
  if (stack.value.length) app?.setAttribute("inert", ""); else app?.removeAttribute("inert");
}
export function openModal(id: symbol): void {
  if (stack.value.some((entry) => entry.id === id)) return;
  const active = document.activeElement;
  stack.value = [...stack.value, { id, returnFocus: active instanceof HTMLElement && active !== document.body ? active : null }];
  syncBackground();
}
/** closeModal 결과(재검토 N4). null = 순서에 없던 모달(처음부터 닫혀 있었거나 이미 정리됨) → 초점을 건드리지 않음.
 * 객체 = 실제로 순서에서 뺐음. returnFocus는 그 모달을 열 때의 초점 요소(없으면 null). */
export type ClosedModal = { returnFocus: HTMLElement | null };
/** 순서에서 빼고 배경을 맞춥니다. 여러 번 불러도 안전하며, 두 번째부터는 null입니다. */
export function closeModal(id: symbol): ClosedModal | null {
  const entry = stack.value.find((item) => item.id === id);
  if (!entry) return null;
  stack.value = stack.value.filter((item) => item.id !== id);
  syncBackground();
  return { returnFocus: entry.returnFocus };
}
/** 키보드로 조작 가능한 위치에 있는 초점인지: 문서에 붙어 있고, body가 아니며, inert 조상이 없음. */
const usableFocus = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement && element !== document.body && element.isConnected && !element.closest("[inert]");
/** 남은 최상위 층(모달 순서의 마지막 = data-modal-depth가 가장 큰 층)의 초점 대상(tabindex="-1" 패널·제목). N1과 같은 순서를 씁니다. */
function topLayerFocusTarget(): HTMLElement | null {
  const depth = stack.value.length - 1;
  return depth < 0 ? null : document.querySelector<HTMLElement>(`#${HOST_ID} > .modal-layer[data-modal-depth="${depth}"] [tabindex="-1"]`);
}
/** 닫힌 층 제거·남은 층의 inert 해제가 DOM에 반영된 뒤(nextTick) 실제 상태로 판단합니다(재검토 N1·N4).
 * 1) 순서에 없던 모달의 정리(null) → 아무것도 하지 않음(다른 모달의 초점 보존)
 * 2) 지금 초점이 조작 가능한 위치에 있음(예: 아래 층을 닫는 동안 위 층 입력칸에 있던 초점) → 그대로 둠
 * 3) 연 버튼이 조작 가능함 → 연 버튼으로(정상적인 최상위 닫기)
 * 4) 연 버튼이 사라졌거나 아직 inert 안 → 남은 최상위 층으로(없으면 그대로) */
export async function restoreFocus(closed: ClosedModal | null): Promise<void> {
  if (!closed) return;
  await nextTick();
  if (usableFocus(document.activeElement)) return;
  if (usableFocus(closed.returnFocus)) { closed.returnFocus.focus(); return; }
  topLayerFocusTarget()?.focus();
}
export const isTopModal = (id: symbol): boolean => stack.value.at(-1)?.id === id;
export const openModalCount = (): number => stack.value.length;
/** 재검토 N1: 표시 순서는 DOM 위치가 아니라 이 순서(깊이)로 정합니다. 열린 순서의 깊이(0부터), 닫혀 있으면 -1. */
export const MODAL_BASE_Z_INDEX = 50;
export const modalDepth = (id: symbol): number => stack.value.findIndex((entry) => entry.id === id);
/** 층 요소에 그대로 v-bind합니다. z-index·깊이 표시·inert가 모두 같은 순서(isTopModal)를 씁니다. */
export function modalLayerAttrs(id: symbol): { style: { zIndex: number }; "data-modal-depth": number; inert: true | undefined } {
  const depth = modalDepth(id);
  return { style: { zIndex: MODAL_BASE_Z_INDEX + Math.max(depth, 0) }, "data-modal-depth": depth, inert: isTopModal(id) ? undefined : true };
}
/** 테스트 격리용 안전망: 남은 순서·#app inert·모달 영역을 지웁니다. 잔여 검사는 각 모달 테스트가 직접 합니다. */
export function resetModalStackForTest(): void {
  stack.value = [];
  document.getElementById("app")?.removeAttribute("inert");
  document.getElementById(HOST_ID)?.remove();
}
```

```vue
<!-- UiDialog.vue(기존 파일 교체 — props·emit·문구·persistent 의미는 그대로) -->
<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onMounted, onUnmounted, ref, useId } from "vue";
import { closeModal, isTopModal, modalHost, modalLayerAttrs, openModal, restoreFocus } from "../../app/modalStack";

// 영향이 큰 작업의 대상 확인 화면입니다. 열리면 제목으로 포커스를 옮기고, Tab을 대화상자 안에 가두며,
// Esc·바깥 클릭·닫기로 닫힌 뒤에는 연 버튼으로 포커스를 돌려줍니다.
// persistent: 다시 볼 수 없는 값(임시 비밀번호 등)을 보여 줄 때 바깥 클릭으로는 닫지 않습니다(Esc·닫기 버튼은 그대로).
// 공통 모달 층(R1): #app 밖 #modal-root의 자기 층에 렌더하고, 맨 위 층일 때만 키·바깥 클릭을 처리합니다.
defineOptions({ inheritAttrs: false });
const props = defineProps<{ title: string; persistent?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const panel = ref<HTMLElement | null>(null);
const heading = ref<HTMLElement | null>(null);
const id = Symbol("dialog");
const host = modalHost();
const isTop = computed(() => isTopModal(id));
const layerAttrs = computed(() => modalLayerAttrs(id));   // 재검토 N1: 표시 순서·inert는 모달 순서 기준

const focusable = (): HTMLElement[] => [...(panel.value?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? [])];

function onKeydown(event: KeyboardEvent): void {
  if (!isTop.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
    return;
  }
  if (event.key !== "Tab") return;
  const items = focusable();
  if (items.length === 0) { event.preventDefault(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
function onBackdrop(): void { if (isTop.value && !props.persistent) emit("close"); }

onBeforeMount(() => openModal(id));   // 첫 렌더 전에 순서에 넣어 처음부터 맨 위 층으로 그리고, 연 버튼을 기억합니다.
onMounted(async () => { await nextTick(); heading.value?.focus(); });
onUnmounted(() => { void restoreFocus(closeModal(id)); });
</script>

<template>
  <Teleport :to="host">
    <div class="modal-layer" v-bind="layerAttrs">
      <div class="dialog-backdrop" @click.self="onBackdrop">
        <div ref="panel" class="dialog-panel" role="dialog" aria-modal="true" :aria-labelledby="titleId" v-bind="$attrs" @keydown="onKeydown">
          <h2 :id="titleId" ref="heading" tabindex="-1">{{ title }}</h2>
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>
```

```vue
<!-- UiConfirmDialog.vue -->
<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { closeModal, isTopModal, modalHost, modalLayerAttrs, openModal, restoreFocus } from "../../app/modalStack";
defineOptions({ inheritAttrs: false });
// cancelDisabled(재검토 N5): 결과 불명 대기처럼 소비처가 취소를 막아야 할 때(Task 22 상담 삭제). 기본은 false.
const props = withDefaults(defineProps<{ title: string; confirmLabel: string; target: Array<{ label: string; value: string }>; tone?: "danger" | "primary"; busy?: boolean; confirmDisabled?: boolean; cancelDisabled?: boolean }>(), { tone: "danger", busy: false, confirmDisabled: false, cancelDisabled: false });
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const titleId = useId();
const cancelButton = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const id = Symbol("confirm-dialog");
const host = modalHost();
const isTop = computed(() => isTopModal(id));
const layerAttrs = computed(() => modalLayerAttrs(id));   // 재검토 N1: 표시 순서·inert는 모달 순서 기준
const focusable = (): HTMLElement[] => [...(panel.value?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])") ?? [])];
/** 평소 초점 위치: 누를 수 있는 취소 버튼, 없으면 첫 조작 요소, 그것도 없으면 패널. */
const restingTarget = (): HTMLElement | null => cancelButton.value && !cancelButton.value.disabled ? cancelButton.value : focusable()[0] ?? panel.value;
const focusInside = (): boolean => !!panel.value && panel.value.contains(document.activeElement) && document.activeElement !== panel.value;
// 재검토 N3: 처리 중(busy)에는 취소·확인이 모두 비활성이라 누를 요소가 없을 수 있습니다. 이때 Tab·Shift+Tab을 막고 패널(tabindex="-1")에 초점을 둡니다.
function onKeydown(event: KeyboardEvent): void {
  if (!isTop.value) return;
  if (event.key === "Escape") { event.preventDefault(); if (!props.busy && !props.cancelDisabled) emit("cancel"); return; }
  if (event.key !== "Tab") return;
  const items = focusable();
  if (!items.length) { event.preventDefault(); panel.value?.focus(); return; }
  const first = items[0], last = items[items.length - 1];
  if (!focusInside()) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }   // 패널 자체에 있던 초점(처리 중 뒤)도 안에서 이어 감
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
// 이미 초점이 있던 버튼이 처리 중 전환으로 비활성화되면(브라우저는 초점을 body로 보냄) 패널로 옮기고, 처리가 끝나면 평소 위치(취소 버튼, 막혀 있으면 첫 조작 요소)로 돌려 키보드 조작을 이어 갑니다.
watch(() => props.busy, async (busy) => {
  await nextTick();   // disabled 반영 뒤
  if (!isTop.value || !panel.value) return;
  const active = document.activeElement;
  if (busy && (!focusInside() || (active instanceof HTMLButtonElement && active.disabled))) panel.value.focus();
  else if (!busy && !focusInside()) restingTarget()?.focus();
});
onBeforeMount(() => openModal(id));
onMounted(async () => { await nextTick(); (props.busy ? panel.value : restingTarget())?.focus(); });
onUnmounted(() => { void restoreFocus(closeModal(id)); });
</script>

<template>
  <Teleport :to="host">
    <div class="modal-layer" v-bind="layerAttrs">
      <div class="dialog-backdrop">
        <div ref="panel" class="dialog-panel" role="alertdialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1" v-bind="$attrs" @keydown="onKeydown">
          <h2 :id="titleId">{{ title }}</h2>
          <dl v-if="target.length" class="detail-grid dialog-target"><div v-for="item in target" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div></dl>
          <div class="form-stack"><slot /></div>
          <div class="action-bar">
            <button ref="cancelButton" class="secondary-button" type="button" :disabled="busy || cancelDisabled" @click="emit('cancel')">취소</button>
            <button data-test="confirm" :class="tone === 'danger' ? 'danger-button' : 'primary-button'" type="button" :disabled="busy || confirmDisabled" @click="emit('confirm')">{{ busy ? '처리 중…' : confirmLabel }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
```

`global.css`:

```css
/* 공통 모달 층(R1). 표시 순서는 DOM 위치로 정하지 않습니다(재검토 N1): z-index는 층마다 modalLayerAttrs()가 인라인으로 50 + 모달 순서 깊이를 주고,
   inert·data-modal-depth도 같은 순서를 씁니다. 미리 마운트된 패널은 DOM에서 앞쪽에 있어도 나중에 열리면 위에 보입니다. */
.modal-layer { position: fixed; inset: 0; }
/* 268행 .dialog-backdrop: position: fixed·z-index: 50 → 층 안을 채우는 position: absolute; inset: 0으로(나머지 속성 그대로) */
.dialog-backdrop { position: absolute; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(16 35 56 / 45%); }
```

`stickyFocus.ts:19,21`의 대화상자 판별 선택자 `'[role="dialog"], .dialog-backdrop'`를 `'[role="dialog"], [role="alertdialog"], .modal-layer'`로 바꾸고, `stickyFocus.test.ts`에 `role="alertdialog"`와 `.modal-layer` 안 포커스는 스크롤하지 않는 사례를 추가합니다.

- [x] **Step 4: 기존 `UiDialog` 소비 테스트 이전(최종 검토 R7)** — `UiDialog`가 Teleport되면 기존 테스트의 `wrapper` 기준 조회가 조용히 비게 됩니다(특히 ‘없음’ 확인). 문서만 고치지 않고 아래 검색으로 **모든** 사용처를 같은 규칙으로 바꿉니다.

Run: `rg -n 'role="dialog"|role=\\"dialog\\"|dialog-backdrop|alertdialog|dialogButton|저장하지 않고 이동|계속 작성|기다리기|결과를 보지 않고 이동|임시 비밀번호|링크를 재발급할까요|링크를 폐기할까요|최종확정 검토|상담 삭제 확인|감사 기록 상세|계정 관리|사용자 등록' apps/web/src -g '*.test.ts'`
(2026-10-19 재확인: `role="dialog"` 문자만 56행·11개 파일, 위 검색 전체 96행·12개 파일 — `MediaPanel.test.ts` 포함. 건수는 참고값입니다. 완료 조건은 고정 건수가 아니라 **착수 시점에 이 검색을 다시 실행한 결과 전부**를 아래 규칙대로 옮기는 것입니다. 이전 판의 ‘57행’은 검색식 차이로 생긴 오기였습니다.)

| 현행 | 바꿀 형태 |
| --- | --- |
| `wrapper.get('[role="dialog"]')…`·`w.find('[role="dialog"]')…` | `bodyGet('[role="dialog"]')…` |
| `expect(wrapper.find('[role="dialog"]').exists()).toBe(false)` | `expect(bodyFind('[role="dialog"]')).toBeNull()` |
| `expect(wrapper.find('[role="dialog"]').exists()).toBe(true)` | `expect(bodyFind('[role="dialog"]')).not.toBeNull()` |
| 대화상자 안 버튼(`dialogButton(wrapper, label)`, `button(wrapper, "저장하지 않고 이동")` 등) | `bodyButton(label)` |
| `wrapper.text()`로 대화상자 문구 확인 | `bodyGet('[role="dialog"]').text()` |
| `wrapper.get(".dialog-backdrop")` | `bodyGet(".dialog-backdrop")` |
| 포커스를 검사하는 마운트(`attachTo: document.body`) | `attachTo: appRoot()` |
| 대화상자 밖 알림만 고르는 `!notice.element.closest('[role="dialog"]')` | 그대로(대화상자 알림은 이제 wrapper 밖) |

완료 조건: `rg -n "\.(get|find|findAll)\('\[role=\"(alert)?dialog\"\]" apps/web/src -g '*.test.ts'`가 0행이고, 바꾼 테스트의 **기대 동작은 그대로**입니다(선택자만 바뀜). 대화상자 문구·버튼 이름·호출 횟수 기대값을 바꿔야 통과한다면 이전 실수이므로 멈추고 원인을 찾습니다.

- [x] **Step 5: 통과 확인(모달 층)**

Run: `npm run test --workspace @outfoot/web`
Expected: PASS(Step 1 모달 층·확인 창 테스트, 이전한 기존 대화상자 테스트 전부)

- [x] **Step 6: 실패 테스트(파일 삭제)**

```ts
// MediaPanel.test.ts 추가 — 확인 창은 Teleport되므로 body에서 찾습니다(R7). open()은 attachTo: appRoot()로 마운트.
it("파일 삭제는 대상 정보가 있는 확인 뒤에만 요청하고, 취소하면 요청하지 않는다", async () => {
  const { wrapper, api } = await openWithFootprints(["LEFT"]);   // 테스트 하네스 절 참조
  await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
  expect(api.removeMedia).not.toHaveBeenCalled();
  expect(bodyGet('[role="alertdialog"]').text()).toContain("발도장 · 왼쪽");
  await bodyButton("취소").trigger("click"); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull();
  expect(api.removeMedia).not.toHaveBeenCalled();
  await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
  await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
  expect(api.removeMedia).toHaveBeenCalledTimes(1);
});
```

- [x] **Step 7: MediaPanel 변경**

```ts
const removeTarget = ref<MediaAsset | null>(null);
function askRemove(asset: MediaAsset): void { if (canReplaceOrRemove(asset)) removeTarget.value = asset; }
function confirmRemove(): void {
  const asset = removeTarget.value; removeTarget.value = null;
  if (!asset) return;
  const access = { ...props.access }; const target = { id: asset.id, version: asset.version };
  void change(() => removeMedia(access, target), "파일 삭제");
}
```

템플릿: 기존 삭제 버튼을 `<button data-test="remove" class="danger-button" type="button" :disabled="!canEdit" @click="askRemove(asset)">파일 삭제</button>`로, 패널 끝에 다음을 추가.

```vue
<UiConfirmDialog v-if="removeTarget" title="파일을 삭제할까요?" confirm-label="파일 삭제"
  :target="[{ label: '파일', value: `${typeLabel(removeTarget.mediaType)} · ${sideLabel(removeTarget.laterality)}` }, { label: '등록', value: formatDateTime(removeTarget.createdAt) }]"
  @confirm="confirmRemove" @cancel="removeTarget = null">
  <p v-if="isPublic">이 사진은 질문지에 첨부되지 않습니다.</p>
  <p v-else>목록과 좌우 칸에서 빠집니다. 원본 기록은 보존되며 화면에서 되돌릴 수 없습니다.</p>
</UiConfirmDialog>
```

- [x] **Step 8: 통과 확인**

Run: `npm run test --workspace @outfoot/web`
Expected: PASS(공개 질문지 사진 테스트에서 삭제 클릭 뒤 확인 단계를 추가해야 하면 그 테스트를 `bodyButton`으로 확인 클릭을 포함해 갱신). 실제 브라우저의 inert 차단·Tab 순환은 이 단계에서 판정하지 않고 Task 23 ‘모달 층’ 확인으로 넘깁니다.

- [x] **Step 9: 검토 준비**

**Task 4 실행 기록 (2026-10-26)** — 계획 코드 블록을 문서에서 그대로 뽑아 `modalStack.ts`·`UiConfirmDialog.vue`·`UiDialog.vue`·`test/dom.ts`·`test/files.ts`와 두 테스트를 만들었습니다(손 옮김 없음). `global.css`(`.modal-layer`, `.dialog-backdrop`을 층 안 `absolute`로), `stickyFocus.ts`(alertdialog·모달 층 제외, 새 사례 2건), `test/setup.ts`(안전망), `MediaPanel.vue`(삭제 확인 창, 삭제 버튼 `danger-button`·`data-test="remove"`).
- 기존 대화상자 테스트 이전(Step 4): 선택자 변환은 계획 표대로 했고, 화면 버튼을 찾던 `button(wrapper, 이름)` 도우미 5곳은 ‘모달이 열려 있으면 최상위 모달 층(`topModalLayer`), 아니면 화면’에서 찾도록 바꿨습니다(`bodyButton`과 같은 기준, 테스트 본문·기대값 불변). 대화상자 안 요소·문구를 컴포넌트 기준으로 확인하던 단언(임시 비밀번호·사진 보기·이탈 확인 문구·상담 삭제 확인·감사 상세)을 화면 전체 기준으로 옮겼고, ‘없음’ 단언은 화면·대화상자 양쪽을 보도록 보강했습니다. 계정 대화상자를 연 채 화면의 ‘목록 새로 고침’을 누르던 테스트 1건은 대화상자를 Esc로 닫는 단계를 넣었습니다(열린 동안 화면은 조작 불가, 기대값 불변). 완료 조건 검색 0행.
- 검증: 모달 층·확인 창 14건(모듈 없음 RED → 통과), `stickyFocus` 새 사례(수정 전 2건 실패 → 통과), 삭제 확인(확인 없이 삭제되는 RED → 통과), 웹 529건, 저장소 전체 typecheck·lint(경고 0)·build 통과·`npm test` 1,266건 실패 0. 실제 브라우저의 inert 차단·Tab 순환은 Task 23에서 확인합니다.
- 후속 보완(2026-10-26, 구현 재검토 P2): 파일 삭제 확인 대상을 고른 때의 접근·세대에 묶고 `clearPrivate()`에서 비우도록 고쳤습니다. 내용·RED/GREEN은 앞쪽 ‘Task 1~7 구현 재검토 보완 기록’에 있습니다.

---

### Task 5: 환경 표시 정리와 화면 문구 규칙 검사

**Files:**
- Create: `apps/web/src/app/environment.ts`, `apps/web/src/components/ui/UiEnvironmentBanner.vue`
- Create: `apps/web/src/app/uiCopy.test.ts`
- Modify: `apps/web/src/env.d.ts`, `.env.example`, `apps/web/src/layouts/StaffLayout.vue:111-128`, `apps/web/src/pages/LoginPage.vue:90`, `apps/web/src/components/consultations/ConsultationListPanel.vue:121`, `ConsultationIntakeNewPanel.vue`, `ConsultationIntakeDetailPanel.vue`(제안값·P42·틀린 안내), `components/admin/*`(상단 설명)

**Interfaces:**
- Produces: `isSyntheticEnvironment(env?): boolean`(공개 설정 `VITE_SYNTHETIC_ENVIRONMENT === "true"`), `<UiEnvironmentBanner />`

- [x] **Step 1: 실패 테스트(문구 규칙)**

```ts
// apps/web/src/app/uiCopy.test.ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = new URL("..", import.meta.url).pathname;
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : path.endsWith(".vue") ? [path] : [];
});
// 합성 시안 화면은 별도 검토 대상이라 제외합니다.
const excluded = /(Preview|QuestionnaireTab|VisitTab|MediaTab|AnalysisTab|ResultTab)\.vue$/;
const forbidden = [/\b[OPT]\d{2}\b/, /업무 DB/, /\bAPI\b/, /\bAuth\b/, /SUMMARY_ONLY/, /\bCURRENT\b/, /\bSTALE\b/, /실제 서버 연결/, /제안값/, /직원/];   // U5: 사용자 유형은 시술자·관리자·환자뿐
// 기술 정보 접힘은 반드시 <details data-tech>로 표시합니다(예외 대상 식별).
// 2026-10-18 Codex 지적 15: 보이는 문자열과 접근성 라벨을 모두 검사하고, ‘기술 정보’ 본문만 예외로 둡니다.
// - 예외: <details data-tech> … </details>의 summary 뒤 본문(summary 자체는 보이므로 검사)
// - 포함: 태그 사이 텍스트, {{ }} 안의 문자열 리터럴, label/aria-label/title/placeholder/confirm-label 속성값
// 재검토 F8: 정규식 대신 Vue 템플릿 AST와 표현식 AST로 ‘출력될 수 있는’ 문자열만 모읍니다.
// vue 패키지에 포함된 vue/compiler-sfc(parse, babelParse)를 쓰므로 새 패키지가 필요 없습니다.
import { babelParse, parse } from "vue/compiler-sfc";
const DISPLAY_ATTRS = new Set(["label", "aria-label", "title", "placeholder", "confirm-label", "alt", "description"]);
const COMPARISONS = new Set(["===", "!==", "==", "!="]);
function outputStrings(expression: string): string[] {
  const found: string[] = [];
  const visit = (node: any, parent: any, key: string): void => {
    if (!node || typeof node.type !== "string") return;
    // 출력되지 않는 위치는 제외: 비교 연산 피연산자(currentness === 'STALE'), 객체 키, 멤버 접근 속성
    const excluded = (parent?.type === "BinaryExpression" && COMPARISONS.has(parent.operator))
      || (parent?.type === "ObjectProperty" && key === "key") || (parent?.type === "MemberExpression" && key === "property");
    if (node.type === "StringLiteral" && !excluded) found.push(node.value);
    if (node.type === "TemplateLiteral") found.push(...node.quasis.map((quasi: any) => quasi.value.cooked ?? ""));
    for (const [childKey, child] of Object.entries(node)) {
      if (["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments"].includes(childKey)) continue;
      if (Array.isArray(child)) child.forEach((item) => visit(item, node, childKey));
      else if (child && typeof child === "object") visit(child, node, childKey);
    }
  };
  visit(babelParse(`(${expression})`, { plugins: ["typescript"] }).program, null, "");
  return found;
}
// 템플릿 AST 노드 종류: 0 루트, 1 요소, 2 텍스트, 5 보간, 6 정적 속성, 7 디렉티브
const visibleText = (source: string): string => {
  const ast = parse(source).descriptor.template?.ast;
  const out: string[] = [];
  const walk = (node: any): void => {
    if (node.type === 2) out.push(node.content);
    if (node.type === 5) out.push(...outputStrings(node.content.content));
    if (node.type !== 0 && node.type !== 1) return;
    for (const prop of node.props ?? []) {
      if (prop.type === 6 && DISPLAY_ATTRS.has(prop.name) && prop.value) out.push(prop.value.content);
      if (prop.type === 7 && prop.name === "bind" && prop.arg?.content && DISPLAY_ATTRS.has(prop.arg.content) && prop.exp) out.push(...outputStrings(prop.exp.content));
    }
    const techDetails = node.tag === "details" && (node.props ?? []).some((prop: any) => prop.type === 6 && prop.name === "data-tech");
    (techDetails ? node.children.filter((child: any) => child.type === 1 && child.tag === "summary") : node.children ?? []).forEach(walk);
  };
  if (ast) walk(ast);
  return out.join("\n");
};
it.each([
  ['<template><UiField :label="\'API\'" /></template>', /API/, true],                       // 바인딩 속성의 문자열
  ["<template><UiField label='API' /></template>", /API/, true],                           // 작은따옴표 정적 속성
  ['<template><p>{{ currentness === \'STALE\' ? \'마지막으로 불러온 값\' : \'\' }}</p></template>', /STALE/, false],   // 비교값은 출력 아님
  ['<template><p>{{ currentness === \'STALE\' ? \'마지막으로 불러온 값\' : \'\' }}</p></template>', /마지막으로 불러온 값/, true],
  ["<template><details data-tech><summary>업무 DB</summary><p>SUMMARY_ONLY</p></details></template>", /업무 DB/, true],   // summary는 보임
  ["<template><details data-tech><summary>기술 정보</summary><p>SUMMARY_ONLY</p></details></template>", /SUMMARY_ONLY/, false], // 기술 정보 본문만 예외
  ["<template><p>SUMMARY_ONLY</p></template>", /SUMMARY_ONLY/, true],
] as const)("검사기 자체 사례 %s", (source, pattern, expected) => {
  expect(pattern.test(visibleText(source))).toBe(expected);
});

describe("화면 문구 규칙", () => {
  it.each(files(root).filter((file) => !excluded.test(file)))("%s 화면 문구에 내부 코드·시스템 용어가 없다", (file) => {
    const text = visibleText(readFileSync(file, "utf8"));
    for (const pattern of forbidden) expect(text, `${pattern}`).not.toMatch(pattern);
  });
});

// U5(2026-10-21): 템플릿 밖에서 화면으로 나가는 문자열(라벨 표·오류 문장)도 ‘직원’을 쓰지 않습니다.
// 주석은 AST 문자열이 아니므로 검사하지 않고, 테스트 파일·src/test(합성 자료)는 제외합니다.
const scriptFiles = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "test" ? [] : scriptFiles(path);
  return /\.(ts|vue)$/.test(path) && !/\.(test|d)\.ts$/.test(path) ? [path] : [];
});
const scriptStrings = (file: string): string[] => {
  const source = readFileSync(file, "utf8");
  const descriptor = file.endsWith(".vue") ? parse(source).descriptor : null;
  // .vue의 <script>와 <script setup>은 따로 파싱합니다(합치면 같은 이름 선언이 충돌할 수 있음).
  const blocks = descriptor ? [descriptor.script?.content, descriptor.scriptSetup?.content].filter((block): block is string => !!block) : [source];
  const found: string[] = [];
  const visit = (node: any): void => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "StringLiteral") found.push(node.value);
    if (node.type === "TemplateLiteral") found.push(...node.quasis.map((quasi: any) => quasi.value.cooked ?? ""));
    for (const [key, child] of Object.entries(node)) {
      if (["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments"].includes(key)) continue;
      if (Array.isArray(child)) child.forEach(visit); else if (child && typeof child === "object") visit(child);
    }
  };
  for (const code of blocks) visit(babelParse(code, { sourceType: "module", plugins: ["typescript"] }).program);
  return found;
};
it.each(scriptFiles(root))("%s의 화면 문자열에 ‘직원’이 없다", (file) => {
  expect(scriptStrings(file).filter((text) => text.includes("직원"))).toEqual([]);
});
```

- [x] **Step 2: 실패 확인**

Run: `npm run test --workspace @outfoot/web -- src/app/uiCopy.test.ts`
Expected: FAIL — StaffLayout(‘실제 서버 연결’, ‘직원용 메뉴’), IntakeDetail(‘P42’, ‘제안값’, ‘다른 직원이’), IntakeNew(‘O07’, ‘업무 DB’), Admin(‘업무 DB’, ‘API’, ‘직원 행위자’) 등이 목록에 나오고, 스크립트 문자열 검사에서 `adminLabels.ts`·`consultationFormat.ts`·`ConsultationIntakeDetailPanel.vue`·`MediaPanel.vue`·`PatientDetailPanel.vue`의 ‘직원’이 나옴(U5. 2026-10-21 이 검사 방식을 현행 `apps/web/src` 90개 파일에 읽기 전용으로 실행 — 파싱 오류 0, 위 5개 파일만 검출)

- [x] **Step 3: 환경 띠 구현**

```ts
// apps/web/src/app/environment.ts
export function isSyntheticEnvironment(env: Partial<ImportMetaEnv> = import.meta.env): boolean {
  return env.VITE_SYNTHETIC_ENVIRONMENT === "true";
}
```

```vue
<!-- UiEnvironmentBanner.vue -->
<script setup lang="ts">
import { isSyntheticEnvironment } from "../../app/environment";
const shown = isSyntheticEnvironment();
</script>
<template>
  <div v-if="shown" class="environment-banner" role="note">합성 데이터 검수 환경 · 실제 환자 정보를 입력하지 마세요</div>
</template>
```

`env.d.ts`에 `readonly VITE_SYNTHETIC_ENVIRONMENT?: "true" | "false";`, `.env.example`에 `VITE_SYNTHETIC_ENVIRONMENT=true`(기존 Vite 웹 빌드용 예시, 운영에는 넣지 않음 주석).

**Node 웹 빌드 연결(2026-10-18 Codex 지적 11)**: `apps/web/vite.node.config.ts`는 `envDir:false`, `envPrefix:[]`로 외부 VITE 값을 받지 않고 `define`에 공개값 두 개(`VITE_PLATFORM`, `VITE_API_BASE_URL`)만 명시합니다. 같은 방식으로 `'import.meta.env.VITE_SYNTHETIC_ENVIRONMENT': JSON.stringify(process.env.OUTFOOT_SYNTHETIC_ENVIRONMENT === 'true' ? 'true' : 'false')`를 추가합니다(빌드 시 명시 입력 하나만 허용, 값은 공개 표시용 불리언이라 비밀 아님). 착수 시 M06의 Docker·빌드 스크립트가 이 입력을 어떻게 전달할지(검수 이미지 true, 운영 이미지 false) 확인해 같은 Task에서 연결하고, `docs/24_RAILWAY_TRANSITION.md`의 공개 설정 목록에 추가합니다. 검증(재검토 F11): Node 웹 빌드(`apps/web`의 Node 빌드 명령, README 기준)를 true/false로 각각 만든 뒤, 각 산출물을 로컬에서 띄워 브라우저로 열고 **`.environment-banner` 요소가 렌더되는지**(true) / **렌더되지 않는지**(false)를 확인합니다. 번들 안 문자열 유무는 합격 기준으로 쓰지 않습니다(조건이 false여도 컴파일된 템플릿 문자열은 남을 수 있음). 루트 `npm run build`(기존 Vite 웹)만으로 대신하지 않습니다. `global.css`에 `.environment-banner { padding: 6px var(--space-4); background: #FFF4E5; color: #7A4A11; font-size: var(--text-sm); font-weight: 600; text-align: center; }`.

- [x] **Step 4: 개발 표시 제거·문구 교체**

- `StaffLayout.vue`: `UiStatusBadge` 두 쌍(실제/시안)과 `sidebar-foot`의 연결 목록 3줄 삭제 → 레이아웃 최상단에 `<UiEnvironmentBanner />`. 합성 시안 경로(`consultationFor(...)`)일 때만 `UiStatusBadge label="시안" tone="info"` 유지.
- `LoginPage.vue:90` 장문 → `<p class="auth-footnote">계정은 관리자에게 요청해 주세요.</p>`(환경 띠가 대신 알림).
- `ConsultationListPanel.vue:121` 안내 상자 삭제.
- `ConsultationIntakeNewPanel.vue` 안내 상자 → 삭제.
- `ConsultationIntakeDetailPanel.vue`: ‘제출 가능 횟수 1회 · 제안값’ 행 삭제, ‘(… 구현 제안 P42)’ 괄호 삭제, ‘유효 72시간·제출 1회는 운영 확정 전 제안값…’ → ‘링크는 72시간 동안 한 번 제출할 수 있습니다. 재발급하면 이전 링크는 쓸 수 없습니다. 링크는 직접 전달해 주세요.’, 하단 ‘사진·분석·최종결과는 이후 연결 예정입니다’ 문단 삭제.
- 관리자 패널 상단 설명 → ‘기관의 시술자·관리자 계정을 등록하고 사용 상태를 관리합니다.’(사용자, U5), ‘기관의 전체 상담과 삭제 기록을 조회합니다.’(상담 기록), ‘주요 업무 행위와 로그인 기록을 조회합니다.’(감사 기록).

- **‘직원’ 문구 교체(U5, 2026-10-21 현행 코드 대조)** — 사용자 유형은 시술자·관리자·환자뿐입니다. 저장 값·API 식별자(`STAFF`, `REVOKED_BY_STAFF`)는 그대로 두고 **보이는 글자만** 바꿉니다.
  - `components/admin/adminLabels.ts:4-5`: `STAFF:'직원'` → `'시술자·관리자'`(감사 기록에는 그때의 역할이 없으므로 둘을 함께 표시), `QUESTIONNAIRE_LINK:'질문지 링크'` → `'환자(질문지 링크)'`, `APP_USER:'직원 계정'` → `'사용자 계정'`.
  - `components/admin/AdminRecordsPanel.vue:67` ‘직원 행위자’ → ‘행위자(시술자·관리자)’, `:71` ‘직원 필터 목록을 불러오지 못했습니다’ → ‘행위자 목록을 불러오지 못했습니다’(Task 22에서 화면을 다시 짜도 같은 문구).
  - `components/admin/AdminHistoryView.vue:23` ‘직원 내부 결론’, `components/work/FinalReportsPanel.vue:115` ‘내부 결론 · 직원 전용’ → ‘내부 결론 · 고객 안내에 나오지 않음’.
  - `components/work/AiAnalysisStatus.vue:30` ‘고객 안내 초안 · 직원 검토 전용’ → ‘고객 안내 초안 · 시술자 검토용’.
  - `components/consultations/consultationFormat.ts:19` ‘직원이 폐기’ → ‘직접 폐기’. `ConsultationIntakeDetailPanel.vue:131,159`·`PatientDetailPanel.vue:218`·`media/MediaPanel.vue:70`의 ‘다른 직원이 먼저 …’ → ‘다른 사용자가 먼저 …’. `ConsultationIntakeDetailPanel.vue:320`의 ‘복사한 링크를 직원이 전달합니다’는 위 문단 교체로 사라짐.
  - `layouts/StaffLayout.vue:88` `aria-label="직원용 메뉴"` → `"주 메뉴"`, `:115` 전환 검증 문단은 위 삭제 대상. `pages/LoginPage.vue:85` Node 안내의 ‘직원 인증은’ → ‘로그인은’.
  - 서버 쪽 화면 노출 문자열: `packages/api-core/src/modules/ai/input.ts:101` 합성 초안의 ‘상담 내용을 직원이 검토 중입니다’ → ‘상담 내용을 시술자가 검토 중입니다’. **새로 만드는 합성 결과에만** 적용되며 이미 저장된 AI 원본은 바꾸지 않습니다(원본 보존). 이 문자열을 고정한 기존 테스트가 있으면 같은 Task에서 기대값만 갱신합니다. 로그 전용 문자열(`app.ts:326` ‘직원 인증 설정 없음’)은 화면에 나가지 않으므로 대상이 아닙니다.
  - 위 문구를 기대값으로 고정한 기존 테스트(예: ‘다른 직원이 먼저 수정했습니다’)는 같은 Task에서 새 문구로 기대값만 갱신합니다. 동작 기대값은 바꾸지 않습니다.
  - 착수 시 `grep -rn "직원" apps/web/src packages/*/src`로 이 목록 밖의 화면 문자열이 생겼는지 다시 확인하고, 생겼으면 같은 규칙으로 바꿉니다.

- [x] **Step 5: 통과 확인**

Run: `npm run test --workspace @outfoot/web`
Expected: PASS. `StaffLayout.test.ts`의 ‘실제 서버 연결 화면’ 기대값은 ‘배지 없음 + 환경 띠 표시(VITE_SYNTHETIC_ENVIRONMENT=true일 때)’로 갱신.

- [x] **Step 6: 검토 준비**

**Task 5 실행 기록 (2026-10-26)** — 새 파일 `app/environment.ts`·`components/ui/UiEnvironmentBanner.vue`·`app/uiCopy.test.ts`, 수정 `env.d.ts`·`.env.example`·`vite.node.config.ts`(빌드 입력 `OUTFOOT_SYNTHETIC_ENVIRONMENT`, 기본 false)·`global.css`(`.environment-banner`, 격자 첫 줄 전체)·`StaffLayout.vue`(연결 배지·하단 연결 목록 삭제, 합성 시안 경로에만 ‘시안’ 배지, 띠, `aria-label="주 메뉴"`)·`LoginPage.vue`(띠, 연결 현황 장문 삭제, Node 안내 ‘로그인은’)와 화면 문구 19개 파일·`api-core` 합성 초안 문구 1건.
- 계획 코드와 달라진 점: ① 테스트의 경로 계산은 `process.cwd()` 기준(Task 1과 같은 이유). ② 제외 정규식에 `pages/Preview*Page.vue`를 더해 주석의 ‘합성 시안 화면 제외’ 의도에 맞춤(현행 정규식은 `PreviewAdminPage.vue`를 잡지 못함). ③ `any` 8곳을 `unknown` 기반 형식으로 바꿔 lint 규칙을 지킴(검사기 자체 사례로 동작 동일 확인). ④ 검사가 계획 목록 밖 문구까지 19개 파일 44곳을 찾아, 설계 9절 규칙으로 모두 바꿈(작업 코드 괄호 제거, `Auth`·`업무 DB`·`STALE`/`CURRENT`/`SUMMARY_ONLY`를 쉬운 말로, ‘관리자 상담 기록은 아직 합성 예시’ 같은 틀린 안내 삭제). ⑤ 로그인 화면의 장문은 바꾸지 않고 삭제(같은 안내가 위에 있음)했고, 로그인 화면에도 띠를 둠. ⑥ `docs/24`에는 공개 설정 목록이 없어 고치지 않았고, Docker 이미지 빌드에 입력을 넘기는 연결은 보존 중인 M06 산출물을 바꾸는 일이라 Task 23 전 환경 준비 작업(별도 승인)으로 미룸(기본 false라 현재 이미지 동작 불변).
- 검증: RED(템플릿 19개·스크립트 5개 파일, 레이아웃·로그인 띠) → 문구 검사 146건·레이아웃 13건·로그인 7건 통과, 문구 기대 테스트 8건 갱신(동작 기대 불변), 웹 676건, 저장소 전체 typecheck·lint(경고 0)·build·`web:build-node` 통과·`npm test` 1,413건 실패 0. Node 빌드 true/false 산출물을 브라우저로 열어 띠 렌더를 보는 확인은 하지 않았습니다(서버·브라우저 필요 — 환경 준비 뒤).
- 후속 보완(2026-10-26, 구현 재검토 P3): 위 ⑥의 ‘Docker 이미지 빌드에 입력을 넘기는 연결은 Task 23 전 환경 준비 작업으로 미룸’을 바로잡습니다. 코드 연결은 이번에 했습니다(Dockerfile build 단계 `ARG OUTFOOT_SYNTHETIC_ENVIRONMENT=false` → `web:build-node`, `container:build`는 두 target에 명시 `true`, 정적 검사 `tools/container-local/build-input.test.ts`, 설명은 `docs/34`·`docs/26`). 기존 `.env`·private 설정·보존 이미지·컨테이너·볼륨은 바꾸지 않았고 Docker 빌드도 하지 않았습니다. **Task 5의 남은 검증(미실행)**: Node 웹 true/false 산출물과 검수 이미지에서 `.environment-banner`가 실제로 렌더되는지 확인하는 일 — Task 23 Step 1b(환경 준비 전제). 이 확인 전에는 Task 5의 띠 표시를 실제 환경에서 검증된 것으로 적지 않습니다.

---

### Task 6: 공통 입력 부품(Field·ChoiceGroup·ScoreSelect·ToeSelect)

**Files:**
- Create: `apps/web/src/components/ui/UiField.vue`, `UiChoiceGroup.vue`, `UiScoreSelect.vue`, `UiToeSelect.vue`
- Create: `apps/web/src/components/ui/inputs.test.ts`

**Interfaces:**
- Produces:
  - `<UiField :id label :required? :help? :error? :code?>` slot `{ id, describedBy, invalid }` — 라벨 `for`·라벨 ID `${id}-label`, 도움말·오류 id(`${id}-help`·`${id}-error`)를 `aria-describedby`로 연결.
  - `<UiChoiceGroup v-model :options="Array<{ value: string; label: string; description?: string; exclusive?: boolean }>" :multiple? :legend :required? :error? variant="chip|card" :disabled? :id? :code? :clearable?>` — 단일은 radio, 복수는 checkbox. `exclusive` 값 선택 시 나머지 해제. `clearable`(단일만)이면 값이 있을 때 `[선택 해제]`가 미입력(`undefined`)으로 되돌립니다.
  - `<UiScoreSelect v-model="number | undefined" :legend :min=0 :max=10 :min-label :max-label :error? :disabled? :id? :code? :clearable?>` — 11개 radio 버튼(버튼 모양). **0은 유효값, `undefined`가 미입력**이며, `clearable`이면 값이 있을 때 `[선택 해제]`가 `undefined`를 보냅니다(최종 검토 R6).
  - `<UiToeSelect v-model="string[]" :legend :required? :error? :disabled? :id? :code?>` — 값은 `L1..L5`, `R1..R5`(기존 정의 값 그대로), 왼발/오른발 두 fieldset 고정. 복수 선택만 지원합니다(단일 대표 발톱 `NV01_REP`·`N01_REP`는 `optionsFrom` 문항이라 기존 `select`를 유지 — 이전 판의 `single`·고정 `name="toe"`는 여러 묶음에서 이름이 겹치므로 삭제).
  - **ID 규칙(최종 검토 R5)**: 그룹 부품 세 개는 `id`를 받으면 `fieldset#{id}`(오류 요약 링크 대상, `tabindex="-1"`)·`legend#{id}-label`·오류 `#{id}-error`·라디오 이름 `{id}-option`/`{id}-score`를 그 값으로 만들고, 없으면 `useId()`를 씁니다. 부품은 접두사를 정하지 않으며, 호출하는 쪽(Task 12의 `WorkFieldInput`)이 현행 접두사(`visit-`·`additional-`·`confirmed-`)를 붙인 ID를 넘깁니다.
  - **해제 가능성(최종 검토 R6)**: 현행 방문 입력의 `select`는 모든 단일·점수 문항에 ‘선택하지 않음’을 두어 필수 여부와 관계없이 미입력으로 되돌릴 수 있습니다. 라디오는 다시 눌러도 해제되지 않으므로, 이 가능성을 잃지 않도록 `clearable`을 둡니다. 필수 검사는 지금처럼 저장 시 검증기가 합니다(필수 여부를 바꾸지 않음).

- [x] **Step 1: 실패 테스트**

```ts
// inputs.test.ts
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import UiChoiceGroup from "./UiChoiceGroup.vue";
import UiScoreSelect from "./UiScoreSelect.vue";
import UiToeSelect from "./UiToeSelect.vue";
import UiField from "./UiField.vue";

describe("공통 입력 부품", () => {
  it("UiField는 라벨·도움말·오류를 입력과 연결한다", () => {
    const wrapper = mount(UiField, { props: { id: "f1", label: "주호소", required: true, help: "짧게", error: "입력해 주세요" },
      slots: { default: `<template #default="{ id, describedBy, invalid }"><input :id="id" :aria-describedby="describedBy" :aria-invalid="invalid"></template>` } });
    const input = wrapper.find("input");
    expect(wrapper.find("label").attributes("for")).toBe("f1");
    expect(input.attributes("aria-invalid")).toBe("true");
    expect(input.attributes("aria-describedby")).toBe("f1-help f1-error");
    expect(wrapper.text()).toContain("필수");
  });
  it("UiChoiceGroup 복수 선택에서 '없음'(exclusive)을 고르면 나머지를 해제한다", async () => {
    const wrapper = mount(UiChoiceGroup, { props: { legend: "현재 불편", multiple: true, modelValue: ["통증"], options: [{ value: "통증", label: "통증" }, { value: "없음", label: "없음", exclusive: true }] } });
    await wrapper.findAll("input")[1].setValue(true);
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([["없음"]]);
  });
  it("UiScoreSelect는 0을 유효값으로 보내고 양끝 설명을 보여 준다", async () => {
    const wrapper = mount(UiScoreSelect, { props: { legend: "현재 불편 정도", modelValue: undefined, minLabel: "불편 없음", maxLabel: "가장 심함" } });
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(11);
    await wrapper.findAll('input[type="radio"]')[0].setValue(true);
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([0]);
    expect(wrapper.text()).toContain("0 불편 없음");
  });
  it("선택 해제(clearable): 초기 미입력·선택·해제·저장값 0 재표시·비활성을 구분한다(최종 검토 R6)", async () => {
    const wrapper = mount(UiScoreSelect, { props: { id: "visit-NV02_PRESSURE", legend: "압박 시 점수", modelValue: undefined, clearable: true } });
    expect(wrapper.findAll("input:checked")).toHaveLength(0);                          // 초기 미입력: 아무것도 선택 안 됨
    expect(wrapper.find('[data-test="clear-score"]').exists()).toBe(false);            // 미입력이면 해제 버튼 없음
    await wrapper.get('input[value="3"]').setValue(true);
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([3]);
    await wrapper.setProps({ modelValue: 0 });                                         // 저장값 0 재표시(0은 미입력이 아님)
    expect(wrapper.get('input[value="0"]').element).toHaveProperty("checked", true);
    await wrapper.get('[data-test="clear-score"]').trigger("click");
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([undefined]);          // 해제는 0이 아니라 undefined
    await wrapper.setProps({ modelValue: undefined });
    expect(wrapper.findAll("input:checked")).toHaveLength(0);
    await wrapper.setProps({ modelValue: 3, disabled: true });
    expect(wrapper.find('[data-test="clear-score"]').exists()).toBe(false);            // 비활성이면 해제도 없음
    expect(wrapper.findAll("input:disabled")).toHaveLength(11);
  });
  it("clearable이 아니면 해제 버튼이 없고, 받은 id로 fieldset·legend·라디오 이름을 만든다(최종 검토 R5)", () => {
    const wrapper = mount(UiScoreSelect, { props: { id: "visit-V04", legend: "현재 불편점수", modelValue: 5, required: true } });
    expect(wrapper.find('[data-test="clear-score"]').exists()).toBe(false);
    expect(wrapper.get("fieldset").attributes("id")).toBe("visit-V04");
    expect(wrapper.get("legend").attributes("id")).toBe("visit-V04-label");
    expect(wrapper.findAll('input[type="radio"]').every((input) => input.attributes("name") === "visit-V04-score")).toBe(true);
  });
  it("단일 UiChoiceGroup(clearable)은 ‘선택 해제’로 미입력으로 돌아가고 받은 id를 쓴다", async () => {
    const wrapper = mount(UiChoiceGroup, { props: { id: "visit-V03", legend: "사전 이후 변화", modelValue: "호전", clearable: true, options: [{ value: "호전", label: "호전" }, { value: "동일", label: "동일" }] } });
    expect(wrapper.get("legend").attributes("id")).toBe("visit-V03-label");
    expect(wrapper.findAll('input[type="radio"]').every((input) => input.attributes("name") === "visit-V03-option")).toBe(true);
    await wrapper.get('[data-test="clear-choice"]').trigger("click");
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([undefined]);
    await wrapper.setProps({ modelValue: undefined });
    expect(wrapper.find('[data-test="clear-choice"]').exists()).toBe(false);
  });
  it("UiToeSelect는 왼발·오른발을 따로 묶고 한글 위치를 표시한다", () => {
    const wrapper = mount(UiToeSelect, { props: { id: "visit-NV01", legend: "불편한 발톱", modelValue: ["R1"] } });
    const sets = wrapper.findAll("fieldset fieldset");
    expect(sets.map((set) => set.find("legend").text())).toEqual(["왼발", "오른발"]);
    expect(sets[0].text()).toContain("엄지");
    expect(sets[1].find('input[value="R1"]').element).toHaveProperty("checked", true);
    expect(wrapper.get("fieldset").attributes("id")).toBe("visit-NV01");
  });
});
```

- [x] **Step 2: 실패 확인**

Run: `npm run test --workspace @outfoot/web -- src/components/ui/inputs.test.ts`
Expected: FAIL (파일 없음)

- [x] **Step 3: 구현**

```vue
<!-- UiField.vue -->
<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ id: string; label: string; required?: boolean; help?: string; error?: string; code?: string }>();
const describedBy = computed(() => [props.help ? `${props.id}-help` : "", props.error ? `${props.id}-error` : ""].filter(Boolean).join(" ") || undefined);
</script>
<template>
  <div class="ui-field" :data-invalid="error ? 'true' : undefined">
    <label :id="`${id}-label`" class="label-row" :for="id">{{ label }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span></label>
    <slot :id="id" :described-by="describedBy" :invalid="Boolean(error)" />
    <p v-if="help" :id="`${id}-help`" class="field-help">{{ help }}</p>
    <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
  </div>
</template>
```

```vue
<!-- UiChoiceGroup.vue -->
<script setup lang="ts">
import { computed, useId } from "vue";
type Option = { value: string; label: string; description?: string; exclusive?: boolean };
const props = withDefaults(defineProps<{ modelValue: string | string[] | undefined; options: Option[]; legend: string; multiple?: boolean; required?: boolean; error?: string; variant?: "chip" | "card"; disabled?: boolean; code?: string; id?: string; clearable?: boolean }>(), { variant: "chip" });
const emit = defineEmits<{ "update:modelValue": [value: string | string[] | undefined] }>();
// 받은 id(호출 쪽 접두사 포함)로 legend·오류·라디오 이름을 만듭니다. 같은 문항이 여러 영역에 나와도 겹치지 않습니다(R5).
const generated = useId();
const groupId = computed(() => props.id ?? generated);
const selected = (value: string) => Array.isArray(props.modelValue) ? props.modelValue.includes(value) : props.modelValue === value;
function choose(option: Option, checked: boolean): void {
  if (!props.multiple) { emit("update:modelValue", checked ? option.value : undefined); return; }
  const current = Array.isArray(props.modelValue) ? props.modelValue : [];
  if (!checked) { emit("update:modelValue", current.filter((value) => value !== option.value)); return; }
  if (option.exclusive) { emit("update:modelValue", [option.value]); return; }
  const exclusive = new Set(props.options.filter((item) => item.exclusive).map((item) => item.value));
  emit("update:modelValue", [...current.filter((value) => !exclusive.has(value)), option.value]);
}
</script>
<template>
  <fieldset :id="groupId" class="choice-fieldset" tabindex="-1" :aria-describedby="error ? `${groupId}-error` : undefined" :aria-invalid="error ? 'true' : undefined">
    <legend :id="`${groupId}-label`" class="label-row">{{ legend }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span></legend>
    <div :class="variant === 'card' ? 'choice-cards' : 'choice-grid'">
      <label v-for="option in options" :key="option.value" class="checkbox-row">
        <input :type="multiple ? 'checkbox' : 'radio'" :name="`${groupId}-option`" :value="option.value" :checked="selected(option.value)" :disabled="disabled" @change="choose(option, ($event.target as HTMLInputElement).checked)">
        <span><span class="choice-label">{{ option.label }}</span><span v-if="option.description" class="field-help">{{ option.description }}</span></span>
      </label>
    </div>
    <p v-if="options.some((option) => option.exclusive) && multiple" class="field-help">‘{{ options.find((option) => option.exclusive)?.label }}’을 고르면 다른 선택은 해제됩니다.</p>
    <!-- R6: 라디오는 다시 눌러도 풀리지 않으므로, 현행 select의 ‘선택하지 않음’과 같은 해제 행동을 둡니다. -->
    <button v-if="clearable && !multiple && modelValue !== undefined && !disabled" class="text-button" type="button" data-test="clear-choice" @click="emit('update:modelValue', undefined)">선택 해제</button>
    <p v-if="error" :id="`${groupId}-error`" class="field-error">{{ error }}</p>
  </fieldset>
</template>
```

```vue
<!-- UiScoreSelect.vue -->
<script setup lang="ts">
import { computed, useId } from "vue";
const props = withDefaults(defineProps<{ modelValue: number | undefined; legend: string; min?: number; max?: number; minLabel?: string; maxLabel?: string; required?: boolean; error?: string; disabled?: boolean; id?: string; code?: string; clearable?: boolean }>(), { min: 0, max: 10 });
const emit = defineEmits<{ "update:modelValue": [value: number | undefined] }>();
const generated = useId();
const groupId = computed(() => props.id ?? generated);
const scores = Array.from({ length: props.max - props.min + 1 }, (_, index) => props.min + index);
</script>
<template>
  <fieldset :id="groupId" class="choice-fieldset score-select" tabindex="-1" :aria-invalid="error ? 'true' : undefined" :aria-describedby="`${groupId}-scale${error ? ` ${groupId}-error` : ''}`">
    <legend :id="`${groupId}-label`" class="label-row">{{ legend }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span></legend>
    <div class="score-buttons">
      <label v-for="score in scores" :key="score" class="score-button"><input type="radio" :name="`${groupId}-score`" :value="score" :checked="modelValue === score" :disabled="disabled" @change="emit('update:modelValue', score)"><span>{{ score }}</span></label>
    </div>
    <p :id="`${groupId}-scale`" class="field-help">{{ min }} {{ minLabel }} · {{ max }} {{ maxLabel }}</p>
    <!-- R6: 0은 유효값이므로 미입력으로 되돌리는 행동을 따로 둡니다(0을 미입력 대용으로 쓰지 않음). -->
    <button v-if="clearable && modelValue !== undefined && !disabled" class="text-button" type="button" data-test="clear-score" @click="emit('update:modelValue', undefined)">선택 해제</button>
    <p v-if="error" :id="`${groupId}-error`" class="field-error">{{ error }}</p>
  </fieldset>
</template>
```

```vue
<!-- UiToeSelect.vue — 복수 선택만(단일 대표 발톱은 optionsFrom 문항이라 기존 select 유지) -->
<script setup lang="ts">
import { computed, useId } from "vue";
const props = defineProps<{ modelValue: string[]; legend: string; required?: boolean; error?: string; disabled?: boolean; id?: string; code?: string }>();
const emit = defineEmits<{ "update:modelValue": [value: string[]] }>();
const generated = useId();
const groupId = computed(() => props.id ?? generated);
const toes = ["엄지", "둘째", "셋째", "넷째", "새끼"];
const sides = [{ code: "L", label: "왼발" }, { code: "R", label: "오른발" }];
function toggle(value: string, checked: boolean): void {
  emit("update:modelValue", checked ? [...props.modelValue, value] : props.modelValue.filter((item) => item !== value));
}
</script>
<template>
  <fieldset :id="groupId" class="choice-fieldset" tabindex="-1" :aria-invalid="error ? 'true' : undefined" :aria-describedby="error ? `${groupId}-error` : undefined">
    <legend :id="`${groupId}-label`" class="label-row">{{ legend }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span></legend>
    <div class="toe-select">
      <fieldset v-for="side in sides" :key="side.code" class="toe-side">
        <legend>{{ side.label }}</legend>
        <label v-for="(toe, index) in toes" :key="toe" class="checkbox-row">
          <input type="checkbox" :value="`${side.code}${index + 1}`" :checked="modelValue.includes(`${side.code}${index + 1}`)" :disabled="disabled" @change="toggle(`${side.code}${index + 1}`, ($event.target as HTMLInputElement).checked)">
          {{ toe }}
        </label>
      </fieldset>
    </div>
    <p v-if="error" :id="`${groupId}-error`" class="field-error">{{ error }}</p>
  </fieldset>
</template>
```

`global.css`에 추가:

```css
.choice-cards { display: grid; gap: var(--space-2); }
.choice-cards > .checkbox-row { align-items: flex-start; min-height: 56px; padding: 12px; border: 1px solid var(--color-border-strong); border-radius: var(--radius-control); background: var(--color-surface); }
.choice-cards > .checkbox-row:has(input:checked) { border-color: var(--color-brand); background: var(--color-selected); }
.choice-label { display: block; font-weight: 600; }
.score-buttons { display: grid; grid-template-columns: repeat(11, minmax(36px, 1fr)); gap: 4px; }
.score-button { position: relative; display: grid; place-items: center; min-height: var(--control-height); border: 1px solid var(--color-border-strong); border-radius: var(--radius-control); cursor: pointer; }
.score-button input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
.score-button:has(input:checked) { border-color: var(--color-brand); background: var(--color-brand); color: #fff; font-weight: 700; }
.score-button:has(input:focus-visible) { outline: 3px solid var(--color-teal); outline-offset: 2px; }
.toe-select { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.toe-side { display: grid; gap: var(--space-2); margin: 0; padding: 0; border: 0; }
.toe-side > .checkbox-row { padding: 8px 12px; border: 1px solid var(--color-border-strong); border-radius: var(--radius-control); }
.toe-side > .checkbox-row:has(input:checked) { border-color: var(--color-brand); background: var(--color-selected); font-weight: 600; }
@media (width < 768px) { .score-buttons { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
```

- [x] **Step 4: 통과 확인**

Run: `npm run test --workspace @outfoot/web -- src/components/ui/inputs.test.ts`
Expected: PASS

- [x] **Step 5: 검토 준비**

**Task 6 실행 기록 (2026-10-26)** — 계획 코드 블록을 그대로 뽑아 `UiField`·`UiChoiceGroup`·`UiScoreSelect`·`UiToeSelect`·`inputs.test.ts`와 `global.css` 규칙을 만들었습니다. 달라진 점: `withDefaults`를 쓰는 두 부품의 선택 속성에 기본값 `undefined`를 명시해 lint 경고(기준선 0건)를 없앴습니다(동작 불변). 검증: 부품 없음 RED → 7건 통과, 저장소 전체 typecheck·lint(경고 0)·build 통과·`npm test` 1,428건 실패 0. 화면 연결은 Task 12·15·20에서 합니다.

---

### Task 7: 패널·빈 상태·로딩 부품(SidePanel·EmptyState·Skeleton)

**Files:**
- Create: `apps/web/src/components/ui/UiSidePanel.vue`, `UiEmptyState.vue`, `UiSkeleton.vue`, `apps/web/src/components/ui/panels.test.ts`

**Interfaces:**
- Consumes: Task 4의 `app/modalStack.ts`(`modalHost`·`openModal`·`closeModal`·`restoreFocus`·`isTopModal`·`modalLayerAttrs`·`openModalCount`)와 층 구조(`.modal-layer`), 하네스 `appRoot`·`bodyGet`·`bodyFind`
- Produces: `<UiSidePanel v-model:open :title side="right|bottom">` (dialog 역할, Esc·배경 클릭 닫기, 포커스 가둠·복귀, **Task 4와 같은 공통 모달 층**에 렌더 — 패널 안에서 연 `UiConfirmDialog`·`UiDialog`는 패널의 하위가 아닌 형제 층), `<UiEmptyState title description>` + slot `action`, `<UiSkeleton :lines="number" label="불러오는 중">`(회색 막대 + 화면낭독기용 `role="status"` 문장 1개)

Skeleton 테스트(아래 Step 1에 추가): `mount(UiSkeleton, { props: { lines: 3, label: "상담을 불러오는 중" } })` → `.skeleton-line` 3개, `[role="status"]` 텍스트 “상담을 불러오는 중”. 구현: `<div class="skeleton" aria-busy="true"><span role="status" class="sr-only">{{ label }}</span><span v-for="n in lines" :key="n" class="skeleton-line" /></div>`, CSS `.skeleton-line { display:block; height: 14px; margin: 8px 0; border-radius: 6px; background: var(--color-surface-subtle); }`. 작업 공간·목록·홈의 ‘불러오는 중’ 안내 상자는 Task 10·18·19에서 이 부품으로 바꾼다.

- [x] **Step 1: 실패 테스트**

```ts
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import { openModalCount } from "../../app/modalStack";
import { appRoot, bodyButton, bodyFind, bodyGet, topModalLayer } from "../../test/dom";
import UiConfirmDialog from "./UiConfirmDialog.vue";
import UiSidePanel from "./UiSidePanel.vue";
import UiEmptyState from "./UiEmptyState.vue";

const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = ""; });
// 실제 사용처처럼 패널 안의 버튼이 위 패널·확인 창을 엽니다(관리자 사용자 패널 → 사용 중지 확인과 같은 중첩, 최종 검토 R1).
const Nested = defineComponent({
  components: { UiSidePanel, UiConfirmDialog },
  setup() { return { a: ref(false), b: ref(false), confirm: ref(false), hideOpenerB: ref(false) }; },
  template: `<button id="opener-a" type="button" @click="a = true">A 열기</button>
    <UiSidePanel v-model:open="a" title="A">
      <button v-if="!hideOpenerB" id="opener-b" type="button" @click="b = true">B 열기</button>
      <button id="opener-confirm" type="button" @click="confirm = true">삭제…</button>
      <UiSidePanel v-model:open="b" title="B"><p>B 내용</p></UiSidePanel>
      <UiConfirmDialog v-if="confirm" title="삭제할까요?" confirm-label="삭제" :target="[]" @cancel="confirm = false" @confirm="confirm = false" />
    </UiSidePanel>`,
});
async function click(selector: string) {
  const target = bodyGet(selector); (target.element as HTMLElement).focus();
  await target.trigger("click"); await flushPromises();
}
async function openA() {
  const wrapper = mount(Nested, { attachTo: appRoot() }); mounted.push(wrapper);
  await click("#opener-a");
  return wrapper;
}
const layerOf = (label: string) => { const layer = bodyGet(`[aria-label="${label}"]`).element.closest(".modal-layer"); expect(layer, `${label} 패널의 모달 층`).not.toBeNull(); return layer!; };

describe("패널과 빈 상태", () => {
  // UiSidePanel은 Teleport로 #modal-root에 렌더하므로 wrapper.find가 아니라 document에서 찾습니다(하네스 bodyGet, R7).
  it("열린 패널은 제목과 dialog 역할을 갖고 Esc로 닫힌다", async () => {
    const wrapper = mount(UiSidePanel, { attachTo: appRoot(), props: { open: true, title: "요약·주의" }, slots: { default: "<p>내용</p>" } });
    mounted.push(wrapper); await flushPromises();
    const dialog = bodyGet('[role="dialog"]');
    expect(dialog.attributes("aria-label")).toBe("요약·주의");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);          // Teleport: wrapper 안에는 없음
    await dialog.trigger("keydown", { key: "Escape" });
    expect(wrapper.emitted("update:open")!.at(-1)).toEqual([false]);
  });
  it("패널 안에서 연 위 패널은 아래 패널의 하위가 아닌 형제 층이고, 아래 층과 #app만 inert다(R1)", async () => {
    await openA(); await click("#opener-b");
    expect(layerOf("B").parentElement?.id).toBe("modal-root");
    expect(layerOf("A").contains(layerOf("B"))).toBe(false);
    expect(layerOf("A").hasAttribute("inert")).toBe(true);
    expect(bodyGet('[aria-label="B"]').element.closest("[inert]")).toBeNull();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
  });
  it("위 패널을 닫아도 아래 패널이 열려 있는 동안 #app은 inert이고, 초점은 위 패널을 연 버튼으로 돌아온다(재검토 F3)", async () => {
    const wrapper = await openA(); await click("#opener-b");
    await bodyGet('[aria-label="B"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[aria-label="B"]')).toBeNull();
    expect(bodyFind('[aria-label="A"]')).not.toBeNull();                    // Esc가 아래 패널로 전파되지 않음
    expect(wrapper.vm.a).toBe(true);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    expect(layerOf("A").hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-b");
    await bodyGet('[aria-label="A"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);   // 마지막이 닫힌 뒤 해제
    expect(document.activeElement?.id).toBe("opener-a");                         // 해제 뒤 초점 복귀
  });
  it("패널 안에서 연 확인 창은 inert 조상이 없고, 취소하면 패널로 초점이 돌아온다(Codex 메모리 검사 사례)", async () => {
    await openA(); await click("#opener-confirm");
    expect(bodyGet('[role="alertdialog"]').element.closest("[inert]")).toBeNull();
    expect(layerOf("A").hasAttribute("inert")).toBe(true);
    await bodyGet('[role="alertdialog"] .secondary-button').trigger("click"); await flushPromises();
    expect(layerOf("A").hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-confirm");
  });
  it("Tab은 맨 위 패널 안에서 순환한다", async () => {
    await openA();
    (document.getElementById("opener-confirm") as HTMLElement).focus();     // A의 마지막 요소
    bodyGet('[aria-label="A"]').element.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement?.textContent).toBe("닫기");               // 마지막 → 첫 요소(헤더의 닫기)
  });
  it("열린 채 언마운트해도 모달 순서·#app inert·층이 남지 않는다", async () => {
    const wrapper = await openA(); await click("#opener-b");
    expect(openModalCount()).toBe(2);
    mounted.splice(mounted.indexOf(wrapper), 1); wrapper.unmount(); await flushPromises();
    expect(openModalCount()).toBe(0);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0);
  });
  // 재검토 N1: 미리 마운트된 형제 패널은 닫혀 있어도 Teleport 위치(DOM 앞뒤)가 마운트 순서로 정해집니다. 연 순서와 DOM 순서가 달라도
  // 표시 순서(z-index)·inert·키 처리·bodyButton이 모두 모달 순서를 따르는지 검사합니다. 열기는 상태로 직접 바꾸는 (가) 부품 검사입니다.
  // 실제 화면에서 역순이 생기는지는 이 사례로 판단하지 않습니다(예: 요약 패널 → 그 안의 QR 패널은 중첩이라 역순을 보장하지 않음).
  // 실제 화면·검증 전용 하네스의 겹침 표시는 Task 23 ‘모달 층 실제 브라우저 절차’ ⑥에서 DOM 순서·깊이를 먼저 기록한 뒤 판정합니다.
  const Siblings = defineComponent({
    components: { UiSidePanel },
    setup() { return { a: ref(false), b: ref(false), c: ref(false), showC: ref(true) }; },
    template: `<button id="opener-a" type="button" @click="a = true">A 열기</button><button id="opener-b" type="button" @click="b = true">B 열기</button>
      <UiSidePanel v-model:open="a" title="A"><p>A 내용</p></UiSidePanel>
      <UiSidePanel v-model:open="b" title="B"><input id="b-input" aria-label="B 입력"></UiSidePanel>
      <UiSidePanel v-if="showC" v-model:open="c" title="C"><p>C 내용</p></UiSidePanel>`,
  });
  const zOf = (label: string) => Number((layerOf(label) as HTMLElement).style.zIndex);
  async function openSiblings(order: ReadonlyArray<"a" | "b">) {
    const wrapper = mount(Siblings, { attachTo: appRoot() }); mounted.push(wrapper);
    for (const key of order) { (document.getElementById(`opener-${key}`) as HTMLElement).focus(); wrapper.vm[key] = true; await flushPromises(); }
    return wrapper;
  }
  it("미리 마운트된 형제 패널을 DOM 역순(B → A)으로 열어도 표시 순서·inert·최상위 버튼은 연 순서를 따른다", async () => {
    const wrapper = await openSiblings(["b", "a"]);
    expect(layerOf("A").compareDocumentPosition(layerOf("B")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();   // DOM은 A가 앞
    expect(zOf("A")).toBeGreaterThan(zOf("B"));                                      // 표시는 나중에 연 A가 위
    expect(layerOf("A").hasAttribute("inert")).toBe(false);
    expect(layerOf("B").hasAttribute("inert")).toBe(true);
    expect(topModalLayer()).toBe(layerOf("A"));
    expect(bodyButton("닫기").element.closest("[aria-label]")?.getAttribute("aria-label")).toBe("A");   // 두 층의 같은 이름 버튼 중 최상위 것
    await bodyButton("닫기").trigger("click"); await flushPromises();
    expect([wrapper.vm.a, wrapper.vm.b]).toEqual([false, true]);
    expect(layerOf("B").hasAttribute("inert")).toBe(false);                          // 위 층을 닫은 뒤 아래 층 inert 해제
    expect(document.activeElement).toBe(bodyGet('[aria-label="B"]').element);      // A를 연 위치(#app)는 아직 inert이므로 남은 최상위 패널로
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    await bodyButton("닫기").trigger("click"); await flushPromises();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-b");                            // 마지막을 닫으면 B를 연 버튼으로
  });
  it("닫았다가 다시 열면 DOM 위치와 관계없이 다시 최상위가 된다", async () => {
    const wrapper = await openSiblings(["a", "b"]);
    expect(topModalLayer()).toBe(layerOf("B"));
    wrapper.vm.b = false; await flushPromises();
    wrapper.vm.b = true; await flushPromises();
    expect(topModalLayer()).toBe(layerOf("B"));
    wrapper.vm.a = false; await flushPromises();                                     // 아래 층을 먼저 닫음(순서 밖 닫기)
    wrapper.vm.a = true; await flushPromises();                                      // 다시 열면 A가 최상위(DOM은 여전히 앞)
    expect(topModalLayer()).toBe(layerOf("A"));
    expect(zOf("A")).toBeGreaterThan(zOf("B"));
    expect(layerOf("B").hasAttribute("inert")).toBe(true);
    expect(bodyButton("닫기").element.closest("[aria-label]")?.getAttribute("aria-label")).toBe("A");
  });
  // 재검토 N4: 다른 층의 정리가 지금 입력 중인 칸의 초점을 빼앗지 않아야 합니다(정상 닫기의 연 버튼 복귀·대체 이동은 위 사례들이 유지).
  it("위 층 B의 입력칸에 초점이 있는 동안 아래 층 A를 닫아도 초점은 그 입력칸에 남는다", async () => {
    const wrapper = await openSiblings(["a", "b"]);
    const input = bodyGet("#b-input").element as HTMLInputElement; input.focus();
    wrapper.vm.a = false; await flushPromises();
    expect(bodyFind('[aria-label="A"]')).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(topModalLayer()).toBe(layerOf("B"));
  });
  it("처음부터 닫혀 있던 형제 패널이 언마운트돼도 열린 패널의 입력 초점과 순서가 바뀌지 않는다", async () => {
    const wrapper = await openSiblings(["b"]);
    const input = bodyGet("#b-input").element as HTMLInputElement; input.focus();
    wrapper.vm.showC = false; await flushPromises();
    expect(document.activeElement).toBe(input);
    expect(openModalCount()).toBe(1);
  });
  it("위 패널을 연 버튼이 사라졌으면 닫을 때 남은 최상위 패널로 초점을 옮긴다(대체 이동 유지)", async () => {
    const wrapper = await openA(); await click("#opener-b");
    wrapper.vm.hideOpenerB = true; await flushPromises();
    await bodyGet('[aria-label="B"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[aria-label="B"]')).toBeNull();
    expect(document.activeElement).toBe(bodyGet('[aria-label="A"]').element);
  });
  it("형제 패널이 열린 채 언마운트돼도 순서·층·배경 inert가 남지 않는다", async () => {
    const wrapper = await openSiblings(["b", "a"]);
    expect(openModalCount()).toBe(2);
    mounted.splice(mounted.indexOf(wrapper), 1); wrapper.unmount(); await flushPromises();
    expect(openModalCount()).toBe(0);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
  });
  it("닫힌 패널은 그리지 않는다", () => {
    mounted.push(mount(UiSidePanel, { attachTo: appRoot(), props: { open: false, title: "x" } }));
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(openModalCount()).toBe(0);
  });
  it("빈 상태는 무엇이 없는지와 다음 행동을 보여 준다", () => {
    const wrapper = mount(UiEmptyState, { props: { title: "등록된 파일이 없습니다", description: "왼쪽 발도장부터 올려 주세요." }, slots: { action: "<button>이미지 업로드</button>" } });
    expect(wrapper.text()).toContain("등록된 파일이 없습니다");
    expect(wrapper.find("button").text()).toBe("이미지 업로드");
  });
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/ui/panels.test.ts` / Expected: FAIL

- [x] **Step 3: 구현**

```vue
<!-- UiSidePanel.vue -->
<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { closeModal, isTopModal, modalHost, modalLayerAttrs, openModal, restoreFocus } from "../../app/modalStack";
defineOptions({ inheritAttrs: false });   // Teleport 루트에는 속성이 상속되지 않으므로 패널(section)에 붙입니다
const props = withDefaults(defineProps<{ open: boolean; title: string; side?: "right" | "bottom" }>(), { side: "right" });
const emit = defineEmits<{ "update:open": [value: boolean] }>();
const panel = ref<HTMLElement | null>(null);
// 2026-10-18 Codex 지적 9 + 재검토 F3 + 최종 검토 R1: Task 4의 공통 모달 층을 그대로 씁니다.
// - #app 밖 #modal-root의 자기 층(.modal-layer)에 렌더 → 패널 안에서 연 패널·확인 창도 형제 층이라 inert를 상속하지 않음
// - 배경(#app) inert는 열린 모달이 하나라도 있으면 유지, 마지막 모달이 닫힐 때만 해제
// - Esc·Tab·배경 클릭은 맨 위 층만 처리, 아래 층은 inert
// - 재검토 N1: 닫힌 패널도 Teleport 위치(앵커)는 마운트 때 정해지므로 DOM 순서가 열린 순서와 다를 수 있습니다. 표시 순서는 z-index = 50 + 모달 순서 깊이로 정합니다.
// - 닫을 때 순서: 모달 순서에서 제거(마지막이면 #app inert 해제) → nextTick(아래 층 inert 해제 반영) → 초점 복귀
const id = Symbol("side-panel");
const host = modalHost();
const isTop = computed(() => isTopModal(id));
const layerAttrs = computed(() => modalLayerAttrs(id));   // 재검토 N1: Teleport 위치(미리 마운트된 패널은 DOM 앞쪽)와 무관하게 모달 순서로 표시
function close(): void { if (isTop.value) emit("update:open", false); }
function onKeydown(event: KeyboardEvent): void {
  if (!isTop.value) return;
  if (event.key === "Escape") { event.preventDefault(); emit("update:open", false); return; }
  if (event.key !== "Tab") return;
  const items = [...(panel.value?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? [])];
  if (!items.length) { event.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
watch(() => props.open, async (open, wasOpen) => {
  if (open) { openModal(id); await nextTick(); panel.value?.focus(); }
  else if (wasOpen) await restoreFocus(closeModal(id));
}, { immediate: true });
onUnmounted(() => { void restoreFocus(closeModal(id)); });   // 열린 채 사라져도 순서·#app inert를 남기지 않음
</script>
<template>
  <Teleport :to="host">
    <div v-if="open" class="modal-layer" v-bind="layerAttrs">
      <div class="side-panel-backdrop" @click.self="close">
        <section ref="panel" class="side-panel" :class="`side-panel--${side}`" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" v-bind="$attrs" @keydown="onKeydown">
          <header class="side-panel-header"><h2>{{ title }}</h2><button class="secondary-button" type="button" @click="close">닫기</button></header>
          <div class="side-panel-body"><slot /></div>
        </section>
      </div>
    </div>
  </Teleport>
</template>
```

공통 모달 층(`app/modalStack.ts`)과 `UiDialog`·`UiConfirmDialog`의 층 구조는 Task 4에서 이미 만들었습니다. 이 Task는 사이드 패널을 같은 순서에 넣을 뿐이며, Task 4의 모달 층 테스트와 이전한 기존 대화상자 테스트가 그대로 통과해야 합니다.

```vue
<!-- UiEmptyState.vue -->
<script setup lang="ts">
defineProps<{ title: string; description?: string }>();
</script>
<template>
  <div class="empty-panel"><strong>{{ title }}</strong><p v-if="description">{{ description }}</p><div v-if="$slots.action" class="action-row"><slot name="action" /></div></div>
</template>
```

`global.css`:

```css
/* 층(.modal-layer, Task 4)이 position: fixed, modalLayerAttrs()가 z-index를 맡으므로 배경은 층 안을 채우기만 합니다(R1·재검토 N1). */
.side-panel-backdrop { position: absolute; inset: 0; background: rgb(16 35 56 / 28%); }
.side-panel { position: absolute; display: flex; flex-direction: column; background: var(--color-surface); box-shadow: 0 12px 32px rgb(16 35 56 / 16%); }
.side-panel--right { top: 0; right: 0; bottom: 0; width: min(420px, 100%); }
.side-panel--bottom { right: 0; bottom: 0; left: 0; max-height: 85vh; border-radius: 16px 16px 0 0; }
.side-panel-header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-4); border-bottom: 1px solid var(--color-border); }
.side-panel-body { overflow: auto; padding: var(--space-4); }
```

- [x] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(이 파일 + Task 4의 모달 층 테스트 + 이전한 기존 대화상자 테스트). JSDOM 결과는 DOM 구조·속성·초점 호출의 검증이며, 실제 inert의 Tab·포인터 차단은 Task 23 ‘모달 층(실제 브라우저)’에서 판정합니다.
- [x] **Step 5: 검토 준비**

**Task 7 실행 기록 (2026-10-26)** — 계획 코드 블록을 그대로 뽑아 `UiSidePanel`·`UiEmptyState`·`panels.test.ts`·CSS를 만들고, `UiSkeleton`은 본문 정의대로 구현했으며 본문의 Skeleton 사례를 테스트에 더했습니다. 달라진 점: 검사용 부품 두 개 때문에 생긴 lint 경고(`vue/one-component-per-file`)는 테스트 파일 첫머리에서 그 규칙만 끄고 이유를 적었습니다(`wrapper.vm` 타입 추론 때문에 `defineComponent` 유지). 검증: 부품 없음 RED → 15건 통과, 웹 712건, 저장소 전체 typecheck·lint(경고 0)·build·`web:build-node` 통과·`npm test` 1,449건 실패 0. 실제 브라우저의 패널 겹침·inert는 Task 23에서 확인합니다.

---

### Task 8: 단계 모델(workSteps)

**Files:**
- Create: `apps/web/src/app/workSteps.ts`, `apps/web/src/app/workSteps.test.ts`

**Interfaces:**
- Produces:
  - `type WorkStepKey = "intake" | "questionnaire" | "visit" | "capture" | "analysis" | "result"`
  - `workSteps: ReadonlyArray<{ key: WorkStepKey; number: number; label: string; shortLabel: string; routeName: string; path: (id: string) => string }>` — 라벨: 접수·질문지 링크 / 사전답변 / 방문상담 / 발도장·사진 촬영 / 분석 / 최종결과. 짧은 이름(가로 단계 막대용, U1): 접수 / 사전답변 / 방문상담 / 촬영 / 분석 / 최종결과. 경로: `/consultations/:id/{intake,questionnaire,visit,media,analysis,result}`(기존 경로 유지, `media`는 ‘capture’ 단계)
  - `defaultStepFor(status: ConsultationStatus, linkState: QuestionnaireLinkState | null): WorkStepKey`
  - `stepFromRouteName(name: string): WorkStepKey | null`

- [x] **Step 1: 실패 테스트**

```ts
import { describe, expect, it } from "vitest";
import { defaultStepFor, stepFromRouteName, workSteps } from "./workSteps";

describe("상담 단계 모델", () => {
  it("6단계를 업무 순서로 정의하고 기존 경로를 쓴다", () => {
    expect(workSteps.map((step) => `${step.number}.${step.label}`)).toEqual(["1.접수·질문지 링크", "2.사전답변", "3.방문상담", "4.발도장·사진 촬영", "5.분석", "6.최종결과"]);
    expect(workSteps[3].path("abc")).toBe("/consultations/abc/media");
    expect(workSteps.map((step) => step.shortLabel)).toEqual(["접수", "사전답변", "방문상담", "촬영", "분석", "최종결과"]);   // U1 가로 단계 막대
  });
  it.each([
    ["INTAKE", null, "intake"], ["QUESTIONNAIRE", "ACTIVE", "intake"], ["QUESTIONNAIRE", "EXPIRED", "intake"],
    ["QUESTIONNAIRE", "SUBMITTED", "visit"], ["IN_VISIT", "SUBMITTED", "visit"], ["ANALYSIS_REVIEW", "SUBMITTED", "analysis"], ["FINALIZED", "SUBMITTED", "result"],
  ] as const)("%s/%s 상담은 %s 단계로 연다", (status, link, step) => {
    expect(defaultStepFor(status, link)).toBe(step);
  });
  it("라우트 이름에서 단계를 찾는다", () => {
    expect(stepFromRouteName("consultation-media")).toBe("capture");
    expect(stepFromRouteName("consultation-intake")).toBe("intake");
    expect(stepFromRouteName("patients")).toBeNull();
  });
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/app/workSteps.test.ts` / Expected: FAIL

- [x] **Step 3: 구현**

```ts
// apps/web/src/app/workSteps.ts
import type { ConsultationStatus, QuestionnaireLinkState } from "@outfoot/contracts";

export type WorkStepKey = "intake" | "questionnaire" | "visit" | "capture" | "analysis" | "result";
const segment: Record<WorkStepKey, string> = { intake: "intake", questionnaire: "questionnaire", visit: "visit", capture: "media", analysis: "analysis", result: "result" };
export const workSteps = ([
  ["intake", "접수·질문지 링크", "접수"], ["questionnaire", "사전답변", "사전답변"], ["visit", "방문상담", "방문상담"],
  ["capture", "발도장·사진 촬영", "촬영"], ["analysis", "분석", "분석"], ["result", "최종결과", "최종결과"],
] as const).map(([key, label, shortLabel], index) => ({
  key, label, shortLabel, number: index + 1, routeName: `consultation-${segment[key]}`, path: (id: string) => `/consultations/${id}/${segment[key]}`,
}));

export function defaultStepFor(status: ConsultationStatus, linkState: QuestionnaireLinkState | null): WorkStepKey {
  if (status === "FINALIZED") return "result";
  if (status === "ANALYSIS_REVIEW") return "analysis";
  if (status === "IN_VISIT") return "visit";
  if (status === "QUESTIONNAIRE" && linkState === "SUBMITTED") return "visit";   // 설계 4절 ‘방문 시작 가능’ → ③(2026-10-18 Codex 지적 16)
  return "intake";
}
export function stepFromRouteName(name: string): WorkStepKey | null {
  return workSteps.find((step) => step.routeName === name)?.key ?? null;
}
```

- [x] **Step 4: 통과 확인** — Expected: PASS
- [x] **Step 5: 검토 준비**

**Task 8 실행 기록 (2026-10-26)** — Claude가 토큰 한도 전에 구현한 단계 모델을 그대로 인계받았습니다. 실행 원장의 모듈 없음 RED → 9건 통과 기록은 이전 작성자의 증거이며 이번 RED로 재사용하지 않습니다. 이번 전체 테스트에서도 해당 9건이 통과했습니다. 경로·단계 이름·U1 짧은 이름을 변경하지 않았습니다.

---

### Task 9: API — 단계 진행 요약 `GET /consultations/:id/steps`

> 2026-10-27 검토 보완: 아래 착수 예시와 당시 실행 기록은 보존합니다. 현재 계약·예외 처리·화면 동작은 Task 10 끝의 **검토 F1~F8 보완 기록·후속 N1~N4 보완 기록**과 실제 파일을 따릅니다. 예시를 복사해 보완 전 동작으로 되돌리지 않습니다.

**Files:**
- Create: `packages/contracts/src/workSteps.ts`, `packages/contracts/src/workSteps.test.ts`
- Modify: `packages/contracts/src/index.ts` (export)
- Create: `packages/api-core/src/modules/workspace/steps.ts`, `packages/api-core/src/modules/workspace/routes.ts`, `packages/api-core/src/modules/workspace/steps.test.ts`
- Modify: `packages/api-core/src/app.ts` (`...workspaceRoutes` 등록), `packages/api-core/src/app.test.ts`(경로 목록 고정 테스트 갱신)
- Create: `apps/web/src/services/workSteps.ts`

**Interfaces:**
- Consumes: `RouteServices.media.list`, `.footprintJobs.list`, `.aiJobs.list`, `.finalReports.list`(기존 권한 검사 그대로)
- Produces: 응답 `{ data: WorkStepSummary }`

```ts
// packages/contracts/src/workSteps.ts
import { z } from "zod";
export const stepJobStateSchema = z.enum(["NONE", "NOT_CONFIGURED", "RUNNING", "SUCCEEDED_CURRENT", "SUCCEEDED_CHANGED", "FAILED", "UNKNOWN"]);
export const workStepSummarySchema = z.strictObject({
  capture: z.strictObject({
    left: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]), right: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]),
    photoCount: z.int().nonnegative(), needsQualityCheck: z.int().nonnegative(),
  }).nullable(),
  footprint: stepJobStateSchema.nullable(), ai: stepJobStateSchema.nullable(),
  result: z.strictObject({ state: z.enum(["NONE", "DRAFT", "FINALIZED"]), revision: z.int().positive().nullable() }).nullable(),
});
export type WorkStepSummary = z.infer<typeof workStepSummarySchema>;
export type StepJobState = z.infer<typeof stepJobStateSchema>;
```

`null`은 해당 서비스 미구성 또는 조회 실패(화면은 ‘확인 불가’로 표시, 성공으로 바꾸지 않음).

- [x] **Step 1: 실패 테스트(계약)**

```ts
// packages/contracts/src/workSteps.test.ts
import { describe, expect, it } from "vitest";
import { workStepSummarySchema } from "./workSteps.ts";
describe("단계 진행 요약 계약", () => {
  it("알 수 없는 필드와 잘못된 상태를 거부한다", () => {
    expect(workStepSummarySchema.safeParse({ capture: null, footprint: "DONE", ai: null, result: null }).success).toBe(false);
    expect(workStepSummarySchema.safeParse({ capture: null, footprint: null, ai: null, result: null, raw: 1 }).success).toBe(false);
    expect(workStepSummarySchema.safeParse({ capture: null, footprint: "NOT_CONFIGURED", ai: "SUCCEEDED_CHANGED", result: { state: "FINALIZED", revision: 2 } }).success).toBe(true);
  });
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/contracts -- src/workSteps.test.ts` / Expected: FAIL

- [x] **Step 3: 계약 구현** — 위 코드로 파일 생성, `index.ts`에 `export * from "./workSteps.ts";`. Run 같은 명령 / Expected: PASS

- [x] **Step 4: 실패 테스트(서비스 조합)**

```ts
// packages/api-core/src/modules/workspace/steps.test.ts
import { describe, expect, it, vi } from "vitest";
import { RouteError } from "../../errors.ts";
import { summarizeWorkSteps } from "./steps.ts";

const principal = { appUserId: "u", organizationId: "o", role: "PRACTITIONER" } as never;
const media = { list: vi.fn(async () => ({ canEdit: true, slots: [{ laterality: "LEFT", state: "FILE" }, { laterality: "RIGHT", state: "NOT_PROVIDED" }], assets: [
  { mediaType: "FOOTPRINT", status: "READY", source: "STAFF", assessment: { quality: "USABLE" } },
  { mediaType: "FOOT_PHOTO", status: "READY", source: "STAFF", assessment: { quality: "NEEDS_REVIEW" } },
  { mediaType: "NAIL_PHOTO", status: "READY", source: "QUESTIONNAIRE", assessment: { quality: "NEEDS_REVIEW" } }] })) };
const job = (status: string, currentness: string) => ({ jobs: [{ status, currentness }] });

describe("단계 진행 요약", () => {
  it("기존 서비스 결과만 요약하고 환자 첨부 사진은 촬영 단계에 세지 않는다", async () => {
    const summary = await summarizeWorkSteps(principal, "c", {
      media, footprintJobs: { list: vi.fn(async () => job("NOT_CONFIGURED", "CURRENT")) }, aiJobs: { list: vi.fn(async () => job("SUCCEEDED", "STALE")) },
      finalReports: { list: vi.fn(async () => ({ draft: { consumedBy: null }, currentRevisionId: null, revisions: [] })) },
    } as never);
    expect(summary).toEqual({ capture: { left: "FILE", right: "NOT_PROVIDED", photoCount: 1, needsQualityCheck: 1 }, footprint: "NOT_CONFIGURED", ai: "SUCCEEDED_CHANGED", result: { state: "DRAFT", revision: null } });
  });
  it("서비스가 없거나 조회가 실패하면 그 항목만 null이고 권한 거부는 그대로 전달한다", async () => {
    const denied = { list: vi.fn(async () => { throw new RouteError(403, "FORBIDDEN"); }) };
    await expect(summarizeWorkSteps(principal, "c", { media: denied } as never)).rejects.toMatchObject({ status: 403 });
    const failing = { list: vi.fn(async () => { throw new Error("db down"); }) };
    expect(await summarizeWorkSteps(principal, "c", { media, aiJobs: failing } as never)).toMatchObject({ ai: null, footprint: null, result: null });
  });
});
```

- [x] **Step 5: 실패 확인** — Run: `npm run test --workspace @outfoot/api-core -- src/modules/workspace/steps.test.ts` / Expected: FAIL

- [x] **Step 6: 구현**

```ts
// packages/api-core/src/modules/workspace/steps.ts
import type { StepJobState, WorkStepSummary } from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { RouteServices } from "../../app.ts";
import type { StaffPrincipal } from "../../ports.ts";

// 권한·기관·삭제 판단은 각 서비스가 합니다. 401/403/404는 그대로 전달해 이 경로가 권한을 넓히지 않게 합니다.
async function optional<T>(run: (() => Promise<T>) | null): Promise<T | null> {
  if (!run) return null;
  try { return await run(); }
  catch (error) { if (error instanceof RouteError && [401, 403, 404].includes(error.status)) throw error; return null; }
}
function jobState(jobs: Array<{ status: string; currentness?: string | null }> | undefined): StepJobState {
  const latest = jobs?.[0];
  if (!latest) return "NONE";
  if (latest.status === "NOT_CONFIGURED") return "NOT_CONFIGURED";
  if (latest.status === "QUEUED" || latest.status === "RUNNING") return "RUNNING";
  if (latest.status === "SUCCEEDED") return latest.currentness === "CURRENT" ? "SUCCEEDED_CURRENT" : "SUCCEEDED_CHANGED";
  if (latest.status === "FAILED" || latest.status === "INPUT_INCOMPLETE") return "FAILED";
  return "UNKNOWN";
}
export async function summarizeWorkSteps(principal: StaffPrincipal, consultationId: string, services: RouteServices): Promise<WorkStepSummary> {
  const [media, footprint, ai, reports] = await Promise.all([
    optional(services.media ? () => services.media!.list(principal, consultationId) : null),
    optional(services.footprintJobs ? () => services.footprintJobs!.list(principal, consultationId) : null),
    optional(services.aiJobs ? () => services.aiJobs!.list(principal, consultationId) : null),
    optional(services.finalReports ? () => services.finalReports!.list(principal, consultationId) : null),
  ]);
  const staffReady = media?.assets.filter((asset) => asset.source !== "QUESTIONNAIRE" && asset.status === "READY") ?? [];
  const side = (laterality: "LEFT" | "RIGHT") => media?.slots.find((slot) => slot.laterality === laterality)?.state ?? "NOT_PROVIDED";
  return {
    capture: media ? { left: side("LEFT"), right: side("RIGHT"), photoCount: staffReady.filter((asset) => asset.mediaType !== "FOOTPRINT").length,
      needsQualityCheck: staffReady.filter((asset) => asset.assessment.quality === "NEEDS_REVIEW").length } : null,
    footprint: footprint ? jobState(footprint.jobs) : null,
    ai: ai ? jobState(ai.jobs) : null,
    result: reports ? { state: reports.currentRevisionId ? "FINALIZED" : reports.draft ? "DRAFT" : "NONE",
      revision: reports.revisions.find((item) => item.id === reports.currentRevisionId)?.revision ?? null } : null,
  };
}
```

Task 9 착수 시 `footprintJobSchema`·`aiJobSchema`의 실제 상태 enum과 `currentness` 필드명을 `packages/contracts/src/footprintJobs.ts`, `ai.ts`에서 확인해 `jobState` 분기를 정확히 맞추고 테스트 입력도 같은 값으로 쓴다.

```ts
// packages/api-core/src/modules/workspace/routes.ts
import { z } from "zod";
import type { ApiRoute } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import { summarizeWorkSteps } from "./steps.ts";
export const workspaceRoutes: readonly ApiRoute[] = [{
  name: "workspace.steps", method: "GET", path: "/consultations/:consultationId/steps", access: "staff",
  handle: async ({ principal, services, params }) => {
    const id = z.uuid().safeParse(params.consultationId);
    if (!id.success) throw new RouteError(404, "NOT_FOUND", { detail: "consultation:invalid_id" });
    return { status: 200, body: { data: await summarizeWorkSteps(principal, id.data.toLowerCase(), services) } };
  },
}];
```

`app.ts`의 `apiRoutes`에 `...workspaceRoutes`를 `...visitRoutes` 다음에 추가. `app.test.ts`의 직원 경로 목록 고정값에 `workspace.steps` 추가. 웹 서비스:

```ts
// apps/web/src/services/workSteps.ts
import { workStepSummarySchema } from "@outfoot/contracts";
import { requestData } from "./http";
export const getWorkSteps = (consultationId: string) => requestData(`/consultations/${encodeURIComponent(consultationId)}/steps`, workStepSummarySchema);
```

- [x] **Step 7: 통과 확인**

Run: `npm run typecheck && npm run test --workspace @outfoot/api-core && npm run test --workspace @outfoot/contracts`
Expected: PASS

- [x] **Step 8: 검토 준비**

**Task 9 실행 기록 (2026-10-26, Codex 인계)** — Claude가 완료한 계약 Step 1~3을 보존하고 서비스 조합·읽기 전용 경로·app 등록·웹 서비스를 구현했습니다. `steps.test.ts` 12건과 새 `routes.test.ts` 3건으로 정상/미구성/장애·현재성·환자 사진 제외·현재 인증·401/403/404·UUID·쓰기 메서드 거부·허용 DTO를 확인했습니다. 서비스 없음 RED와 경로 등록 전 404(예상 200/405/401) 실패 후 통과했습니다. API handler 검사는 메모리 Request/Response와 서비스 대역이며 실제 Auth/DB 통합 증거가 아닙니다.

계획과 달라진 점:
- 실제 계약의 작업 상태에는 `INPUT_INCOMPLETE`가 없습니다(입력 부족은 오류 코드). 계획 지시대로 현재 enum을 대조해 `jobState`는 FAILED와 실제 OUTCOME_UNKNOWN 등을 처리합니다.
- 현행 `app.test.ts`에는 계획이 예상한 전체 staff 경로 고정 목록이 없습니다. 불필요한 기대값을 만들지 않고 `routes.test.ts`에서 실제 handler 등록·인증·오류 경계를 추가로 검사했습니다.
- SQL·권한 함수·서비스 상태 머신·패키지·lockfile 변경은 없습니다. 조회는 안내용 조합이며 하나의 원자 snapshot이나 최종확정 권한값으로 쓰지 않습니다. API 계약 문서에 응답·오류·이 한계를 기록했습니다.

최종 공통 검사 결과는 아래 Task 10 기록을 따릅니다. Task 9 구현/로컬 단위·라우팅 검증 완료, 실제 배포/자료/브라우저 검수는 미완료입니다.

---

### Task 10: 상담 작업 공간 틀(정보 줄·단계 목록·요약 패널·하단 행동 바)

> 2026-10-27 검토 보완: 아래 착수 예시와 당시 실행 기록은 보존합니다. 현재 계약·예외 처리·화면 동작은 Task 10 끝의 **검토 F1~F8 보완 기록·후속 N1~N4 보완 기록**과 실제 파일을 따릅니다. 예시를 복사해 보완 전 동작으로 되돌리지 않습니다.

**Files:**
- Create: `apps/web/src/components/workspace/ContextBar.vue`, `StepRail.vue`, `SummaryPanel.vue`, `WorkActionBar.vue`, `ConsultationWorkspace.vue`, `workspace.test.ts`
- Create: `apps/web/src/components/workspace/useConsultationWork.ts`, `apps/web/src/components/workspace/workspaceTest.ts`(하네스)
- Modify: `apps/web/src/pages/ConsultationWorkPage.vue`(`<ConsultationWorkspace :key="route.path">` — 현행 `ConsultationWorkPanel :key="route.path"`의 경로별 재마운트 유지, R2), `apps/web/src/pages/IntakePage.vue`(`:consultationId/intake`는 작업 공간 안의 ① 단계로), `apps/web/src/components/work/ConsultationWorkPanel.vue`(공통 상단 블록 제거: 주의 목록 `:229`, 다시 불러오기 `:231`, 요약 토글 `:226` → SummaryPanel·ContextBar로 이동), `apps/web/src/layouts/StaffLayout.vue`(작업 공간 경로에서 메뉴 아이콘 막대), `apps/web/src/styles/global.css`

**Interfaces:**
- Consumes: `workSteps`, `stepFromRouteName`(Task 8), `getWorkSteps`(Task 9), `workSafetyBadge`(Task 2), `UiSidePanel`(Task 7), `useUnsavedGuard`(현행)
- Produces:
  - `<ConsultationWorkspace :consultation-id>` — 기존 `getConsultationWork` 결과(`work`)와 `getWorkSteps` 결과(`steps`)를 provide(`workspaceKey`), 단계 본문은 기존 컴포넌트를 slot으로 렌더
  - **상태와 명령의 소유자(2026-10-18 Codex 지적 2, 재검토 F1·F2 반영)**: 현재 `ConsultationWorkPanel.vue`의 `load()`는 `draft`·`dirty`·`conflict`·`resetDraft()`에, `clearPrivateState()`는 `draft`·`frozen`·`baseline`에 직접 의존합니다. 그래서 상태를 부모와 자식으로 **나누지 않고**, 이 파일 `<script setup>`의 상담 조회·방문 편집 상태와 함수를 **통째로** composable `useConsultationWork(consultationId)`(`apps/web/src/components/workspace/useConsultationWork.ts`)로 잘라 옮깁니다(cut & paste). 옮길 때 허용하는 변경은 아래 세 가지뿐이며, 나머지 줄은 그대로여서 검토 때 diff로 확인할 수 있어야 합니다.
    1. `props.consultationId` → 함수 인자 `consultationId`.
    2. DOM을 다루는 호출을 등록형 훅 실행으로 바꿉니다: `load()`의 `await focusHashTarget()`(현행 119행) → `await runHooks(afterLoad)`, `save()`의 `await focusFirstError()` **두 곳**(현행 168행 로컬 검증 실패, 203행 `finally`의 서버 검증 오류) → `await runHooks(validationErrors)`. 등록 함수 `onAfterLoad(cb)`·`onValidationErrors(cb)`는 **해제 함수를 반환**합니다. 실제 DOM 처리 함수(`focusHashTarget`·`focusFirstError`, `root` ref, `watch(() => route.hash, …)`)는 방문 본문 컴포넌트에 남아 setup에서 등록하고 `onUnmounted`에서 해제합니다. 첫 조회는 방문 본문이 그려지기 전에 끝나므로(본문은 `draft`가 생긴 뒤 렌더) 방문 본문은 `onMounted`에서 `focusHashTarget()`을 한 번 실행합니다(현행 ‘첫 조회 뒤 해시 위치로 초점’ 동작 유지). composable은 자신의 `onUnmounted`에서 훅 목록을 비웁니다.
    3. `resetDraft()` 안에서 `resetGeneration.value++`(신규, F1). 같은 상담 버전으로 ‘현재 저장값으로 다시 시작’해도 값이 바뀌므로, 확인 항목의 편집 모드 초기화 기준으로 씁니다. 늦은 응답 차단용 `sequence`와는 별개입니다.

    `useUnsavedGuard`·`beforeunload` 등록도 같은 composable로 함께 옮깁니다. 저장과 이동 보호가 같은 상태를 보기 때문입니다.

    **편집기의 수명과 이동 보호(최종 검토 R2 — 선택: 경로별 재마운트)**: `useUnsavedGuard`는 마운트 때의 경로를 `ownPath`로 고정하고(`useUnsavedGuard.ts:30-32`), 그 경로에서 떠나는 이동만 막으며, `settleLeave()`는 현재 경로가 `ownPath`일 때만 true입니다(`:69-72`). 작업 공간 인스턴스를 단계 사이에서 재사용하면 이 판단이 어긋납니다(2026-10-19 메모리 실행: 실제 `useUnsavedGuard`와 메모리 라우터로 사전답변 → 방문상담 이동 뒤 입력을 바꾸고 목록으로 이동하면 확인 없이 통과했고 `settleLeave()`가 false — 현행 `save()`는 false면 저장 응답을 버림. 같은 조건에서 `:key="route.path"`로 재마운트하면 이동이 막히고 `pending.reason === "UNSAVED"`, `settleLeave()` true). 그래서 **재사용하지 않고 현행과 같이 단계 경로마다 재마운트**합니다. `ConsultationWorkPage.vue`는 `<ConsultationWorkspace v-else :key="route.path" :consultation-id="id">`로 렌더하고(현행 16행 `ConsultationWorkPanel :key="route.path"`와 같은 규칙), `useConsultationWork`는 그 인스턴스의 setup에서 만듭니다. `useUnsavedGuard`는 바꾸지 않습니다. 이 선택으로 위 ‘허용 변경 세 가지’와 충돌하는 부분은 없고, 2번의 훅 수명만 위처럼 구체화했습니다.

    | 상황 | 동작(소유자: 현재 단계 경로의 작업 공간 인스턴스) |
    | --- | --- |
    | 같은 상담의 다른 단계로 이동 | 현재 인스턴스의 가드가 판단: 저장하지 않은 입력·결과 불명(`dirty`, `frozen` 포함) → ‘저장하지 않은 변경이 있습니다’ 확인, 저장 중(`saving`) → ‘저장 요청을 처리하는 중입니다’ 안내. 이동이 확정되면 현재 인스턴스가 언마운트되고(`disposed = true`, `clearPrivateState()`, `beforeunload`·라우터 가드·훅 해제) 새 경로 인스턴스가 상담을 **새로 조회**합니다(현행과 같음, 단계마다 조회 1회) |
    | 다른 상담·목록·홈으로 이동 | 같은 규칙(경로가 달라 같은 가드가 판단) |
    | 저장하지 않고 이동한 뒤 초안 | 이전 인스턴스와 함께 버립니다. 자동 저장·임시 보관 없음(현행 안내 “이동하면 이 화면의 입력을 잃습니다. 자동으로 저장하지 않습니다.”). 새 인스턴스는 서버 저장값으로 시작 |
    | 저장 중 이동 → ‘결과를 보지 않고 이동’ | 요청은 취소하지 않습니다(현행 안내). 늦은 성공·실패는 이전 인스턴스의 `disposed`·`settleLeave()`(false)로 화면에 반영하지 않습니다. 새 인스턴스는 자기 조회 결과만 표시 |
    | 저장 중 이동 → ‘기다리기’, 또는 이동 취소·실패 | 같은 인스턴스에 남으므로 `settleLeave()`가 true이고 늦은 결과를 그대로 반영 |
    | 결과 불명(`frozen`) | 고정 입력과 같은 요청 본문(같은 `version`)은 **그 인스턴스 안에서만** 보존하고 ‘같은 입력으로 저장 결과 다시 확인’으로만 재전송. `dirty`에 포함되어 이동 전에 확인하며, ‘계속 작성’이면 그대로 보존, 이동을 확정하면 버립니다(현행 안내 “결과가 확인되지 않은 요청이 화면에 남아 있습니다”) |
    | 같은 경로의 해시 이동(`#confirmation-…`) | 경로가 같아 재마운트·이탈 확인 없음. 방문 본문의 `route.hash` 감시가 해당 위치로 초점 |
    | 로그아웃(`/logout`) | 일반 이동과 같이 가드를 거칩니다(현행) |
    | 세션 상실(인증 만료·계정 비활성·다른 탭 로그아웃) | 가드는 막지 않고(`session.status !== "authenticated"`), `watch(session.status, …, { flush: "sync" })`가 즉시 `clearPrivateState()`, 라우터가 로그인 화면으로 강제 이동(현행) |
    | DOM 훅 | 방문 본문이 setup에서 등록·`onUnmounted`에서 해제. 해제된 훅은 늦은 조회·저장 결과에서 호출되지 않음 |
  - 작업 공간이 두 가지를 **따로** 제공합니다. 다른 단계(최종결과 등)는 공통 정보만 받으므로 테스트 대역이 작게 유지됩니다.

```ts
// 공통 정보 — 모든 단계(②~⑥)와 정보 줄·요약 패널이 사용
export interface WorkspaceInfo {
  work: Ref<ConsultationWorkResponse | null>;
  steps: Ref<WorkStepSummary | null>;
  definitionSupported: ComputedRef<boolean>;   // 제출 정의 버전 지원 여부(미지원이면 판정 불가)
  reloadSteps(): Promise<void>;
}
export const workspaceKey: InjectionKey<WorkspaceInfo> = Symbol("workspace");

// 방문 편집기 — ③ 방문상담·② 사전답변과 정보 줄의 저장 상태·다시 불러오기가 사용
// (ConsultationWorkPanel.vue에서 옮긴 이름과 의미 그대로)
export interface ConsultationWorkController {
  work: Ref<ConsultationWorkResponse | null>; phase: Ref<"loading" | "ready" | "error" | "not-found">; loadError: Ref<string>;
  currentness: Ref<"CURRENT" | "STALE">; reloading: Ref<boolean>; latestLoaded: Ref<boolean>; gone: Ref<boolean>; denied: Ref<boolean>;
  draft: Ref<VisitPayload | null>; editVersion: Ref<number | null>; errors: Ref<Record<string, string>>; saving: Ref<boolean>;
  conflict: Ref<boolean>; frozen: Ref<VisitSaveRequest | null>; message: Ref<{ title: string; body: string; tone: "success" | "warning" | "danger" | "info" } | null>;
  resetGeneration: Ref<number>;                 // 신규(F1): resetDraft()마다 +1
  dirty: ComputedRef<boolean>; canSave: ComputedRef<boolean>; locked: ComputedRef<boolean>; saveText: ComputedRef<string>;
  definition: ComputedRef<QuestionnaireDefinition | undefined>;
  load(initial?: boolean): Promise<void>; restart(): void; save(completionState: "DRAFT" | "COMPLETE"): Promise<void>;
  guard: ReturnType<typeof useUnsavedGuard>;
  onAfterLoad(callback: () => void | Promise<void>): () => void;        // 해제 함수 반환(R2)
  onValidationErrors(callback: () => void | Promise<void>): () => void;
}
export const visitEditorKey: InjectionKey<ConsultationWorkController> = Symbol("visitEditor");
```

  내부에만 두는 것(노출하지 않음): `baseline`, `sequence`, `disposed`, `resetDraft()`, `clearPrivateState()`, `requestBody()`, `accessError()`, `workErrorText()`, `runHooks()`.

  - **유지할 표시(삭제하지 않음)**: ‘마지막으로 불러온 값입니다’ 경고(`currentness === "STALE"`)는 작업 공간 본문 맨 위에, ‘현재 저장값 불러오기’는 정보 줄의 저장 상태 옆 보조 버튼(`[현재 저장값 불러오기]`, ③·②에서만)으로, ‘현재 저장값 비교’ 영역(`latestLoaded && (dirty || conflict)`)은 방문 본문 안에 그대로 둡니다. 삭제하는 것은 반복되던 주의 후보 목록과 요약 토글·탭 줄뿐입니다.
  - `<WorkActionBar :status-text :tone>` + slot `secondary`, `primary` — 저장 결과를 바 안에서 표시(`role="status"`)
  - `stepStatusText(key, work, steps): string` (StepRail 내부, 테스트 대상)

- [x] **Step 1: 실패 테스트**

```ts
// workspace.test.ts
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../services/http";
import { bodyButton, bodyFind, bodyGet } from "../../test/dom";
import { workFixture } from "../../test/workFixtures";
import { stepStatusText } from "./StepRail.vue";
import { button, deferred, mountWorkspace, savedWork } from "./workspaceTest";   // 신규 하네스: 가짜 getConsultationWork/getWorkSteps/saveConsultationVisit + 실제 앱 라우터

describe("상담 작업 공간", () => {
  const jobStates = [null, "NONE", "NOT_CONFIGURED", "RUNNING", "SUCCEEDED_CURRENT", "SUCCEEDED_CHANGED", "FAILED", "UNKNOWN"] as const;
  it.each([
    [{ ai: "FAILED", footprint: "NONE" }, "확인 필요"], [{ ai: "UNKNOWN", footprint: "NONE" }, "확인 필요"],
    [{ ai: null, footprint: "NONE" }, "일부 확인 불가"], [{ ai: "NONE", footprint: "NONE" }, "요청 전"],
    [{ ai: "NONE", footprint: "SUCCEEDED_CURRENT" }, "발도장 결과 있음"], [{ ai: "SUCCEEDED_CURRENT", footprint: "NOT_CONFIGURED" }, "AI 초안 있음"],
    [{ ai: "SUCCEEDED_CURRENT", footprint: "SUCCEEDED_CURRENT" }, "발도장·AI 결과 있음"], [{ ai: "NONE", footprint: "NOT_CONFIGURED" }, "미구성"],
  ] as const)("분석 상태 %o → %s", (jobs, text) => {
    expect(stepStatusText("analysis", null, { capture: null, result: null, ...jobs })).toBe(text);
  });
  it("두 작업의 모든 조합에서 ‘요청 전’은 둘 다 NONE일 때만 나온다", () => {
    for (const ai of jobStates) for (const footprint of jobStates) {
      const text = stepStatusText("analysis", null, { capture: null, result: null, ai, footprint });
      expect(text === "요청 전").toBe(ai === "NONE" && footprint === "NONE");
    }
  });
  it("제출은 있으나 정의를 지원하지 않으면 사전답변 단계는 ‘판정 불가’다(주의 후보가 비어도 ‘확인 완료’가 아님)", () => {
    const work = workFixture({ submission: { definitionVersion: "unsupported-v0" }, safetyFlags: [] });
    expect(stepStatusText("questionnaire", work, null, false)).toBe("판정 불가");
  });
  it("단계 상태를 글자로 계산하고 미구성·확인 불가를 완료로 표시하지 않는다", () => {
    expect(stepStatusText("analysis", null, { capture: null, footprint: "NOT_CONFIGURED", ai: "NONE", result: null })).toBe("미구성");
    expect(stepStatusText("capture", null, { capture: { left: "FILE", right: "NOT_PROVIDED", photoCount: 0, needsQualityCheck: 0 }, footprint: null, ai: null, result: null })).toBe("왼쪽만 등록됨");
    expect(stepStatusText("result", null, null)).toBe("확인 불가");
  });
  it("정보 줄에 환자·회차·상담일·유형·담당·단계·주의·저장 상태를 한 줄로 보여 주고 주의 목록은 요약 패널에만 있다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit" });
    const bar = wrapper.find('[data-test="context-bar"]').text();
    for (const part of ["합성 환자 다", "1회", "발톱 + 통증·인솔", "시술자 이", "방문상담", "주의 미확인 2"]) expect(bar).toContain(part);
    expect(wrapper.findAll('[data-test="safety-list"]')).toHaveLength(1);
    expect(wrapper.find('[data-test="summary-panel"] [data-test="safety-list"]').exists()).toBe(true);
  });
  it("원답 없는 상담은 판정 불가로 표시하고 방문 입력 대신 링크 관리로 안내한다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", submission: null });
    expect(wrapper.find('[data-test="context-bar"]').text()).toContain("판정 불가 · 원답 없음");
    expect(wrapper.find('[data-test="step-body"]').text()).toContain("질문지 링크");
  });
  it("담당 외 시술자는 방문 화면에서 조회 전용 표시만 보고 저장 버튼이 없다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", role: "PRACTITIONER", canSave: false });
    expect(wrapper.find('[data-test="context-bar"]').text()).toContain("조회 전용");
    expect(wrapper.find('[data-test="work-action-bar"] .primary-button').exists()).toBe(false);
  });
  it("관리자는 서버가 canSave=true를 주면 방문 저장 버튼이 보인다(최종확정 제한은 ⑥에서만)", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", role: "ADMIN", canSave: true });
    expect(wrapper.find('[data-test="context-bar"]').text()).not.toContain("조회 전용");
    expect(wrapper.get('[data-test="work-action-bar"] .primary-button').text()).toBe("확인 완료로 저장");
  });
  it("제출은 있으나 정의 버전을 지원하지 않으면 '판정 불가 · 지원하지 않는 질문지'로 표시한다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", definitionVersion: "unsupported-v0" });
    expect(wrapper.get('[data-test="context-bar"]').text()).toContain("판정 불가 · 지원하지 않는 질문지");
    expect(wrapper.get('[data-test="context-bar"]').text()).not.toContain("주의 없음");
  });
  it("재조회 실패 뒤에는 마지막 값 경고가 보이고, 정보 줄의 '현재 저장값 불러오기'로 다시 불러온다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("offline"));
    await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("마지막으로 불러온 값입니다");
  });
  it("저장하지 않은 변경이 있을 때 단계 목록으로 이동하면 이탈 확인이 열린다", async () => {
    const { wrapper, router } = await mountWorkspace({ route: "visit" });
    await wrapper.find('textarea').setValue("합성 입력");
    await wrapper.find('[data-test="step-rail"] a[href$="/media"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-visit");
    expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");   // 대화상자는 Teleport(R7)
  });
  // 최종 검토 R2: 최초 방문 화면에서 바로 떠나는 경우만이 아니라, 다른 단계에서 방문상담으로 이동한 뒤의 편집기를 검사합니다.
  describe("다른 단계에서 방문상담으로 이동한 뒤의 편집·저장·이동(경로별 재마운트)", () => {
    async function fromQuestionnaireToVisit() {
      const opened = await mountWorkspace({ route: "questionnaire" });
      await opened.router.push(`/consultations/${opened.consultationId}/visit`); await flushPromises();
      expect(opened.api.getConsultationWork).toHaveBeenCalledTimes(2);   // 경로마다 새 인스턴스가 다시 조회
      await opened.wrapper.get('[data-field="V02"] textarea').setValue("합성 입력");
      return opened;
    }
    it("목록·다른 단계·로그아웃으로 가려 하면 이탈 확인이 열리고 경로가 그대로다", async () => {
      const { router, consultationId } = await fromQuestionnaireToVisit();
      for (const target of ["/consultations", `/consultations/${consultationId}/media`, "/logout"]) {
        await router.push(target).catch(() => undefined); await flushPromises();
        expect(router.currentRoute.value.name).toBe("consultation-visit");
        expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");
        await bodyButton("계속 작성").trigger("click"); await flushPromises();
      }
    });
    it("그 화면에서 저장하면 응답을 반영하고(settleLeave true), 그 뒤 이동은 확인 없이 된다", async () => {
      const { wrapper, router, api } = await fromQuestionnaireToVisit();
      api.saveConsultationVisit.mockResolvedValueOnce({ work: savedWork("합성 입력"), changed: true });
      await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
      expect(wrapper.text()).toContain("방문 기록을 저장했습니다");
      await router.push("/consultations"); await flushPromises();
      expect(router.currentRoute.value.path).toBe("/consultations");
      expect(bodyFind('[role="dialog"]')).toBeNull();
    });
    it("저장 중 단계 이동: ‘결과를 보지 않고 이동’이면 늦은 성공을 새 단계 화면에 반영하지 않는다", async () => {
      const { wrapper, router, api, consultationId } = await fromQuestionnaireToVisit();
      const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>();
      api.saveConsultationVisit.mockReturnValueOnce(saving.promise);
      await button(wrapper, "작성 중으로 저장").trigger("click");
      await router.push(`/consultations/${consultationId}/media`).catch(() => undefined); await flushPromises();
      expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
      await bodyButton("결과를 보지 않고 이동").trigger("click"); await flushPromises();
      expect(router.currentRoute.value.name).toBe("consultation-media");
      saving.resolve({ work: savedWork("합성 입력"), changed: true }); await flushPromises();
      expect(wrapper.text()).not.toContain("방문 기록을 저장했습니다");
    });
    it("저장 중 ‘기다리기’를 고르면 같은 인스턴스가 늦은 성공을 반영한다", async () => {
      const { wrapper, router, api, consultationId } = await fromQuestionnaireToVisit();
      const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>();
      api.saveConsultationVisit.mockReturnValueOnce(saving.promise);
      await button(wrapper, "작성 중으로 저장").trigger("click");
      await router.push(`/consultations/${consultationId}/media`).catch(() => undefined); await flushPromises();
      await bodyButton("기다리기").trigger("click"); await flushPromises();
      saving.resolve({ work: savedWork("합성 입력"), changed: true }); await flushPromises();
      expect(router.currentRoute.value.name).toBe("consultation-visit");
      expect(wrapper.text()).toContain("방문 기록을 저장했습니다");
    });
    it("결과 불명이면 이동 전에 확인하고, ‘계속 작성’이면 고정 입력과 같은 요청 본문으로만 다시 확인한다", async () => {
      const { wrapper, router, api, consultationId } = await fromQuestionnaireToVisit();
      api.saveConsultationVisit.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
      await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
      await router.push(`/consultations/${consultationId}/media`).catch(() => undefined); await flushPromises();
      expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");
      await bodyButton("계속 작성").trigger("click"); await flushPromises();
      api.saveConsultationVisit.mockResolvedValueOnce({ work: savedWork("합성 입력"), changed: false });
      await button(wrapper, "같은 입력으로 저장 결과 다시 확인").trigger("click"); await flushPromises();
      expect(api.saveConsultationVisit.mock.calls[1]![1]).toEqual(api.saveConsultationVisit.mock.calls[0]![1]);
    });
  });
  it("넓은 화면용 단계 목록·좁은 화면용 가로 막대·휴대폰용 선택 메뉴가 각각의 경계 클래스를 갖는다", async () => {
    const { wrapper, router } = await mountWorkspace({ route: "visit" });
    expect(wrapper.get('[data-test="step-rail"]').classes()).toContain("wide-only");
    expect(wrapper.get('[data-test="step-bar"]').classes()).toEqual(expect.arrayContaining(["narrow-only", "desktop-only"]));
    const select = wrapper.get('[data-test="step-select"]');
    expect(select.classes()).toContain("mobile-only");
    await select.setValue("capture"); await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-media");
  });
  // 실제 가시성·배치·소수 경계 폭은 jsdom이 아니라 Task 23 브라우저 확인에서 검증합니다.
});
```

`workspaceTest.ts`는 기존 `ConsultationWorkPanel.test.ts`의 가짜 API·라우터 구성을 함수로 옮겨 만든다(가짜 `work`는 합성 환자 다·1회·IN_VISIT·주의 후보 2건 미확인). 라우터는 실제 `createAppRouter(createMemoryHistory())`, 화면은 실제 `ConsultationWorkPage`(경로별 `:key`)를 그대로 써서 재마운트 동작까지 함께 검사하고, `attachTo: appRoot()`로 마운트합니다. 반환값 `{ wrapper, router, api, consultationId }`의 `api`는 `getConsultationWork`·`getWorkSteps`·`saveConsultationVisit`의 `vi.fn`이며, `savedWork(V02 값)`은 저장 응답용 합성 작업 응답, `deferred`·`button`은 기존 `ConsultationWorkPanel.test.ts`의 도우미를 옮겨 씁니다. `/home`은 Task 18에서 생기므로 이 Task의 이동 대상은 `/consultations`이며, Task 18에서 같은 사례에 `/home`을 추가합니다.

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/workspace` / Expected: FAIL

- [x] **Step 3: 구현(핵심 코드)**

```vue
<!-- StepRail.vue -->
<script lang="ts">
import type { ConsultationWorkResponse, WorkStepSummary } from "@outfoot/contracts";
import type { WorkStepKey } from "../../app/workSteps";
export function stepStatusText(key: WorkStepKey, work: ConsultationWorkResponse | null, steps: WorkStepSummary | null, definitionSupported = true): string {
  if (key === "intake") return !work ? "확인 불가" : work.consultation.questionnaireLink?.state === "SUBMITTED" ? "제출됨" : work.consultation.questionnaireLink?.state === "ACTIVE" ? "발급됨" : "발급 필요";
  if (key === "questionnaire") return !work ? "확인 불가" : !work.submission ? "제출 대기" : !definitionSupported ? "판정 불가" : (() => { const n = work.safetyFlags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length; return n ? `확인 ${n}` : "확인 완료"; })();   // 재검토 F5: 미지원 정의는 ‘확인 완료’가 아님
  if (key === "visit") return !work ? "확인 불가" : !work.visit ? "시작 전" : work.visit.completionState === "COMPLETE" ? "확인 완료" : "작성 중";
  if (key === "capture") { const c = steps?.capture; if (!c) return "확인 불가"; const l = c.left === "FILE", r = c.right === "FILE"; return l && r ? (c.needsQualityCheck ? `품질 확인 ${c.needsQualityCheck}` : "좌우 등록됨") : l ? "왼쪽만 등록됨" : r ? "오른쪽만 등록됨" : "미등록"; }
  if (key === "analysis") {
    // 재검토 F5: 두 작업의 조합을 모두 정의합니다. 우선순위: 일부 확인 불가 > 확인 필요 > 입력 변경됨 > 실행 중 > 결과 있음 > 미구성 > 요청 전.
    const a = steps?.ai ?? null, f = steps?.footprint ?? null;
    if (!steps || a === null || f === null) return "일부 확인 불가";
    if ([a, f].some((state) => state === "FAILED" || state === "UNKNOWN")) return "확인 필요";
    if ([a, f].includes("SUCCEEDED_CHANGED")) return "입력 변경됨";
    if ([a, f].includes("RUNNING")) return "실행 중";
    if (a === "SUCCEEDED_CURRENT" && f === "SUCCEEDED_CURRENT") return "발도장·AI 결과 있음";
    if (a === "SUCCEEDED_CURRENT") return "AI 초안 있음";
    if (f === "SUCCEEDED_CURRENT") return "발도장 결과 있음";
    if ([a, f].includes("NOT_CONFIGURED")) return "미구성";
    return "요청 전";   // a·f 모두 NONE일 때만
  }
  const r = steps?.result; return !r ? "확인 불가" : r.state === "FINALIZED" ? `확정 r${r.revision}` : r.state === "DRAFT" ? "초안 있음" : "미작성";
}
</script>
<script setup lang="ts">
import { RouterLink } from "vue-router";
import { workSteps } from "../../app/workSteps";
defineProps<{ consultationId: string; current: WorkStepKey | null; work: ConsultationWorkResponse | null; steps: WorkStepSummary | null; definitionSupported: boolean }>();
</script>
<template>
  <nav class="step-rail wide-only" data-test="step-rail" aria-label="상담 단계">
    <ol><li v-for="step in workSteps" :key="step.key">
      <RouterLink :to="step.path(consultationId)" :aria-current="current === step.key ? 'step' : undefined"><span class="step-number">{{ step.number }}</span><span class="step-label">{{ step.label }}</span><small>{{ stepStatusText(step.key, work, steps, definitionSupported) }}</small></RouterLink>
    </li></ol>
  </nav>
  <nav class="step-bar narrow-only" data-test="step-bar" aria-label="상담 단계">
    <!-- U1: 짧은 이름 + 상태 글자. 화면에 보이는 이름은 짧게, 보조기술에는 전체 이름을 줍니다. -->
    <RouterLink v-for="step in workSteps" :key="step.key" :to="step.path(consultationId)" :aria-current="current === step.key ? 'step' : undefined" :aria-label="`${step.number} ${step.label} · ${stepStatusText(step.key, work, steps, definitionSupported)}`"><span class="step-bar-label">{{ step.number }} {{ step.shortLabel }}</span><small>{{ stepStatusText(step.key, work, steps, definitionSupported) }}</small></RouterLink>
  </nav>
</template>
```

```vue
<!-- ContextBar.vue -->
<script setup lang="ts">
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { computed } from "vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { workSafetyBadge } from "../consultations/consultationFormat";
import { concernText, consultationStatusLabel, consultationStatusTone, formatDate } from "../patients/patientFormat";
const props = defineProps<{ work: ConsultationWorkResponse; saveText: string; readOnly: boolean; canReload: boolean }>();
const emit = defineEmits<{ openSummary: []; reload: [] }>();
const c = computed(() => props.work.consultation);
// 최종 검토 R4: 사유(원답 없음·지원하지 않는 질문지)는 서버가 보낸 제출 원답으로만 구분합니다(Task 2 workSafetyBadge).
const safety = computed(() => workSafetyBadge(props.work));
const types = computed(() => { const original = concernText(c.value.concernTypes.patientSelected) || "유형 미선택"; const confirmed = props.work.visit?.confirmedTypes; return confirmed?.length ? `${original} → ${concernText(confirmed)}` : original; });
</script>
<template>
  <header class="context-bar" data-test="context-bar">
    <h1 class="context-title">{{ c.patient.name }} · {{ c.sequence }}회</h1>
    <span>{{ formatDate(c.createdAt) }}</span><span>{{ types }}</span><span>담당 {{ c.practitioner.displayName }}</span>
    <UiStatusBadge :label="consultationStatusLabel[c.status]" :tone="consultationStatusTone[c.status]" />
    <button class="badge-button" :class="`badge-button--${safety.tone}`" type="button" @click="emit('openSummary')">{{ safety.label }}</button>
    <UiStatusBadge v-if="readOnly" label="조회 전용" tone="neutral" />
    <span class="save-status" role="status">{{ saveText }}</span>
    <button v-if="canReload" class="secondary-button" data-test="reload-work" type="button" @click="emit('reload')">현재 저장값 불러오기</button>
    <button class="secondary-button narrow-only" type="button" @click="emit('openSummary')">요약·주의</button>
  </header>
</template>
```

```vue
<!-- WorkActionBar.vue -->
<script setup lang="ts">
defineProps<{ statusText: string; tone?: "info" | "success" | "warning" | "danger" }>();
</script>
<template>
  <div class="work-action-bar" data-test="work-action-bar">
    <p class="action-status" :class="tone ? `action-status--${tone}` : ''" role="status">{{ statusText }}</p>
    <!-- 더보기 렌더는 아래 ‘하단 행동 바의 화면·모드별 행동’의 코드를 따릅니다(넓은 화면 인라인, 휴대폰 details). -->
    <div class="action-buttons"><slot name="secondary" /><slot name="primary" /></div>
  </div>
</template>
```

`SummaryPanel.vue`: 주호소(`work.visit?.fields.V02 ?? submission.answers.C02`), 불편 점수(`C04` → `V04`), 대표 부위, 주의 표시(`workSafetyBadge(work)` — 정보 줄과 같은 근거, R4), `data-test="safety-list"`(각 후보: 라벨·답·확인 상태 + `RouterLink` `${base}/visit#confirmation-${questionId}`), `[휴대폰으로 촬영 (QR)]`(Task 17 컴포넌트 자리, 이 Task에서는 `RouterLink` to 촬영 단계. 터치 기기에서 QR 대신 `④ 촬영으로 이동 →`과 발도장 등록 여부를 보이는 분기는 Task 17, U3). `>=1280px`에서는 오른쪽 열에 고정, 미만에서는 `UiSidePanel`로 연다.

`ConsultationWorkspace.vue` 템플릿 골격:

```vue
<div class="workspace" :class="{ 'workspace--readonly': readOnly }">
  <ContextBar v-if="work" :work="work" :save-text="current === 'visit' || current === 'questionnaire' ? editor.saveText.value : ''" :read-only="readOnly" :can-reload="current === 'visit' || current === 'questionnaire'" @open-summary="summaryOpen = true" @reload="editor.load()" />
  <div class="workspace-grid">
    <StepRail :consultation-id="consultationId" :current="current" :work="work" :steps="steps" :definition-supported="definitionSupported" />
    <main class="workspace-body" data-test="step-body"><slot :work="work" :steps="steps" /></main>
    <SummaryPanel v-if="work" class="wide-only" data-test="summary-panel" :work="work" />
  </div>
  <UiSidePanel v-model:open="summaryOpen" title="요약·주의"><SummaryPanel v-if="work" :work="work" /></UiSidePanel>
</div>
```

CSS(`global.css`):

```css
/* 2026-10-18 Codex 지적 8: 숨김만 조건부로 적용하고 각 컴포넌트의 기본 display(flex·grid)는 건드리지 않습니다. */
@media (width < 1280px) { .wide-only { display: none !important; } }
@media (width >= 1280px) { .narrow-only { display: none !important; } }
/* .mobile-only / .desktop-only(768px 경계)는 기존 global.css 규칙을 그대로 씁니다. */
.workspace-grid { display: grid; gap: var(--space-4); grid-template-columns: minmax(0, 1fr); }
/* 정보 줄 높이는 ResizeObserver로 --context-bar-height에 기록하고, 단계 목록·요약 패널·stickyFocus 오프셋이 같은 값을 씁니다. */
@media (width >= 1280px) { .workspace-grid { grid-template-columns: 200px minmax(0, 1fr) 280px; align-items: start; } .step-rail, .summary-panel-wide { position: sticky; top: calc(var(--context-bar-height, 56px) + 12px); max-height: calc(100vh - var(--context-bar-height, 56px) - 24px); overflow: auto; } }
.context-bar { position: sticky; top: 0; z-index: 6; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 10px 0; background: var(--color-bg); border-bottom: 1px solid var(--color-border); }
.context-title { margin: 0; font-size: var(--text-lg); }
.step-rail ol { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.step-rail a { display: grid; grid-template-columns: 28px 1fr; min-height: 52px; padding: 8px 10px; border-radius: var(--radius-control); color: var(--color-ink); text-decoration: none; }
.step-rail a small { grid-column: 2; color: var(--color-muted); }
.step-rail a[aria-current="step"] { background: var(--color-selected); font-weight: 700; box-shadow: inset 3px 0 0 var(--color-teal); }
/* U1: 6칸 고정 격자(768~1279px에서 줄바꿈·가로 스크롤 없음). 칸마다 짧은 이름 + 상태 글자 두 줄. */
.step-bar { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; padding: 6px 0; border-bottom: 1px solid var(--color-border-strong); }
.step-bar a { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; min-height: 56px; padding: 4px 2px; border-radius: var(--radius-control); text-align: center; color: var(--color-ink); text-decoration: none; }
.step-bar .step-bar-label { font-weight: 600; white-space: nowrap; }
.step-bar small { font-size: var(--text-xs); color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.step-bar a[aria-current="step"] { background: var(--color-selected); color: var(--color-brand); font-weight: 700; box-shadow: inset 0 -3px 0 var(--color-teal); }
/* U1 태블릿(768~1023px): 본문은 위 .workspace-grid 기본값(한 열) 그대로. 하단 행동 바는 한 줄 우선, 넘치면 줄바꿈 허용. */
@media (768px <= width < 1024px) { .work-action-bar { flex-wrap: wrap; row-gap: var(--space-2); } }
.work-action-bar { position: sticky; bottom: 0; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-3) 0; border-top: 1px solid var(--color-border-strong); background: var(--color-bg); }
.action-buttons { display: flex; gap: var(--space-2); }
/* 2026-10-18 Codex 지적 7: CSS로 행동을 숨기지 않습니다. 화면마다 바에 보일 행동과 ‘더보기’로 옮길 행동을 템플릿에서 명시합니다. */
@media (width < 768px) { .work-action-bar { flex-wrap: wrap; } .action-buttons { width: 100%; } .action-buttons > :is(.primary-button, .secondary-button) { flex: 1 1 0; } }
```

휴대폰(`<768px`) 단계 선택 메뉴는 **필수**입니다(설계 5절). `StepRail`이 세 가지를 함께 렌더합니다: `step-rail`(`wide-only`), `step-bar`(`narrow-only desktop-only`), `select[data-test="step-select"]`(`mobile-only`, 옵션 “③ 방문상담 · 작성 중 (3/6)” 형식, 변경 시 `router.push(step.path(id))`).

**하단 행동 바의 화면·모드별 행동(2026-10-18 Codex 지적 7, 재검토 F4 반영)** — 행동은 **서버 권한값과 편집 모드**에 따라 정해집니다. ‘바’ 열은 그 모드에서 모든 폭에 보이고, ‘더보기’ 열은 휴대폰(`<768px`)에서는 `details`, 넓은 화면에서는 바 안에 보조 버튼으로 그대로 렌더합니다(`WorkActionBar`가 `useMediaQuery("(width < 768px)")`로 선택). CSS로 행동을 숨기지 않습니다.

| 화면·모드 | 바 보조 | 바 대표 | 더보기 | 바의 상태 문장 |
| --- | --- | --- | --- | --- |
| ③ 편집 가능(`canSave`, 결과 불명 아님) | `작성 중으로 저장` | `확인 완료로 저장` | `변경 취소` | 편집기 `saveText` |
| ③ 결과 불명(`frozen`) | — | `같은 입력으로 저장 결과 다시 확인` | `현재 저장값으로 다시 시작`(현행 `restart()` 조건 충족 시만) | “저장 결과 확인 필요 · 입력 고정” |
| ③ 충돌·재조회 실패(`conflict`·`STALE`)·대상 없음(`gone`)·권한 상실(`denied`) | `현재 저장값 불러오기` | — | `현재 저장값으로 다시 시작`(조건 충족 시만) | 현행 안내 문장(저장할 수 없는 이유) |
| ③ 조회 전용(`canSave` 거짓) | — | — | — | “조회 전용 · 담당 시술자와 관리자만 저장합니다” |
| ⑥ `EMPTY`·`DRAFT`·`NEW_REVISION` | `초안 저장` | `최종확정 검토…` | `편집 취소` | 초안 저장 시각 또는 “저장하지 않은 변경 있음” |
| ⑥ `RECOVERY` | — | `같은 요청으로 결과 확인` | — | “저장 결과 확인 필요” |
| ⑥ `LOCKED` | `새 개정 작성` | — | — | “확정 r{n} · 바꾸려면 새 개정을 작성합니다” |
| ⑥ `READ_ONLY` | — | — | — | “담당 시술자가 작성·확정합니다” |
| ② 사전답변(모든 모드) | — | `방문상담 시작 →`(이동이라 권한과 무관) | — | 제출 시각 |

`WorkActionBar.vue`의 더보기 렌더:

```vue
<script setup lang="ts">
import { useMediaQuery } from "../../app/useMediaQuery";   // matchMedia 구독, 해제 포함(신규, jsdom 테스트에서는 matchMedia stub)
defineProps<{ statusText: string; tone?: "info" | "success" | "warning" | "danger" }>();
const narrow = useMediaQuery("(width < 768px)");
</script>
<template>
  <div class="work-action-bar" data-test="work-action-bar">
    <p class="action-status" :class="tone ? `action-status--${tone}` : ''" role="status">{{ statusText }}</p>
    <div class="action-buttons">
      <template v-if="$slots.more && !narrow"><slot name="more" /></template>
      <slot name="secondary" /><slot name="primary" />
      <details v-if="$slots.more && narrow" class="more-menu" data-test="more-menu"><summary>더보기</summary><slot name="more" /></details>
    </div>
  </div>
</template>
```

테스트 추가(Task 10·15): 위 표의 **각 모드마다** 그 모드에서 허용된 버튼만 DOM에 있고(예: ⑥ `LOCKED`에는 `초안 저장`·`최종확정 검토…`가 없음, ③ 조회 전용에는 저장 버튼이 없음), `matchMedia` stub로 넓은 화면이면 ‘더보기’ 행동이 바에 바로 있고 `details`가 없으며, 좁은 화면이면 `[data-test="more-menu"]` 안에 있음을 확인합니다.

`app/stickyFocus.ts:7`의 `STICKY_BARS`에 `.work-action-bar`와 `.context-bar`(위쪽 고정)를 추가하고, 위쪽 고정 영역에 가려진 포커스도 같은 방식으로 스크롤하도록 확장합니다(테스트: `stickyFocus.test.ts`에 두 막대 사례 추가). 실제로 가려지는지는 Task 23 브라우저 확인.

`StaffLayout.vue`: `route.matched` 중 작업 공간 경로이면 `staff-layout--rail` 클래스를 붙여 사이드바를 64px 아이콘 막대로(각 링크에 `aria-label`과 첫 글자 아이콘). 기존 `compactMenu` 토글은 작업 공간 밖에서만.

**태블릿(768~1023px, U1)**: 경로와 관계없이 사이드바(`aside.sidebar`)를 **글자 붙은 72px 막대**(맨 위 `+ 신규 접수` 56px, 홈·상담·환자, 관리자면 관리 3개; 64px 막대와 같은 첫 글자 아이콘 + 12px 글자, 활성 표시 유지)로 둡니다. 현행 `global.css`의 `@media (max-width: 1279px)` 축소 메뉴(136px, `sidebar-compact-toggle`)와 `@media (min-width: 768px) and (max-width: 900px)` 규칙(`global.css:413`·`:433`)은 이 구간에서 72px 막대 규칙 하나로 합치고, 축소 토글은 `1024~1279px`에만 남깁니다. 규칙 예: `@media (768px <= width < 1024px) { .staff-layout, .staff-layout--compact { grid-template-columns: 72px minmax(0, 1fr); } .sidebar { padding: 12px 6px; } .sidebar-caption, .nav-heading, .nav-subheading, .sidebar-compact-toggle { display: none; } .nav-link { flex-direction: column; justify-content: center; min-height: 56px; padding: 4px; font-size: var(--text-xs); text-align: center; } }`. 기관명·사용자·로그아웃은 위쪽 사용자 영역에 그대로 둡니다. 작업 공간에서는 `staff-layout--rail`보다 이 규칙이 우선해 같은 72px 막대가 됩니다. 정보 줄은 줄바꿈을 허용하고 `[요약·주의]`(`narrow-only`)를 끝(`margin-inline-start: auto`)에 둡니다. 요약 패널(`UiSidePanel`)은 너비 `min(380px, 100%)`.

태블릿 테스트(Task 10, `StepRail.test.ts`·`StaffLayout.test.ts`): ① 단계 막대 링크 6개가 짧은 이름과 상태 글자를 함께 보이고 `aria-label`에 전체 이름이 있음(“4 발도장·사진 촬영 · 왼쪽만 등록됨”), ② `aria-current="step"`은 현재 단계 하나뿐, ③ 72px 막대 규칙은 CSS라 jsdom에서 폭을 검사하지 않고 Task 23의 820×1180 캡처로 확인합니다(테스트에서 폭을 흉내 내 통과시키지 않음).

`ConsultationWorkPanel.vue`: `:216-231` 중 머리·탭 줄·요약 토글·반복 주의 목록만 삭제합니다. `<script setup>`의 상태·함수는 위 `useConsultationWork`로 잘라 옮기고, 이 컴포넌트는 `inject(visitEditorKey)`로 받아 템플릿과 DOM 처리(`focusHashTarget`·`focusFirstError`를 `onAfterLoad`·`onValidationErrors`에 setup에서 등록하고 반환된 해제 함수를 `onUnmounted`에서 호출, `onMounted`에서 `focusHashTarget()` 1회, `route.hash` 감시)만 남깁니다(R2). 오래된 값 경고·현재 저장값 불러오기·현재 저장값 비교는 위 ‘유지할 표시’대로 위치만 옮깁니다. 저장 상태 문장은 편집기의 `saveText`를 정보 줄(③·②에서만)과 `WorkActionBar`의 `statusText`에 함께 쓰고, 성공일 때만 짧은 알림(기존 `UiNotice live`)을 바 위에 2초 표시합니다.

**회귀 기준(새 작업 공간 경로에서 그대로 통과해야 함)**: 기존 `ConsultationWorkPanel.test.ts`·`WorkDraft.test.ts`·`WorkConsistency.test.ts`·`WorkSessionEnd.test.ts`의 409 충돌, 재조회 실패(STALE·저장 막음), 결과 불명(입력 고정·같은 요청 재확인), 늦은 응답 무시, 세션 종료 시 화면 비움 사례를 `mountWorkspace`로 다시 실행합니다. 선택자만 바뀌고 기대 동작은 바뀌지 않아야 합니다.

- [x] **Step 4: 통과 확인**

Run: `npm run test --workspace @outfoot/web`
Expected: PASS. 기존 `WorkPage.test.ts`·`ConsultationWorkPanel.test.ts`에서 머리·탭 선택자가 바뀐 기대값은 `data-test` 기준으로 갱신(의도된 변경). 저장·충돌·결과 불명·세션 종료 테스트는 기대값 변경 없이 통과해야 함.

- [x] **Step 5: 검토 준비**

**Task 10 실행 기록 (2026-10-26, Codex)** — 상담 작업 공간·정보 줄·단계 목록/막대/휴대폰 선택·저장된 요약·SidePanel·하단 행동 바를 실제 UUID 상담 경로에 연결했습니다. 방문 편집기 함수는 `useConsultationWork.ts`로 옮기고 `route.path` 재마운트·DOM 훅 등록/해제·첫 해시 초점을 유지했습니다. 409/STALE/결과 불명·같은 입력/버전 재확인·저장 중 이동·세션 종료·늦은 응답 회귀가 통과했습니다. `load/save/requestBody/restart/clearPrivateState` 등 10개 함수는 `0785c3a` 코드와 허용된 인자/DOM 훅/세대 변경을 정규화해 대조했고 나머지 로직이 같았습니다.

계획과 달라진 점 및 인계:
- 공통 주입 키는 새 `context.ts`에 모았습니다. 방문 컨트롤러 타입은 반환값에서 유도해 동등한 인터페이스를 중복 선언하지 않습니다. 기존 StaffLayout의 main 안이므로 본문 컨테이너는 중첩 main 대신 div입니다.
- 계획 예제의 `[data-field="V02"] textarea`는 Task 12 구조입니다. 이번 테스트는 현재 `#visit-V02`를 사용합니다. 실제 라우터·Pinia·화면 컴포넌트와 대역 서비스 하네스로 검사하며, 실제 브라우저로 보고하지 않습니다.
- 기존 화면 검사는 머리/탭/요약의 선택자를 새 data-test로 옮겼습니다. 권한 상실·충돌 때 저장 버튼은 계획의 행동 표대로 DOM에서 제외되므로 기존 ‘비활성’ 단언을 ‘없음’으로 바꿨습니다. 입력 보존·요청 본문·호출 수·재확인 기대값은 유지했습니다.
- 접수도 작업 공간에 들어가 새 work/steps 읽기가 필요해 기존 가짜 API 하네스에 두 GET을 추가했습니다. 링크/담당 변경 뒤 공통 정보 줄이 오래된 상태로 남는 2건을 RED로 확인하고, 본문의 changed 알림과 부모 재조회 연결로 보완했습니다. 링크/담당 변경의 업무 요청·권한·버전 처리 자체는 바꾸지 않았습니다.
- 단계 요약 요청에는 세대·세션·언마운트 검사를 두어 늦은 결과를 버리고 실패 시 지난 성공을 지웁니다. 휴대폰 단계 이동 취소 뒤 선택값도 원래 단계로 돌아갑니다. 저장 성공 알림만 바 위에서 2초 표시하며, 오류와 결과 불명 안내는 유지합니다.
- 태블릿 72px/작업 공간 64px/6단계 CSS와 상하단 sticky 초점 보정을 추가했습니다. 메뉴 항목·홈·접수 본문 재구성은 후속 Task 11/18 범위이므로 이번에는 기존 경로/메뉴를 유지합니다. QR은 Task 17 자리의 단계 이동 링크만 둡니다. 실제 820px·소수 폭·가림·inert 검사는 Task 23에 남습니다.

검증 증거: 작업 공간 28·행동 바 2·stickyFocus 13건(다른 회귀와 중복 합산하지 않음). 공간/행동 바 미구현 RED, 상단/하단 가림 2건·접수 정보 갱신 2건·성공 알림 위치 1건의 단언 실패 후 통과를 확인했습니다. 테스트 작성 중 구문 오류는 행동 RED 증거로 세지 않았습니다.

이번 최종 `npm test` **1,532건 = Vitest 1,349(API 46·웹 776·Worker 5·api-core 346·contracts 114·질문 정의 34·어댑터 25·Storage 도구 3) + Node 183(Auth PoC 도구 5·scripts 155·PG 도구 8·컨테이너 도구 15)**, 실패 0. 최초 샌드박스 실행은 임시 HTTP listen EPERM으로 API 30/S3 wire 대역 15건이 실패했고, 허용된 샌드박스 밖 재실행에서 모두 통과했습니다. 앞선 1,531건/부분 검사와 합산하지 않습니다.

`npm run typecheck`, `npm run lint -- --max-warnings=0`, 기존 웹 `npm run build`, Node 웹 `npm run web:build-node` 및 두 번들 비밀값 검사 통과. API production 빌드·postgres 패치/import 경계 검사는 전체 테스트에 포함됩니다. 기존 500kB chunk 경고는 남습니다. 이번에 실제 DB/Auth/S3·Docker·기존 개발 서버·브라우저·실기기·Deno·원격 검사/배포는 실행하지 않았습니다. DB/SQL/실행 설정은 바꾸지 않았고 신규 런타임 의존성도 없습니다. Task 23의 통합/실제 렌더 확인과 보류한 `0785c3a` 기준선 캡처를 완료로 표시하지 않습니다.

Task 10 구현/로컬 단위·회귀 검증 완료. Task 11 이후는 미착수, 커밋·푸시 없음. Task 1~7와 Task 8의 이전 미커밋 변경을 보존했습니다.

#### 검토 F1~F8 보완 기록 · 2026-10-27 (Codex)

Claude의 ‘다음 묶음 진행, P1/P2 없음’ 검토를 받아 P3 F1~F8을 별도 보완 묶음으로 처리했습니다. Task 11 본문 재구성은 시작하지 않았습니다. 아래는 기술 구현 선택과 이번 증거이며 실제 브라우저/운영 승인 기록이 아닙니다.

| 지적 | 구현·판단 | 이번 검증·후속 책임 |
| --- | --- | --- |
| F1 재조회 실패 복구 | `ConsultationWorkspace`의 STALE 경고 안에 공통 정보 다시 불러오기. saving/reloading 중 비활성. 방문 외 단계는 공통 정보 경고이며 방문 저장 금지를 일반화하지 않음. | 결과 패널의 changed 알림 → 조회 실패 → 버튼 재조회/복구. 실제 확정 API 실행을 대신한 검사는 아님. |
| F2 접수 조회 독립성 | 접수 본문을 `/work` 성공에 묶지 않음. 자체 상세 API·권한·오류를 유지하고 공통 정보만 확인 중/확인 불가로 표시. 본문을 다른 분기로 옮겨 재마운트하지 않음. | 초기 work 실패/지연 중 접수·링크 발급, 담당 외 조회 전용, 접수 자체 실패 후 담당 목록 복구. 기존 초기 실패 검사는 실제 본문 안내를 확인하도록 수정. |
| F3 변경 알림 누락 | 작업 공간의 `refreshWork`만 대기 알림을 합침. 진행 중 조회/저장 완료 후 한 번 더 조회. 새 변경은 다시 대기, 세션 상실/언마운트 시 폐기. | 연속 알림 3개가 추가 조회 1회로 수렴, 최초 지연 중 접수 변경, 늦은 응답·세션·경로 폐기. `useConsultationWork.load/save` 코드는 변경 없음. |
| F4 넓은 화면 중복 모달 | `(width >= 1280px)`이면 오른쪽 주의 목록에 초점/스크롤, 좁은 화면이면 기존 SidePanel. | matchMedia 대역 + jsdom의 초점/모달/inert 속성 검사. 실제 가시성·스크롤·반응형은 Task 23. |
| F5 촬영 불가 | 좌우 CAPTURE_UNAVAILABLE를 미등록과 별도 표시. | 좌우 상태 9조합. 파일 품질 규칙·원본 상태는 변경 없음. |
| F6 확정본 최신성 | result에 `inputCurrentness: CURRENT/STALE/null` 추가. 현재 개정 basis.inputHash와 기존 currentInputHash 비교만 사용하며 원시 hash는 응답에서 제외. 미작성/초안은 null, 현재 개정이 없으면 result null. | CURRENT/STALE/확인 불가 표시·누락 개정·엄격 계약 검사. 기존 저장/확정 재검사와 원본 불변성은 그대로. |
| F7 조회 중 표시 | stepsLoading으로 ‘확인 중’을 표시. 실패 뒤에는 이전 성공값을 지우고 확인 불가. | 진행 중/실패 표시와 세션 뒤 늦은 요약 폐기. |
| F8 전부 실패 | 네 서비스 모두 미구성은 503 CONFIG_INVALID, 구성됐지만 전부 조회 실패는 503 INTERNAL_ERROR. 401/403/404 전달과 부분 성공의 null은 유지. | 서비스·실제 API handler(인증/서비스 대역)의 HTTP 상태/안전한 오류 검사. 상담 존재를 별도 SQL로 조회하지 않으며 전부 실패 시 존재/부재를 단정하지 않음. |

실패 확인: 서버 서비스 5건·계약 1건과 웹 17건이 보완 전에 실패했습니다(웹은 기대값/DOM 존재 실패 포함). 보완 뒤 신규 32건을 포함한 회귀를 통과했습니다. 기존부터 통과하던 보호 사례까지 RED로 세지 않습니다.

이번 직접 실행: 관련 웹 28파일/501건, api-core workspace+app 3파일/57건, 계약 2건 통과. 이후 전체 `npm test` **1,564건 = Vitest 1,381(API 46·웹 801·Worker 5·api-core 352·contracts 115·질문 정의 34·어댑터 25·Storage 도구 3) + Node 183(Auth PoC 도구 5·scripts 155·PG 도구 8·컨테이너 도구 15)**, 실패 0. 부분 결과·Claude 검토 결과·이전 1,532건과 합산하지 않습니다. 전체 테스트의 임시 HTTP 대역은 허용된 실행 범위에서 자동 종료했으며 실제 서비스에 연결하지 않았습니다.

타입 검사·린트(경고 0)·기존/Node 웹 production 빌드·번들 비밀값 검사 통과. API production 빌드·import 경계·postgres 패치는 전체 테스트에 포함됩니다. 기존 500kB chunk 경고는 유지됩니다. 일부 웹 부분 검사에서 기존 Supabase client 복수 인스턴스·초점 해시 라우터 경고가 출력됐으며 실제 Supabase 호출 검사가 아닙니다. 실제 DB/Auth/S3·Docker·기존 서버·브라우저·실기기·Deno·원격 검사/배포는 미실행입니다. Task 23의 실제 배치/초점 검증과 Task 0 기준선 캡처 보류를 완료로 바꾸지 않습니다.

남은 연결: Task 11 접수 h1 정리, Task 18 축소 막대의 중복 글자 아이콘/접근성 이름, Task 23 768~1023px 로그인·상단 막대/고정 요소 가림/중복 행동 이름의 화면 낭독기 검수. M07/M08 게이트 유지, 커밋·푸시·하위 에이전트 없음.

#### Task 8~10 후속 N1~N4 보완 기록 · 2026-10-27 (Codex)

후속 Claude 재검토: 네 건과 F3 보호 테스트 모두 해소, 새 결함/회귀 없음, Task11 진행 판정. 아래는 그 검토 전 구현 회차의 기록입니다.

Claude의 F1~F8 재검토 판정은 **모두 해소·다음 묶음 진행**입니다. 여기의 N1~N4는 그 재검토의 후속 P3이며, 앞선 모달 설계 검토 N1~N5와 별개입니다. 다음 본문 작업 전에 작은 보완 묶음으로 처리했고 Task 11은 아직 시작하지 않았습니다.

| 항목 | 보완·범위 | 증거·한계 |
| --- | --- | --- |
| N1 첫 공통 조회 표시 | 공통 work가 없고 조회 중이면 StepRail의 여섯 단계가 ‘확인 중’. 기존 work가 있을 때 요약만 조회 중이면 원답·방문 기반 세 단계는 저장값 유지. 실패 뒤 확인 불가·명시적 재조회. | 기존 접수 지연 사례에 상태 단언 추가, 첫 조회 실패→복구와 단계 함수 검사. 접수 본문/권한·편집기 로직 변경 없음. |
| N2 Task 15 문서 | F6의 CURRENT/STALE/null별 확정 상태 문구와 개정 누락 처리를 명시하고 F6 기록 연결. | 문서 대조. Task 15 코드 구현/실행이 아님. |
| N3 재조회 이름 | 방문·사전답변 STALE 경고 버튼은 ‘현재 저장값 불러오기’, 다른 단계는 ‘공통 정보 다시 불러오기’. | 실제 재조회 후 편집값·기준 버전 유지, 저장 요청 없음. 세 위치의 버튼을 제거하지 않았으며 배치/화면 낭독기는 Task 23. |
| N4 요청 로그 분류 | RouteError.detail/RouteResult.logDetail에 고정 세 분류만 부여. Node는 기존에 detail을 모두 버리므로 `workspace.steps`의 상태/코드/문자열이 일치하는 경우만 명시적으로 허용. | 코어 로그 3사례, Node 로그 3사례와 다른 경로 제외 1사례. 응답과 로그의 원시 예외 미노출. 부분 미확인은 개별 서비스 장애 원인 구분이 아님. 기존 D31/감사·공급자/SQL 로그 확장 없음. |
| F3 선택 보강 | 대기했던 추가 조회 도중 다시 변경된 경우 마지막 조회/표시까지 검사. | 기존 코드 그대로 통과한 보호 테스트이며 새 결함 수정/RED로 세지 않음. |

N4 분류: `workspace:steps_unconfigured`(503 CONFIG_INVALID), `workspace:steps_unavailable`(503 INTERNAL_ERROR), `workspace:steps_partial`(200이지만 일부 요약 항목 null). DTO·권한·HTTP 결과는 이전 F8 그대로입니다. 응답에는 분류를 넣지 않고, Node의 다른 경로와 임의 detail은 계속 버립니다. 재현에는 실제 `createNodeHandler`와 메모리 Request/Response를 사용했고 인증·서비스는 대역입니다. 원격 로그 수집이나 실제 DB 장애 검증이 아닙니다.

실패 확인: 웹 4건(N1 3·N3 1), 코어 로그 3건, Node 로그 3건의 AssertionError를 수정 전에 확인했습니다. 첫 Node 직접 테스트 명령은 실행 디렉터리가 달라 파일을 찾지 못했으며 이를 RED로 세지 않았습니다. 올바른 작업 공간에서 위 3건을 재현했습니다. 이후 관련 웹 5파일/98건, api-core workspace+app 3파일/60건, Node 로그 4건 통과.

이번 전체 `npm test` **1,575건 = Vitest 1,392(API 50·웹 805·Worker 5·api-core 355·contracts 115·질문 정의 34·어댑터 25·Storage 도구 3) + Node 183(Auth PoC 도구 5·scripts 155·PG 도구 8·컨테이너 도구 15)**, 실패 0. 신규 11건과 기존 접수 사례의 단언 보강을 포함하며 부분/이전 1,564건·Claude 독립 검사와 합산하지 않습니다. 타입·린트(경고 0)·기존/Node 웹 production 빌드와 번들 비밀값 검사 통과. API production 빌드·경계/패치 검사는 전체 테스트에 포함됩니다. 기존 chunk 500kB 경고 유지.

실제 DB/Auth/S3·Docker·기존 서버·브라우저·실기기·Deno·원격은 미실행입니다. 테스트 소유 HTTP 대역은 자동 종료했고 기존 환경·비밀 설정·의존성·lockfile을 바꾸지 않았습니다. 커밋·푸시·하위 에이전트 없음. Task 11 h1/본문, Task 18 메뉴 이름, Task 23 실제 렌더/중복 행동 접근성·기준선 캡처, M07/M08 게이트는 그대로 남습니다.

---

### Task 11: ① 접수·질문지 링크와 ② 사전답변 재구성

> 2026-10-27 구현/로컬 단위·회귀 검증 완료, Claude 검토 대기. 아래 착수 예시와 실제 차이는 이 절 끝의 실행 기록을 따릅니다. Task 12는 미착수입니다.

**① 접수·질문지 링크(먼저 수행)**

- Modify: `apps/web/src/components/consultations/ConsultationIntakeDetailPanel.vue`, Test: `apps/web/src/components/consultations/ConsultationsPage.test.ts`
- 실패 테스트:

```ts
it.each([
  [null, "질문지 링크 발급"], ["ACTIVE", "링크 복사"], ["SUBMITTED", "사전답변 확인 →"], ["EXPIRED", "새 링크 발급"],
] as const)("링크 상태 %s의 대표 행동은 '%s' 하나다", async (state, label) => {
  const { wrapper } = await mountIntakeDetail({ linkState: state, justIssued: state === "ACTIVE" });
  const primaries = wrapper.findAll(".primary-button, .primary-link");
  expect(primaries).toHaveLength(1);
  expect(primaries[0].text()).toBe(label);
});
it("활성 링크의 재발급·폐기는 더보기 안에 있고 확인 대화상자를 유지한다", async () => {
  const { wrapper } = await mountIntakeDetail({ linkState: "ACTIVE" });
  expect(wrapper.find('details[data-test="link-more"]').text()).toContain("재발급");
});
```

- 구현: 링크 카드의 행동 영역을 상태별 대표 1개로(`ACTIVE`인데 방금 발급한 원문이 없으면 대표는 없음 + “원문은 발급 직후에만 볼 수 있습니다. 다시 전달하려면 재발급해 주세요.”), 재발급·폐기는 `details[data-test="link-more"] > summary “더보기”`, 담당자 변경은 같은 화면의 별도 카드(관리자만). 페이지 하단 ‘사전답변 확인/방문상담 작성’ 링크 행 삭제(단계 목록이 대신). Run: `npm run test --workspace @outfoot/web -- src/components/consultations` → PASS.

**② 사전답변**

**Files:**
- Modify: `apps/web/src/components/work/OriginalAnswers.vue`
- Create: `apps/web/src/components/work/OriginalAnswers.test.ts`

**Interfaces:**
- Consumes: `work.safetyFlags`, `work.submission`, 기존 `definitionByVersion`·`answerText`, 기존 질문지 사진 표시 컴포넌트(제출 `mediaIds`)
- Produces: 대표 행동 `RouterLink` “방문상담 시작 →”(`WorkActionBar` primary slot)

- [x] **Step 1: 실패 테스트**

```ts
it("확인할 항목만 위에 모으고, 각 항목만 방문 확인 위치로 링크한다", async () => {
  const wrapper = await mountAnswers(); // 합성 제출: 45문항, 주의 후보 C05·C09
  const top = wrapper.find('[data-test="to-confirm"]');
  expect(top.text()).toContain("방문 때 확인할 항목 2");
  expect(top.findAll('a[href*="#confirmation-"]')).toHaveLength(2);
  expect(wrapper.findAll('a[href*="#confirmation-"]')).toHaveLength(2);   // 다른 문항에는 링크 없음
});
it("나머지 답은 묶음별로 접히고 문항 코드는 보조 글자로만 보인다", async () => {
  const wrapper = await mountAnswers();
  const groups = wrapper.findAll("details.answer-group");
  expect(groups.map((group) => group.find("summary").text())).toEqual(["공통 답변 13", "발톱 답변 16", "통증·인솔 답변 17", "환자 첨부 사진 2"]);
  expect(groups[0].attributes("open")).toBeDefined();
  expect(wrapper.find("summary").text()).not.toMatch(/[A-Z]\d{2}_/);
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/work/OriginalAnswers.test.ts` / Expected: FAIL

- [x] **Step 3: 구현** — 템플릿을 (1) `data-test="to-confirm"` 상자: 주의 후보마다 `<strong>{{ flag.label }}</strong> — {{ flag.values.join(', ') }} <RouterLink :to="`${base}/visit#confirmation-${flag.questionId}`">방문에서 확인 →</RouterLink>`, (2) `details.answer-group`(첫 묶음만 `open`) 안 `dl.answer-list`(2열 그리드: `dt` 문항 라벨 + `span.field-code` 코드, `dd` 답), (3) 마지막 묶음 ‘환자 첨부 사진 N’(기존 제출 사진 목록 컴포넌트를 이 안으로 이동)으로 바꾼다. 문항별 ‘방문 시 확인할 항목’ 링크 반복 렌더링 삭제. 제출 정보 줄: “제출 {{ formatDateTime(submittedAt) }} · 원답은 수정하지 않습니다”(질문지 버전 문자열은 `details` ‘기술 정보’ 안으로).

`global.css`: `.answer-list { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 6px 16px; } @media (width < 768px) { .answer-list { grid-template-columns: minmax(0, 1fr); } }`

- [x] **Step 4: 통과 확인** — Expected: PASS
- [x] **Step 5: 검토 준비**

---

#### Task 11 실행 기록 · 2026-10-27 (Codex)

**진입 근거:** Claude가 Task 8~10 후속 N1~N4·F3 보호 테스트를 모두 해소로 판정하고 다음 묶음 진행을 권고했습니다. 해당 독립 검사와 앞선 Codex 전체 1,575건은 이전 증거로 보존하며 아래 결과와 합산하지 않습니다. S1 첫 DOM의 실패 안내는 이번에 다뤘고, S2 부분 미확인 로그 수준/소음은 M07 운영 관측 후속으로 남깁니다.

| 범위 | 실제 변경 | 이번 증거/제한 |
| --- | --- | --- |
| 접수 대표 행동 | 미발급/폐기 발급, 방금 발급한 ACTIVE 복사, SUBMITTED 사전답변, EXPIRED 새 발급. ACTIVE 원문 없는 경우 대표 없음과 재발급 안내. 재발급/폐기는 접힌 더보기 안, 기존 확인 대화상자 유지 | 다섯 상태·원문 소실/취소·서버 canReassign별 카드 검사. 기존 409·결과 불명·발급 토큰 수명·이탈/세션 검사를 재실행 |
| 접수 배치 | 링크 카드를 먼저 두고 담당 변경은 서버 권한이 있을 때 별도 카드. 상담 요약 유지, 중복 h1/하단 이동 줄/이미 연결된 기능의 미연결 안내 제거 | 공통 정보 줄 h1 또는 조회 불가 시 작업 공간 제목 하나. 접수 자체 상세 조회의 독립성 유지. 카드 실제 폭/키보드 조작은 Task 23 |
| 원답 후보 | 공유 `deriveSafetyFlags(submission, null)`로 원답에서 나온 후보만 상단에 표시·해당 방문 확인 위치로 연결 | 방문 정정으로 원답 후보가 사라지거나 추가 유형 후보가 섞이지 않음. 진단 아님 명시. 기존 work.safetyFlags는 방문 추가/정정도 포함하므로 그대로 소비하지 않음(설계 6절 우선) |
| 원답 묶음 | 공통/발톱/통증·인솔을 details로, 첫 묶음만 펼침. 문항 코드는 보조 글자, 제출 버전/동의 미정 안내는 기술 정보에 보존 | 계획의 45문항·13/16/17은 예시 수치. 실제 정의/조건에 맞는 유효 합성 원답은 13/13/17 표시 칸. 정의/질문/선택지·주의 기준 변경 없음 |
| 이력·사진 | 원답·확인값·정정 이유·메모·확인자/시각, 추가 유형·정정 후 조건부 확인 기록을 별도 보존. 첨부 mediaIds만 기존 읽기 전용 MediaPanel로 표시 | 사진은 ② 마지막 묶음. ③ 현재 저장값 비교에는 `showPhotos=false`로 사진을 중복 표시하지 않음. 원본 조회 기능을 재사용하며 새 썸네일/파일 저장 기능을 추가한 것은 아님 |
| S1 | `phase === loading`을 첫 안내/단계 조회 중 조건에 포함 | onMounted의 상태 변경이 DOM에 반영되기 전 스냅샷에서 실패 경고 없음·여섯 단계 확인 중. 실제 화면 낭독기 동작을 검증한 것은 아님 |

**보존한 경계:** 접수 `load/issue/revoke/reassign/copyLink`와 이탈 처리, 작업 공간 변경 알림 대기, 방문 편집기의 load/save·409·결과 불명 고정 입력/버전은 변경하지 않았습니다. 서버/SQL/계약·의존성/lockfile 변경 없음. `OriginalAnswers` 제목은 `useId()`로 만들어 현재 저장값 비교와 함께 렌더될 때 ID가 중복되지 않게 했습니다. ②의 ‘방문상담 시작 →’ 행동 바는 Task 10 구현을 재사용합니다.

**검사:** 처음 테스트 준비 단계의 지연 Map 초기화·검증 결과 필드명 오류는 수정 후 다시 실행했고 RED에 합산하지 않습니다. 수정 전 기대값/DOM 단언 실패 13건을 확인하고 통과시켰습니다. 사진 비교 경계는 기존 연결 상태에서 1건 실패 → `showPhotos=false` 연결 후 통과했습니다. 미지원 정의와 시술자 담당 변경 숨김은 기존부터 통과한 보호 사례입니다. 기존 테스트의 제거된 중복 제목 선택자는 정보 줄/상담 요약으로, 문항 코드 앞세우기 선택자는 `data-field-id`로 이전했습니다. N01의 반복 확인 링크는 의도대로 없어져 부정 검사로 바꾸되 원답·숨은 조건부 항목·방문 상태 검사는 유지했습니다.

이번 관련 웹 **29파일·502건**, 전체 `npm test` **1,591건 = Vitest 1,408(웹821·API50·Worker5·api-core355·contracts115·질문 정의34·어댑터25·Storage 도구3) + Node183**, 실패 0. 신규 16건이며 부분/이전 검사와 합산하지 않습니다. 전체 타입·린트(경고0), 기존/Node 웹 production 빌드·번들 비밀값 검사 통과. API production 빌드·import 경계·postgres 패치 검사는 전체 테스트에 포함됩니다. 기존 chunk500kB 경고 유지. 테스트 소유 임시 HTTP 대역은 전체 검사 종료와 함께 정리됐으며 실제 DB/Auth/S3 통합 검사가 아닙니다.

실제 DB/Auth/S3·Docker·기존 서버·브라우저/실기기·Deno·원격은 미실행입니다. 실제 카드 배치/접힘·초점·화면 낭독기, 보류한 기준선 캡처(BASELINE_COMMIT=0785c3a)는 Task23에 남습니다. M07/M08 승인 게이트와 미정 정책 유지. **Task11 구현/로컬 검증 완료·Claude 검토 대기, Task12 이후 미착수, 커밋/푸시/하위 에이전트 없음.**

---

#### Task 11 검토 후 소보완 · 2026-10-29 (Codex)

사용자가 전달한 Claude의 Task 11 판정은 **다음 묶음 진행**입니다. Task 12 착수 전 요청된 두 건만 보완했으며, 위 2026-10-27 실행 기록과 검사 수치는 당시 증거로 보존합니다.

- ② `OriginalAnswers.vue`: `deriveSafetyFlags(submission, null)`의 원답 후보 목록은 그대로 두고, 저장된 `visit.confirmations[questionId]?.status === "CONFIRMED"`이면 ‘확인됨’, 그 외(명시적 `UNCONFIRMED`·기록 없음)는 ‘미확인’을 항목마다 표시합니다. 제목은 **‘원답 기반 확인 후보 N · 미확인 M’**으로 바꿔 원답 후보 전체와 그중 미확인을 구분합니다. 방문에서 새로 생긴 후보는 이 목록에 추가하지 않으므로 공통 주의 배지와 집계 대상이 다를 수 있습니다. 원답/방문 이력·진단 아님 안내·`#confirmation-ID` 링크는 유지합니다.
- ④는 **계획만 보완**했습니다. Task 13 머리에 질문지 출처 파일 제외와 ② 조회 안내를 명시했습니다. 현재 `visible()`은 제출 질문지 사진의 직원 조회를 허용하고 ④ `MediaPanel`도 반환 목록을 표시하므로, 실제 ④ 필터는 아직 미구현입니다. 서버 조회 권한·② 제출 사진·공개 질문지 경로는 바꾸지 않으며 촬영 요약의 기존 질문지 사진 제외와 일치시킵니다.
- **이번 검사:** 새 회귀 1건과 기존 표시 검사 보강. 수정 전 제목/집계 단언 3건이 `AssertionError`로 실패했고, 수정 후 관련 웹 **13파일·315건**이 통과했습니다(`npm run test --workspace @outfoot/web -- src/components/work src/components/workspace src/app/uiCopy.test.ts`). 혼합 확인 상태, 명시적 미확인/기록 없음, 저장 상태 갱신, 후보·링크·입력 불변을 검사했습니다. `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과. 이전 전체 1,591건과 합산하지 않습니다.
- **범위/제한:** jsdom·서비스 대역 검사입니다. 전체 테스트·빌드·실제 DB/Auth/S3·서버·컨테이너·브라우저·실기기·원격 검사는 실행하지 않았습니다. 제품 코드는 `OriginalAnswers.vue`만 변경했고 계약·서버·미디어 구현은 그대로입니다. 커밋·푸시·하위 에이전트 없음. Task 12/13 구현은 시작하지 않습니다.

### Task 12: ③ 방문상담 재구성(구역·3택 확인·접기·촬영 요약)

**현재 구현 기준:** 2026-10-30 Task 12 본 구현·선택 P3 두 건·키 순서 회귀 보완까지 Claude ‘다음 묶음(Task 13) 진행’ 판정을 받았습니다. 아래 원래 예시와 다른 부분은 절 끝의 실행·보완·최종 검토 기록을 우선합니다. QR/터치 분기는 Task 17에 남기고 이번에는 동작하는 ④ 이동 링크만 제공합니다. Task 13 이후는 미착수입니다.

**Files:**
- Create: `apps/web/src/components/work/visitLayout.ts`, `visitLayout.test.ts`
- Create: `apps/web/src/components/work/visitErrors.ts`(오류 키 → 라벨·연결 ID, 최종 검토 R5), 테스트는 `visitLayout.test.ts`에 함께
- Create: `apps/web/src/components/work/ConfirmationItem.vue`, `CaptureSummaryCard.vue`
- Modify: `apps/web/src/components/work/ConnectedVisitForm.vue`, `WorkFieldInput.vue`
- Test: `apps/web/src/components/work/ConnectedVisitForm.test.ts` (신규), 기존 `ConsultationWorkPanel.test.ts`·`WorkDraft.test.ts`·`WorkConsistency.test.ts`(선택자만 갱신)

**Interfaces:**
- Consumes: `UiChoiceGroup`·`UiScoreSelect`·`UiToeSelect`·`UiField`(Task 6), `workspace` provide의 `steps`(Task 10)
- Produces:
  - `visitSections: ReadonlyArray<{ key: "today" | "safety" | "life" | "observe" | "decision"; title: string; primary: readonly string[] }>` — 구역별로 처음부터 보이는 필드 ID, 나머지는 `▸ 나머지 항목 N`
  - `sectionOf(fieldId: string): VisitSectionKey`(정의에 없는 ID는 `observe`)
  - `<ConfirmationItem :field :definition :answers :original :value :note-required :reset-key :errors :disabled :source-label @update>` — `mode: "UNCONFIRMED" | "AS_ORIGINAL" | "CORRECTED"`를 기존 `{ status, value, reason, note }`로 변환. 확인 메모는 세 상태 모두 입력할 수 있고(현행 `ConnectedVisitForm.vue:130`과 같음), `noteRequired`이고 확인 상태(원답대로 확인·값 정정)일 때만 ‘필수’로 표시합니다(최종 검토 R3). `noteRequired`는 **확인 항목 ID**가 현재 주의 후보일 때만 참입니다(재검토 N2 — 주의 문항의 상세 칸 `C07_DETAIL`·`C10_DETAIL`은 선택)
  - `errorAnchor(key: string): string | null`·`errorLabel(key: string, definition: QuestionnaireDefinition | undefined): string`(`visitErrors.ts`) — 오류 요약의 연결 대상과 라벨. 내부 경로(`fields.V04` 등)는 화면에 쓰지 않습니다
  - **입력 ID 규칙(최종 검토 R5, 현행 유지)**: 방문 필드 `visit-{id}`, 추가 유형 답변 `additional-{id}`, 확인값 `confirmed-{id}`(모두 `WorkFieldInput`의 `prefix`), 확인 상태 `confirm-status-{id}`, 정정 이유 `confirm-reason-{id}`, 확인 메모 `confirm-note-{id}`, 확인 항목 묶음 `confirmation-{id}`(기존 해시 링크 대상), 각 입력의 라벨 `{입력 ID}-label`, 오류 `{입력 ID}-error`. 같은 문항(예: 추가 유형 `N02`와 그 확인값)이 두 영역에 나와도 접두사가 달라 겹치지 않습니다. 이전 판의 ‘입력 id를 `visit-${field.id}`로 고정’ 지시는 삭제합니다(Codex 메모리 검사에서 `visit-N02-label`·`visit-N02-error` 중복 확인).

- [x] **Step 1: 실패 테스트(배치 정의)**

```ts
import { visitFields } from "@outfoot/questionnaire-definitions";
import { describe, expect, it } from "vitest";
import { sectionOf, visitSections } from "./visitLayout";

describe("방문상담 구역 배치", () => {
  it("5개 구역을 업무 순서로 두고 모든 방문 필드를 정확히 한 구역에 배정한다", () => {
    expect(visitSections.map((section) => section.title)).toEqual(["1. 오늘 달라진 점", "2. 안전정보 확인", "3. 생활·신발", "4. 부위별 관찰", "5. 오늘의 진행 결정"]);
    for (const field of visitFields) expect(visitSections.map((section) => section.key)).toContain(sectionOf(field.id));
  });
  it("처음부터 보이는 필드는 정의에 있는 ID만 쓴다", () => {
    const ids = new Set(visitFields.map((field) => field.id));
    for (const section of visitSections) for (const id of section.primary) expect(ids.has(id), id).toBe(true);
  });
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/work/visitLayout.test.ts` / Expected: FAIL

- [x] **Step 3: 배치 구현**

```ts
// visitLayout.ts — 문항 의미·필수 여부는 정의 패키지 그대로, 배치만 정합니다(시안 VisitTab의 구역 구성).
export type VisitSectionKey = "today" | "safety" | "life" | "observe" | "decision";
export const visitSections = [
  { key: "today", title: "1. 오늘 달라진 점", primary: ["V02", "V02_GOAL", "V03", "V04"] },
  { key: "safety", title: "2. 안전정보 확인", primary: [] },
  { key: "life", title: "3. 생활·신발", primary: ["V06", "V07", "V07_SIZE", "V07_PRESSURE", "V08"] },
  { key: "observe", title: "4. 부위별 관찰", primary: ["NV01", "NV01_REP", "NV02", "NV03", "PV01", "PV02_NOW", "PV02_MAX", "PV07_STATE", "V09_FACT", "V09_JUDGEMENT"] },
  { key: "decision", title: "5. 오늘의 진행 결정", primary: ["V10", "V10_REASON", "V10_SAFETY"] },
] as const satisfies ReadonlyArray<{ key: VisitSectionKey; title: string; primary: readonly string[] }>;
const explicit: Record<string, VisitSectionKey> = { V03_NOTE: "today" };
export function sectionOf(fieldId: string): VisitSectionKey {
  if (explicit[fieldId]) return explicit[fieldId];
  const found = visitSections.find((section) => (section.primary as readonly string[]).includes(fieldId));
  if (found) return found.key;
  if (/^V0[6-8]/.test(fieldId)) return "life";
  if (/^V10/.test(fieldId)) return "decision";
  return "observe";
}
```

Task 12 착수 시 `packages/questionnaire-definitions/src/visit.ts`의 실제 필드 ID 목록으로 `primary`를 대조하고(Step 1 두 번째 테스트가 보장), 정의에 없는 ID는 제거한다.

- [x] **Step 4: 실패 테스트(화면)**

```ts
// ConnectedVisitForm.test.ts — 하네스: mountVisitForm(options)는 'onUpdate:draft'를 setProps로 되돌려 v-model처럼 연결하고,
// visitSubmission(합성 제출: 발톱+통증, C05 = ["출혈", "고름"] 주의 후보)·draftWith(options)·lastDraft(wrapper)를 함께 내보냅니다.
import { validateVisitPayload } from "@outfoot/questionnaire-definitions";
it("구역 5개와 확인 항목을 렌더하고 나머지 항목은 접어 둔다", async () => {
  const wrapper = await mountVisitForm();   // 발톱+통증 합성 제출, 주의 C05·C09
  expect(wrapper.findAll("section.visit-section h2").map((h) => h.text())).toEqual(["1. 오늘 달라진 점", "2. 안전정보 확인", "3. 생활·신발", "4. 부위별 관찰", "5. 오늘의 진행 결정"]);
  expect(wrapper.find("section.visit-section:nth-of-type(4) details summary").text()).toMatch(/나머지 발톱 항목 \d+/);
});
it("확인 항목은 미확인/원답대로 확인/값 정정 중 하나이고 정정일 때만 값과 필수 사유를 보인다", async () => {
  const wrapper = await mountVisitForm();
  const item = () => wrapper.get('[data-confirmation="C05"]');
  expect(item().find('[data-test="reason"]').exists()).toBe(false);
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "CONFIRMED", value: ["출혈", "고름"] });
  await item().get('input[value="CORRECTED"]').setValue(true);
  expect(item().get('input[value="CORRECTED"]').element).toHaveProperty("checked", true);   // 값이 원답과 같아도 정정 모드 유지
  expect(item().get('[data-test="reason"]').text()).toContain("필수");
  await item().get('[data-field="C05"] input[value="열감"]').setValue(true);                 // 정정 값 입력
  await item().get('[data-test="reason"] textarea').setValue("방문 확인 결과 열감 추가");
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "CONFIRMED", reason: "방문 확인 결과 열감 추가" });
  expect(lastDraft(wrapper).confirmations.C05.value).toEqual(expect.arrayContaining(["출혈", "고름", "열감"]));
});
it("주의 후보는 원답대로 확인·값 정정 모두 확인 메모를 입력하고, 메모가 없으면 실제 검증기가 거부한다(최종 검토 R3)", async () => {
  const wrapper = await mountVisitForm();
  const item = () => wrapper.get('[data-confirmation="C05"]');
  const errorsOf = () => Object.keys(validateVisitPayload(lastDraft(wrapper), visitSubmission).fieldErrors).filter((key) => key.startsWith("confirmations.C05"));
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(item().get('[data-test="note"]').text()).toContain("필수");                       // 기존 주의 판단(deriveSafetyFlags)과 같은 기준
  expect(errorsOf()).toEqual(["confirmations.C05.note"]);                                   // 원답대로 확인 + 메모 없음 → 거부
  await item().get('[data-test="note"] textarea').setValue("합성 확인 메모");
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "CONFIRMED", reason: "", note: "합성 확인 메모" });
  expect(errorsOf()).toEqual([]);                                                            // 메모 입력 → 허용
  await item().get('input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05.note).toBe("합성 확인 메모");                // 모드를 바꿔도 메모 유지
  await item().get('[data-field="C05"] input[value="열감"]').setValue(true);
  expect(errorsOf()).toEqual(["confirmations.C05.reason"]);                                 // 정정 이유는 메모와 별개(메모로 이유를 대신할 수 없음)
  await item().get('[data-test="reason"] textarea').setValue("방문 확인 결과 열감 추가");
  await item().get('[data-test="note"] textarea').setValue("");
  expect(errorsOf()).toEqual(["confirmations.C05.note"]);                                   // 값 정정 + 메모 없음 → 거부(이유로 메모를 대신할 수 없음)
  await item().get('[data-test="note"] textarea').setValue("합성 확인 메모");
  expect(errorsOf()).toEqual([]);
});
it("주의 후보가 아닌 항목의 확인 메모는 선택이며 ‘필수’ 표시가 없다", async () => {
  const wrapper = await mountVisitForm();
  const item = () => wrapper.get('[data-confirmation="C03"]');
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(item().get('[data-test="note"]').text()).not.toContain("필수");
  expect(Object.keys(validateVisitPayload(lastDraft(wrapper), visitSubmission).fieldErrors).filter((key) => key.startsWith("confirmations.C03"))).toEqual([]);
});
it.each(["C07_DETAIL", "C10_DETAIL"] as const)("주의 문항이 주의 후보여도 상세 칸 %s의 확인 메모는 선택이고, 표시가 실제 검증기와 같다(재검토 N2)", async (id) => {
  const answers = { C07: "예", C07_DETAIL: "합성 상세", C10: "있음", C10_DETAIL: "합성 상세" };   // C07·C10은 주의 후보, 상세 칸은 그 문항(question)에 속함
  const wrapper = await mountVisitForm({ answers });
  const submission = visitSubmissionWith(answers);
  expect(wrapper.get(`[data-confirmation="${id}"]`).attributes("open")).toBeDefined();      // 확인 전에도 펼침은 지금처럼 문항(question) 기준
  await wrapper.get(`[data-confirmation="${id}"] input[value="AS_ORIGINAL"]`).setValue(true);
  expect(wrapper.get(`[data-confirmation="${id}"] [data-test="note"]`).text()).not.toContain("필수");
  expect(validateVisitPayload(lastDraft(wrapper), submission).fieldErrors).not.toHaveProperty([`confirmations.${id}.note`]);
  const parent = id.replace("_DETAIL", "");                                                  // 같은 문항의 주 항목은 메모 필수(검증기와 같음)
  await wrapper.get(`[data-confirmation="${parent}"] input[value="AS_ORIGINAL"]`).setValue(true);
  expect(wrapper.get(`[data-confirmation="${parent}"] [data-test="note"]`).text()).toContain("필수");
  expect(validateVisitPayload(lastDraft(wrapper), submission).fieldErrors).toHaveProperty([`confirmations.${parent}.note`]);
});
it("미확인 상태에서도 메모를 입력·보존하고(필수 표시 없음), ‘현재 저장값으로 다시 시작’하면 저장값으로 돌아간다(재검토 N2)", async () => {
  const wrapper = await mountVisitForm();
  const item = () => wrapper.get('[data-confirmation="C05"]');
  expect(item().get('input[value="UNCONFIRMED"]').element).toHaveProperty("checked", true);
  expect(item().get('[data-test="note"]').text()).not.toContain("필수");
  await item().get('[data-test="note"] textarea').setValue("확인 전 합성 메모");
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "UNCONFIRMED", note: "확인 전 합성 메모" });
  expect(lastDraft(wrapper).confirmations.C05).not.toHaveProperty("value");
  expect(Object.keys(validateVisitPayload(lastDraft(wrapper), visitSubmission).fieldErrors).filter((key) => key.startsWith("confirmations.C05"))).toEqual([]);
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05.note).toBe("확인 전 합성 메모");               // 모드를 바꿔도 보존
  await wrapper.setProps({ draft: draftWith({}), resetKey: 1 });
  expect((wrapper.get("#confirm-note-C05").element as HTMLTextAreaElement).value).toBe("");   // 저장값(메모 없음)으로 초기화
  expect(item().get('input[value="UNCONFIRMED"]').element).toHaveProperty("checked", true);
});
it("저장된 확인 메모를 보여 주고 고칠 수 있으며, ‘현재 저장값으로 다시 시작’하면 저장된 메모로 돌아간다", async () => {
  const saved = { status: "CONFIRMED", value: ["출혈", "고름"], reason: "", note: "저장된 합성 메모" } as const;
  const wrapper = await mountVisitForm({ confirmations: { C05: saved } });
  const note = () => wrapper.get("#confirm-note-C05");
  expect((note().element as HTMLTextAreaElement).value).toBe("저장된 합성 메모");
  await note().setValue("고친 합성 메모");
  expect(lastDraft(wrapper).confirmations.C05.note).toBe("고친 합성 메모");
  await wrapper.setProps({ draft: draftWith({ confirmations: { C05: saved } }), resetKey: 1 });
  expect((note().element as HTMLTextAreaElement).value).toBe("저장된 합성 메모");
});
it("같은 상담 버전으로 ‘현재 저장값으로 다시 시작’하면 정정 모드도 저장값 기준으로 돌아간다(재검토 F1)", async () => {
  const wrapper = await mountVisitForm();
  const item = () => wrapper.get('[data-confirmation="C05"]');
  await item().get('input[value="CORRECTED"]').setValue(true);
  await wrapper.setProps({ draft: draftWith({}), resetKey: 1 });   // resetDraft(): 버전 같음, resetGeneration +1
  expect(item().get('input[value="UNCONFIRMED"]').element).toHaveProperty("checked", true);
  expect(item().find('[data-test="reason"]').exists()).toBe(false);
});
it("발가락은 왼발/오른발로, 점수는 0~10 버튼으로 입력하고 0을 저장값으로 보낸다", async () => {
  const wrapper = await mountVisitForm();
  expect(wrapper.find('[data-field="NV01"] fieldset fieldset legend').text()).toBe("왼발");
  await wrapper.find('[data-field="V04"] input[value="0"]').setValue(true);
  expect(lastDraft(wrapper).fields.V04).toBe(0);
});
it("선택 점수 NV02_PRESSURE는 잘못 고른 값을 ‘선택 해제’로 미입력으로 되돌리고, 0과 구분하며 다른 입력은 그대로 둔다(최종 검토 R6)", async () => {
  const wrapper = await mountVisitForm();
  const pressure = () => wrapper.get('[data-field="NV02_PRESSURE"]');
  await wrapper.get("#visit-V02").setValue("합성 주호소");
  expect(pressure().find('[data-test="clear-score"]').exists()).toBe(false);          // 초기 미입력
  await pressure().get('input[value="3"]').setValue(true);
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(3);
  await pressure().get('[data-test="clear-score"]').trigger("click");
  expect(lastDraft(wrapper).fields).not.toHaveProperty("NV02_PRESSURE");               // undefined → 현행 setAnswer가 키 삭제
  expect(lastDraft(wrapper).fields.V02).toBe("합성 주호소");                           // 초안 전체 초기화 아님
  await pressure().get('input[value="0"]').setValue(true);
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(0);                             // 0은 유효값
  await wrapper.setProps({ disabled: true });
  expect(pressure().find('[data-test="clear-score"]').exists()).toBe(false);
});
it("저장값 0인 선택 점수는 0으로 다시 보이고 해제할 수 있다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV02_PRESSURE: 0 } });
  expect(wrapper.get('[data-field="NV02_PRESSURE"] input[value="0"]').element).toHaveProperty("checked", true);
  expect(wrapper.find('[data-field="NV02_PRESSURE"] [data-test="clear-score"]').exists()).toBe(true);
});
it("같은 문항이 추가 유형 답변과 확인값에 함께 나와도 ID가 겹치지 않고 라벨·설명 연결이 실제 요소를 가리킨다(최종 검토 R5)", async () => {
  // 환자 원선택은 통증·인솔만, 방문에서 발톱을 추가 → N02가 추가 유형 답변(additional-N02)과 확인 항목의 정정 값(confirmed-N02)에 함께 나옴
  const wrapper = await mountVisitForm({ patientTypes: ["PAIN_INSOLE"], confirmedTypes: ["PAIN_INSOLE", "NAIL"], additionalAnswers: { N02: ["붉음"] },
    confirmations: { N02: { status: "CONFIRMED", value: ["붉음", "붓기"], reason: "합성 정정", note: "합성 메모" } },
    errors: { "additionalAnswers.N02": "추가 답변을 확인해 주세요.", "confirmations.N02.value": "확인값을 기록해 주세요." } });
  const ids = [...wrapper.element.querySelectorAll("[id]")].map((element) => element.id);
  expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  const byId = (id: string) => wrapper.element.querySelector(`[id="${id}"]`);
  for (const element of wrapper.element.querySelectorAll("[aria-labelledby], [aria-describedby], label[for]")) {
    const refs = [...(element.getAttribute("aria-labelledby") ?? "").split(" "), ...(element.getAttribute("aria-describedby") ?? "").split(" "), element.getAttribute("for") ?? ""].filter(Boolean);
    for (const ref of refs) expect(byId(ref), ref).not.toBeNull();
  }
  expect(wrapper.get("#additional-N02").attributes("aria-describedby")).toContain("additional-N02-error");
  expect(wrapper.get("#confirmed-N02").attributes("aria-describedby")).toContain("confirmed-N02-error");
  expect(byId("additional-N02-label")).not.toBeNull();
  expect(byId("confirmed-N02-label")).not.toBeNull();
});
it("오류 요약은 내부 경로 대신 라벨 링크로 보여 주고, 각 링크는 오류가 난 영역의 입력을 가리킨다(최종 검토 R5)", async () => {
  const wrapper = await mountVisitForm({
    confirmations: { C05: { status: "CONFIRMED", value: ["출혈", "고름", "열감"], reason: "", note: "" } },
    errors: { "fields.V04": "선택해 주세요", "confirmations.C05.reason": "정정 이유를 기록해 주세요.", "confirmations.C05.note": "주의 항목의 확인 메모를 기록해 주세요." } });
  const summary = wrapper.get(".work-error-summary");
  expect(summary.text()).not.toMatch(/fields\.|confirmations\./);
  const links = summary.findAll("a");
  expect(links.map((link) => [link.text(), link.attributes("href")])).toEqual([
    ["현재 불편점수", "#visit-V04"], ["출혈·고름·상처·심한 붓기·열감 정정 이유", "#confirm-reason-C05"], ["출혈·고름·상처·심한 붓기·열감 확인 메모", "#confirm-note-C05"]]);
  for (const link of links) expect(wrapper.element.querySelector(`[id="${link.attributes("href")!.slice(1)}"]`), link.attributes("href")).not.toBeNull();
  expect(wrapper.get("#confirm-note-C05").attributes("aria-describedby")).toContain("confirm-note-C05-error");
  expect(wrapper.get("#confirm-note-C05").attributes("aria-invalid")).toBe("true");
});
```

```ts
// visitLayout.test.ts에 추가 — 오류 키 → 연결 ID·라벨(순수 함수)
import { definitionByVersion, questionnaireV1 } from "@outfoot/questionnaire-definitions";
import { errorAnchor, errorLabel } from "./visitErrors";
it.each([
  ["fields.V04", "visit-V04", "현재 불편점수"], ["additionalAnswers.N02", "additional-N02", "현재 불편 (추가 유형)"],
  ["confirmations.N02.value", "confirmed-N02", "현재 불편 확인값"], ["confirmations.C05.reason", "confirm-reason-C05", "출혈·고름·상처·심한 붓기·열감 정정 이유"],
  ["confirmations.C05.note", "confirm-note-C05", "출혈·고름·상처·심한 붓기·열감 확인 메모"], ["confirmations.C05", "confirm-status-C05", "출혈·고름·상처·심한 붓기·열감 확인 상태"],
  ["confirmedTypes", "visit-types-title", "상담 유형 확인"], ["definitionVersion", null, "입력 확인"],
] as const)("%s → #%s · %s", (key, anchor, label) => {
  expect(errorAnchor(key)).toBe(anchor);
  expect(errorLabel(key, definitionByVersion(questionnaireV1.version))).toBe(label);
});
```

- [x] **Step 5: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/work/ConnectedVisitForm.test.ts src/components/work/visitLayout.test.ts` / Expected: FAIL

- [x] **Step 6: 화면 구현**

- `ConnectedVisitForm.vue`: `groups`(`:35`)를 `visitSections` 기반으로 교체 — 구역마다 `section.visit-section > h2` + `primary` 필드 + `details > summary “▸ 나머지 {{ scopeLabel }} 항목 {{ rest.length }}”` + 나머지 필드. 구역 2는 확인 항목 목록(`ConfirmationItem` 반복, 주의 출처 항목 먼저 — 현행 `draftCautions`). 섹션 제목의 `· V01~V10` 제거. 구역 4 끝에 `CaptureSummaryCard`(`steps.capture` 기준 “왼쪽 등록됨 · 오른쪽 미등록”처럼 **등록 여부만** 표시 — 단계 요약에는 좌우별 품질값이 없으므로 ‘사용 가능’을 쓰지 않음, 2026-10-18 Codex 지적 4; 품질 확인 필요 건수가 있으면 “품질 확인 필요 N” 추가, `steps`가 null이면 “촬영 상태 확인 불가”, `[휴대폰으로 촬영 (QR)]`, `RouterLink “④에서 확인 →”` — 터치 기기에서는 QR 없이 `RouterLink “④에서 촬영 →”` 하나로 바꾸는 분기는 Task 17에서 연결, U3). PV09/PV10 안내 상자 삭제.
  - 새 prop `resetKey: number`(편집기의 `resetGeneration`)를 받아 각 `ConfirmationItem`에 넘깁니다.
  - 확인 항목 변경은 `setConfirmationItem(id, item)`(현행 `setConfirmation`처럼 `changeDraft` + `pruneHidden`)으로 반영하고, 미확인이면 `value`를 지웁니다(현행 76행과 같음).
  - `noteRequired`는 `draftCautions.includes(field.id)`입니다(**재검토 N2**: 이전 판의 `field.question` 기준은 주의 문항에 딸린 상세 칸까지 필수로 표시했습니다 — `C07_DETAIL.question`은 `C07`, `C10_DETAIL.question`은 `C10`). 공유 검증기 `validateVisitPayload`는 확인 항목 ID(`confirmations`의 키)로 `flagIds.has(id) && !confirmation.note.trim()`을 검사하므로 ID 기준이 같은 판정입니다. 주의 후보 문항 ID와 그 확인 항목 ID는 같고(`C05`·`C06`·`C07`·`C08`·`C09`·`C10`·`N02`·`P08`), 상세 칸만 ID가 다릅니다. 검증기·질문 정의·필수 여부·주의 후보 기준은 바꾸지 않습니다(최종 검토 R3).
  - 주의 출처 항목의 **펼침·정렬·‘주의신호 출처’ 표시**는 지금처럼 `draftCautions.includes(field.question)`을 씁니다(현행 `ConnectedVisitForm.vue:122-123` — 상세 칸도 주의 문항과 함께 펼쳐 보여 줌). 필수 판정만 ID 기준으로 바꿉니다.

```ts
// ConnectedVisitForm.vue — 재검토 N2: 필수 판정과 펼침 기준을 분리합니다.
const noteRequired = (field: QuestionnaireField): boolean => draftCautions.value.includes(field.id);         // validateVisitPayload의 flagIds.has(id)와 같음
const cautionSource = (field: QuestionnaireField): boolean => draftCautions.value.includes(field.question);  // 펼침·정렬·출처 표시(현행 그대로)
```
- 오류 요약: `ConsultationWorkPanel.vue:243`의 요약을 이 폼 맨 위로 옮깁니다(`div.surface-card.work-error-summary[tabindex="-1"]`, 기존 `focusFirstError`의 대상). 항목마다 `errorAnchor(key)`가 있으면 `<a :href="`#${anchor}`" @click.prevent="focusAnchor(anchor)">{{ errorLabel(key, definition) }}</a> · {{ message }}`, 없으면(`null`) 글자만 둡니다. `focusAnchor`는 대상의 닫힌 `details` 조상을 모두 열고 초점을 옮깁니다(입력이 아니면 `tabIndex = -1`). 오류 링크를 쉽게 만들려고 기존 접두사를 없애지 않습니다(R5).

```ts
// visitErrors.ts — 저장 검증 오류 키를 화면 라벨과 입력 ID로 바꿉니다(최종 검토 R5). 내부 경로는 화면에 쓰지 않습니다.
import { visitFields, type QuestionnaireDefinition } from "@outfoot/questionnaire-definitions";
const ID = "([A-Z][A-Z0-9_]{0,39})";
const patterns: ReadonlyArray<[RegExp, (match: RegExpExecArray) => string]> = [
  [new RegExp(`^fields\\.${ID}$`), (m) => `visit-${m[1]}`],
  [new RegExp(`^additionalAnswers\\.${ID}$`), (m) => `additional-${m[1]}`],
  [new RegExp(`^confirmations\\.${ID}\\.value$`), (m) => `confirmed-${m[1]}`],
  [new RegExp(`^confirmations\\.${ID}\\.(reason|note)$`), (m) => `confirm-${m[2]}-${m[1]}`],
  [new RegExp(`^confirmations\\.${ID}$`), (m) => `confirm-status-${m[1]}`],
];
export function errorAnchor(key: string): string | null {
  if (key === "confirmedTypes") return "visit-types-title";
  for (const [pattern, anchor] of patterns) { const match = pattern.exec(key); if (match) return anchor(match); }
  return null;   // definitionVersion 등: 연결할 입력이 없으므로 글자만
}
export function errorLabel(key: string, definition: QuestionnaireDefinition | undefined): string {
  if (key === "confirmedTypes") return "상담 유형 확인";
  const id = new RegExp(`^(?:fields|additionalAnswers|confirmations)\\.${ID}`).exec(key)?.[1];
  if (!id) return "입력 확인";
  if (key.startsWith("fields.")) return visitFields.find((field) => field.id === id)?.label ?? "방문 입력";
  const label = definition?.fields.find((field) => field.id === id)?.label ?? "원답 확인";
  if (key.startsWith("additionalAnswers.")) return `${label} (추가 유형)`;
  if (key.endsWith(".value")) return `${label} 확인값`;
  if (key.endsWith(".reason")) return `${label} 정정 이유`;
  if (key.endsWith(".note")) return `${label} 확인 메모`;
  return `${label} 확인 상태`;
}
```

- `WorkFieldInput.vue`(입력 ID는 현행 `${prefix}-${field.id}` 그대로 — 최종 검토 R5. 이전 판의 ‘입력 id를 `visit-${field.id}`로 고정’ 지시는 삭제):
  - `kind === "score"` → `UiScoreSelect :id :code="field.id" clearable`(`minLabel: "불편 없음"`, `maxLabel: "가장 심함"`).
  - `kind === "multiple"`이고 `optionsFrom`이 없으며 옵션 값이 모두 `/^[LR][1-5]$/`(NV01·N01) → `UiToeSelect :id :code`.
  - `kind === "single"`이고 `optionsFrom`이 없으며 선택지 6개 이하 → `UiChoiceGroup :id :code clearable`(칩).
  - `optionsFrom` 단일(`NV01_REP`·`PV01_REP`·`N01_REP`·`P02` 등)과 선택지 7개 이상 단일 → 기존 `select`(‘선택하지 않음’ 유지).
  - 그 밖의 복수 → 기존 체크박스 묶음(`toggleOption`)을 그대로 두고 묶음 `div`에 `:id="id"`(오류 링크 대상)만 더함.
  - 텍스트·정수·토글 → `UiField :id :label :code :required :error` + 기존 입력(`aria-describedby`·`aria-invalid`).
  - `clearable`을 모든 단일·점수에 주는 이유: 현행 `select`가 필수 여부와 관계없이 모든 단일·점수 문항에 ‘선택하지 않음’을 두므로, 라디오로 바꿔도 같은 해제 가능성을 유지합니다(R6). 필수 검사는 지금처럼 확인 완료 저장 때 검증기가 하며 0을 미입력 대용으로 쓰지 않습니다.
- `ConfirmationItem.vue`:

```ts
// 2026-10-18 Codex 지적 1: 선택한 편집 모드를 값 비교와 분리해 보관합니다(값이 원답과 같아도 ‘값 정정’ 상태 유지).
// 최종 검토 R3: 확인 메모는 세 상태 모두 입력할 수 있고 모드를 바꿔도 보존합니다. 정정 이유와 별개 칸입니다.
type Mode = "UNCONFIRMED" | "AS_ORIGINAL" | "CORRECTED";
const initialMode = (): Mode => props.value?.status !== "CONFIRMED" ? "UNCONFIRMED"
  : JSON.stringify(props.value.value) === JSON.stringify(props.original) && !props.value.reason ? "AS_ORIGINAL" : "CORRECTED";
const mode = ref<Mode>(initialMode());
// 저장·재조회·‘현재 저장값으로 다시 시작’으로 부모가 새 기준을 내려줄 때만 다시 계산(사용자 선택 중에는 유지)
watch(() => props.resetKey, () => { mode.value = initialMode(); });
const current = (): VisitConfirmation => props.value ?? { status: "UNCONFIRMED", reason: "", note: "" };
function setMode(next: Mode): void {
  mode.value = next;
  const note = current().note;
  if (next === "UNCONFIRMED") emit("update", { status: "UNCONFIRMED", reason: "", note });
  else if (next === "AS_ORIGINAL") emit("update", { status: "CONFIRMED", value: props.original, reason: "", note });
  else emit("update", { status: "CONFIRMED", value: current().value ?? props.original, reason: current().reason, note });
}
const setValue = (value: AnswerValue | undefined) => emit("update", { ...current(), value });
const setReason = (reason: string) => emit("update", { ...current(), reason });
const setNote = (note: string) => emit("update", { ...current(), note });
const noteMarked = computed(() => props.noteRequired && mode.value !== "UNCONFIRMED");   // 검증기와 같이 ‘확인 상태 + 주의 후보’일 때만 필수
const errorFor = (suffix: "" | ".value" | ".reason" | ".note") => props.errors[`confirmations.${props.field.id}${suffix}`];
```

  템플릿(ID는 위 ‘입력 ID 규칙’):
  - `details[data-confirmation][id="confirmation-{id}"]`(현행처럼 주의 출처이거나 확인값이 있으면 열림) 안에 원답 읽기(`sourceLabel`)와 상태 3택 `fieldset#confirm-status-{id}`(라디오 이름 `confirm-status-{id}`, 상태 오류 `#confirm-status-{id}-error`)를 둡니다.
  - `mode === "CORRECTED"`일 때만 값 입력(`WorkFieldInput prefix="confirmed"`, 오류 `errorFor(".value")`)과 `UiField id="confirm-reason-{id}" label="정정 이유" required data-test="reason"` + `textarea`(오류 `errorFor(".reason")`, `maxlength="1000"`)를 보입니다. 값이 아직 원답과 같으면 “원답과 같으면 ‘원답대로 확인’을 고르세요” 도움말만 보이고 모드는 유지됩니다. 원답이 없는 항목은 `AS_ORIGINAL`을 비활성.
  - **확인 메모**는 모든 모드에서 `UiField id="confirm-note-{id}" label="확인 메모" :required="noteMarked" data-test="note"` + `textarea`(`maxlength="1000"`, 오류 `errorFor(".note")`를 `confirm-note-{id}-error`로 연결)로 보입니다. 저장된 메모를 그대로 보여 주고(보존), 입력으로 고치며(수정), ‘현재 저장값으로 다시 시작’이면 부모가 내려준 저장값으로 돌아갑니다(초기화).
  - `resetKey`는 편집기의 `resetGeneration`(실제 `resetDraft()`마다 +1 — 같은 상담 버전으로 다시 시작해도 바뀜, 재검토 F1)을 넘깁니다.

- [x] **Step 7: 통과 확인**

Run: `npm run test --workspace @outfoot/web`
Expected: PASS. 기존 방문 저장·충돌·결과 불명 테스트(`WorkDraft.test.ts`, `WorkConsistency.test.ts`, `ConsultationWorkPanel.test.ts`)는 선택자 갱신 외 기대값 변경 없이 통과. 갱신이 필요한 선택자(2026-10-19 기준): 점수 `#visit-V04`의 `select` 값 지정 → `#visit-V04 input[value="7"]`, 확인 상태 `#visit-safety select` → `#visit-safety fieldset[id^="confirm-status-"] input:checked`, 정정 이유 `#visit-safety input` → `[id^="confirm-reason-"]`. `#additional-P01-label`·`#visit-V02`처럼 ID 규칙을 그대로 쓰는 선택자는 바꾸지 않습니다(R5로 ID 유지).

- [x] **Step 8: 검토 준비**

#### Task 12 실행 기록 · 2026-10-30 (Codex)

**상태: 구현·로컬 단위/컴포넌트 검증 완료, Claude 검토 대기.** 기준 `5d6c871`이며 시작 시 작업 트리는 깨끗했다. Task 11의 Claude ‘다음 묶음 진행’과 원답 후보별 확인 상태/Task 13 환자 사진 기준이 포함된 현재 코드를 대조했다. Task 13 이후·원격 전환은 시작하지 않았고 커밋/푸시/하위 에이전트는 없다.

**변경과 보존**

- `visitLayout.ts`의 다섯 구역과 primary ID를 실제 `visitFields` 정의에 대조했다. `ConnectedVisitForm`은 상담 유형/추가 유형을 유지하고 나머지 칸을 scope별 `details`로 접는다. 접힌 입력은 마운트/저장값을 유지하며, 조건부 표시·`pruneHidden`·미측정 수치 제거·환자 원선택 해제 금지 규칙은 그대로다. 양쪽 유형의 실제 표시 필드가 DOM에 중복/누락 없이 나타나는 검사도 추가했다.
- `ConfirmationItem`의 세 편집 모드는 기존 두 상태와 value/reason/note로 변환한다. 원답과 같은 정정값도 편집 모드를 유지하며 원답 읽기는 해당 항목의 원답을 표시한다. 미확인은 value/reason을 비우고 note는 유지한다. 메모는 세 모드에서 입력하며 필수 표시는 `draftCautions.includes(field.id)`와 확인 상태, 펼침/정렬/출처는 `field.question`으로 구분한다. 실제 검증기로 C05·비주의 C03·C07_DETAIL/C10_DETAIL의 판정을 확인했다. 확인자/시각·원답/개정은 새로 쓰지 않는다.
- `WorkFieldInput`은 점수/짧은 단일/10개 LR 발가락 복수를 기존 Task 6 부품으로 연결한다. 0과 undefined, 선택 해제, disabled, ID 접두사·오류 연결을 유지한다. optionsFrom 단일/긴 단일은 select, 다른 복수는 기존 toggleOption, 텍스트/정수/토글은 기존 입력을 유지한다.
- 오류 요약은 내부 키 대신 정의의 라벨을 사용한다. `visitErrors`가 연결 ID를 만들고 폼의 DOM 갱신 뒤 실제 존재하는 입력만 링크한다. 닫힌 조상 details를 열고 초점을 옮긴다. 기존 `focusFirstError`는 요약이 상단으로 이동한 뒤에도 첫 invalid 입력을 먼저 고르고 없으면 요약으로 이동하도록 보완했다. 해시 훅의 등록/해제·onMounted 시점은 유지했다.
- `CaptureSummaryCard`는 현재 workspace의 capture와 기존 stepsLoading을 전달받아 좌우 9조합·품질 확인 건수·조회 중/실패/미등록을 구분한다. 등록을 품질 합격/분석 성공으로 쓰지 않으며 ④ 링크만 제공한다. `useConsultationWork`의 load/save/reset/409/결과 불명·권한 로직은 변경하지 않았고 `resetGeneration`을 자식에 전달했다.

**예시와의 차이 및 판단(Ruling)**

1. 초기 모드/같은 값 비교는 예시의 JSON.stringify 대신 이미 검증기가 쓰는 `sameVisitValue`를 재사용했다. 순서만 다른 복수 선택을 새 정정으로 추정하지 않는다. readonly 정의 값은 부모에서 기존 mutable DTO로 복사하며 계약을 바꾸지 않는다.
2. 텍스트·정수·토글에 UiField 래퍼를 추가하라는 예시 대신 이미 연결된 label/id/오류 구조를 유지했다. 정정 이유/메모에는 UiField를 사용한다. 발가락 전용 부품은 실제 LR1~5 열 개 옵션인 경우에만 적용해 임의 부분 목록에 선택지를 늘리지 않는다.
3. 계획의 nth-of-type 고정 선택자는 상담 유형/추가 유형/구역에 영향을 받아 구역·필드 선택자로 대조했다. 기존 저장 테스트는 select 설정을 라디오 조작으로, 정정 입력 전 ‘값 정정’ 선택으로 옮겼다. PV09 안내 제거는 촬영 요약으로 검사를 바꿨다. 저장 payload·원답·확인자/시각·409·결과 불명·세션 기대값은 약화하지 않았다.
4. `workspace.stepsLoading`은 기존 내부 ref를 UI context에 노출했을 뿐 서버 DTO/요청/SQL 변경이 아니다. 계획에 적힌 QR 버튼 자리는 미동작 UI로 만들지 않았으며 Task 17에서 생성/기기 분기와 함께 연결한다(이번 사용자 범위).
5. 매핑 형식이 맞더라도 현재 정정 모드/유형에 입력이 없으면 링크를 만들지 않는다. 후보 ID 생성과 실제 DOM 존재 확인을 분리하고, 없는 입력 3개를 링크하던 실패를 재현 후 보완했다.

**이번 검증(이전/부분 결과와 합산하지 않음)**

- RED: 구현 전 폼 검사에서 구역/세 확인 모드/접힘/선택 부품 등 **AssertionError 9건**을 확인했다. 같은 실행의 없는 DOM을 get한 오류 8건, 새 모듈 미존재, 초기 타입 readonly 오류는 기능 RED 건수로 세지 않았다. 이미 통과한 저장 메모 보호도 RED가 아니다. 추가 링크 검사에서 실제 입력 없는 오류 3개가 링크되던 **AssertionError 1건**을 확인하고 수정했다.
- GREEN: `npm run test --workspace @outfoot/web -- src/components/work src/components/workspace` — **15파일 180건**. 이후 `npm run test --workspace @outfoot/web` — **58파일 869건, 실패 0**. 앞선 부분/실패 재실행·이전 822/1,591/315건과 합산하지 않는다. 새 폼20·배치/오류10·촬영10건은 위 전체에 포함된다.
- `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과. `npm run build`, `npm run web:build-node` 및 각 번들 비밀값 검사 통과. 기존 500kB chunk 경고는 남는다. `git diff --check`와 신규 7파일의 줄 끝 공백 검사도 통과했다.
- 증거는 jsdom DOM/초점·실제 공유 검증기·서비스 대역이다. root 전체 npm test, API/Worker 빌드·DB/Auth/S3·서버/컨테이너·브라우저/실기기·Deno·원격은 미실행이다. 서버 계약/SQL/정의/검증기/의존성은 변경하지 않았다.

**인계**

- Task 13: ④ QUESTIONNAIRE 출처 제외+② 안내의 실제 구현/혼합 출처 검사. ② mediaIds 읽기 전용·원답 후보 확인됨/미확인 표시는 이번에 변경하지 않았다.
- Task 17: QR 생성·촬영 화면·터치/PC 분기. 현재 촬영 요약은 ④ 이동만 가능하다.
- Task 23: 보류 기준선 캡처, 실제 높이/태블릿 배치·details 조작·고정 행동 바 가림·초점 가시성·inert/화면 낭독기. jsdom을 실제 배치 통과로 대신하지 않는다.
- Claude: 이번 diff와 미추적 신규 파일을 검토한 뒤 다음 묶음 판단. 기존 M07/M08·미정 정책 게이트 유지.

---

#### Task 12 Claude 검토 후 P3 보완 · 2026-10-30 (Codex)

사용자가 전달한 Claude 검토는 **다음 묶음(Task 13) 진행, 필수 보완 없음**입니다. 위 본 구현의 검토 대기와 869건은 당시 이력으로 보존합니다. 선택 P3 두 건만 현재 Task 12에 보완했고, 이 보완은 Claude 재검토 대기입니다. Task 13 이후를 시작하지 않았습니다.

- **P3-1(사용성):** `ConfirmationItem.vue`가 정정 모드를 떠날 때 정정값·이유를 현재 부품의 메모리에만 복사합니다. 다시 정정 모드를 선택하면 복원하며 `0`·`undefined`를 원답으로 바꾸지 않습니다. 메모는 현재 초안의 최신 값을 사용합니다. 현재 저장 대상은 기존대로 미확인에서 값/이유를 비우고, 원답 확인에서 원답/빈 이유를 사용합니다. 임시 보관은 브라우저 저장소·API·원답에 쓰지 않으며 `resetKey` 변경/언마운트 때 폐기합니다. 저장·재조회가 편집기를 실제 초기화하는 조건은 기존 `resetGeneration`에 따르고, 작성 중 재조회·409·결과 불명·이탈 보호 로직은 변경하지 않았습니다.
- **P3-2(오류 연결):** 실제 `visitSaveRequestSchema`가 복수 선택 원소 길이 오류에서 `confirmations.C05.value.0`을 만드는 것을 메모리 실행과 단위 검사로 확인했습니다. `visitErrors.ts`는 `.value` 뒤 숫자 인덱스 하나만 같은 확인값 라벨/그룹에 연결합니다. `ConfirmationItem`의 입력 오류도 그 매핑을 재사용해 요약 링크뿐 아니라 그룹의 오류 문구/aria 연결을 맞췄습니다. 현재 없는 입력에는 기존대로 링크를 만들지 않습니다. 스키마·검증기는 변경하지 않았습니다.
- **보호 검사:** 두 모드 경유 복원·현재 payload 정리·최신 메모·resetKey 초기화·0/미입력·실제 스키마 경로/그룹 초점 6건, 실제 편집기/라우터/세션과 서비스 대역을 연결한 저장·깨끗한 재조회·경로 이동·세션 종료/재로그인 4건을 추가했습니다. 마지막 4건은 새 수명 경계 보호 사례이며 수정 전 RED로 합산하지 않습니다. 초기 경계 하네스는 ‘원답 확인으로 돌아오면 dirty가 반드시 false’라고 가정해 2건 실패했습니다. 현행 편집기의 JSON 키 순서 비교를 확인한 뒤 미확인 기준값으로 돌아오는 정확한 clean 상태로 고쳤으며, 기존 dirty/load/이탈 로직을 바꾸지 않았습니다.
- **RED/GREEN:** 첫 6건 모두 수정 전 **AssertionError** → 수정 후 통과. 관련 `work`/`workspace` **15파일 190건**, 웹 전체 **58파일 879건**, 실패 0. 부분 결과·앞선 869건·Claude의 599건은 합산하지 않습니다. 전체 typecheck·lint(`--max-warnings=0`)·기존/Node 웹 production 빌드 및 번들 비밀값 검사 통과. 기존 500kB chunk 경고는 유지합니다.
- **범위:** 제품 변경은 `ConfirmationItem.vue`·`visitErrors.ts`, 검사 변경은 `ConnectedVisitForm.test.ts`·`visitLayout.test.ts`·`ConsultationWorkPanel.test.ts`입니다. 기존 Task 12 미커밋 변경을 보존했습니다. 실제 서버/DB/Auth/S3·브라우저/실기기·컨테이너·원격은 실행하지 않았습니다. jsdom/서비스 대역을 실제 통합 또는 실제 초점 가시성 통과로 기록하지 않습니다. Task 13/17/23와 M07/M08 인계는 위 기록 그대로입니다.

---

#### Task 12 확인 항목 키 순서 회귀 보완 · 2026-10-30 (Codex)

사용자가 전달한 Claude 재검토는 **앞선 선택 P3 두 건 해소·다음 묶음 진행**입니다. 추가로 지적된 Task 12 본 구현의 dirty 회귀 1건을 Task 13 착수 전에 보완했습니다. 이번 보완은 구현/관련 로컬 검증 완료이며 독립 재검토 결과는 아직 없습니다. 위 기록의 검토 대기/수치는 해당 회차의 이력이고 Task 13 이후는 여전히 미착수입니다.

- **이전 판단 정정:** 앞선 P3 기록에서 확인됨 기준 재조회·이동 실패 2건을 ‘원답 확인 후 반드시 clean이라는 하네스 가정 오류’로 분류한 판단은 잘못됐습니다. `5d6c871`의 기존 setter는 저장된 객체의 메모·이유를 수정해 키 순서를 유지했지만 Task 12의 `setConfirmationItem`은 value를 마지막에 붙였습니다. 미확인 기준으로 바꾼 검사는 수명 경계만 확인했으며 확인됨 기준의 회귀를 가렸습니다. 당시 기록은 삭제하지 않고 이 문단으로 정정합니다.
- **제품 수정:** `ConnectedVisitForm.vue`의 `setConfirmationItem`만 `status → (CONFIRMED이고 value가 있으면 복사한 value) → reason → note` 순서로 구성합니다. 값 복사·미확인 값 제거·pruneHidden은 유지합니다. `useConsultationWork`의 dirty 비교·초기화·load/save·409·결과 불명·이탈 로직은 변경하지 않았습니다. 앞선 정정 입력 보관·배열 오류 연결도 그대로입니다.
- **회귀 검사:** 실제 편집기·라우터·Pinia·화면과 서비스 대역으로, 저장된 확인 항목의 메모/이유를 고쳤다가 되돌리는 경우와 미확인/정정 모드를 거쳐 원답 확인으로 돌아오는 경우 4건을 추가했습니다. 변경 중 dirty, 복귀 후 clean·변경 취소 비활성, 상담 목록 이동 완료·모달 없음, 저장 요청 없음·원본 불변을 확인합니다. 목록 읽기 두 서비스만 합성 대역을 사용하고 실제 서버는 실행하지 않습니다. 기존 P3 경계 4건을 미확인/확인됨 두 기준의 8건으로 확장해, 확인됨으로 돌아온 뒤 재조회/이동도 직접 확인합니다.
- **이번 검증:** 수정 전 `ConsultationWorkPanel.test.ts` **47건 중 AssertionError 6건/41건 통과**(복귀 4건·확인됨 기준 reload/route 2건). setter 수정 뒤 `npm run test --workspace @outfoot/web -- src/components/work src/components/workspace` **15파일 198건 통과**, 전체 `npm run typecheck`·`npm run lint -- --max-warnings=0` 통과. 이전 190/879건·Claude 검사와 합산하지 않습니다. `git diff --check` 통과·기존 미추적 신규 7파일 줄 끝 공백 0건입니다.
- **범위/미실행:** 이번 변경은 제품 1파일·검사 1파일·이 실행 기록·진행 기록뿐이며 기존 작업 트리를 보존합니다. 웹 전체/루트 전체 테스트·빌드는 이번에 반복하지 않았습니다. 실제 서버·DB/Auth/S3·브라우저/실기기·컨테이너·원격·커밋/푸시/하위 에이전트는 실행하지 않았습니다. Task 13/17/23와 M07/M08 경계는 유지합니다.

---

#### Task 12 최종 검토 완료 · 2026-10-30

사용자가 전달한 Claude 재검토 결과는 **키 순서 회귀 해소·새 결함/회귀 없음·다음 묶음(Task 13) 진행**입니다. 본 구현과 선택 P3 두 건을 포함해 Task 12 코드 검토를 완료했습니다. 위 회차별 검토 대기/실행 수치는 당시 이력으로 보존합니다.

- Claude 보고: 관련 웹 work/workspace/consultations/ui **22파일 290건 통과(Vue 경고 0)**, 전체 typecheck·lint·diff 검사 통과. jsdom/서비스 대역이며 Codex의 관련198건·이전 웹전체879건과 합산하지 않습니다. Codex는 이번 문서 반영에서 테스트를 재실행하지 않았습니다.
- 새로 건드린 미확인 항목(메모 없음)을 초안에 남기는 현재 동작은 기준 커밋에도 존재하며 이번 회귀가 아닙니다. ‘빈 미확인 항목 삭제’는 선택 제안으로만 남기고 구현하지 않습니다.
- 키 순서 보완 뒤 웹 전체/빌드·번들 검사는 아직 재실행하지 않았습니다. 커밋 전 웹 전체 재검사를 권장 사항으로 남깁니다. 실제 서버/DB·브라우저/실기기 검수는 Task 23 범위이며, 이 검토 완료로 대체하지 않습니다.
- 이번에는 README·작업 목록·이 계획·진행 기록의 상태만 갱신합니다. Task 13 이후·커밋/푸시·하위 에이전트·서버/DB/브라우저/원격 실행은 시작하지 않습니다. M07/M08 게이트도 유지합니다.

---

#### Task 12 커밋 전 검증 · 2026-10-30 (Codex)

사용자의 커밋 요청에 따라 `npm run test --workspace @outfoot/web`를 다시 실행해 **58파일 887건, 실패 0**을 확인했습니다. 키 순서 회귀 보완 후 전체 웹 검사이며 이전 879건·관련198건·Claude290건과 합산하지 않습니다. 제품 코드는 마지막 typecheck/lint 통과 뒤 변경하지 않았으며, 빌드·번들·루트 전체 테스트·실제 서버/DB/브라우저 검사는 이 회차에서 재실행하지 않았습니다. 작업 트리의 Task 12 제품/테스트14파일(수정7+신규7)·문서7파일을 커밋 대상으로 확인했고, Git 제외 진행 기록/로그는 추가하지 않습니다. Task 13 실행과 푸시는 하지 않습니다.

---

### Task 13: ④ 발도장·사진 촬영 단계(좌우 카드에서 올리기)

**P2·P3 보완 최신 기준:** ② 원본 조회와 별도 품질 개정은 구분한다. [검토 후 보완 기록](#task-13-claude-검토-후-p2p3-보완--2026-10-30-codex)을 먼저 적용한다. [Claude 재검토 완료](#task-13-최종-검토-완료--2026-10-30), 다음 묶음(Task 14) 진행 가능이다.

**현재 구현 기준(2026-10-30):** 아래 예시는 계획 당시 기록이다. 실제 prop/event·Task 17 경계·검사 결과는 절 끝 [Task 13 실행 기록](#task-13-실행-기록--2026-10-30-codex)과 후속 보완/최종 검토 기록을 우선한다. 구현/로컬 검증·Claude 재검토 완료이며 Task 14 이후는 미착수다.

**환자 첨부 사진 기준(2026-10-29 보완):** ④ 직원용 화면 목록은 `source === "QUESTIONNAIRE"`를 제외하고 “환자 첨부 사진은 ② 사전답변에서 확인”을 안내합니다. 촬영 건수의 기존 환자 사진 제외 규칙과 맞추며, ②의 제출 `mediaIds` 읽기 전용 조회·공개 질문지 모드·서버 `visible()`의 조회 권한과 원본 보존은 유지합니다. 코드 변경과 혼합 출처 응답의 ④ 제외/② 보존 검사는 Task 13에서 수행합니다(현재 미구현).

**Files:**
- Create: `apps/web/src/components/media/MediaSlotCard.vue`, `MediaSlotCard.test.ts`
- Create: `apps/web/src/app/useTouchInput.ts`, `useTouchInput.test.ts`, `apps/web/src/test/media.ts`(`stubMatchMedia`, U3)
- Modify: `apps/web/src/components/media/MediaPanel.vue`(직원 모드 배치), `apps/web/src/components/work/OriginalAnswers.vue`(질문지 사진은 Task 11에서 이동 완료 확인)
- Test: `apps/web/src/components/media/MediaPanel.test.ts`

**Interfaces:**
- Consumes: `UiConfirmDialog`(Task 4), `UiEmptyState`(Task 7), `useMediaQuery`(Task 10 — `window.matchMedia`가 없는 jsdom 기본 환경에서는 `false`), 기존 `prepareMediaUpload`·`putMediaFile`·`completeMediaUpload`·`saveMediaSlot`·`assessMedia`
- Produces: `useTouchInput(): Readonly<Ref<boolean>>`(조건 `TOUCH_INPUT_QUERY = "(hover: none) and (pointer: coarse)"`, 변경 감지·해제 포함) — 사진 올리기 행동 선택 전용이며 화면 폭 판단에 쓰지 않습니다(U3). `stubMatchMedia(matches: boolean): { set(next: boolean): void; listenerCount(): number }`(테스트 전용, 모든 조건에 같은 값을 돌려줌).
- Produces: `<MediaSlotCard kind="FOOTPRINT" laterality="LEFT|RIGHT" | kind="FOOT_PHOTO" | kind="NAIL_PHOTO" :asset? :slot? :need="REQUIRED|OPTIONAL|UNDECIDED" :can-edit :target-label :busy :touch :qr @pick(file, { replaceAssetId?: string; toeNumber?: number | null }) @replace(asset) @remove(asset) @assess(asset, quality, reason) @record-unavailable(state, reason) @view(asset)>` — `touch`(boolean)는 `[사진 촬영]`(`input[data-test="capture-input"]`, `capture="environment"`)과 `[이미지 업로드]`(`input[data-test="upload-input"]`)를, `touch=false`는 `[이미지 업로드]`만 렌더합니다. `qr`(boolean)이 참일 때만 `[휴대폰으로 촬영 (QR)]` 자리를 렌더합니다(부모가 `!touch && 촬영 화면 아님`으로 계산). 두 입력 모두 `accept="image/jpeg,image/png,image/webp"`이고 같은 `pick(file)`을 올립니다. 카드는 **파일을 고르는 것까지만** 하고 `pick(file)`을 올립니다. 업로드 유형·좌우는 카드가 정하지만(사용자가 고르지 않음) 파일 보관·요청·재시도는 부모 `MediaPanel`의 기존 `chosenFile`·`pending`·`execute()`가 맡습니다. `targetLabel`은 부모가 넘기는 대상 문장(예: “합성 환자 다 · 1회 · 왼쪽 발도장”).

- [ ] **Step 1: 실패 테스트**

```ts
it("왼쪽 발도장 카드에서 고른 파일을 그 칸 대상으로 부모에 넘긴다", async () => {
  const wrapper = mount(MediaSlotCard, { props: { kind: "FOOTPRINT", laterality: "LEFT", need: "REQUIRED", canEdit: true, asset: null, slot: { laterality: "LEFT", state: "NOT_PROVIDED" }, touch: false, qr: true } });
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "a.jpg", { type: "image/jpeg" });
  const input = wrapper.find('[data-test="upload-input"]');
  Object.defineProperty(input.element, "files", { value: [file] });
  await input.trigger("change");
  expect(wrapper.emitted("pick")![0]).toEqual([file]);   // 카드는 고르기까지만, 업로드는 부모
  expect(wrapper.text()).toContain("기본 필요");
});
// U3(2026-10-20): 기기별 올리기 행동
const emptyRight = { kind: "FOOTPRINT", laterality: "RIGHT", need: "REQUIRED", canEdit: true, asset: null, slot: { laterality: "RIGHT", state: "NOT_PROVIDED" } } as const;
it("터치 기기에서는 [사진 촬영]·[이미지 업로드]를 보이고 QR이 없으며, 사진 촬영 입력만 카메라를 바로 연다", () => {
  const wrapper = mount(MediaSlotCard, { props: { ...emptyRight, touch: true, qr: false } });
  expect(wrapper.findAll("button").map((b) => b.text())).toEqual(expect.arrayContaining(["사진 촬영", "이미지 업로드"]));
  expect(wrapper.text()).not.toContain("휴대폰으로 촬영 (QR)");
  expect(wrapper.get('[data-test="capture-input"]').attributes("capture")).toBe("environment");
  expect(wrapper.get('[data-test="upload-input"]').attributes("capture")).toBeUndefined();
  for (const selector of ['[data-test="capture-input"]', '[data-test="upload-input"]']) expect(wrapper.get(selector).attributes("accept")).toBe("image/jpeg,image/png,image/webp");
});
it("PC에서는 [이미지 업로드]와 QR만 보이고 카메라 입력이 없다", () => {
  const wrapper = mount(MediaSlotCard, { props: { ...emptyRight, touch: false, qr: true } });
  expect(wrapper.text()).toContain("이미지 업로드");
  expect(wrapper.text()).toContain("휴대폰으로 촬영 (QR)");
  expect(wrapper.text()).not.toContain("사진 촬영");
  expect(wrapper.find("input[capture]").exists()).toBe(false);
});
it.each(["capture-input", "upload-input"])("터치 기기의 %s로 고른 파일도 같은 칸 대상으로 넘긴다", async (testId) => {
  const wrapper = mount(MediaSlotCard, { props: { ...emptyRight, touch: true, qr: false } });
  const file = await chooseFile(wrapper.get(`[data-test="${testId}"]`));
  expect(wrapper.emitted("pick")![0]).toEqual([file]);
});
// useTouchInput.test.ts
it("터치 판별은 입력 방식 조건 하나로 하고, 바뀌면 따라가며, 언마운트하면 구독을 끊는다", async () => {
  const media = stubMatchMedia(true);
  const Probe = defineComponent({ setup() { const touch = useTouchInput(); return () => h("span", String(touch.value)); } });   // 런타임 템플릿 컴파일러 없이
  const wrapper = mount(Probe);
  expect(window.matchMedia).toHaveBeenCalledWith("(hover: none) and (pointer: coarse)");
  expect(wrapper.text()).toBe("true");
  media.set(false); await nextTick();
  expect(wrapper.text()).toBe("false");
  wrapper.unmount();
  expect(media.listenerCount()).toBe(0);
});
it("파일이 있으면 '촬영 불가·미제공 기록'을 숨기고, 없으면 접힌 보조 행동으로 보인다", async () => {
  const withFile = mount(MediaSlotCard, { props: { kind: "FOOTPRINT", laterality: "RIGHT", need: "REQUIRED", canEdit: true, asset: readyAsset("RIGHT"), slot: { laterality: "RIGHT", state: "FILE" } } });
  expect(withFile.text()).not.toContain("촬영 불가·미제공");
  const empty = mount(MediaSlotCard, { props: { kind: "FOOTPRINT", laterality: "RIGHT", need: "REQUIRED", canEdit: true, asset: null, slot: { laterality: "RIGHT", state: "NOT_PROVIDED" } } });
  expect(empty.find("details summary").text()).toBe("촬영 불가·미제공으로 기록");
});
it("교체로 고른 파일은 대상 파일 ID와 발가락 번호를 그대로 넘긴다", async () => {
  const { wrapper } = await openWithFootprints(["LEFT"]);
  const nail = syntheticMediaAsset({ id: "00000000-0000-4000-8000-0000000000e1", mediaType: "NAIL_PHOTO", laterality: "RIGHT", toeNumber: 1, status: "READY" });
  api.listMedia.mockResolvedValue({ ...syntheticMediaList([nail]), slots: syntheticMediaList().slots });
  await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
  await wrapper.get('[data-media-id="00000000-0000-4000-8000-0000000000e1"] [data-test="replace"]').trigger("click");
  await chooseFile(wrapper.get('[data-media-id="00000000-0000-4000-8000-0000000000e1"] input[type="file"]'));   // 대상 카드의 입력
  expect(api.prepareMediaUpload).toHaveBeenCalledWith(expect.any(File), { mediaType: "NAIL_PHOTO", laterality: "RIGHT", toeNumber: 1, replaceAssetId: "00000000-0000-4000-8000-0000000000e1" });
});
it("관리자는 서버가 canEdit=true를 주면 파일을 올리고 바꿀 수 있다(D30)", async () => {
  const { wrapper, pinia } = await openWithFootprints(["LEFT"], true, "ADMIN");
  expect(useSessionStore(pinia).isAdmin).toBe(true);   // 실제로 관리자 세션인지 확인
  expect(wrapper.find('[data-test="replace"]').exists()).toBe(true);
});
it("조회 전용이면 올리기·교체·삭제·기록 행동이 없다", () => {
  const wrapper = mount(MediaSlotCard, { props: { kind: "FOOTPRINT", laterality: "LEFT", need: "REQUIRED", canEdit: false, asset: readyAsset("LEFT"), slot: { laterality: "LEFT", state: "FILE" } } });
  expect(wrapper.text()).not.toMatch(/올리기|업로드|사진 촬영|교체|삭제|기록/);   // U3 문구 포함
  expect(wrapper.text()).toContain("크게 보기");
});
// MediaPanel.test.ts
it("다른 기기에서 바뀐 파일은 '목록 다시 확인' 뒤 반영하고 버전 충돌은 덮어쓰지 않는다", async () => {
  const { wrapper, api } = await openWithFootprints(["LEFT"]);
  api.assessMedia.mockRejectedValueOnce(versionConflict());
  await assessUsable(wrapper);
  expect(wrapper.text()).toContain("다른 변경이 먼저 반영되었습니다");
  expect(api.assessMedia).toHaveBeenCalledTimes(1);
});
it("MediaPanel은 판별값에 따라 카드의 행동을 바꾸고, 바뀌면 즉시 따라간다(U3)", async () => {
  const media = stubMatchMedia(true);
  const { wrapper } = await openWithFootprints(["LEFT"]);
  expect(wrapper.get('[data-slot="FOOTPRINT-RIGHT"]').text()).toContain("사진 촬영");
  expect(wrapper.get('[data-slot="FOOTPRINT-RIGHT"]').text()).not.toContain("휴대폰으로 촬영 (QR)");
  media.set(false); await flushPromises();
  expect(wrapper.get('[data-slot="FOOTPRINT-RIGHT"]').text()).not.toContain("사진 촬영");
  expect(wrapper.get('[data-slot="FOOTPRINT-RIGHT"]').text()).toContain("휴대폰으로 촬영 (QR)");
});
// 터치 기기 ④의 올리기 전 확인은 확인 창을 만드는 Task 17 Step 4a에서 테스트합니다.
```

`src/test/media.ts`(테스트 전용):

```ts
import { vi } from "vitest";
export function stubMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  vi.stubGlobal("matchMedia", vi.fn((media: string) => ({
    get matches() { return matches; }, media, onchange: null,
    addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => listeners.delete(fn),
    addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
  })));
  return {
    set(next: boolean) { matches = next; listeners.forEach((fn) => fn({ matches: next } as MediaQueryListEvent)); },
    listenerCount: () => listeners.size,
  };
}
// 각 테스트 파일 afterEach: vi.unstubAllGlobals()
```

- [ ] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/media src/app/useTouchInput.test.ts` / Expected: FAIL

- [ ] **Step 3: 구현**

`MediaSlotCard.vue` 템플릿 구조: 뿌리 `article.media-slot-card[data-slot]`(`FOOTPRINT-LEFT`·`FOOTPRINT-RIGHT`·`FOOT_PHOTO`·`NAIL_PHOTO`, Task 17 테스트가 같은 값을 씀) → 제목(`L 왼쪽 발도장` / `R 오른쪽 발도장` / `전체 발 사진` / `발톱 사진`) + 필요 배지(`기본 필요`/`선택`/`유형 확인 후 결정`) → 파일 있으면 미리보기 버튼(`크게 보기`), 상태·품질 칩(`UiChoiceGroup` 3택: 품질 확인 필요/사용 가능/사용 불가, 사유 `UiField`, `[품질 기록 저장]`), `[교체]`(숨은 `input type=file accept="image/jpeg,image/png,image/webp"`, `capture` 없음 — 휴대폰·태블릿은 브라우저 선택 창에서 촬영도 고를 수 있음), `[삭제…]`(위험) → 파일 없으면 `UiEmptyState`(“아직 올리지 않았습니다”) + 올리기 행동(U3: `touch`면 `[사진 촬영]`(대표, 숨은 `input[data-test="capture-input"] capture="environment"`) + `[이미지 업로드]`(숨은 `input[data-test="upload-input"]`), 아니면 `[이미지 업로드]`(대표) + `qr`일 때 `[휴대폰으로 촬영 (QR)]`(Task 17 연결 전에는 촬영 경로 링크)) + `details > summary “촬영 불가·미제공으로 기록”`(상태 `UiChoiceGroup` 2택 + 사유 + `[기록 저장]`). 버튼이 숨은 입력을 `click()`으로 엽니다. 대표 버튼은 카드마다 하나이며, 선택 칸(전체 발·발톱 사진)은 대표 없이 보조 버튼만 둡니다.

`useTouchInput.ts`:

```ts
// apps/web/src/app/useTouchInput.ts — 사진 올리기 행동 선택 전용(U3). 화면 폭 판단에 쓰지 않습니다.
import type { Ref } from "vue";
import { useMediaQuery } from "./useMediaQuery";
export const TOUCH_INPUT_QUERY = "(hover: none) and (pointer: coarse)";
export function useTouchInput(): Readonly<Ref<boolean>> {
  return useMediaQuery(TOUCH_INPUT_QUERY);
}
```

`MediaPanel.vue`: `const touch = useTouchInput()`, 새 prop `showQr?: boolean`(기본 true, 촬영 화면은 false). 카드에 `:touch="touch" :qr="!touch && showQr"`를 넘깁니다.

`MediaPanel.vue`(직원 모드): 상단 ‘사진 안내’ 상자 → 한 줄 도움말(“JPEG·PNG·WebP, 10MiB 이하. 좌우를 확인해 주세요.”). 좌우 발도장 2카드(`media-slots`), 전체 발·발톱 사진 카드, 그 밖의 등록 파일 목록(카드). 기존 ‘사진·발도장 추가’ 자유 업로드 폼과 직원 화면의 질문지 사진 목록 삭제. `@pick(file)` 처리는 **현재 코드의 업로드 절차를 그대로** 씁니다(2026-10-18 Codex 지적 1): 부모가 `chosenFile = file`과 **선택값 4개를 모두** 고정한 뒤(2026-10-18 Codex 지적 5: 실제 `MediaSelection`은 `mediaType`·`laterality`·`toeNumber`·`replaceAssetId`) — 신규는 `{ mediaType: kind, laterality, toeNumber: card.toeNumber ?? null, replaceAssetId: null }`(발톱 사진 카드는 발가락 지정 입력값), 교체는 현행 `replace(asset)`처럼 `{ mediaType: asset.mediaType, laterality: asset.laterality, toeNumber: asset.toeNumber, replaceAssetId: asset.id }` — `prepareMediaUpload(file, selection)`(로컬 검사·체크섬·요청 키 생성만, 네트워크 없음)으로 본문을 만들어 기존 `pending = { kind: "upload", file, body, stage: "reserve" }`에 넣고 `execute()`를 호출합니다. `execute()`는 `requestMediaUpload` → 응답 `transport`가 `NODE_JSON`이면 `transferMediaFile`, 아니면 `putMediaFile` → `completeMediaUpload` 순서이며, 결과 불명이면 같은 `pending`(같은 File·본문·요청 키)으로 재확인합니다. 재확인·재전송에서 `prepareMediaUpload`를 다시 부르지 않습니다(새 요청 키가 생기므로). 카드 단위 대표 버튼 문구만 바뀌고 `chosenFile`·`pending` 기반 이탈 확인(LeaveGuard)은 그대로 적용됩니다. 공개(환자) 모드는 기존 배치 유지 + Task 4 삭제 확인.

- [ ] **Step 3a: 좌우 나란히 보기(설계 6절 ④·14절, 2026-10-18 Codex 지적 3·5 반영)** — 실패 테스트를 먼저 추가(하네스: `openWithFootprints`, mock 계층은 `fetchMediaBlob`):

```ts
it("좌우 발도장이 모두 있을 때만 버튼이 보이고, 각 칸의 slot.mediaId 파일을 그 쪽에 보여 준다", async () => {
  api.fetchMediaBlob.mockImplementation(async (_access, id) => new Blob([id], { type: "image/png" }));
  const { wrapper, ids } = await openWithFootprints(["LEFT", "RIGHT"]);
  await wrapper.get('[data-test="side-by-side"]').trigger("click"); await flushPromises();
  const calls = api.fetchMediaBlob.mock.calls.map(([access, id]) => [access, id]);
  expect(calls).toEqual(expect.arrayContaining([[access, ids.LEFT], [access, ids.RIGHT]]));
  const figures = bodyGet('[data-test="side-by-side-viewer"]').findAll("figure");   // 보기 창은 UiDialog라 Teleport(R7)
  expect(figures.map((figure) => [figure.attributes("data-side"), figure.attributes("data-media-id")])).toEqual([["LEFT", ids.LEFT], ["RIGHT", ids.RIGHT]]);
  expect(bodyGet('[data-test="side-by-side-viewer"]').text()).not.toMatch(/mm|점수|정상|평발|요족/);
  const single = await openWithFootprints(["LEFT"]);
  expect(single.wrapper.find('[data-test="side-by-side"]').exists()).toBe(false);
});
it("한쪽 조회가 실패하면 그쪽만 실패와 다시 시도를 보이고, 성공한 비교처럼 보이지 않는다", async () => {
  const { wrapper, ids } = await openWithFootprints(["LEFT", "RIGHT"]);
  api.fetchMediaBlob.mockImplementation(async (_access, id) => { if (id === ids.RIGHT) throw new ApiError(404, "NOT_FOUND"); return new Blob(["x"], { type: "image/png" }); });
  await wrapper.get('[data-test="side-by-side"]').trigger("click"); await flushPromises();
  const right = bodyGet('[data-test="side-by-side-viewer"] figure[data-side="RIGHT"]');
  expect(right.find("img").exists()).toBe(false);
  expect(right.text()).toContain("오른쪽 발도장을 불러오지 못했습니다");
  api.fetchMediaBlob.mockResolvedValueOnce(new Blob(["y"], { type: "image/png" }));
  await right.get("button").trigger("click"); await flushPromises();
  expect(api.fetchMediaBlob).toHaveBeenLastCalledWith(access, ids.RIGHT, expect.any(AbortSignal));   // 다시 시도 = 새 권한 검사·URL 발급
});
it("닫기·상담 변경 때 진행 중 두 요청을 취소하고 만든 이미지 주소를 해제하며, 늦은 응답을 표시하지 않는다", async () => {
  const left = deferred<Blob>(); const right = deferred<Blob>();
  const { wrapper, ids, selected } = await openWithFootprints(["LEFT", "RIGHT"]);
  const signals: AbortSignal[] = [];
  api.fetchMediaBlob.mockImplementation((_access, id, signal) => { signals.push(signal!); return id === ids.LEFT ? left.promise : right.promise; });
  await wrapper.get('[data-test="side-by-side"]').trigger("click");
  selected.value = { ...selected.value, access: { kind: "staff", consultationId: "00000000-0000-4000-8000-000000000199" } }; await flushPromises();
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  left.resolve(new Blob(["late"])); right.resolve(new Blob(["late"])); await flushPromises();
  expect(bodyFind('[data-test="side-by-side-viewer"]')).toBeNull();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it("조회 전용 직원도 볼 수 있고(D30), 권한 거부는 빈 이미지가 아니라 오류로 보인다", async () => {
  const { wrapper } = await openWithFootprints(["LEFT", "RIGHT"], false);
  api.fetchMediaBlob.mockRejectedValue(new ApiError(403, "FORBIDDEN"));
  await wrapper.get('[data-test="side-by-side"]').trigger("click"); await flushPromises();
  expect(bodyGet('[data-test="side-by-side-viewer"]').findAll("img")).toHaveLength(0);
  expect(bodyGet('[data-test="side-by-side-viewer"]').text()).toContain("불러오지 못했습니다");
});
```

  구현(`MediaPanel.vue` 직원 모드):
  - 좌우 카드 위에 `button.secondary-button[data-test="side-by-side"] “좌우 나란히 보기”`를 둡니다. 두 슬롯이 모두 `FILE`이고 각 `slot.mediaId`에 해당하는 READY 파일이 목록에 있을 때만 보입니다.
  - 이미지는 **기존 단일 보기와 같은 경로**로 읽습니다: `fetchMediaBlob(access, slot.mediaId, signal)` + 화면 세대(`epoch`) 확인 → `URL.createObjectURL`. 저장소 요청의 인증정보·Referer 차단은 서비스에 이미 있습니다.
  - 양쪽 상태를 따로 둡니다: `sideBySide = { LEFT: { status: "loading" | "ok" | "error", url?, message? }, RIGHT: {...}, abort: AbortController }`. 한쪽 실패는 그쪽 `figure`에 “{쪽} 발도장을 불러오지 못했습니다 · 다시 시도”로 표시하고, 성공한 쪽만 이미지를 보여 줍니다. 401은 기존 세션 종료 흐름, 403·404(삭제 상담 포함)는 오류 문장으로 표시하며 빈 이미지나 성공으로 바꾸지 않습니다.
  - ‘다시 시도’는 그쪽만 `fetchMediaBlob`을 새로 호출합니다(서버 권한 재검사·새 서명 URL).
  - 닫기·상담 변경(`access` watch)·세션 종료(`clearPrivate`)·언마운트 때 `abort.abort()`와 만든 URL 전부 `revokeObjectURL`, 상태를 비웁니다. 늦은 응답은 `epoch` 비교로 버립니다.
  - `UiDialog` 안 `div[data-test="side-by-side-viewer"]`에 `figure[data-side][data-media-id] > img + figcaption`(왼쪽 → 오른쪽 순)을 2열로, 767px 이하 세로로 둡니다. 확대·회전은 각 이미지 보기 설정이며 원본은 바뀌지 않습니다. 이전 회차 파일은 읽지 않습니다.
  - 60초는 서명 URL 유효기간이며, 이미 받은 이미지가 자동으로 사라지는 시간이 아닙니다(화면 문구에 시간 제한을 쓰지 않음).
  - 조회 전용·종결 상담도 D30대로 볼 수 있습니다.

- [ ] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(업로드 결과 불명·재시도·목록 재확인 기존 테스트 포함)
- [ ] **Step 5: 검토 준비**

---

#### Task 13 실행 기록 · 2026-10-30 Codex

기준 `28a66cc`(Task 12와 Claude 검토 보완 포함), 시작 작업 트리 clean. 사용자 범위대로 Task 13만 구현했고 커밋·푸시·하위 에이전트·패키지 설치·서버/DB/브라우저 실행은 하지 않았다. **구현/로컬 검증 완료·Claude 검토 대기**다. 아래 이전 예시와 검토 기록을 삭제하거나 이번 검증으로 합산하지 않는다.

**구현과 계획 차이**

- `MediaSlotCard.vue`: 좌우 발도장 두 칸, 전체 발/발톱 사진 추가 두 칸 및 등록 파일 카드. 서버 `canEdit`로 변경 입력의 존재를 정하고 기존 부모 잠금으로 비활성화한다. 관리자도 `canEdit=true`이면 변경 가능하다. `footprintRequired` true/false/undefined는 그대로 기본 필요/선택/유형 확인 후 결정이다.
- 계획의 `slot` prop은 Vue의 deprecated slot attribute 린트와 충돌하므로 **`footprintSlot`**으로 사용한다. `pick(file, MediaSelection)`은 유형/좌우/발가락/교체 ID 네 값을 모두 전달한다. 메타데이터는 부모의 편집값·기준 버전을 제어된 prop/event로 연결한다. 카드가 업로드 상태 머신이나 권한을 새로 판단하지 않는다.
- 품질과 파일 없는 발도장 상태는 `UiChoiceGroup`/`UiField`, 촬영 불가·미제공은 접힌 보조 행동이다. 현재 행동 이름(사진 보기/파일 삭제/품질 확인 기록 저장)과 출처·등록자·시각·크기·품질 안내를 유지한다. 사진 추가 카드는 기존 사진이 있어도 유지하며 새 사진 등록으로 표시한다. READY/PENDING/검증 거부·품질·좌우 상태를 구분한다. 검증 거부 합성 응답은 방어 표시 검사이며 서버가 실제로 그 이력을 목록에 반환했다는 증거는 아니다.
- 직원 작업 화면은 `staffWork = access.kind === "staff" && !readonlyIds`일 때만 QUESTIONNAIRE를 제외한다. ② 제출 `readonlyIds`와 공개 모드는 기존 목록/조회/첨부 흐름 유지. `OriginalAnswers` 수정 없이 혼합 출처 테스트로 확인했다. 서버의 `visible()`/품질 권한/원본은 변경하지 않았다.
- `useTouchInput`은 기존 `useMediaQuery`와 조건 하나를 재사용한다. 미지원 false에서도 업로드 가능. 입력은 모두 JPEG/PNG/WebP만 선택하고 capture는 사진 촬영 입력에만 붙인다. 교체는 원래 파일의 네 값을 보존하고 신규는 교체 ID를 null로 고정한다.
- **Task 17 미구현 경계:** 현재 `/capture`/`CapturePage`가 없으므로 계획의 임시 촬영 링크·QR 자리·`showQr`는 노출/추가하지 않았다. Task 13의 카드 선택은 터치/PC 모두 기존 부모 업로드를 바로 시작하는 중간 상태다. 올리기 전 확인, 고른 순간 확인 여부 고정, 환자/회차 대상 문장, QR·촬영 전용 화면은 Task 17에서 연결한다. U3 전체 완료나 실기기 승인으로 기록하지 않는다.
- 기존 `prepareMediaUpload`→reserve→NODE_JSON/PUT→complete, pending의 File/본문/키/단계, change 요청·409 재확인, 미저장 품질/슬롯 입력, 삭제 대상의 접근 사본/세대/ID/버전은 유지한다. 업무 서비스·계약·SQL·방문 편집기·질문 정의는 변경하지 않았다.
- 좌우 보기는 두 FILE 슬롯의 정확한 ID와 READY 발도장/좌우를 확인한 뒤 기존 `fetchMediaBlob`으로 읽는다. 양쪽 로딩/실패/재시도를 나누며 401/403/404를 빈 성공으로 바꾸지 않는다. 세션 종료는 기존 HTTP/세션 경로, 대역 401은 오류 표시 범위다. 재시도는 실패한 쪽만 같은 ID로 새 권한 조회. 보기 인스턴스 + epoch + AbortController로 같은 상담의 닫기/재열기까지 늦은 응답을 폐기하고 객체 URL을 해제한다. 확대/회전은 화면 값만 바꾼다. 서명 URL 만료를 받은 이미지 수명으로 표시하지 않는다.
- 테스트 도우미 `chooseFile` 인자는 실제 사용하는 element/trigger로 좁혀 Vue Test Utils `get()`의 타입과 맞췄다(런타임 변경 없음). 기존 공개 업로드 폼 테스트는 그대로, 직원 업로드는 카드 선택으로, 품질/슬롯 select 조작은 라디오로 이전했다. 기존 요청 본문/버전/횟수/이탈/삭제 수명 기대값은 유지했다.

**이번 검사**

| 구분 | 명령/결과 | 범위 |
| --- | --- | --- |
| 구현 전 RED | MediaPanel 3건 AssertionError | 카드 0/4, ④ 환자 사진 노출, 좌우 보기 부재. 기존 26건 통과. 모듈 없음/선택자 오기는 기능 RED로 세지 않음 |
| 구현 중 경계 RED | 거부 파일의 중복 data-slot 1건, 사진 추가 카드의 잘못된 빈 상태 1건 | 각각 기대값 실패 확인 후 수정. 앞선 RED와 별도 기록 |
| 관련 GREEN | `npm run test --workspace @outfoot/web -- src/components/media src/app/useTouchInput.test.ts` → 3파일 71건 | 부품·서비스 대역·JSdom. 아래 웹 전체에 포함 |
| 웹 전체 | `npm run test --workspace @outfoot/web` → **60파일 935건 통과** | 방문 dirty/409/결과 불명/이탈/세션·② 원답·모달·삭제 대상 수명 포함. 이전 887건/부분 검사와 합산 안 함 |
| 정적 검사 | `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과 | 전체 타입·린트 경고 0. 처음 검사에서 테스트 도우미 타입/prop 린트 발견 후 보완 |
| 빌드 | `npm run build`, `npm run web:build-node` 및 각 번들 비밀값 검사 | production 웹 산출물만. 기존 500kB chunk 경고 유지, 실행 서버 검증 아님 |
| 변경 검사 | `git diff --check`와 신규 파일 줄 끝 공백 검사 | 현재 작업 트리 기준 |

실제 DB/Auth/S3·서버/컨테이너·브라우저/실기기·네트워크 업로드/CORS·HEIC/카메라·원격·Deno는 미실행이다. 루트 전체 npm test는 이번 웹 변경 범위를 넘어 재실행하지 않았으며 기존 수치를 재사용하지 않는다. JSdom DOM/초점·AbortSignal/객체 URL 대역을 실제 브라우저 배치·inert·저장소 통과로 표시하지 않는다.

**후속**: Task 17의 QR/확인 창/선택 시점 고정은 현재 카드 선택자(`data-slot`, capture-input/upload-input/replace-input)와 전체 MediaSelection/부모 pending을 이용해야 한다. Task 23에서 실제 높이·태블릿·고정 바/초점·좌우 보기 스크롤/화면 낭독기·CORS/카메라/실기기와 보류 기준선 캡처를 확인한다. 미확인 기록을 건드렸다 빈 값으로 돌릴 때 dirty가 남는 기존 방문 동작은 범위 밖으로 유지했다. M07/M08 게이트 불변. Task 14 이후는 Claude 검토까지 대기한다.

#### Task 13 Claude 검토 후 P2·P3 보완 · 2026-10-30 Codex

사용자 전달 Claude 판정은 **보완 후 진행**이다. ④의 QUESTIONNAIRE 제외와 ②의 원본 읽기 전용을 결합하며 기존 제출 사진 품질 기록 화면까지 사라진 P2를 확인했다. 이전 실행 기록의 서버 권한/원본 보존은 유지됐으나 UI 기능 보존은 불충분했다. 당시 품질 기록 버튼 부재를 기대한 검사는 ② 완료 증거로 사용할 수 없으며 이 기록으로 정정한다. 본문/이전 검증 기록은 지우지 않는다.

**P2 — 기존 기능 복구(A안):** P47·D30과 기존 서버 `assess`의 별도 개정 허용을 확인해 기능을 폐지하는 B안을 택하지 않았다. 권한/원본 정책을 새로 정하지 않고 기존 품질 기록의 화면을 ②로 옮긴다. `OriginalAnswers`가 `MediaPanel allowSubmittedAssessment`를 명시하며 기본값은 false다. 일반 `readonlyIds`는 계속 조회만 허용한다. ②에서만 staff 접근·서버 canEdit·READY·표시 중인 제출 ID·QUESTIONNAIRE 출처를 모두 확인한 품질 편집을 연다. 공개 모드나 일반 STAFF 파일에는 이 예외를 적용하지 않는다. 업로드/완료/교체/삭제/슬롯 변경은 기존 `canEdit` 경계를 유지한다.

품질 행동은 같은 잠금(조회/처리 중·오류·disabled·결과 불명·pending), 원래 assessment version/사유, 기존 change→execute 및 이탈 보호를 사용한다. 409/5xx 뒤 같은 요청 재확인, 작성값 재조회 보존, 권한 상실/세션/상담 전환 경계를 검사했다. 서비스/계약/SQL/질문지·방문 편집기는 변경하지 않았다. 원답과 원본 사진은 수정하지 않고 별도 품질 개정만 저장한다. 실제 DB 원자성/감사는 이번 웹 대역 검사 범위가 아니다.

**P3-1 — 접근성 이름:** 카드 행동의 aria-label에 카드 대상(등록 사진은 좌우/발가락 포함)을 붙이고, 좌우 보기 확대/축소/회전/재시도에도 쪽을 포함했다. 보이는 버튼 문구와 클릭 행동은 유지한다. 이후 접근성 역할/이름 기반 테스트는 대상을 포함한 이름을 사용한다. 실제 화면 낭독기 검수는 Task23이다.

**P3-2 — 출처:** `MediaSlotCard`의 출처 문구를 asset.source에 따라 방문 촬영/질문지 사진으로 구분한다. QUESTIONNAIRE에는 등록자 이름이 없을 때 시술자·관리자로 추정하는 문구를 넣지 않는다. ④의 출처 필터는 유지하며 ②는 기존 읽기 목록을 쓴다.

**이번 검증(앞선935건/Claude589건과 합산하지 않음):**
- 관련 검사 RED **9건**: 품질 행동 부재/disabled 표시/409·5xx 경로, ② 실제 연결, 접근성 이름, 출처의 AssertionError. 기존 및 권한 거부 등81건은 이미 통과한 대조다.
- 보완 뒤 관련3파일93건 통과. 원답 영역의 입력 부재 검사를 사진 품질 영역과 구분하고, 업로드·교체·삭제 없음과 품질 기록 동작을 함께 검사했다. 기존 단순 readonlyIds 테스트는 별도 허용 없음 기준으로 보존했다.
- 첫 웹 전체 기본 병렬 실행은 1,018.83초가 기록되며 테스트 타임아웃3건(navigation/ConsultationWorkPanel/FinalReportsPanel), Worker 시작 타임아웃6건으로 실패했다. 원인은 확정하지 않았다. 통과로 계산하거나 코드 AssertionError로 설명하지 않는다.
- 코드/테스트 timeout 변경 없이 `npm run test --workspace @outfoot/web -- --maxWorkers=2`로 재실행: **60파일952건 통과**, 17.08초. 부분/실패 회차와 합산하지 않는다.
- 전체 typecheck, lint --max-warnings=0, 기존 웹·Node 웹 production 빌드 및 번들 비밀값 검사 통과. 기존 500kB 경고 유지. git diff --check·신규 파일 공백 검사 통과.
- 실제 서버/DB/S3·브라우저/실기기·원격·Deno·루트 전체 npm test 미실행. 커밋/푸시·하위 에이전트 없음.

**보완 구현/로컬 검증 완료·Claude 재검토 대기.** Task14 이후는 시작하지 않는다. Task17 QR/업로드 전 확인, Task23 실제 렌더/카메라/화면 낭독기 및 M07/M08 게이트를 유지한다.

#### Task 13 최종 검토 완료 · 2026-10-30

사용자가 전달한 Claude 재검토 판정은 **다음 묶음(Task 14) 진행**이다. P2·P3 모두 해소, 새 결함/회귀 지적 없음으로 보고됐다. ②만 명시적으로 허용한 별도 품질 기록과 원본 변경 금지의 분리, 서버 권한·READY·QUESTIONNAIRE·제출 ID·잠금 조건, 기존 pending/execute·버전·이탈/세션 경계, 접근성 이름과 출처 표시를 확인했다. 설계 ②의 설명 추가는 기존 원본 읽기 전용과 별도 품질 개정을 구분한 것으로 기록하며 새로운 업무 정책으로 취급하지 않는다. 앞선 검토 대기/실패 기록은 당시 이력으로 보존한다.

**Claude 보고 검사(이번 Codex 재실행 아님):** 관련 media/work/app 23파일509건, 웹 전체 기본 병렬 60파일952건(8.15초, Vue 경고0), 전체 typecheck·lint --max-warnings=0·git diff --check 28a66cc·신규 파일 공백 검사 통과. 관련/전체 및 Codex 앞선 결과를 합산하지 않는다. Codex 첫 병렬 실행의 타임아웃은 이 환경에서 재현되지 않았으나 원인은 미확정으로 유지한다. 루트 전체 npm test·빌드/번들·실제 서버/DB/S3·브라우저/실기기·원격은 이 재검토에서 실행하지 않았다. jsdom과 서비스 대역 증거다.

**선택 인계:** 같은 유형·같은 쪽 사진이 여러 장이면 카드 행동 이름이 겹치며 ②의 ‘사진 보기’/‘품질 확인 기록 저장’도 사진별 구분이 없다. Task23 접근성 검수에서 순번 또는 등록시각을 통한 구분을 검토한다. 이번에 수정하거나 실제 화면 낭독기 통과로 기록하지 않는다.

이번 Codex 회차는 전달된 검토 결과의 문서/진행 기록 반영만 수행한다. Task14 이후·커밋/푸시는 시작하지 않는다. Task17 QR/올리기 전 확인·Task23 실제 검수·M07/M08 게이트는 그대로 남는다.

#### Task 13 커밋 전 검증 · 2026-10-30

사용자 커밋 요청에 따라 `28a66cc` 위의 Task13 제품/테스트10파일(수정5·신규5)과 문서9파일을 확인했다. 기존 변경을 보존했으며 Git 제외 진행 기록/로그·설정은 커밋 대상에 넣지 않는다. 제품 코드는 최종 Claude 검토 후 바꾸지 않았다.

- 첫 `npm test`는 샌드박스의 loopback `listen EPERM`으로 API30건·S3 HTTP 대역15건이 실패했다. 웹952건은 통과했지만 이 회차 전체는 실패다. 실제 DB/S3 연결 오류나 앞선 원인 미확정 타임아웃과 섞지 않는다.
- 승인된 권한으로 같은 `npm test` 재실행: **1,722건(Vitest 1,539 + Node183), 실패0**. 웹60파일952건(기본 병렬, 8.13초)은 그 부분이다. 테스트 소유 loopback HTTP 대역/API 자식 프로세스를 사용했으며 기존 서버·DB·실제 S3·원격 환경을 사용한 통합 검증이 아니다. 부분/실패/이전/Claude 수치와 합산하지 않는다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0`, `git diff --check`, 신규5파일 공백 검사 통과. API production 빌드·import 경계·postgres 패치 검사는 전체 테스트에 포함됐다.
- 기존/Node 웹 빌드·산출물 번들 검사는 이번 커밋 회차에서 재실행하지 않았다(제품 코드 변경 없는 앞선 통과 기록 유지). 실제 DB/S3·서버/컨테이너·브라우저/실기기·Deno·원격 검증은 미실행. 테스트 전용 HTTP 프로세스와 구분한다.

Task14 이후는 시작하지 않는다. 다음 요청문은 생성될 Task13 커밋을 기준으로 작성하고, 푸시는 하지 않는다.

### Task 14: ⑤ 분석 단계 재구성

**후속 상태(2026-10-30): Claude 검토 완료·다음 묶음(Task15) 진행 가능.** [최종 검토 기록](#task-14-claude-최종-검토-완료--2026-10-30)을 따른다. 아래 검토 대기는 구현 당시 기록이다.

**현재 구현 기준(2026-10-30):** 아래 예제는 계획 당시 기록이다. 실제 workspace 연결·정확한 버튼 선택자·상태 우선순위와 검증은 이 절 끝의 [Task 14 실행 기록](#task-14-실행-기록--2026-10-30-codex)을 따른다. 구현·로컬 검증 완료, Claude 검토 대기이며 Task 15 이후는 시작하지 않았다.

**Files:**
- Create: `apps/web/src/components/work/AnalysisStep.vue`, `AnalysisStep.test.ts`
- Modify: `apps/web/src/components/work/FootprintJobsPanel.vue`, `AiJobsPanel.vue`, `AiAnalysisStatus.vue`, `FootprintAnalysisStatus.vue`
- Modify: `apps/web/src/components/work/ConsultationWorkPanel.vue:233-234`(분석 탭 렌더 → `AnalysisStep`)

**Interfaces:**
- Consumes: workspace `work`·`steps`(Task 10), `UiEmptyState`
- Produces: `jobStateLabel(status, currentness, fresh): { label: string; tone }` — 한국어 상태(‘현재 입력과 일치’/‘입력 변경됨 · 확정에 사용 불가’/‘실행 중’/‘실패 · 결과 확인 필요’/‘제공 예정(미구성)’/‘최신 여부 확인 필요’)

- [ ] **Step 1: 실패 테스트**

```ts
it("요청 전 확인 → 발도장 → AI 순서이고 버튼 이름이 구분된다", async () => {
  const wrapper = await mountAnalysisStep({ footprint: "NOT_CONFIGURED", ai: "NONE", left: "FILE", right: "NOT_PROVIDED", visitComplete: true });
  const headings = wrapper.findAll("h2").map((h) => h.text());
  expect(headings).toEqual(["요청 전 확인", "발도장 분석", "AI 검토 초안"]);
  expect(wrapper.text()).toContain("오른쪽 발도장 없음");
  expect(wrapper.findAll("button").map((b) => b.text())).toEqual(expect.arrayContaining(["AI 검토 초안 요청"]));
  expect(wrapper.text()).not.toContain("분석 요청");
});
it("미구성은 빈 상태로 보이고 미구성 기록 남기기는 보조 버튼이다", async () => {
  const wrapper = await mountAnalysisStep({ footprint: "NOT_CONFIGURED" });
  const card = wrapper.find('[data-test="footprint-card"]');
  expect(card.text()).toContain("샘플 검증 후 제공 예정");
  expect(card.find(".primary-button").exists()).toBe(false);
  expect(card.find(".secondary-button").text()).toBe("미구성 기록 남기기");
});
it("상태는 한국어로 보이고 SUMMARY_ONLY·버전·CURRENT는 기술 정보 안에만 있다", async () => {
  const wrapper = await mountAnalysisStep({ ai: "SUCCEEDED_CHANGED" });
  const visible = wrapper.find('[data-test="ai-card"]').element.cloneNode(true) as HTMLElement;
  visible.querySelectorAll("details").forEach((d) => d.remove());
  expect(visible.textContent).toContain("입력 변경됨 · 확정에 사용 불가");
  expect(visible.textContent).not.toMatch(/SUMMARY_ONLY|CURRENT|STALE|promptVersion/);
});
```

- [ ] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/work/AnalysisStep.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현** — `AnalysisStep.vue`: ① `h2 “요청 전 확인”` 목록(방문 확인 완료 ✓/!, 왼쪽·오른쪽 발도장 ✓/! + 부족 시 `RouterLink` 해당 단계; “표시 기준이며 요청 가능 여부는 서버가 판단합니다” 보조 문장), ② `FootprintJobsPanel`(`data-test="footprint-card"`), ③ `AiJobsPanel`(`data-test="ai-card"`). 각 패널: 제목을 `h2`로, 대표 버튼 라벨을 `발도장 분석 요청`/`AI 검토 초안 요청`으로, `mockEligible`이 아니고 공급자 미구성이면 `UiEmptyState title="샘플 검증 후 제공 예정"` + 보조 `[미구성 기록 남기기]`(기존 요청 동작 그대로), 이력 `<select>` → 최근 5건 `ol.job-history`(버튼으로 선택, 나머지는 `details “이전 실행 N”`). `AiJobsPanel.vue:108`의 ‘실제 측정 아님’ → ‘실제 AI 분석 아님’. `AiAnalysisStatus.vue:16-17`의 `SUMMARY_ONLY · 버전` 줄과 오류 코드는 `details > summary “기술 정보”` 안으로, 상태 문장은 `jobStateLabel`.
- [ ] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(기존 AI·발도장 패널 요청 유실·재진입·수동 재시도 테스트 포함)
- [ ] **Step 5: 검토 준비**

#### Task 14 실행 기록 — 2026-10-30 Codex

기준 `6299c77`·착수 시 작업 트리 깨끗함. **UI Task 14 구현·로컬 검증 완료 / Claude 검토 대기**이며 실제 공급자 연결 T14가 아니다. Task13 검토 완료와 이전 검사 수치는 이 작업의 실행 증거로 재사용하지 않았다. Task15 이후·커밋·푸시·하위 에이전트·실제 환경 접근 없음.

**구현과 계획 차이**

- `AnalysisStep.vue`는 workspaceKey의 저장 work/steps/stepsLoading와 기존 편집기의 조회 상태를 사용한다. 별도 /work 조회·draft 복사·새 요청 허가 조건은 없다. 순서는 요청 전 확인 → 발도장 → AI이고 부족/미확인 항목은 실제 ③/④로 연결한다. FILE/NOT_PROVIDED/CAPTURE_UNAVAILABLE, 로딩/실패/부분 미확인, 품질 확인 필요를 구분한다.
- 두 패널의 `load/submit/schedule/watch/onUnmounted`와 pending/권한 판단은 그대로다. 이력 표시만 공통 `AnalysisJobHistory.vue`로 분리해 최근5/나머지를 접고 선택 ID와 전체20건의 진행 여부 판정을 보존한다. 과거 작업 선택 뒤 재조회·수동 재시도는 같은 대상 ID를 사용한다. 선택 스타일은 포커스 outline을 덮지 않는다.
- `analysisPresentation.ts`의 공통 helper는 작업 상태를 항상 보존한다. !fresh 또는 비교 불가(null)는 최신 여부 확인 필요가 우선, fresh+STALE는 입력 변경됨·확정에 사용 불가, SUCCEEDED+CURRENT+fresh만 현재 입력과 일치다. 실패/불명/미구성에 성공 표시를 붙이지 않으며 INPUT_INCOMPLETE는 오류 코드 그대로다. workspace 요약 enum을 작업 enum으로 쓰지 않는다.
- 현재 서버 계약에서 fresh 조회의 mockEligible=false는 실제 공급자 미구성 경로이므로 빈 상태+보조 기록 행동을 쓴다. 실패/최초 로딩에서 추정하지 않는다. 향후 실제 공급자 연결 시에는 이 전제를 재검토해야 하며 이번에 계약을 추가하지 않았다. 수동 재시도 확인 중에는 기존 새 요청 버튼의 스타일만 보조로 바꿔 대표 버튼을 하나로 유지한다.
- AI/발도장 결과는 기존 스키마 검증을 유지한다. 합성/mock·오래됨·초안·사용자 오류 설명·안전 거부·근거/한계는 기술 정보 밖에 남기고, 공급자/버전/해시/내부 코드만 details로 접는다. AI 문구는 ‘실제 AI 분석 아님’이다. 발도장 결과 내부 제목은 상위 h2 순서를 위해 h3로 둔다. SUMMARY_ONLY만 요청하며 저장 결과/입력 해시/원본/최종본은 수정하지 않는다.
- 새 `test/analysisJobs.ts`는 실제 계약 parse를 통과하는 합성 저장 결과 fixture다. 실제 공급자 실행 대역이 아니다. 기존 두 JobsPanel 테스트는 변경된 정확한 버튼 이름만 이전하고 요청 본문·호출 수·권한 기대값을 유지했다. 계획의 화면 전체 ‘분석 요청’ 부정 검사는 새 ‘발도장 분석 요청’과 겹치므로 사용하지 않는다. 첫 보조 버튼 대신 정확한 이름으로 조회해 ‘작업 새로고침’과도 구분한다.

**이번 검증**

| 구분 | 실행·결과 | 범위/한계 |
|---|---|---|
| 최초 RED | AnalysisPanels/AnalysisStep: 15 AssertionError, 기존 조건9통과 | 필요한 제목/순서/버튼/이력/메타데이터/조회 실패 표시의 기대값 실패. 모듈/fixture 오류0. 기존 진행 작업 사례의 실패는 새 버튼 이름 부재이며 기존 잠금 결함으로 주장하지 않음 |
| GREEN 및 후속 RED | 최초24통과, 확대7파일97→103통과. 대표 버튼 중복2 AssertionError→스타일 보완 후 통과 | 부분 실행·이전 수치와 합산하지 않음 |
| 추가 경계 | 상태6×현재성3×fresh2, 과거 retryOf·403/5xx 고정 키/버전·409 구분·여섯 번째 RUNNING·poll 실패/재개·안전 거부/출력 오류·실제 편집기 draft/저장값 분리 | 이미 보존된 동작은 새 결함 재현으로 세지 않음. 추가 draft 테스트의 최초 전체 문자열 부정 검사1건은 안내 문구와 겹쳐 첫 상태 행으로 범위를 좁힘(기능 RED 아님) |
| 웹 전체 | `npm run test --workspace @outfoot/web`: **63파일1,032건 통과**, 기본 병렬·9.97초 | jsdom·메모리 라우터/실제 편집기·Pinia·서비스/fetch/timer 대역. 이전1,722/952·중간1,027/1,031·부분·Claude 수치와 합산하지 않음 |
| 타입·린트 | `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과 | 최초 lint의 details 줄바꿈 경고3건은 수정. 최종 경고0 |
| 웹 산출물 | `npm run build`, `npm run web:build-node` 통과. 번들 비밀값 검사 client3/node4파일 통과 | 기존 500kB 청크 경고 유지. 이후 변경은 테스트/문서뿐이며 제품 코드 산출물은 최종 코드 기준 |
| 변경 검사 | `git diff --check` 통과·신규7파일 공백 오류0 | 문서 기록 후 확인. 기존 기록 삭제 없음 |

로그는 Git 밖 `/private/tmp/outfoot-task14-*.log`에 보존하며 검사 설정/timeout/권한 조건을 약화하지 않았다. 임시 HTTP 서버도 이번 웹 검증에서 새로 시작하지 않았다. 제품 변경은 웹 표시/연결뿐이고 services/stores/편집기·workspace·packages/서버/SQL/설정/lockfile은 기준과 동일하다. 루트 전체 npm test·Deno·API/Worker 빌드·Docker·실제 DB/Auth/S3/Worker·브라우저/실기기·원격 검사는 실행하지 않았다.

**인계/완료 범위:** Task15는 기존 확정/개정 권한·CURRENT/STALE/null 의미를 그대로 사용한다. Task17 QR/선택 시 확인 고정, Task23 실제 높이·태블릿·고정 바 가림·초점·화면 낭독기/접힌 이력 조작과 보류 기준선은 미실행이다. Task13의 ② 별도 품질 기록/원본 변경 금지는 웹 전체 회귀로 확인했으며 같은 유형/쪽 사진 이름 중복은 Task23 선택 항목으로 유지한다. D30·O11·P38·원본/개정 불변·미정 임상 기준·M07/M08 승인 게이트는 바뀌지 않았다. Claude 검토를 기다리고 다음 Task를 시작하지 않는다.

#### Task 14 Claude 최종 검토 완료 — 2026-10-30

사용자가 전달한 판정은 **다음 묶음(Task15) 진행**이다. 요청 전 확인/저장값, 상태·현재성·fresh, 미구성/기술 정보, 이력/요청 수명, 권한/원본 보존의 다섯 항목에 확인된 결함·회귀가 없다고 보고했다. 보호 범위와 요청/조회/폴링 수명이 유지되고 진행 작업을 이력20건 전체에서 판단함을 확인했다. 앞선 구현·검사 기록은 보존하고 Claude 검토 대기 상태를 이 기록으로 갱신한다.

**증거 구분:** Claude는 직전 검토에서 웹 전체63파일1,032건(jsdom/서비스 대역), typecheck 오류0·lint 경고0·git diff --check 통과를 직접 확인했다고 보고했다. 동일 요청이 다시 전달된 회차에는 변경 없음만 확인하고 테스트를 재실행하지 않았다. 이 숫자를 Codex의 이전 검사와 합산하거나 이번 기록 작업의 실행 결과로 사용하지 않는다. 루트 전체 npm test·build/번들·API/Worker 빌드·실제 공급자/Worker/DB·서버/브라우저/실기기/원격은 Claude 검토에서 미실행이다.

**선택 P3 인계:** AiAnalysisStatus.vue의 ‘시술자 검토 전 초안’ 안내가 result.draft 없는 실패/미구성/결과 불명에도 보인다. 현재 코드에서 확인했으며 Task15 진행을 막는 항목은 아니다. Task15에서 초안 안내를 result.draft에 맞추는 방식을 검토하고, 합성/mock 출처·미구성/실패/결과 불명·최신성·오류 고지는 그대로 유지한다. 이번 회차에서는 제품 코드를 수정하지 않았다.

이번 Codex 작업은 HEAD6299c77·작업 트리 확인과 문서/진행 기록 갱신뿐이며 테스트/빌드 재실행·커밋/푸시·Task15 구현은 하지 않았다. 실제 높이·초점·화면 낭독기/고정 바 검수는 Task23, M07/M08과 실제 AI 공급자 T14는 별도 미완료 게이트로 유지한다.

#### Task 14 커밋 전 검증 — 2026-10-30

사용자의 커밋 요청으로 현재 트리를 다시 검사했다. 첫 `npm test`는 샌드박스의 loopback `listen EPERM`으로 API30·Storage HTTP 대역15건이 실패했다. 테스트가 소유·종료하는 로컬 HTTP 대역을 허용한 동일 명령 재실행에서 **전체1,802건(Vitest1,619 + Node183) 통과**, 실패0을 확인했다. 웹63파일1,032건은 이 전체 검사의 부분이며 이전·부분·Claude 수치와 합산하지 않는다.

전체 `npm run typecheck`·`npm run lint -- --max-warnings=0`·`git diff --check`·신규7파일 공백 검사를 통과했다. API production 빌드/import 경계/postgres 패치 검사는 이번 npm test에 포함된다. 웹 production 빌드/번들 검사는 제품 코드가 검토 이후 동일하므로 이번 커밋 회차에 반복하지 않았고 앞선 Task14 실행 기록의 증거와 구분한다. 테스트 소유 HTTP 대역 외 기존 서버·DB·실제 S3/Worker·브라우저·실기기·원격을 사용하지 않았다.

커밋 범위는 Task14 코드/테스트15파일(수정8·신규7)과 문서6파일, 총21파일이다. Git 제외 진행 기록·로그·로컬 설정·빌드 산출물은 추가하지 않는다. 선택 P3는 Task15 인계로 남기며 Task15 구현·푸시는 하지 않는다. 아래 실행 당시 ‘커밋 미실행’은 그 회차 기록이다.

---

### Task 15: ⑥ 최종결과 재구성(결론 먼저·조건부 칸·미리보기·확정 대화상자·조회 전용)

**2026-11-01 완료·인계:** **DONE — 최종결과 UI·로컬 회귀 범위.** 사용자 전달 Claude/P3의 ‘다음 묶음 진행’ 판정과 이번 사용자 커밋 요청을 반영해 Task16과 함께 로컬 커밋한다. 코드/테스트는 추가 변경하지 않는다. P3-3 모달 Tab 후보 공통화는 Task23 후속이며 실제 브라우저/인쇄/업무 통합까지 완료로 확대하지 않는다. 아래 현재/대기 표기는 이전 회차 이력이다.

**현재 구현 기준(2026-10-30):** 아래 예제는 계획 당시 기록이다. 실제 계약·모드·CAS와 검증은 이 절 끝의 [Task 15 실행 기록](#task-15-실행-기록--2026-10-30-codex)을 따른다. 구현·로컬 검증 완료, Claude 검토 대기. Task 16 이후는 미착수다.

**후속 상태:** 본 구현은 사용자 전달 Claude 검토에서 ‘다음 묶음 진행(P1/P2 없음)’ 판정을 받았다. 최신 동작과 이번 검사 범위는 절 끝의 [Claude 검토 후 P3 보완](#task-15-claude-검토-후-p3-보완--2026-10-30-codex)을 따른다. P3-1·P3-2 보완 재검토를 기다리며 Task16은 시작하지 않는다. 위 검토 대기 문장은 본 구현 당시 이력이다.

**Files:**
- Modify: `apps/web/src/components/work/FinalReportsPanel.vue`
- Create: `apps/web/src/components/work/finalReportForm.ts`, `finalReportForm.test.ts`
- Test: `apps/web/src/components/work/FinalReportsPanel.test.ts`

**Interfaces:**
- Consumes: `UiChoiceGroup`(Task 6), `UiConfirmDialog`(Task 4), workspace `work`(환자·회차·상담일), Task 3의 `EditContent`
- Produces:
  - `fieldsFor(decision: FinalDecision | null): ReadonlyArray<"summary" | "precautions" | "followUp" | "closureReason" | "sourceRunId" | "direction">`
  - `blockerTarget(reason: FinalReportBlock): { label: string; to: "field" | "visit" | "analysis"; field?: string }`

- [ ] **Step 1: 실패 테스트(규칙)**

```ts
import { describe, expect, it } from "vitest";
import { blockerTarget, fieldsFor } from "./finalReportForm";
describe("최종결과 입력 규칙", () => {
  it("결론별로 필요한 칸만 반환한다", () => {
    expect(fieldsFor(null)).toEqual([]);
    expect(fieldsFor("REFER_MEDICAL")).toEqual(["summary", "precautions", "followUp", "closureReason"]);
    expect(fieldsFor("CARE_PLANNED")).toEqual(["summary", "precautions", "followUp", "sourceRunId", "direction"]);
  });
  it("확정 차단 사유를 해결 위치로 연결한다", () => {
    expect(blockerTarget("SOURCE_STALE")).toMatchObject({ to: "analysis" });
    expect(blockerTarget("REVISION_REASON_REQUIRED")).toMatchObject({ to: "field", field: "revisionReason" });
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/work/finalReportForm.test.ts` / Expected: FAIL

- [ ] **Step 3: 규칙 구현**

```ts
// finalReportForm.ts — 서버 확정 조건을 대신하지 않습니다. 화면에 보일 칸과 안내만 정합니다.
import type { FinalDecision, FinalReportBlock } from "@outfoot/contracts";
type FieldKey = "summary" | "precautions" | "followUp" | "closureReason" | "sourceRunId" | "direction";
export function fieldsFor(decision: FinalDecision | null): readonly FieldKey[] {
  if (decision === null) return [];
  if (decision === "REFER_MEDICAL" || decision === "ON_HOLD") return ["summary", "precautions", "followUp", "closureReason"];
  return ["summary", "precautions", "followUp", "sourceRunId", "direction"];
}
const targets: Record<FinalReportBlock, { label: string; to: "field" | "visit" | "analysis"; field?: string }> = {
  NO_DRAFT: { label: "초안을 먼저 저장해 주세요", to: "field" },
  DRAFT_CONSUMED: { label: "확정된 초안입니다. 새 개정을 작성해 주세요", to: "field" },
  SOURCE_STALE: { label: "입력이 바뀌었습니다. 분석을 다시 확인해 주세요", to: "analysis" },
  AI_REQUIRED: { label: "일반 결론에는 최신 AI 검토 초안이 필요합니다", to: "analysis" },
  AI_UNAVAILABLE: { label: "선택한 AI 결과를 근거로 쓸 수 없습니다", to: "field", field: "sourceRunId" },
  REVIEW_FIELDS_REQUIRED: { label: "고객 요약·주의 안내·추후 확인·사유를 확인해 주세요", to: "field", field: "summary" },
  REVISION_REASON_REQUIRED: { label: "새 개정에는 변경 사유가 필요합니다", to: "field", field: "revisionReason" },
  SYNTHETIC_ONLY: { label: "일반 결론은 승인된 합성 상담에서만 검증합니다", to: "field" },
  MOCK_BLOCKED: { label: "현재 환경에서 mock 근거로 확정할 수 없습니다", to: "analysis" },
  SPECIAL_CLOSURE_CARE_BLOCKED: { label: "의료기관 우선·보류에는 관리 방향을 넣지 않습니다", to: "field", field: "direction" },
  CONSULTATION_NOT_READY: { label: "방문상담 이후 작성할 수 있습니다", to: "visit" },
  SOURCE_CHANGED: { label: "참조 근거가 바뀌었습니다", to: "field", field: "sourceRunId" },
};
export const blockerTarget = (reason: FinalReportBlock) => targets[reason];
```

Task 15 착수 시 `FinalReportBlock` 실제 enum과 대조해 누락 없이 맞춘다(타입 검사가 `Record`로 강제).

- [ ] **Step 4: 실패 테스트(화면)**

```ts
it("관리 방향을 쓴 뒤 의료기관 우선으로 바꾸면 지울지 묻고, 취소하면 결론을 되돌리고, 확인하면 관리 방향을 비운다", async () => {
  const { wrapper, api } = await mountPanel({ draft: savedDraft("CARE_PLANNED", { customer: { summary: "요약", direction: "합성 관리 방향", precautions: "주의", followUpDate: null, followUpReason: "사유" } }), blockingReasons: [] });
  await wrapper.get('[data-test="decision"] input[value="REFER_MEDICAL"]').setValue(true);
  const dialog = bodyGet('[role="alertdialog"]');                                          // 확인 창은 Teleport(R7)
  expect(dialog.text()).toContain("관리 방향 입력을 지울까요?");
  await dialog.get(".secondary-button").trigger("click");
  expect(wrapper.get('[data-test="decision"] input[value="CARE_PLANNED"]').element).toHaveProperty("checked", true);
  await wrapper.get('[data-test="decision"] input[value="REFER_MEDICAL"]').setValue(true);
  await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
  await wrapper.get('[data-test="save"]').trigger("click"); await flushPromises();
  expect(api.saveFinalDraft.mock.calls[0]![1].content.customer.direction).toBe("");
});
it("저장된 초안에 결론과 맞지 않는 관리 방향이 남아 차단되면, 그 값을 보여 주고 바로 지울 수 있다", async () => {
  const { wrapper } = await mountPanel({ draft: savedDraft("REFER_MEDICAL", { customer: { summary: "요약", direction: "남은 관리 방향", precautions: "주의", followUpDate: null, followUpReason: "사유" } }), blockingReasons: ["SPECIAL_CLOSURE_CARE_BLOCKED"] });
  const blocker = wrapper.get('[data-test="blocker-SPECIAL_CLOSURE_CARE_BLOCKED"]');
  expect(blocker.text()).toContain("남은 관리 방향");
  await blocker.get("button").trigger("click");   // ‘관리 방향 지우기’
  expect(wrapper.text()).toContain("저장하지 않은 변경");
});
it("결론을 고르기 전에는 작성 칸이 없고, 의료기관 우선을 고르면 사유 칸이 필수로 나온다", async () => {
  const { wrapper } = await mountPanel({ draft: null, canEdit: true });
  await flushPromises();
  expect(wrapper.find('[data-test="final-fields"] textarea').exists()).toBe(false);
  await wrapper.find('[data-test="decision"] input[value="REFER_MEDICAL"]').setValue(true);
  expect(wrapper.find('[data-field="closureReason"]').text()).toContain("필수");
  expect(wrapper.find('[data-field="direction"]').exists()).toBe(false);
});
it("확정 대화상자에 환자·회차·상담일·결론과 고객 안내 미리보기를 보여 주고 내부 ID는 접어 둔다", async () => {
  const { wrapper } = await mountPanel({ draft: savedDraft("REFER_MEDICAL"), canEdit: true, blockingReasons: [] });
  await flushPromises();
  await wrapper.find('[data-test="finalize"]').trigger("click");
  const dialog = bodyGet('[role="alertdialog"]');
  for (const text of ["합성 환자 다", "1회", "의료기관 우선"]) expect(dialog.text()).toContain(text);
  const visible = dialog.element.cloneNode(true) as HTMLElement;
  visible.querySelectorAll("details").forEach((d) => d.remove());
  expect(visible.textContent).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
});
it("관리자·담당 외 직원에게는 입력 폼 대신 확정본과 담당 시술자 안내만 보인다", async () => {
  const { wrapper } = await mountPanel({ draft: null, canEdit: false, blockingReasons: [] });
  await flushPromises();
  expect(wrapper.find('[data-test="final-fields"]').exists()).toBe(false);
  expect(wrapper.text()).toContain("담당 시술자가 작성·확정합니다");
  expect(wrapper.text()).not.toContain("먼저 초안을 저장해 주세요");
});
```

- [ ] **Step 5: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/work/FinalReportsPanel.test.ts` / Expected: FAIL

- [ ] **Step 6: 화면 구현** — `FinalReportsPanel.vue`를 `canEdit`이 거짓이면 `readonly` 보기(확정본 이력 목록 + 선택 개정 내용 + 고객 안내 인쇄 링크 + “담당 시술자가 작성·확정합니다(관리자 확정 권한은 결정 대기입니다)”)만 렌더. 편집 보기: (1) `UiChoiceGroup variant="card" data-test="decision"` 4택, (2) `div[data-test="final-fields"]` 안에 `fieldsFor(decision)` 칸만 `UiField`로(필수 표시: summary·precautions·followUp·closureReason), 내부 메모는 항상 선택 칸, 개정 중이면 `revisionReason` 필수, (3) `aside.customer-preview`(인쇄물과 같은 순서: 현재 상태 요약·관리 방향·주의 안내·추후 확인. `>=1024px`는 작성 칸 오른쪽 열, `<1024px`(태블릿·휴대폰)는 작성 칸 아래 — DOM 순서는 작성 칸 다음으로 고정하고 CSS 격자만 바꿈, U1), (4) `blockingReasons`를 `blockerTarget`으로 “확정 전 확인할 항목” 목록(필드면 `#final-{field}` 포커스, 단계면 `RouterLink`). 대상 칸이 지금 결론에서 숨겨진 경우(예: `SPECIAL_CLOSURE_CARE_BLOCKED`의 관리 방향)는 링크 대신 남은 값과 `[관리 방향 지우기]`를 그 자리에서 보여 줍니다(`data-test="blocker-{코드}"`). 결론을 의료기관 우선·보류로 바꿀 때 관리 방향에 값이 있으면 `UiConfirmDialog`(“관리 방향 입력을 지울까요?”)로 묻고, 취소하면 이전 결론으로 되돌리며 확인하면 `customer.direction = ""`로 비웁니다(2026-10-18 Codex 지적 6, 서버 규칙 `reports.ts:26`과 일치). (5) `WorkActionBar`: 상태 문장(“초안 저장됨 15:20” 등), 보조 `[초안 저장]`, 대표 `[최종확정 검토…]`(비활성일 때 옆 문장 “저장하지 않은 변경이 있습니다. 먼저 초안을 저장해 주세요.”), (6) 확정은 `UiConfirmDialog tone="primary" confirm-label="검토한 작성본 확정" :confirm-disabled="!reviewed"` + `target`(환자·회차·상담일·결론) + 고객 안내 미리보기 + 체크 + `details “기술 정보”`(참조 AI·입력 버전·프롬프트/지식 버전). 참조 AI 선택지 표시는 `formatDateTime(createdAt) · jobStateLabel(...).label · 합성 mock 여부`.
- [ ] **Step 6a: 화면 상태 구분, 인쇄 제외 안내와 확정 잠금 표시(설계 6절 ⑥·14절, 2026-10-18 Codex 지적 4·5 반영)**

  먼저 편집 화면 상태를 `dirty`와 분리해 정의합니다(`finalReportForm.ts`에 추가, 순수 함수):

```ts
export type FinalPanelMode = "READ_ONLY" | "RECOVERY" | "DRAFT" | "NEW_REVISION" | "LOCKED" | "EMPTY";
export function finalPanelMode(input: { canEdit: boolean; pending: boolean; draft: { consumedBy: string | null } | null; currentRevisionId: string | null; startingRevision: boolean }): FinalPanelMode {
  if (!input.canEdit) return "READ_ONLY";                          // 관리자·담당 외: 확정본 조회만, 새 개정 버튼 없음
  if (input.pending) return "RECOVERY";                            // 결과 불명 요청: 같은 요청으로 확인, 편집 고정
  if (input.draft && input.draft.consumedBy === null) return "DRAFT";   // 저장된 미확정 초안(새 개정 초안 포함)은 이어서 작성
  if (input.startingRevision) return "NEW_REVISION";               // ‘새 개정 작성’을 누른 직후
  if (input.currentRevisionId) return "LOCKED";                    // 확정본만 있음(초안 없음 또는 소비됨)
  return "EMPTY";                                                   // 첫 작성
}
```

  실패 테스트(규칙):

```ts
it.each([
  [{ canEdit: false, pending: false, draft: null, currentRevisionId: "r", startingRevision: false }, "READ_ONLY"],
  [{ canEdit: true, pending: true, draft: null, currentRevisionId: "r", startingRevision: false }, "RECOVERY"],
  [{ canEdit: true, pending: false, draft: { consumedBy: null }, currentRevisionId: "r", startingRevision: false }, "DRAFT"],
  [{ canEdit: true, pending: false, draft: { consumedBy: "r" }, currentRevisionId: "r", startingRevision: false }, "LOCKED"],
  [{ canEdit: true, pending: false, draft: { consumedBy: "r" }, currentRevisionId: "r", startingRevision: true }, "NEW_REVISION"],
  [{ canEdit: true, pending: false, draft: null, currentRevisionId: null, startingRevision: false }, "EMPTY"],
] as const)("%o → %s", (input, mode) => expect(finalPanelMode(input)).toBe(mode));
```

  실패 테스트(화면, 하네스 `mountPanel`·`finalReportFixtures`):

```ts
it("고객 안내 미리보기는 제외 항목을 밝히고, 고객용 주의 안내는 보이되 내부 메모·주의 후보·AI 원본은 없다", async () => {
  const { wrapper } = await mountPanel({ draft: savedDraft("REFER_MEDICAL", { internalConclusion: "내부 합성 메모" }), blockingReasons: [] });
  const preview = wrapper.get(".customer-preview");
  expect(preview.text()).toContain("고객 안내에는 주의 후보 목록·내부 메모·AI 원본이 들어가지 않습니다");
  expect(preview.text()).toContain("합성 고객 주의 안내");          // 고객용 주의 안내는 인쇄 대상
  expect(preview.text()).not.toContain("내부 합성 메모");
  expect(preview.find('[data-test="safety-list"]').exists()).toBe(false);
  expect(preview.text()).not.toMatch(/SUMMARY_ONLY|합성 AI 초안 요약/);
});
it("확정본만 있으면 '확정 r2'로 잠그고 새 개정 작성만 안내한다", async () => {
  const { wrapper } = await mountPanel({ ...withRevisions(2), draft: savedDraft("REFER_MEDICAL", {}, { version: 2, consumedBy: revision(2).id }), blockingReasons: ["DRAFT_CONSUMED"] });
  expect(wrapper.text()).toContain("확정 r2");
  expect(wrapper.text()).toContain("바꾸려면 새 개정을 작성합니다");
  expect(wrapper.find('[data-test="final-fields"] textarea').exists()).toBe(false);
});
it("저장된 새 개정 초안이 있으면 잠그지 않고 그 초안으로 이어서 작성한다(확정본 내용으로 덮지 않음)", async () => {
  const { wrapper } = await mountPanel({ ...withRevisions(2), draft: savedDraft("REFER_MEDICAL", { customer: { summary: "저장된 개정 초안", direction: "", precautions: "합성 고객 주의 안내", followUpDate: null, followUpReason: "합성 추후 확인 사유" }, revisionReason: "합성 개정 사유" }, { version: 3, baseRevisionId: revision(2).id }), blockingReasons: [] });
  expect(wrapper.text()).not.toContain("바꾸려면 새 개정을 작성합니다");
  expect((wrapper.get('[data-test="summary"]').element as HTMLTextAreaElement).value).toBe("저장된 개정 초안");
  expect(wrapper.find('button[data-test="new-revision"]').exists()).toBe(false);
});
it("관리자·담당 외 직원에게는 새 개정 버튼도 없다", async () => {
  const { wrapper } = await mountPanel({ ...withRevisions(1), canEdit: false, blockingReasons: [] });
  expect(wrapper.find('button[data-test="new-revision"]').exists()).toBe(false);
  expect(wrapper.text()).toContain("담당 시술자가 작성·확정합니다");
});
it("결과 불명 요청이 있으면 잠금 화면이 아니라 같은 요청으로 확인을 보인다", async () => {
  vi.mocked(saveFinalDraft).mockRejectedValue(new Error("network"));
  const { wrapper } = await mountPanel({ ...withRevisions(1), draft: savedDraft("REFER_MEDICAL", {}, { version: 2, baseRevisionId: revision(1).id }), blockingReasons: [] });
  await wrapper.get('[data-test="summary"]').setValue("응답 유실 초안");
  await wrapper.get('[data-test="save"]').trigger("click"); await flushPromises();
  expect(wrapper.find('[data-test="recover"]').exists()).toBe(true);
  expect(wrapper.text()).not.toContain("바꾸려면 새 개정을 작성합니다");
});
```

  구현:
  - `FinalReportsPanel.vue`에 `startingRevision = ref(false)`, `mode = computed(() => finalPanelMode({ canEdit: data.value?.canEdit ?? false, pending: !!pending.value, draft: data.value?.draft ?? null, currentRevisionId: data.value?.currentRevisionId ?? null, startingRevision: startingRevision.value }))`를 둡니다. 잠금 판단에 `dirty`를 쓰지 않습니다.
  - `startRevision()`은 `mode === "LOCKED"`일 때만 동작하고 `startingRevision = true` + 확정본 내용 복사(현행 동작)를 합니다. 미소비 초안이 있으면(`DRAFT`) 버튼 자체를 보이지 않습니다. `resetEdit()`의 초안 우선 복원(`draft?.content ?? revisions[0]?.content`)은 유지합니다. 상담·세션 변경 watch와 저장 성공 뒤에는 `startingRevision = false`로 돌립니다.
  - `LOCKED`: 작성 칸 대신 “현재 확정본 · 확정 r{n} · {확정자} · {확정 시각}” + “바꾸려면 새 개정을 작성합니다” + `button.secondary-button[data-test="new-revision"]`.
  - `READ_ONLY`: 확정본 이력과 안내만(새 개정 버튼 없음).
  - `RECOVERY`: 기존 `[같은 요청으로 결과 확인]`과 고정된 편집 값.
  - `aside.customer-preview` 첫 줄: “고객 안내에는 주의 후보 목록·내부 메모·AI 원본이 들어가지 않습니다”. 고객용 주의 안내(`customer.precautions`)는 미리보기와 인쇄 모두에 나옵니다. 합성/mock·이전 개정·입력 변경 표시는 미리보기·인쇄에서 그대로 유지합니다.
  - 단계 목록 상태 글자(Task 10 `stepStatusText`)는 `inputCurrentness`에 따라 ‘확정 r{revision}’ / ‘확정 r{revision} · 현재 입력과 다름’ / ‘확정 r{revision} · 최신성 확인 불가’를 구분합니다. 개정 누락은 ‘확인 불가’이며 조회 시점의 안내가 저장·확정 API의 재검사를 대신하지 않습니다. [Task 10 검토 F6 보완 기록](#검토-f1f8-보완-기록--2026-10-27-codex)을 유지합니다.

- [ ] **Step 7: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(기존 저장·확정·응답 유실·이전 개정·인쇄 테스트 포함)
- [ ] **Step 8: 검토 준비**

#### Task 15 실행 기록 — 2026-10-30 (Codex)

**기준 `9870062`, 착수 시 작업 트리 깨끗함. UI Task 15 구현·로컬 검증 완료 / Claude 검토 대기.** 기존 최종본 업무 T15의 서버 기능을 새로 구현한 것이 아니다. Task16 이후·커밋/푸시·하위 에이전트·실제 환경은 실행하지 않았다.

| 요구사항 | 실제 구현·계획과의 차이 | 검증·후속 책임 |
|---|---|---|
| 결론과 작성 칸 | `finalReportForm.ts`가 실제 결정4개·차단12개를 표시/이동에만 매핑한다. null 기본값, UiChoiceGroup/UiField, 날짜 또는 미정 사유, 별도 종결 사유·내부 메모·개정 사유. 결론 전환 확인은 편집 방향만 비우고 저장하지 않는다. 숨겨진 기존 방향은 명시적으로 정리하고, 특별 종결의 기존 AI 참조/오류는 닫힌 details에서 확인·해제할 수 있다. | 네 결론·필수 표시·값 보존·전환 취소/확인·초점/ID 검사. 임상/필수 서버 기준은 변경하지 않음. |
| 화면 모드 | READ_ONLY/RECOVERY/DRAFT/NEW_REVISION/LOCKED/EMPTY를 dirty와 분리했다. 미소비 초안 우선, 새 개정은 LOCKED에서만 시작. 예제의 `revisions[0]` 대신 `currentRevisionId`의 개정만 복사하며 누락 시 시작을 막는다. 이력의 선택 ID는 기존처럼 유지한다. | 조회 전용 행동 부재·저장 초안 우선·현재/과거 ID 분리·새 개정 저장/확정 성공·실패 검사. 서버 canEdit 외 역할 판단 없음(O11). |
| 미리보기·확정 검토 | 새 `FinalCustomerPreview.vue`는 customer만 받는다. 편집 미리보기, 저장 초안의 UiConfirmDialog, 선택 확정 개정의 내용은 분리한다. 작성 칸 뒤 DOM, `width >= 1024px` 오른쪽·그 미만 아래. 모달 대상은 같은 상담 workspace 저장값만 사용하고 없으면 확인 불가. 내부 메모는 고객 미리보기에 넣지 않고 확정 검토의 별도 내부 문장으로 유지한다. | 고객 주의 포함/내부 제외·과거 identity/인쇄 URL·저장 초안과 CAS·체크/busy/세션/언마운트 검사. 실제 인쇄 DTO·FinalReportPrint·인쇄 CSS는 그대로. 실제 높이/태블릿/초점/낭독기/PDF는 Task23. |
| 요청 수명 | 기존 `load/send`·services·store를 재사용하며 본문/키/409/권한 오류/세대 처리를 복제하지 않는다. 모드에 따른 신규 쓰기 잠금과 저장 성공 후 startingRevision 정리만 더했다. pending은 권한/잠금 화면과 무관하게 복구를 노출한다. 조회 중 pending 입력은 덮지 않고, 같은 로그인 재진입의 SAVE는 보관한 본문/CAS를 표시한다. | SAVE/FINALIZE 응답 유실·동일 요청 재확인·403 후 pending 유지·409·재진입/세션/늦은 응답 검사. 기존 선택자만 변경했고 본문/호출 수 검증은 보존했다. |
| 검토 대상과 CAS 일치 | 편집 중 재조회 후 입력만 원래대로 되돌리면 dirty=false이지만 현재 응답 초안과 보존 CAS가 다를 수 있다. 검토 창을 열기 전 version/draftVersion/baseRevisionId가 그 초안과 일치하는지 확인하고, 불일치는 명시적 재조회를 안내한다. CAS를 새 값으로 몰래 바꾸지 않는다. | 기대값 RED1→GREEN. 서버 확정 조건을 새로 정한 것이 아니라 보여 주는 대상과 보내는 요청의 일치 보호. |
| 기술 정보·모달 | 해시/버전/근거 ID는 details, mock/오래됨/실패/안전 거부는 밖에 유지한다. `UiConfirmDialog`의 Tab 순환 후보에 `details > summary`를 추가해 접힘 제목도 읽을 수 있게 했다. busy의 Esc/취소/확인 차단, 최상위 층/inert/초점 복귀는 유지. | 공통 모달 RED1(checkbox 대신 summary로 순환해야 함)→GREEN. 조작 요소가 없는 기존 busy 사례와 기술 정보만 읽는 busy 사례를 구분. jsdom의 이벤트/초점 검사이며 실제 Tab/inert는 Task23. |
| Task14 선택 P3 | AiAnalysisStatus의 초안 안내는 result.draft가 있을 때만 표시. mock 안내는 결과 출처 고지로 유지하고 STALE 문구는 ‘이 결과’로 정리. | FAILED/NOT_CONFIGURED/OUTCOME_UNKNOWN 3사례 포함. 저장 결과/계약 변경 없음. |

**실행 경과와 검증:** 기존 컴포넌트 대상으로 기대값 RED10(화면7+초안 없는 AI3)을 먼저 확인했다. helper 모듈 없음이나 fixture 오류를 RED로 세지 않았다. 새 개정 저장 성공 후 조회 실패의 화면 상태 RED1, 기술 정보 Tab RED1, 저장 초안/CAS 일치 RED1을 추가했다. 계획의 가상 `mountPanel/savedDraft`를 그대로 실행하지 않고 실제 계약 schema를 통과하는 `test/finalReports.ts`와 실제 Pinia/라우터/모달을 썼다. source AI 테스트를 처음 추가할 때 job/result 오류 코드가 달라 schema 오류가 났으며 fixture를 맞췄다(기능 RED 아님). 확정 뒤 이력 선택이 자동 변경된다는 가정, 세션 종료의 동기 watch 중 조회 횟수 가정도 기준 구현과 대조해 바로잡았다. 늦은 응답 뒤 추가 조회/changed가 없음을 직접 확인하며, 기존 상태 의미를 바꾸지 않았다.

최종 실행은 **웹 전체 65파일 1,077건**, 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0`, `npm run build`, `npm run web:build-node`와 내장 번들 비밀값 검사(client3/node4파일) 통과. Vue 경고0, 기존 500kB 청크 경고는 유지. 중간 전체 실행의 fixture 오류1건과 린트 줄바꿈/들여쓰기 경고를 수정한 뒤 같은 검사를 통과했다. 이전 1,032건/1,802건·부분/Claude 결과와 합산하지 않는다. `git diff --check`·신규 파일 공백 검사 결과는 종료 기록으로 남긴다.

**불변/미실행:** packages/서버 계약·SQL·서비스·스토어·workspace/방문 편집기·media·FinalReportPrint·lockfile 변경 없음. D30/O11/P38, 원본/개정 불변, ② 품질 기록과 원본 변경 금지, 합성/mock, SUMMARY_ONLY, 미정 임상 정책·14절 미승인 제안·M07/M08 게이트 유지. 루트 전체 npm test·API/Worker/Deno·실제 DB/Auth/S3/Worker/분석·기존 서버/컨테이너·브라우저/실기기/PDF/원격은 미실행. 이번 결과는 jsdom·서비스/인증 대역과 정적 빌드이며 실제 확정/임상 승인/운영 준비가 아니다. Task23 기준선 캡처·실제 높이/고정 바 가림/1024px 경계/초점·낭독기, Task13 선택 접근성 잔여·Task17 인계는 그대로 남긴다. Task16은 시작하지 않고 Claude 검토를 기다린다.

---

#### Task 15 Claude 검토 후 P3 보완 — 2026-10-30 (Codex)

**기준 `9870062` + 검토된 미커밋 Task15 작업 트리 보존.** 사용자 전달 Claude 본 구현 판정은 ‘다음 묶음 진행(P1/P2 없음)’이다. 아래는 그 뒤 요청한 작은 보완이며 본 구현 기록/검사 수치를 덮어쓰지 않는다. **P3-1·P3-2 구현·로컬 검증 완료 / Claude 재검토 대기**, Task16 이후는 미착수다.

| 항목 | 이번 선택·실제 변경 | 보호 범위·후속 |
|---|---|---|
| P3-1 남은 종결 사유 | 결론 전환 시 추가 확인 창 대신 ‘남은 종결 사유 확인’·값·‘종결 사유 지우기’를 제공한다. 일반 결론으로 바꿔도 값을 자동 삭제하지 않고, 명시적으로 지울 때 편집값만 비운다. 다시 특별 종결로 돌아오면 지우지 않은 값은 유지된다. 확정 검토의 별도 사유 줄은 **저장된 초안의** 특별 종결 여부로 표시한다. | `writable` 잠금 유지, 자동 저장 없음. 특별 종결의 필수 표시/`REVIEW_FIELDS_REQUIRED`와 서버 계약은 그대로. 일반 결론의 기존 사유를 새 서버 오류로 만들지 않는다. |
| P3-2 결과 확인 행동 | RECOVERY는 기존 WorkActionBar에 대표 ‘같은 요청으로 결과 확인’ 하나만 두고 저장/확정/편집 취소 슬롯과 위쪽 중복 복구 버튼을 숨긴다. 상태는 ‘저장 결과 확인 필요’. 기존 `send(true)`를 호출한다. | READ_ONLY + pending과 첫 조회 실패 등 작성 화면이 없는 경우는 **바 없이 화면 안의 대표 복구 버튼**을 유지한다. 본 구현의 LOCKED/READ_ONLY 배치를 보존한 선택이며 Task10 표의 비편집 바를 추가하지 않는다. 403은 보관 요청을 버릴 근거로 사용하지 않는다. |
| 요청 수명 | 이번 회차 시작의 `load/send` 본문과 세션/watch/언마운트 처리는 바이트 단위로 동일하다. 바뀐 것은 표시와 명시적 편집값 정리 함수다. | SAVE/FINALIZE 각각 기존 본문·키·version/draftVersion/baseRevisionId로만 재확인, busy 중복 차단. services/stores/workspace/FinalReportPrint·계약·SQL 변경 없음. |
| P3-3 선택 사항 | 이번에는 모달 코드를 수정하지 않는다. Task23에서 UiDialog/UiSidePanel/UiConfirmDialog의 Tab 후보를 함께 점검하고, 중첩된 닫힌 details 안의 숨겨진 요소와 summary를 제외하는 기준을 정리한다. | summary 접근성, 최상위 층만 키 처리, busy/취소 제한, 초점 복귀 회귀를 함께 검사할 후속 항목. 현재 공통 구현이 통일됐다고 기록하지 않으며 실제 브라우저 확인도 미실행이다. |

**RED/GREEN 구분:** 실제 패널·Pinia·라우터·모달 하네스에 8사례를 추가했다. 보완 전 35사례 중 **기대값 실패 5건/통과 30건**을 확인했다. 실패는 남은 사유 안내1, 일반 결론 확정 창의 사유 노출2, SAVE/FINALIZE 바 구성2다. 추가 사례 중 특별 종결로 복귀할 때 값/필수/차단 안내 유지2와 특별 종결 확정 창의 사유 유지1은 **이미 통과하던 보호 3건**이다. 모듈/fixture/선택자 오류를 기능 RED에 합산하지 않았다.

보완 뒤 관련 첫 실행은 **439통과/1실패**였다. 기존 더블클릭 테스트가 첫 클릭 뒤 RECOVERY에서 사라진 저장 버튼을 다시 찾은 선택자 실패로, 같은 버튼 참조에 연속 클릭을 보내도록만 바꿨다. 요청1회와 같은 키/본문 재확인 기대값은 유지했다. 관련 재실행 **27파일 440건 통과**, 웹 전체 **65파일 1,085건 통과(기본 병렬)**, 전체 `npm run typecheck`·`npm run lint -- --max-warnings=0` 통과. 부분440건·이전1077건·Claude 검사 결과를 합산하지 않는다. 최종 diff/신규 파일 공백 및 범위 확인은 진행 기록에 남긴다.

**검사 명령:** `npm run test --workspace @outfoot/web -- src/components/work/FinalReportsReview.test.ts`로 RED를 확인하고 P3별 부분 GREEN 후, `npm run test --workspace @outfoot/web -- src/components/work src/components/workspace src/components/ui src/components/media`, `npm run test --workspace @outfoot/web`, 위 타입/린트를 실행했다. 로그는 `/private/tmp/outfoot-task15-p3-{red,related-green,web,types-final,lint-final}.log`다. 서비스 대역·jsdom이며 실제 요청/확정/권한 통합 성공이 아니다.

**이번 미실행:** 루트 전체 테스트·웹/Node 웹/번들/API/Worker 빌드·Deno, DB/Auth/S3/분석·기존 서버/컨테이너·브라우저/실기기/인쇄·원격. 본 구현의 이전 빌드 통과를 이번 결과로 사용하지 않는다. 커밋/푸시·패키지 설치·하위 에이전트 없음. D30/O11/P38·원본/개정·결과 불명·합성/mock·미정 정책·M07/M08 게이트 유지. Claude 재검토를 기다리며 Task16을 시작하지 않는다.

---

### Task 16: API — 내 작업함 건수와 묶음 목록

**2026-11-01 완료·인계:** **DONE — 구현·단위/회귀 및 합성 실제 PostgreSQL4/4 검증 범위.** 실제 실행·기록 대조 뒤 사용자가 커밋·다음 작업 요청문 작성을 지시했다. [완료·커밋 인계 기록](#task-1516-완료커밋-인계--2026-11-01-codex)을 따른다. Task17은 요청문만 작성하며 미착수, M07/M08 게이트 유지. 아래 최신/현재/검토 대기 표기는 각 회차 이력이다.

**2026-11-01 요청2 결과 파일 보존 후 최신:** **실제 SQL4/4 통과·실행 기록 검토 대기.** 기존 M02A A안 한 회차에서 상담 마이크로초 페이지와 최신 링크까지 확인했고 소유 정리/잠금 해제·파일0·DB 표식 기관0·최종 정상 정지를 확인했다. [이번 실행 기록](#task-16-실제-postgresql-검사-재실행-기록a안실행-결과-파일-보존-후--2026-11-01-codex). Task16 DONE과 Task15/16 커밋은 사용자 결정이며 아래 최신/현재 표기는 각 이전 회차의 이력이다.

**2026-11-01 요청2 보완 최신:** 재개 전 선행 확인을 제거하고 pg:up을 호출했으나 도구 응답 잘림으로 완료 결과를 확보하지 못해 중단했다. pg:stop exit0·최종 exited/running=false/exit0·파일 기록0을 확인했다. 실제4건/DB 잔여 COUNT는 미실행이다. [보완 실행 기록](#task-16-실제-postgresql-검사-재실행-기록a안재개-전-선행-확인-제거-후--2026-11-01-codex). 실행 기록 검토와 별도 재실행 결정 대기이며 아래는 이전 회차 이력이다.

**2026-11-01 요청2 최신:** 재개 전 대상 확인에서 TARGET_MISMATCH로 중단, pg:up/UI16 실제 검사는 미실행. [요청2 실행 기록](#task-16-실제-postgresql-검사-재실행-기록a안요청-1-보완-후--2026-11-01-codex). 이전 실제 PASS2/4는 그대로이며 실행 절차 Claude 검토 대기다. 아래 날짜별 상태는 해당 회차의 기록이다.

**2026-11-01 요청1 최신:** 커서 마이크로초 손실의 제품 SQL 보완·DB 없는 검증 완료 / Claude 검토 대기 / 실제 DB 미재확인. [요청1 근거·감사·검증](#task-16-요청-1--커서-마이크로초-손실-보완db-실행-없음--2026-11-01-codex). 아래 날짜별 기록·계획은 보존하며, 실제 DB 증거는 마지막 A안의 PASS2/4다.

**2026-10-30 현재:** 구현·단위/회귀 검사 완료, **실제 DB 검증 미실행 / Claude 검토 대기**. 아래 예제/체크리스트는 원래 계획이며, 실제 대상·검사 범위·차이는 절 끝의 [실행 기록](#task-16-실행-기록--2026-10-30-codex)을 우선합니다. Task17 이후는 시작하지 않았습니다.

**Files:**
- Create: `packages/contracts/src/workQueue.ts`, `workQueue.test.ts`
- Modify: `packages/contracts/src/index.ts`(export, `consultationSearchRequestSchema`에 `queue` 추가)
- Modify: `packages/api-core/src/ports.ts:283-294,348-355`(`ConsultationSearchFilter.queue`, `ConsultationStore.queueCounts`)
- Modify: `packages/api-core/src/modules/consultations/consultations.ts`(search에 queue, `queueSummary` 메서드), `routes.ts`(경로), `consultations.test.ts`
- Modify: `supabase/functions/api/database.ts`(SQL 원본, Node 어댑터가 재수출 — Task 0의 `CONSULTATION_SQL`)와 기존 PostgreSQL 통합 검사
- Create: `apps/web/src/services/workQueue.ts`

**Interfaces:**
- Produces:

```ts
// packages/contracts/src/workQueue.ts
import { z } from "zod";
import type { ConsultationStatus, QuestionnaireLinkState } from "./index.ts";
export const workQueueKeySchema = z.enum(["LINK_NEEDED", "AWAITING_QUESTIONNAIRE", "READY_FOR_VISIT", "IN_VISIT", "ANALYSIS_REVIEW"]);
export type WorkQueueKey = z.infer<typeof workQueueKeySchema>;
/** 서버 SQL과 같은 규칙입니다. 종결은 작업함에 넣지 않습니다(null). */
export function workQueueOf(status: ConsultationStatus, linkState: QuestionnaireLinkState | null): WorkQueueKey | null {
  if (status === "FINALIZED") return null;
  if (status === "ANALYSIS_REVIEW") return "ANALYSIS_REVIEW";
  if (status === "IN_VISIT") return "IN_VISIT";
  if (status === "QUESTIONNAIRE" && linkState === "SUBMITTED") return "READY_FOR_VISIT";
  if (status === "QUESTIONNAIRE" && linkState === "ACTIVE") return "AWAITING_QUESTIONNAIRE";
  return "LINK_NEEDED";
}
export const workQueueSummaryRequestSchema = z.strictObject({ scope: z.enum(["MINE", "ORGANIZATION"]) });
export const workQueueSummarySchema = z.strictObject({ scope: z.enum(["MINE", "ORGANIZATION"]), counts: z.record(workQueueKeySchema, z.int().nonnegative()), total: z.int().nonnegative() });
export type WorkQueueSummary = z.infer<typeof workQueueSummarySchema>;
```

  경로: `POST /consultations/queue-summary` 본문 `{ scope }`(직원, 관리자·시술자 모두. 기관은 요청자 기관, `MINE`은 요청자 담당). 목록은 기존 `POST /consultations/search`에 `queue?: WorkQueueKey` 추가.
  포트: `ConsultationStore.queueCounts(organizationId: string, practitionerId: string | null): Promise<Record<WorkQueueKey, number>>`

- [ ] **Step 1: 실패 테스트(규칙)**

```ts
import { describe, expect, it } from "vitest";
import { workQueueOf } from "./workQueue.ts";
describe("작업함 묶음", () => {
  it.each([
    ["INTAKE", null, "LINK_NEEDED"], ["QUESTIONNAIRE", "EXPIRED", "LINK_NEEDED"], ["QUESTIONNAIRE", "REVOKED", "LINK_NEEDED"],
    ["QUESTIONNAIRE", "ACTIVE", "AWAITING_QUESTIONNAIRE"], ["QUESTIONNAIRE", "SUBMITTED", "READY_FOR_VISIT"],
    ["IN_VISIT", "SUBMITTED", "IN_VISIT"], ["ANALYSIS_REVIEW", "SUBMITTED", "ANALYSIS_REVIEW"], ["FINALIZED", "SUBMITTED", null],
  ] as const)("%s/%s → %s", (status, link, key) => expect(workQueueOf(status, link)).toBe(key));
});
```

- [ ] **Step 2: 실패 확인 → 구현 → 통과** — Run: `npm run test --workspace @outfoot/contracts -- src/workQueue.test.ts` (FAIL → 위 코드 추가 → PASS)

- [ ] **Step 3: 실패 테스트(서비스)**

```ts
// consultations.test.ts 추가
it("작업함 요약은 요청자 기관에서 MINE이면 요청자 담당만 센다", async () => {
  const store = fakeStore({ queueCounts: vi.fn(async () => ({ LINK_NEEDED: 1, AWAITING_QUESTIONNAIRE: 4, READY_FOR_VISIT: 3, IN_VISIT: 2, ANALYSIS_REVIEW: 2 })) });
  const service = createConsultationService({ store, phone });
  const result = await service.queueSummary(practitioner, { scope: "MINE" });
  expect(store.queueCounts).toHaveBeenCalledWith(practitioner.organizationId, practitioner.appUserId);
  expect(result).toEqual({ scope: "MINE", counts: { LINK_NEEDED: 1, AWAITING_QUESTIONNAIRE: 4, READY_FOR_VISIT: 3, IN_VISIT: 2, ANALYSIS_REVIEW: 2 }, total: 12 });
});
it("작업함 요약 본문은 scope만 받고 기관 ID 등 다른 값은 거부한다", async () => {
  const service = createConsultationService({ store: fakeStore(), phone });
  await expect(service.queueSummary(practitioner, { scope: "MINE", organizationId: "x" })).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
});
it("검색의 queue 조건은 저장소 필터로 그대로 전달한다", async () => {
  const store = fakeStore();
  await createConsultationService({ store, phone }).search(practitioner, { queue: "READY_FOR_VISIT", assignee: "MINE" });
  expect(store.search).toHaveBeenCalledWith(expect.objectContaining({ queue: "READY_FOR_VISIT", practitionerId: practitioner.appUserId }));
});
```

- [ ] **Step 4: 실패 확인** — Run: `npm run test --workspace @outfoot/api-core -- src/modules/consultations` / Expected: FAIL

- [ ] **Step 5: 서비스·경로 구현**

```ts
// consultations.ts — ConsultationService에 추가
queueSummary(principal: StaffPrincipal, body: unknown): Promise<WorkQueueSummary>;
// 구현
async queueSummary(principal, body) {
  const input = parseBody(workQueueSummaryRequestSchema, body ?? {});
  const counts = await deps.store.queueCounts(principal.organizationId, input.scope === "MINE" ? principal.appUserId : null);
  return { scope: input.scope, counts, total: Object.values(counts).reduce((sum, value) => sum + value, 0) };
},
// search 안: if (input.queue) filter.queue = input.queue;
```

```ts
// routes.ts — consultationRoutes에 추가
{
  name: "consultations.queueSummary", method: "POST", path: "/consultations/queue-summary", access: "staff",
  handle: async ({ principal, services, readJson }) => ({ status: 200, body: { data: await consultations(services).queueSummary(principal, await readJson()) } }),
},
```

`ports.ts`: `ConsultationSearchFilter`에 `queue?: WorkQueueKey`, `ConsultationStore`에 `queueCounts`. `app.test.ts` 경로 목록 고정값 갱신.

- [ ] **Step 6: 실패 테스트(어댑터 SQL)** — `supabase/functions/api/database.ts`를 쓰는 기존 PostgreSQL 통합 검사(전환 후 README의 DB 검사 명령)에 다음 자료를 **서로 겹치지 않게** 구성합니다(재검토 F6).
  - 정상 자료(요청자 담당, 기관 A): 5묶음 각 1건 — INTAKE(링크 없음)·QUESTIONNAIRE+ACTIVE·QUESTIONNAIRE+SUBMITTED·IN_VISIT·ANALYSIS_REVIEW. 링크 경계 2건 추가: QUESTIONNAIRE+EXPIRED, QUESTIONNAIRE+REVOKED(둘 다 LINK_NEEDED). 링크가 여러 개인 상담 1건(오래된 SUBMITTED + 최신 ACTIVE → AWAITING_QUESTIONNAIRE, 최신 기준 확인).
  - 제외 자료(각각 별도 상담): 요청자 담당 FINALIZED 1건, 요청자 담당 논리삭제 1건, 다른 담당 IN_VISIT 1건, 기관 B의 IN_VISIT 1건.
  - 기대: `queueCounts(A, me)` = LINK_NEEDED 3·AWAITING_QUESTIONNAIRE 2·READY_FOR_VISIT 1·IN_VISIT 1·ANALYSIS_REVIEW 1. `queueCounts(A, null)` = 위와 같되 IN_VISIT 2(다른 담당 포함). 종결·삭제·기관 B는 어느 경우에도 0. `search({ queue: "READY_FOR_VISIT", assignee: "MINE" })`는 정확히 그 1건. `workQueueOf`의 계약 테스트 표와 같은 기대값을 씁니다.

- [ ] **Step 7: SQL 구현(2026-10-18 Codex 지적 10)** — SQL 원본은 `supabase/functions/api/database.ts` 하나입니다(Node 어댑터 `packages/server-adapters/src/postgres/stores.ts`가 재수출). 새 사본을 만들지 않고 이 파일 안에서 확장합니다.

  1. 기존 검색 쿼리(`database.ts` 약 407행)의 최근 링크 lateral 조인을 **그대로** 공용 SQL 조각으로 뺍니다: `where l.organization_id = c.organization_id and l.consultation_id = c.id order by l.created_at desc, l.id desc limit 1`, 만료는 `(l.expires_at <= clock_timestamp())`. (계획 이전 초안의 `issued_at`·`now()`는 쓰지 않습니다 — 실제 열이 아니거나 기존과 다른 시각 기준.)
  2. 같은 파일에 링크 상태와 작업함 묶음 SQL 식을 함수로 둡니다. 링크 상태의 우선순위(제출 > 폐기 > 만료 > 활성)는 `packages/api-core/src/modules/consultations/access.ts:24`의 `questionnaireLinkState()`(제출 > 폐기 > 만료 > 사용 가능)와 **같은 순서**입니다(2026-10-18 재검토에서 일치 확인). 착수 시 다시 대조하고, 다르면 그 함수의 순서를 따릅니다.

```ts
// supabase/functions/api/database.ts — 검색·건수 공용
const linkStateSql = (tx: Transaction) => tx`case when ll.submitted_at is not null then 'SUBMITTED' when ll.revoked_at is not null then 'REVOKED' when ll.expired then 'EXPIRED' when ll.id is not null then 'ACTIVE' else null end`;
const workQueueSql = (tx: Transaction) => tx`case
  when c.status = 'ANALYSIS_REVIEW' then 'ANALYSIS_REVIEW'
  when c.status = 'IN_VISIT' then 'IN_VISIT'
  when c.status = 'QUESTIONNAIRE' and (${linkStateSql(tx)}) = 'SUBMITTED' then 'READY_FOR_VISIT'
  when c.status = 'QUESTIONNAIRE' and (${linkStateSql(tx)}) = 'ACTIVE' then 'AWAITING_QUESTIONNAIRE'
  else 'LINK_NEEDED' end`;
```

  3. 검색의 `queue` 조건은 기존 `where` 조립에 `and c.status <> 'FINALIZED' and (${workQueueSql(tx)}) = ${filter.queue}`를 더합니다(정렬·커서·기관 조건 `c.organization_id = ${organizationId}`·`c.deleted_at is null`은 기존 그대로).
  4. `queueCounts`는 같은 `from consultations c … left join lateral (최근 링크) ll on true` 구성으로 `where c.organization_id = ${organizationId}::uuid and c.deleted_at is null and c.status <> 'FINALIZED' and (${practitionerId}::uuid is null or c.practitioner_id = ${practitionerId}::uuid) group by (${workQueueSql(tx)})`를 `withApiRole` 트랜잭션 안에서 실행합니다. 없는 묶음은 0으로 채웁니다.
  5. 필요한 열(`questionnaire_links`의 `created_at`·`expires_at`·`revoked_at`·`submitted_at`, `consultations`의 `status`·`practitioner_id`·`deleted_at`)은 기존 SELECT 권한(`db/postgres/migrations/0001_business_baseline.sql` 약 643행)에 있어 GRANT·역할 변경이 필요 없습니다. 바뀌어야 하면 중단하고 보고합니다.
  6. 계약 규칙과 SQL이 어긋나지 않도록 Step 6 DB 테스트의 6건 사례를 `workQueueOf`의 기대값과 같은 표로 둡니다.

- [ ] **Step 8: 웹 서비스**

```ts
// apps/web/src/services/workQueue.ts
import { workQueueSummarySchema } from "@outfoot/contracts";
import { requestData } from "./http";
export const getWorkQueueSummary = (scope: "MINE" | "ORGANIZATION") => requestData("/consultations/queue-summary", workQueueSummarySchema, { method: "POST", body: { scope } });
```

- [ ] **Step 9: 통과 확인** — Run: `npm run typecheck && npm test` + 어댑터 DB 테스트 명령(전환 후 README 기준) / Expected: PASS
- [ ] **Step 10: 검토 준비**

---

#### Task 16 실행 기록 — 2026-10-30 (Codex)

**상태: 코드·단위 검사까지 완료, 실제 DB 검증 미실행. Claude 검토 대기.** 시작 시 `git log --oneline -3`은 `9870062`(Task14), `6299c77`(Task13), `28a66cc`(Task12)였고 `git status --short --untracked-files=all`은 Task15 미커밋 **18파일(추적13+신규5)**이었다. 사용자가 전달한 Task15/P3 재검토의 ‘다음 묶음 진행’을 전제로 작업했고, 기존 Task15 제품/테스트는 수정하지 않았다. README·작업 목록·이 계획의 기존 회차 기록도 보존했다. Task15 P3-3(모달 Tab 후보 공통화)은 Task23 전 후속 그대로다. 커밋/푸시·Task17 이후는 미실행이다.

| 요구 | 실제 변경·근거 | 이번 확인 / 남은 책임 |
| --- | --- | --- |
| 묶음·strict 계약 | `workQueue.ts`의 5종·`workQueueOf`, 요청 scope만·응답 5건수/합계, 검색 `queue?` | 상태5×링크5 표·strict 검사. 기존 검색 필터/커서 의미 유지 |
| 서비스·handler | `ConsultationStore.queueCounts`, 요청자 기관/담당 범위, POST `queue-summary` staff 경로 | 실제 api-core handler+서비스와 저장소/인증 대역. 두 역할·두 범위·400/401/403·PUT405·no-store·DTO |
| SQL 단일 원본 | `database.ts` 최근 링크 lateral 공유, 제출>폐기>만료>활성, 벽시계, queue 검색/집계 | 실제 저장소 빌더의 SQL 생성/바인딩·빈 건수 매핑 검사. **SQL 엔진 실행·권한 통과 증거 아님** |
| 웹 서비스 | `getWorkQueueSummary(scope)`와 응답 스키마 | 실제 공통 HTTP 모듈+fetch/세션 대역. 홈/메뉴는 Task18 |
| 실제 DB 검사 코드 | `db/postgres/tools/check-work-queue-local.ts`, `work-queue-scenarios.ts` | 대상 사전 검사에서 중단. 네 DB 시나리오와 정리 경로는 작성·타입 검사만 완료 |

**Ruling / 옛 예제와 차이**

- 서버가 만드는 요약도 응답 스키마로 검증하고 `total === 5건수 합계`를 추가했다. 잘못된 집계·누락 키를 정상 0건으로 숨기지 않기 위한 계약 검증이다. 묶음과 권한은 계획 그대로다. SQL CASE에도 `FINALIZED → null`을 명시하고 WHERE 제외를 유지했다.
- 최근 링크 조각은 발급자 조인까지 기존 검색에서 그대로 추출했다. Node의 `stores.ts` 재수출은 변경하지 않았고 기존 `withApiRole`을 사용한다. 필요한 SELECT 열은 적용 이력 원문에 이미 있어 GRANT·역할·migration 변경은 하지 않았다. 원답·개정·분석/최종본·파일·담당자 변경 경로도 추가하지 않았다.
- 서비스/handler의 새 검사는 별도 `queueRoutes.test.ts`에 모았다. **착수 진행 기록의 ‘app.test 고정 목록 없음’ 판단을 정정한다. 실제 고정 목록이 있어 7→8 및 새 POST 경로를 반영했다.** 기존 상담 서비스 대역에는 이번 경로에서 쓰지 않는 필수 포트만 추가했다. 기존 업무 기대값은 낮추지 않았다.
- 마지막 사용자 문단의 ‘검증된 로컬 DB 통합 허용’을 따르되, 서버/컨테이너 시작 금지는 유지했다. `M02A` 컨테이너는 `exited`, 공개 포트 없음이었다. 기존 `pg:test-api`는 준비/migration을 포함하므로 재사용하지 않고 **고정 M02A 대상의 검사 전용 진입점**을 추가했다. 다른 DB/임의 endpoint/덤프/CLI 우회 인자는 받지 않는다.
- SQL 역사 상태 fixture는 정상 업무 API 생성 증거와 구분한다. 두 기관/담당·종결·삭제·링크 상태를 검사할 합성 행만 직접 준비하며 실제 Auth 계정/세션·질문 원답·최종본을 만들지 않는다. 제출/폐기 시각은 합성 발급 이후·만료 이전으로 둔다. 자체 대조에서 합성 login ID가 37자가 되는 오류를 찾아 32자로 고치고 기존 `loginIdSchema`로 검증했다. DB 실행 실패 재현으로 세지 않는다.

**RED / GREEN와 실제 실행 범위**

- 계약 RED: 검색 queue 5종이 기존 strict 스키마에서 거부되는 기대값 실패5건, 기존 보호1건은 이미 통과. SQL RED: 실제 저장소 빌더의 queue 바인딩 기대값 실패1건, 기존 무필터 검색 보호1건은 이미 통과.
- 처음 handler 대역의 서비스 주입 이름 오류는 하네스 문제로 수정했으며 기능 RED에 포함하지 않았다. 올바른 하네스로 새 경로만 임시 제거한 부정 대조는 HTTP 상태 기대값 실패12건/검색 보호1건 통과, 경로 복원 후13건 통과였다. 모듈 없음/fixture/선택자 오류를 기능 실패로 합산하지 않는다.
- 새 관련 검사: contracts13·api-core queueRoutes13·SQL 생성5·웹 서비스3건 통과. 아래 전체 검사에 포함되므로 더하지 않는다.
- **전체 `npm test`: 1,890건 통과(Vitest1,707 + Node183)**. 웹66파일1,089건은 부분 결과다. API50·Worker5·api-core368·contracts128·definitions34·server-adapters30·storage-local3을 포함한다. 기존 Task15 미커밋 변경까지 검증한 결과이지 Task16 신규 검사 수가 아니다.
- 첫 전체 실행은 샌드박스 `listen EPERM`과 기존 app 경로 목록 기대값 때문에 실패했다. 목록을 고친 뒤 테스트 소유 loopback HTTP 대역에 한정해 승인된 재실행에서 통과했다. API production JS 빌드/드라이버 보완 검사, 테스트가 생성·종료하는 HTTP 소켓/자식 프로세스, import/코어 경계 검사가 포함된다. **실제 업무 API+DB/Auth/S3/Worker 통합을 뜻하지 않는다.** 기존 서버를 시작/중지하지 않았다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과. 새 DB 도구의 cleanup-finally 린트 오류는 정리 함수로 분리해 해결했고, 로그인 ID 수정 후 타입·린트를 다시 확인했다. `git diff --check`, 신규 파일 공백 검사 통과. 메모리 로그인 ID 검사는 이전 식 거부/수정 식 허용만 확인했으며 전체 검사 수와 합산하지 않는다.
- **실제 DB 0개 시나리오 실행:** 새 진입점의 첫 사전 검사는 Docker 소켓 샌드박스 접근 차단으로 `POSTGRES_CHECK_FAILED`. DB 연결 없는 `loadTarget()`만 승인된 읽기 전용 검사로 다시 실행해 `TARGET_MISMATCH`를 확인했다(중지 상태의 포트 조건 불일치). `connectTarget`/fixture 생성에 도달하지 않아 이번 DB 자료·소유 manifest 생성/정리는 없다. 실제 SQL·최소 권한·정리 성공을 주장하지 않는다.
- 기존/Node 웹 production 빌드·번들, Worker production 빌드, Deno, Docker 빌드·실제 DB/Auth/S3/Worker·브라우저/실기기·원격은 이번 회차 미실행이다. 이번 변경은 웹 서비스와 공용 API/SQL이며 타입/전체 테스트/API 빌드까지만 확인했다. 실제 환경 검증과 M07/M08 게이트를 대체하지 않는다.

**실제 DB 재실행 인계 — 현재 미검증**

대상은 docs25/26의 기존 소유 확인 M02A `outfoot_m02a`, 기존 `outfoot_api_connection` 제한 로그인이다. 소유/정리 전용 bootstrap과 실행 계정을 분리한다. 도구는 private manifest·Docker 이미지/컨테이너/volume 표식·loopback 동적 포트·PostgreSQL system identifier/소유 토큰·기존 API 설정의 일치 및 업무 migration 전체 checksum을 대조한다. 기존 설정 파일은 O_NOFOLLOW·0600·소유 UID 경로로 읽으며 값은 출력하지 않는다. 준비·추가 링크 주입·정리 직전에도 대상과 제한 계정 probe를 재검사한다.

대상이 이미 소유 확인되어 실행 중이고 별도 회차에서 로컬 합성 쓰기가 허용됐을 때만 다음을 수행한다. 중지 상태이면 별도의 시작 허용/환경 준비가 필요하며 이 명령은 자동 시작·migration·seed·자격증명 갱신을 하지 않는다.

```sh
node scripts/patch-postgres.mjs --check
node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts
```

- **생성 범위:** 무작위 기관2·업무 사용자3(Auth 연결 없음)·환자2·상담12·최초 링크6, 마지막 경계 검사 링크1 추가. 기관 이름의 실행 marker와 개별 UUID를 `tmpdir()/outfoot-ui16-queue-*/owned.json`(private 디렉터리, 파일0600)에 기록한다. 기관 생성 트랜잭션 COMMIT 전 모든 ID를 기록하고, 추가 링크도 쓰기 전에 기록한다. 키·비밀번호·토큰 원문·환자 원문은 포함하지 않는다.
- **네 검사:** ① A/MINE `3,2,1,1,1`·A/기관전체 `3,2,1,2,1` 및 종결/삭제/기관B 제외·다른 기관 자체 범위 ② queue별 정확한 ID와 계약 표 ③ 마이크로초 시각+ID 커서/중복 없음·queue 생략 시 종결 유지 ④ `created_at desc` 우선과 동시각 `id desc`, 제출/폐기 우선·만료 벽시계·최신 폐기 링크가 과거 활성/제출로 되돌아가지 않음. 유한한 합성 상태 표이며 실제 인증/업무 흐름 검증은 아니다.
- **정리:** finally에서 소유 기관 marker와 하위 행 ID가 manifest의 자기 자료와 일치하는지 확인한 뒤 링크→상담→환자→사용자→기관 순으로 개별 범위 삭제, 기관 잔여0 확인, 자기 manifest/빈 임시 디렉터리 제거. 기존 자료·볼륨·설정·역할·trigger는 변경하지 않는다. 준비 실패/COMMIT 결과 불명도 기록된 ID로 확인하며 자동 fixture 재생성은 하지 않는다.
- **정리 실패/강제 종료:** manifest를 보존하고 실행 금지 상태로 취급한다. 대상 소유/클러스터와 marker/모든 ID를 다시 검토한 별도 정리 절차가 필요하다. 새 실행은 이전 실패 자료를 자동 정리하지 않는다. 이름 prefix만으로 삭제하거나 기존 DB 초기화·전체 비우기를 하지 않는다. 이 정리 수명 역시 실제 DB에서 아직 검증하지 않았다.

사용자 전달 Claude의 Task15/P3 승인을 이번 Task16 승인으로 확대하지 않는다. Task16은 위 실제 DB 증거가 남아 있고 Claude 검토를 기다린다. Task17 QR·Task18 홈/메뉴 및 Task23 실제 렌더/접근성·M07/M08는 착수하지 않는다.

---

#### Task 16 Claude 검토 후 P3 보완 — 2026-10-30 (Codex)

사용자 전달 Claude 판정은 **Task16 코드 검토 통과·DB 검증 대기**다. 이번에는 정리 실패/강제 종료 뒤 자기 자료를 찾고 정리할 수 없던 P3만 보완했다. **보완 구현·DB 없는 검사 완료 / Claude 재검토 대기 / 실제 DB 미실행**이다. 기준은 HEAD `9870062`와 기존 미커밋 Task15+Task16 변경34파일이며, 이 절과 진행 기록은 이전 기록을 보존하고 추가했다. 위 실행 기록의 OS 임시 manifest/수동 별도 정리 설명은 이번 영구 기록·명시적 복구 절차로 대체한다. Task15·계약·api-core·공유 SQL·웹 서비스는 이번에 변경하지 않았다.

- **Ruling — 명령:** 기존 `check-work-queue-local.ts`에서 인자 없음은 검사, `--status`는 파일만 확인, `--status <기록>`은 DB 잔여 확인, `--cleanup <기록>`은 기록 기반 정리다. 알려지지 않은 인자/여분 인자/누락 경로를 먼저 거부한다. DB가 필요한 두 모드는 정상 검사와 동일한 고정 M02A 대상 확인을 통과해야 한다. 임의 endpoint·대상 변경 옵션은 없다. 정확한 명령/실행 전제는 [docs26 UI16 복구 절차](../26_NODE_POSTGRES_LOCAL.md#ui-task-16-검사-기록복구-정리-2026-10-30-p3-보완)에 기록했다. 이번에는 DB 명령이나 M02A 시작을 실행하지 않았다.
- **Ruling — 기록:** `.local/ui16-queue/<run>.json`을 0700 디렉터리·0600 파일로 보관한다. `.local/`의 Git 제외는 `git check-ignore`, Docker 제외는 기존 allowlist/`**/.local` 규칙을 읽어 확인했다. Docker 빌드 검증으로 보고하지 않는다. 실행 ID·표식·소유 UUID 목록·컨테이너/이미지/볼륨/systemId/포트/DB명만 strict 허용하며 비밀번호·토큰·접속 문자열은 넣지 않는다. O_NOFOLLOW·UID·권한·파일명/내용·경로·중복 ID·기록 축소/대상 변경을 검사한다. 기존 폴더의 권한/설정은 자동 수정하지 않는다.
- 준비 SQL 전·COMMIT 직전·추가 주입 전에 기록을 갱신한다. 새 파일+fsync·rename·디렉터리 fsync로 이전 완성 기록을 보존한다. 도중 중단의 `.pending`은 완성 기록과 따로 집계하며 자동으로 완성/제거하지 않는다. 파일0건을 DB 잔여0으로 해석하지 않는다.
- **Ruling — 복구:** 새 `work-queue-state.ts`가 기록 I/O와 소유 행 검증/정리를 담당한다. 모든 기관 표식·네 하위 테이블의 ID/기관 귀속을 첫 DELETE 전에 확인하며 낯선 행/다른 기관으로 옮겨진 ID는 `TARGET_MISMATCH`다. 정리는 기존 자기 자료 삭제 순서와 트랜잭션을 유지한다. 이미 행이 없으면 재생성/DELETE 없이 기록만 제거한다. COMMIT 성공과 잔여0 뒤에만 기록을 지우며, 실패/결과 불명에는 남긴다. 실제 업무 원본의 파기 도구로 일반화하지 않았다.
- 새 `work-queue-target.ts`는 기존 loadTarget/connectTarget·migration 파일 대조·API 설정 읽기/probe 호출을 옮긴 UI16 전용 경계다. `target.ts`·`migrate.ts`·`api-local.ts`와 다른 도구는 바꾸지 않았다. UI16 실행/복구가 동시에 진행되어 미커밋 자료를 빈 것으로 오인하지 않도록 대상별 advisory lock `(17016,1)`을 추가했다. 실제 DB 잠금/신호 종료 동작은 미검증이다. Ctrl+C/SIGTERM/강제 종료에서 정리 성공을 가정하거나 자동 재실행/상태 덮어쓰기를 하지 않는다.
- **RED:** 보완 전 실제 진입점의 파일 전용 `--status`가 exit1을 반환하는 기대값 실패1건을 확인했다. 알 수 없는 인자/누락 경로 거부1건은 이미 통과하던 보호다. 모듈 없음·하네스 타입 오류는 기능 RED로 세지 않았다.
- **이번 GREEN:** `node --test db/postgres/tools/*.test.ts` **31건 통과(신규23 + 기존8)**. 실제 임시 파일을 이용한 권한·symlink·경로·손상/중복/확장 필드 거부, 대상 불일치 시 SQL0회, 낯선 행이면 DELETE0회, 읽기 전용 확인, 이미 없음·삭제 실패·COMMIT 결과 불명/재확인, 기록 갱신 세 시점을 확인했다. DB 경계는 질의/트랜잭션 대역이다. 파일 전용/잘못된 인자 CLI는 테스트 자식 Node로 실행했으며 Docker/DB 접속이 없다.
- 첫 타입 검사의 Node TestContext/선택 getuid 대역 타입과 미사용 import 린트 오류를 수정했다. 기본 node:test 명령은 API-core의 TS parameter property를 처리하지 못하므로 시나리오 수명 검사1건만 `--experimental-transform-types` 자식 Node로 실행한다. 부모 `NODE_TEST_CONTEXT`를 전달하지 않고 reporter를 명시해 성공 건수를 확인한다. 이는 테스트 하네스 변경이며 패키지/루트 명령은 그대로다. 해당 실패·반복 실행은 기능 RED나 추가 통과 건수에 합산하지 않는다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0`, `git diff --check`와 신규 파일 공백 검사 통과. 루트 `npm test`는 이번에 반복하지 않았다. 변경은 UI16 검사 도구와 문서뿐이고, 루트 명령에 포함되는 DB 도구 Node 전체와 저장소 타입/린트를 실행했다. 이전 전체1,890건·Claude 결과를 이번 결과로 재사용하지 않는다. 빌드·서버·DB·컨테이너·브라우저·실기기·원격·실제 SIGKILL/잠금/정리 검증은 미실행이다.

실제 로컬 DB 검사와 복구 명령 실행은 사용자 별도 승인과 실행 중인 소유 확인 M02A 환경이 필요하다. 대상/포트가 기록과 달라져도 자동 치환하지 않는다. Task16 실제 SQL/권한/정리 증거, Task15 P3-3(Task23 전), M07/M08 게이트는 남긴다. Task17 이후·커밋/푸시는 하지 않고 Claude 재검토를 기다린다.

---

#### Task 16 Claude 검토 후 P3 보완(lock) — 2026-10-30 (Codex)

사용자 전달 판정은 직전 기록/정리 P3 해소, **Task16 코드 검토 통과·DB 검증 대기**다. 이번에는 owner 연결의 `idle_timeout: 5`가 세션 잠금을 해제할 수 있는 P3만 보완했다. **보완 구현·DB 없는 검사 완료 / Claude 재검토 대기 / 실제 DB 미실행**이다. 시작 시 HEAD는 `9870062`이고 최근 커밋은 `9870062`·`6299c77`·`28a66cc`, 기존 미커밋은 38파일(추적22+신규16)이었다. 기존 Task15/16 및 직전 기록을 보존했다.

- **Ruling — B안:** UI16 전용 `work-queue-lock.ts`를 추가하고 `work-queue-target.ts`에서 기존 `connectTarget(target, 'outfoot_bootstrap')`으로 따로 검증한 잠금 연결을 공급한다. `reserve()`로 물리 연결을 고정하여 owner/API가 쉬는 동안에도 잠금 연결의 idle 종료를 막는다. 설치된 postgres **3.4.9**의 `src/index.js` `reserve`/`move`(예약 시 idleTimer.cancel)와 `src/connection.js` `end`(예약 중 종료 연기)를 읽어 판단했다. 설정/비밀번호 읽기를 복사하지 않았으며 `target.ts`·`migrate.ts`·`api-local.ts`·드라이버/패치/패키지를 변경하지 않았다. 대역의 유휴 시험은 실제 5초 경과 DB 증거가 아니다.
- 잠금은 동일 DB의 UI16 실행/DB 상태 확인/복구 `(17016,1)` 범위다. 준비·추가 주입·정리에서 기존 `attest()`가 같은 예약 세션의 backend PID와 `pg_locks`(DB·classid·objid·objsubid·ExclusiveLock·granted)를 확인한다. 획득 실패·상실·질의 실패는 `TARGET_NOT_READY`, 상실은 실행 내에서 유지하며 다시 잡지 않는다. 기존 소유 기록 형식·경로 검증·정리 판단·SQL 시나리오 코드는 그대로다.
- 종료 시 같은 PID에서만 unlock하고 true 여부를 확인한 뒤 예약·연결을 해제한다. 정상 해제 `UI16_LOCK_RELEASED`와 보장 상실 `UI16_LOCK_GUARANTEE_LOST`를 고정 문자열로 구분한다. 작업 실패여도 잠금 정상 해제는 따로 기록한다. false/오류를 성공으로 숨기지 않도록 진입점의 전체 성공 요약을 `withQueueTarget` 반환 뒤로 옮겼다. 마지막에만 드러난 상실이 이미 완료된 정리를 되돌린다는 의미는 아니다. 실제 신호 종료에서 finally 실행을 가정하지 않는다.
- **RED:** 직전 잠금 동작(pool에서 획득/해제·보유 확인 없음)을 새 helper에 분리한 대조 구현으로 **9건의 AssertionError**를 확인했다. 예약/해제 순서, 상실 시 거부 없음, unlock=false 성공 처리, 정리 SQL·추가 주입이 실행되는 기대값 실패다. 모듈 없음·fixture 오류를 RED에 포함하지 않았다. 실제 DB idle 종료 재현으로 보고하지 않는다. 마지막 코드/문서 대조에서 예약/획득 예외도 `TARGET_NOT_READY`로 통일하도록 추가 기대값 실패2건을 확인한 뒤 보완했다. 기존 CLI는 이미 safeFailure로 원문을 숨겼으므로 실제 자격정보 노출로 보고하지 않는다. unlock 질의 오류·정상 보유 정리2건은 GREEN 보호 사례이며 RED 수에 합산하지 않는다.
- **이번 최종 검사:** `node --test db/postgres/tools/*.test.ts` **44건 통과(신규13+기존31)**. 잠금 상실 시 실제 `recoverQueueRecord`와 `workQueueScenarios`에 질의 대역을 연결하여 정리/추가 INSERT 0회, 소유 기록12상담/6링크 보존을 확인했다. held 정상 경로·대상 불일치·낯선 행·이미 없음·기록 권한/경로 등 기존 검사도 통과했다. 시나리오 검사만 기존 방식의 transform-types 자식 Node를 사용하며 자식 결과를 별도 합산하지 않는다. 실제 PostgreSQL·Docker·HTTP 서버는 쓰지 않았다. 중간43건과 최종44건을 합산하지 않는다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과. `git diff --check`·이번 신규 파일 공백 검사와 시작 지문 대비 보호 범위 불변 확인. 이번 변경은 잠금 helper/검사, UI16 대상 연결/성공 보고, docs26/이 절/진행 기록뿐이다. 루트 `npm test`·빌드 재실행은 도구 범위 밖이므로 생략했고, 루트에도 포함되는 DB 도구 전체와 타입/린트를 실행했다. 이전 검사 수치를 재사용하지 않았다.

실제 DB에서 5초 이상 유휴, 동시 실행/정리 거부, 연결 단절·unlock·강제 종료·잔여 복구는 별도 승인 후 검증한다. 문서의 DB 명령은 실행하지 않았고 M02A/Docker·서버/브라우저·원격·커밋/푸시·Task17 이후도 미실행이다. Task16 상태는 **실제 DB 검증 대기**이며 Claude 재검토를 기다린다.

---

#### Task 16 실제 PostgreSQL 검사 실행 기록 — 2026-10-30 (Codex)

**결과: 대상/API 설정 포트 불일치로 중단. PASS0건·실제 DB 검증 대기.** 사용자 전달 Claude 판정은 코드/P3/lock 검토 통과이며 이번에는 기존 M02A 재개·UI16 합성 검사·정리·중지 범위만 승인했다. HEAD `9870062`, 미커밋40파일(추적22+신규18)의 Task15/16 변경을 보존했다. 코드·테스트 수정 없이 문서와 진행 기록만 추가했다.

| 단계 | 실제 명령/확인 | 종료 코드 | 결과 |
| --- | --- | --- | --- |
| 0 | `git log --oneline -3`, `git status --short --untracked-files=all`, `git diff --stat` | 0 | HEAD9870062; 이전6299c77/28a66cc; 기존 변경 보존 |
| 0 | `test -f .local/postgres-m02a/state.json` | 0 | state 존재만 확인, 내용 출력 없음 |
| 0 | `docker image inspect postgres:17.11-bookworm --format '{{.Id}}'` | 1 → 승인 후0 | 첫 시도는 sandbox Docker 소켓 permission denied. 사용자 승인 경로로 동일 읽기 전용 조회 재실행, 기존 image ID `sha256:3645570cccdfa447589da9f57dd740faa29b30938e861289a5574b6ca6b03826` 확인. pull 없음 |
| 0 | UI16 도구 `--status` | 0 | `mode=files, records=0, incomplete=0, database=NOT_CHECKED` |
| 0 | `docker ps -a --filter label=outfoot.task=M02A --format '{{.Names}} {{.State}} {{.Ports}}'` | 0 | `outfoot-m02a-ce08ca6e exited`, 시작 전 중지 상태 |
| 1 | `npm run pg:up` | 0 | 기존 컨테이너 재개: `outfoot-m02a-ce08ca6e`,127.0.0.1:32768,READY. 메모리 비교용 Node wrapper에서 기존 state의 port만 전후 비교해 `portChanged=true` 출력(원문 미출력). 새 컨테이너/볼륨 생성 없음 |
| 2 | `npm run pg:status` | 0 | PostgreSQL `17.11 (Debian 17.11-1.pgdg12+2)`, 적용 migration11개 |
| 3 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts` | **1** | `UI16_LOCK_RELEASED` → `TARGET_MISMATCH`. target 완료 메시지·PASS 없음. 합성 자료 준비 전 중단 |
| 4 | 같은 UI16 도구 `--status` | 0 | 기록0·미완성0·DB NOT_CHECKED. 기록별 잔여 확인/cleanup은 대상 기록이 없어 미실행 |
| 원인 확인 | 기존 `loadTarget` + `readDatabaseFile(apiConfigPath,'local')` 읽기 전용 메모리 비교 | 0 | hostMatches=true, **portMatches=false**, clusterMatches=true, identityMatches=true, databaseMatches=true만 출력. 추가 DB 질의/설정 쓰기/검사 재실행 없음 |
| 5 | 표식 기관 `SELECT count` | **미실행** | 단계3 실패 후 다음 검사로 진행하지 않는 지시에 따라 생략. DB의 전체 UI16 잔여 수를0으로 판정하지 않음 |
| 6 | `npm run pg:stop` | 0 | 같은 컨테이너 중지; `M02A container stopped; volume and credentials retained` |
| 6 | `docker inspect outfoot-m02a-ce08ca6e --format '{{.Name}} status={{.State.Status}} running={{.State.Running}} exit={{.State.ExitCode}}'` | 0 | exited·running=false·exit0 확인 |

- **생성/정리 범위:** UI16 소유 manifest와 합성 기관/하위 행 준비 함수에 진입하지 않았으므로 이번 생성0이다. 파일 상태0은 별도로 확인했지만 기존 DB에 남은 UI16 표식 기관의 COUNT 증거는 없다. 정리할 이번 기록이 없어 cleanup을 실행하지 않았다. 실패를 ‘정리 통합 통과’로 쓰지 않는다.
- **잠금 증거:** 실제 예약 연결의 잠금 획득·보유 확인·정상 해제 경로는 실행됐다. 업무 검사 전체나 5초 이상 유휴·동시 실행/정리 경합·단절 복구 검증은 아니다. 종료 후 볼륨·재개 자격증명 보존. 승인된 pg:up이 state 포트를 갱신했으며 API 설정/비밀번호·역할·GRANT·migration은 변경하지 않았다.
- **필요한 사용자 결정:** 다음 재개 직후 같은 고정 대상·소유·클러스터를 확인하고 기존 `.local/postgres-m02a/api-config.json`의 **port만** 현재 재개 포트로 맞추는 제한적 설정 갱신 및 UI16 재실행을 별도 승인할지 결정한다. 재개마다 포트가 다시 바뀔 수 있으므로32768을 영구값으로 고정하지 않는다. 기존 pg:prepare-api는 역할 migration/ALTER ROLE까지 포함하므로 이번 금지 범위를 우회하는 수단으로 실행하지 않는다. 현재 설정을 임의 수정하지 않고 컨테이너를 중지한 채 기다린다.
- **미검증/범위:** 실제 SQL4건(집계·검색·최신 링크·정리)은 모두 미통과, API/Auth 업무 흐름·화면·실제 동시성도 미검증이다. 이번 실행을 과거 단위44건/전체1,890건·Claude 결과와 합산하지 않는다. 코드 변경이 없어 테스트·typecheck·lint·빌드는 재실행하지 않았다. 문서 diff/공백과 회차 시작 파일 지문으로 코드·테스트 불변만 확인했다. Supabase/M06 대상·브라우저·원격·Task17·커밋/푸시·패키지/하위 에이전트는 실행하지 않았다.

README·docs15·docs26 및 진행 기록에 같은 중단/대기 상태를 기록했다. **Task16은 코드 검토 통과·실제 DB 검증 대기**, 이번 실행 기록의 Claude 재검토를 기다린다.

---

#### Task 16 실제 PostgreSQL 검사 실행 기록(A안) — 2026-10-31 (Codex)

**결과: 포트 불일치 해소, 실제 SQL 오류42846로 중단. PASS0건·DB 검증 미완료.** 사용자 승인 A안은 기존 `pg:prepare-api`를 포함하는 재개 절차다. 새 port-only 도구를 만들지 않았고 직전 시도 기록을 보존했다. HEAD `9870062`·미커밋40파일(추적22+신규18)의 Task15/16 변경을 유지했다. 시작 전/후 공개 파일 지문으로 코드·테스트·역할 migration 불변을 확인하고 문서/진행 기록만 추가했다.

| 단계 | 실제 명령/확인 | 종료 코드 | 결과 |
| --- | --- | --- | --- |
| 0 | `git log --oneline -3`, `git status --short --untracked-files=all` | 0 | HEAD9870062; 기존 변경 보존 |
| 0 | state 존재 검사, `git status --short --untracked-files=all -- db/postgres/role-migrations`, SQL 파일 개수 검사 | 0 | state 있음(원문 미출력), 역할 파일 변경 없음·7개 |
| 0 | `docker image inspect postgres:17.11-bookworm --format '{{.Id}}'` | 0 | 기존 검토 이미지 존재; pull 없음 |
| 0 | `docker ps -a --filter label=outfoot.task=M02A --format '{{.Names}} {{.State}} {{.Ports}}'`, UI16 `--status` | 각각0 | M02A exited, 파일 records0/incomplete0·DB NOT_CHECKED |
| 1 | `npm run pg:up` | 0 | 기존 outfoot-m02a-ce08ca6e 재개,127.0.0.1:32769·READY. Node wrapper의 state 포트 메모리 비교 결과 portChanged=true만 출력 |
| 2 | `npm run pg:status` | 0 | PostgreSQL `17.11 (Debian 17.11-1.pgdg12+2)`, 업무 migration11개 |
| 3 | 기존 loadTarget/connectTarget bootstrap, READ ONLY transaction의 역할 원장 SELECT와 파일 SHA256 대조 | 0 | roleMigrationFiles7/appliedRoleMigrations7/roleLedgerMatches=true. 이름·순서·checksum 전부 일치 |
| 4 | `npm run pg:prepare-api` | 0 | `{"prepared":true,"role":"outfoot_api_connection","credentials":"private local file; not printed"}` |
| 4 후 | 3단계와 같은 읽기 전용 대조 | 0 | 같은7개·완전 일치, 새 역할 migration 적용0. 역할 파일 변경 없음 |
| 5 | 기존 loadTarget/readDatabaseFile의 메모리 대조 | 0 | hostMatches/portMatches/clusterMatches/identityMatches/databaseMatches **모두true** |
| 6 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts` | **1** | TARGET M02A verified → CLEANUP 소유 행 부재/기록 제거 → UI16_LOCK_RELEASED → **POSTGRES_CHECK_FAILED (42846)**. PASS0, 최종4건 성공 문구 없음 |
| 7 | 같은 도구 `--status` | 0 | files records0/incomplete0/database NOT_CHECKED. 기록별 잔여 확인·cleanup은 남은 기록이 없어 미실행 |
| 8 | 대상 확인 bootstrap READ ONLY transaction에서 `select count(*)::int from public.organizations where name like 'UI16 SYNTHETIC %'` | 0 | **ui16SyntheticOrganizations=0**만 출력 |
| 9 | `npm run pg:stop` | 0 | M02A container stopped; volume and credentials retained. 종료 출력에도 업무 migration11개 |
| 9 후 | `docker inspect outfoot-m02a-ce08ca6e --format '{{.Name}} status={{.State.Status}} running={{.State.Running}} exit={{.State.ExitCode}}'` | 0 | exited/running=false/exit0 |

- **실제 확인:** 역할 원장 전후 일치·새 역할 migration0, 기존 API 연결 준비/현재 포트 설정, 대상/클러스터/소유 표식·업무 migration checksum·제한 API 연결 확인, advisory lock 획득/해제, 오류 후 정리 루틴/기록 제거, 실제 DB 표식 기관 잔여0, 정상 중지/재개 자원 보존이다. 승인된 prepare-api 내부 재준비는 실행했고 그 밖의 임의 GRANT/역할 SQL·업무 migration·seed는 실행하지 않았다. 비밀번호 재사용은 기존 prepare-api의 기존 설정 경로를 사용했으며 원문/별도 해시는 출력하지 않았다.
- **실패/미확정:** 첫 PASS 전 SQLSTATE42846이 발생했다. 합성 준비/검사 함수에 진입했으나 정확한 실패 문장·원인은 안전 출력만으로 확정할 수 없다. 12상담/7링크 등 예정된 모든 행이 커밋됐다고 가정하지 않으며 신규 행별 커밋 수는 계측하지 않았다. 정상 SQL 집계·검색·커서·최신 링크4건은 통과로 보고하지 않는다. 정리 성공은 실패 경로의 소유 자료 부재/기록 제거 증거로 한정한다. 자동 재시도·코드 변경·원시 오류/SQL/비밀값 출력·추가 진단 DB 질의는 하지 않았다.
- **남은 결정:** SQLSTATE42846 원인 조사 및 필요한 최소 수정 범위를 정하고, 이후 별도 검사 회차에서 A안 전제 확인부터 재실행한다. 이번 승인을 코드 수정/무제한 DB 진단으로 확대하지 않는다. 소유 manifest/부분 기록은0, DB UI16 표식 기관0이며 컨테이너는 중지 상태다.
- **증거 경계:** API/Auth 업무 흐름·화면·동시 실행 경합·실제5초 유휴/단절/강제 종료는 미검증이다. 이전 PASS0 시도, 단위44건, 전체1,890건·Claude 결과와 합산하지 않는다. 코드 변경이 없어 테스트/typecheck/lint/build는 재실행하지 않았고 문서 diff/공백·파일 지문만 검사했다. Docker 소켓은 승인된 escalation으로 접근했으며 우회·pull·컨테이너/볼륨 생성/삭제·M06/Supabase·브라우저·원격·패키지·하위 에이전트·커밋/푸시는 없다.

README·docs15·docs26과 진행 기록을 실제 결과에 맞췄다. docs26의 현재 재개 지침은 A안으로 정정하고 이전 시도 사실은 보존했다. **Task16 코드 검토 통과·DB 검증 미완료, Claude 재검토 대기**이며 Task17은 시작하지 않는다.

---

#### Task 16 42846 원인과 보완 — 2026-11-01 (Codex)

**상태: 검사 도구 수정·DB 없는 검사 완료 / Claude 재검토 대기 / 실제 DB 재실행 전.** HEAD `9870062` 및 기존 미커밋40파일(추적22+신규18)의 Task15/16·P3/lock·두 DB 시도 기록을 보존했다. 사용자가 전달한 두 요청 중 **1번 수정만** 진행했으며, 2번 A안은 수정 재검토 후 전달할 후속 요청으로 두었다.

- **확인된 원인:** 사용자 전달 Claude 분석을 설치된 postgres.js `src/types.js`의 `fragment → stringify`와 실제 준비 코드에 대조했다. 조각은 괄호 없이 이어지므로 기존 SUBMITTED/REVOKED 식은 `clock_timestamp()-interval '36 hours'::timestamptz`가 된다. `::`가 interval 리터럴에 먼저 묶여42846을 일으킨다. 순서상 첫 SUBMITTED 링크 삽입에서 준비 트랜잭션 전체가 롤백되므로, 제품 `queueCounts`/`search` 호출 전 실패다. 직전 기록의 ‘원인 미확정’은 당시 안전 출력만 보던 판단이고 이 후속에서 해소했다. 실제 DB 실패/잔여0/중지의 이전 증거는 덮어쓰지 않았다.
- **Ruling — 최소 수정:** `work-queue-scenarios.ts:60–61` 두 SQL 조각에만 괄호를 넣어 `(clock_timestamp()-interval '36 hours')::timestamptz`를 생성하게 했다. 바깥 형 변환과 null 분기는 그대로이며 주입 시각·상태·요청자·합성 fixture 개수/검사 기대값은 바꾸지 않았다. prepare 함수를 새로 복사/추출하지 않았다.

| 점검 위치 | 판정/처리 |
| --- | --- |
| work-queue-scenarios.ts:60–61 submitted_at/revoked_at | SQL 조각 바로 뒤 cast 2곳. 산술식 전체를 괄호로 감싸 수정 |
| 같은 파일:53 deleted_at/deleted_by, :61 revoked_by | 문자열/null·UUID/null 값 매개변수 cast이므로 정상, 그대로 유지 |
| 같은 파일:59 expires_at 및 후반 추가 링크 주입 | 시각 조각 뒤 cast가 없거나 SQL 본문 자체의 시각식, 변경 없음 |
| check-work-queue-local.ts·work-queue-target.ts | 해당 fragment/cast 패턴 없음, 변경 없음 |
| work-queue-lock.ts:22·work-queue-state.ts:135–145 | 정수 상수/열/바인딩 배열의 oid/text/uuid[] cast, 조각 뒤 산술 cast 아님. 변경 없음 |

- **회귀/TDD:** 새 `work-queue-scenarios.test.ts`에서 실제 `workQueueScenarios`의 준비 경로를 실행한다. begin/tx 대역은 중첩 조각을 괄호 없이 이어 붙이고 값은 `$n` 매개변수로 남긴다(설치된 드라이버 동작 대조). 최초 제품 검사 직전에 명시적으로 멈추므로 제품 SQL·DB는 실행하지 않는다. 실제 임시 소유 기록은 기존 경로 검사를 사용하고 테스트 소유 임시 폴더는 끝에 정리한다. 정리 SELECT 응답만 빈 행 대역이며 실제 DB 정리 성공으로 세지 않는다.
- **RED:** `node --experimental-transform-types --no-warnings --test db/postgres/tools/work-queue-scenarios.test.ts`에서 **2건 모두 AssertionError**(`cast must not bind to the interval literal`)를 확인했다. SUBMITTED와 REVOKED 각각의 실제 생성식이 잘못됨을 확인한 것이며 모듈 없음/fixture 오류는 없었다. 코드 수정 전에 확인했다.
- **GREEN:** `node --test db/postgres/tools/*.test.ts` **46건 통과(이번 신규2+기존44 재실행)**. 새2건은 최초 링크6개의 열11개 순서, ACTIVE/EXPIRED/SUBMITTED/REVOKED 시각식, 나머지 상태의 NULL, created_at·revoked_by/revoke_reason 매핑을 확인한다. 기본 strip-only 명령에서는 기존 방식의 transform-types 자식 Node로 각 사례를 실행하며 자식 결과를 중복 합산하지 않는다. 이 renderer는 SQL 파서/DB가 아니며, 실제 DB 집계·검색·최신 링크 통과로 보고하지 않는다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0` 통과. `git diff --check`·새 파일 공백 검사와 시작 지문 대조로 보호 파일 불변을 확인했다. 제품 SQL(database.ts)·계약/api-core/웹·Task15·target/migrate/api-local·기록 형식/경로·정리/lock·역할 migration·의존성은 변경하지 않았다. 루트 npm test/빌드는 반복하지 않았다. 이번 승인된 검증은 DB 도구 전체·타입/린트이며 서버 실행 금지 범위를 유지한다. 이전 전체/단위/Claude 수치는 이번 결과와 합산하지 않는다.

docs26의 원인 설명을 후속 확인으로 갱신했다. 실제 DB·Docker·M02A 시작·서버·브라우저·원격·커밋/푸시·패키지·하위 에이전트는 미실행이다. **이번 보완의 Claude 재검토 후** A안 재실행 요청을 받을 때만 실제 SQL4건을 확인한다. Task16 DB 검증은 여전히 미완료이며 Task17은 시작하지 않는다.

---

#### Task 16 실제 PostgreSQL 검사 재실행 기록(A안·42846 수정 후) — 2026-11-01 (Codex)

**결과: 실제 SQL2건 통과·세 번째 검사 실패·네 번째 미실행. DB 검증 미완료 / Claude 재검토 대기.** 사용자 전달 Claude 검토는42846 수정 해소이며 이번 A안 재실행을 별도로 승인했다. HEAD `9870062`와 기존 미커밋41파일(추적22+신규19), Task15/16·P3/lock·이전 실패/보완 기록을 보존했다. 시작 시 공개 파일725개의 지문을 보관해 코드/테스트 변경 여부를 대조한다. 아래 단계 외 실제 DB 진단·코드 수정·재시도는 하지 않았다.

| 단계 | 실제 명령/읽기 전용 처리 | 종료 코드·결과 |
| --- | --- | --- |
| 0 기준 | `git log --oneline -3`, `git status --short --untracked-files=all`, `git diff --stat` | 모두0. HEAD9870062, 기존41파일 변경 보존 |
| 0 state/역할 파일 | Node `existsSync`로 `.local/postgres-m02a/state.json` 존재만 확인, `git status --short --untracked-files=all -- db/postgres/role-migrations`, `rg --files db/postgres/role-migrations`·Node 파일 수 | 모두0. state 존재true·역할 파일7개·역할 경로 git 변경 없음 |
| 0 이미지/중지 | `docker image inspect postgres:17.11-bookworm --format '{{.RepoTags}}'`, `docker ps -a --filter label=outfoot.task=M02A --format '{{.Names}} {{.State}}'` | 각각0. 지정 이미지 존재, `outfoot-m02a-ce08ca6e exited`. pull/생성 없음 |
| 0 기록 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --status` | 0. files/records0/incomplete0/database NOT_CHECKED |
| 1 재개 | `npm run pg:up` | 0. 기존 이름 동일·loopback 포트32770·READY. 내부 전후 포트 대조 `portChanged:true`(32769→32770), state 원문 미출력 |
| 2 상태 | `npm run pg:status` | 0. PostgreSQL `17.11 (Debian 17.11-1.pgdg12+2)`, 업무 migration11개 |
| 3 역할 원장 | 파일 없는 Node 스크립트: 기존 `loadTarget`→`connectTarget(target,'outfoot_bootstrap')`→read-only 트랜잭션 `select name,sha256 from outfoot_control.role_migrations order by name`; 로컬7개를 정렬하고 SHA256 대조 | 최초 샌드박스 실행1(`POSTGRES_CHECK_FAILED`, 세부 원문 미출력). 소켓 접근 승인 후 같은 읽기 전용 스크립트0: localFiles7/ledgerRows7·이름/순서/체크섬/전체 일치true. 역할 원장 내용 불일치가 나온 것이 아니며 실제 UI16 검사 재시도와 구분 |
| 4 API 준비 | `npm run pg:prepare-api` | 0. `prepared:true`, `role:outfoot_api_connection`, `credentials:private local file; not printed`. 기존 비밀번호 재사용 코드 경로. 준비 밖 역할/GRANT 작업 없음 |
| 4 원장 재확인 | 3단계와 같은 소유 확인/read-only 대조 | 0. 다시7/7·이름/순서/SHA256 일치true. 전후 동일7개, 새 역할 migration 적용0건 |
| 5 설정 대조 | 파일 없는 Node 스크립트: `loadTarget`·`readDatabaseFile(apiConfigPath,'local')` 비교 | 0. host/port/cluster/identity/database 모두true. 값·자격정보 원문 미출력 |
| 6 UI16 실행 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts` | **1. TARGET 확인→PASS2건→정리 완료→UI16_LOCK_RELEASED→POSTGRES_CHECK_FAILED. SQLSTATE 미출력. 재실행 없음** |
| 7 기록 재확인 | 같은 UI16 `--status` | 0. records0/incomplete0/database NOT_CHECKED. 남은 기록이 없어 기록별 `--status <기록>`/`--cleanup <기록>` 미실행 |
| 8 DB 잔여 | 파일 없는 Node 스크립트: 기존 소유 확인 bootstrap/read-only 트랜잭션에서 `select count(*)::int as count from public.organizations where name like 'UI16 SYNTHETIC %'` | 0. `ui16SyntheticOrganizations:0`만 출력. 실제 DB 잔여 확인이며 파일0과 구분 |
| 9 중지 | `npm run pg:stop` | 0. `M02A container stopped; volume and credentials retained` |
| 9 최종 확인 | `docker inspect --type container outfoot-m02a-ce08ca6e --format '{{.State.Status}} running={{.State.Running}} exit={{.State.ExitCode}}'` | 0. `exited running=false exit=0`. 기존 볼륨/자격증명 보존 |

이번 검사 이름별 결과:

1. **PASS** `MINE/organization counts exclude finalized, deleted and the other organization` — MINE5묶음3/2/1/1/1, 기관 전체 IN_VISIT2, 타기관/타기관 담당 범위 제외를 실제 제한 API DB 연결과 제품 SQL로 확인했다.
2. **PASS** `each queue returns its exact IDs and agrees with literal contract cases` — 각 묶음의 정확한 상담 ID 집합과 계약 사례 일치를 확인했다.
3. **FAIL** `queue paging preserves created_at/id order without repeats; unfiltered search retains finalized` — 두 PASS 뒤 이 콜백에서 예외가 발생했다. 안전 출력은 `POSTGRES_CHECK_FAILED`뿐이므로 내부 페이지 조회/단언/기존 검색 중 정확한 지점과 원인은 확정하지 않는다. 커서 통과로 기록하지 않는다.
4. **미실행** `created_at outranks link id; revoked/expired latest link never falls back to older active/submitted` — 세 번째 실패로 이 콜백과 추가 링크 주입에 도달하지 않았다.

**증거 범위와 남은 결정**

- 합성 준비 트랜잭션은 이번에 완료됐고 제품 집계/검색까지 진행했다. 이전42846은 재현되지 않았다. 도구가 소유한 합성 기관2개와 하위 fixture만 생성/정리했으며, `CLEANUP UI16 owned synthetic rows absent; record removed; no roles/triggers/configuration changed`와 잠금 정상 해제를 확인했다. 준비된 기관/사용자/환자/상담/링크의 전체 개별 건수를 추가 질의하지 않았으며, 허용된 최종 표식 기관COUNT만0으로 확인했다.
- 통과 범위는 **두 검사에 포함된 집계/queue 검색**, 정상 소유 정리·잠금 획득/해제다. 모든 커서·최신 링크 규칙 통과, API/Auth 업무 흐름·화면·실제 동시 실행 경합·idle5초 초과·연결 단절 재현으로 확대하지 않는다. 기존 단위46건/전체 검사/Claude 수치와 합산하지 않는다.
- **Ruling:** 실제 검사 실패 뒤 승인 순서7→8→9만 수행했다. 원문 예외 출력·추가 진단 SQL·검사 재시도·코드/테스트 변경은 하지 않았다. 다음 검토에서 세 번째 콜백의 실패 지점과 원인을 조사할 범위, 필요한 최소 보완 및 후속 재실행을 정해야 한다. 검수 도구 문제인지 제품 SQL 문제인지는 아직 단정하지 않는다.
- README·docs15·docs26에 부분 통과/미완료 상태를 추가하고 이전 실패 기록을 보존한다. 코드/테스트를 변경하지 않아 단위·전체 테스트/typecheck/lint/build를 반복하지 않는다. 문서 diff/공백 및 시작 지문과의 코드 불변을 확인한다. 허용된 `pg:up` state 포트와 `pg:prepare-api` 설정 반영 외 기존 설정/볼륨을 조작하지 않았다.
- **Task16 DONE 아님, 이번 실행 기록의 Claude 재검토 대기.** Task17 이후·M07/M08·M06/Supabase·기존 서버/브라우저·원격·커밋/푸시·패키지·하위 에이전트는 실행하지 않았다.

---

#### Task 16 요청 1 — 커서 마이크로초 손실 보완(DB 실행 없음) — 2026-11-01 (Codex)

**제품 SQL 원인 경로 확인·최소 수정·단위/회귀 검증 완료 / Claude 검토 대기 / 실제 DB 미재확인.** 사용자의 요청1만 수행한다. 기준 HEAD9870062, 기존41파일(추적22/미추적19)·Task15/16 변경을 보존한다. 시작 공개 파일725개의 SHA256을 저장해 이번 범위 밖 변경을 대조한다. 이 절은 앞선 실제 DB 실패를 통과로 바꾸지 않는다.

**원인 대조(설치 소스와 DB 없는 직렬화 확인)**

| 근거 | 직접 확인한 내용 |
| --- | --- |
| `node_modules/postgres/package.json`, Node `postgres/pool.ts`, `supabase/functions/api/deno.json` | 설치/지정 버전3.4.9, Node pool의 `prepare:false`, Deno도 npm:postgres@3.4.9 |
| `node_modules/postgres/src/connection.js:238,636–644,964–970` | 매개변수가 있고 준비 문장이 없으면 describeFirst. ParameterDescription의 OID를 types에 채우고 Bind에서 해당 serializer를 사용 |
| `node_modules/postgres/src/types.js:4–8,28–32` | text OID25는 문자열 보존. timestamptz OID1184는 문자열도 `new Date(x).toISOString()`으로 변환 |
| 설치된 `types.date.serialize`/`types.string.serialize` 직접 호출(Node, 소켓 없음) | 합성 입력 `2026-01-01T00:00:00.123456Z` → date는 `2026-01-01T00:00:00.123Z`, text는 원문 그대로. 버전3.4.9/OID1184·25도 함께 확인 |
| `database.ts`의 cursorKey 두 곳, `api-core/modules/shared/listCursor.ts:4–5` | DB `to_char(...US...)`에서 받은 마이크로초 문자열을 커서로 쓰고 소수1~6자리를 허용하지만 기존 비교 매개변수는 바로 `::timestamptz` |
| `git show HEAD:supabase/functions/api/database.ts` | HEAD9870062 환자307행·상담548행에도 같은 표현식. Task16 추가 전부터 있던 제품 목록 결함 |
| `work-queue-scenarios.ts` 세 번째 검사 | LINK_NEEDED3행의 created_at은 모두 `.123456Z`. 커서가 `.123Z`로 줄면 같은 시각의 남은 행들이 다음 페이지에서 제외되어 seen1/expected3 경로를 설명함. fixture·기대값은 변경하지 않음 |
| `target.ts:37–41` safeFailure | 5자리 code만 붙임. SQLSTATE 없음은 AssertionError와 일치하지만 네트워크/일반 오류 등도 같은 출력이므로 과거 실제 예외 종류/단언 위치를 이것만으로 확정할 수 없음 |

설치 드라이버·현재 SQL은 전달된 원인 분석과 일치한다. **손실 메커니즘은 직접 확인했으나 실제 DB 실패의 세부 지점과 수정 후 동작은 요청2에서 확인할 대상**이다. 세 번째 나머지 단언(전체10건·종결 포함·CLOSED+LINK_NEEDED0)과 네 번째 최신 링크 검사는 이번에도 미실행이다. 환자·상담 화면의 ‘더 보기’에서 기준 행과 같은 밀리초 안의 더 오래된 행이 누락될 수 있는 영향이며, 이 경계 손실은 중복을 만드는 방향이 아니다.

**시각 바인딩 형변환 감사**

`supabase/functions/api/*.ts`, `packages/server-adapters/src/**`, `apps/api`·`apps/worker`의 소스/테스트에서 timestamp/timestamptz·CAST 표현을 검색하고 주변 값의 출처를 확인했다. 빌드 산출물·의존성·private 설정은 대상이 아니다. 분류는 (가) DB 마이크로초 문자열, (나) Date/밀리초 값, (다) SQL fragment다.

| 위치(요청 시작 기준) | 값/분류 | 판정·처리 |
| --- | --- | --- |
| `supabase/functions/api/database.ts:307` 환자 search | `filter.after.createdAt`, (가) | `::text::timestamptz`로 수정. text OID25 경로로 원문 보존 후 SQL 안에서 시각 비교 |
| 같은 파일578행 상담 search | `filter.after.createdAt`, (가) | 같은 수정. queue 유무와 무관한 기존 목록 커서도 포함 |
| 나머지 `supabase/functions/api/*.ts` | 해당 바인딩 cast0 | clock_timestamp()/now()·열 조회·결과 Date 변환은 매개변수 cast가 아님. 변경 없음 |
| `packages/server-adapters/src/**` | 해당 바인딩 cast0 | stores.ts는 위 SQL 재수출. Auth의 `password_mismatch(uuid,timestamptz,uuid)`는 권한 조회용 함수 서명 문자열. 변경 없음 |
| `apps/api`·`apps/worker` | 해당 바인딩 cast0 | 조립·실행 경계. 변경 없음 |
| 지정 제품 범위 합계 | (가)2, (나)0, (다)0 | (가)만 수정. 테스트의 SQL 기대 문자열은 실행 cast가 아니며 회귀 단언을 새 경로에 맞춤 |
| 참고: 범위 밖 `db/postgres/tools/work-queue-scenarios.ts`의 deleted_at | 밀리초 고정 문자열/null, (나) | 변경 없음 |
| 참고: 같은 도구의 submitted_at/revoked_at | 괄호로 감싼 `clock_timestamp()-interval '36 hours'` fragment/null, (다) | 앞선42846 보완을 유지. fixture 시각·링크·기대 개수 변경 없음 |

**변경과 RED → GREEN**

- 제품 변경은 SQL 원본 두 커서의 첫 cast를 text로 지정한 것뿐이다. cursorKey 생성·listCursor·계약·api-core·전역 serializer·드라이버 패치는 변경하지 않는다. 전역 Date 직렬화를 바꾸지 않고 Node/Deno 공용 SQL에서 해결한다. 설치 소스 직접 호출을 원인 근거로 기록하고 별도 드라이버 내부 전용 영구 테스트는 추가하지 않았다.
- `packages/server-adapters/src/postgres/workQueue.test.ts`: 실제 환자/상담 store의 search를 기존 tagged-query 대역으로 실행하는 회귀2건을 추가했다. 매개변수가 원문 `.123456Z` 문자열이며 SQL 안에 값이 인라인되지 않고, 비교식이 `?::text::timestamptz`인지 확인한다. 기존 queue 커서 검사1건도 새 바인딩 경계를 요구한다. DB/OID 협상·실제 페이지 결과를 대역 성공으로 간주하지 않는다.
- **SQL RED:** `npm run test --workspace @outfoot/server-adapters -- src/postgres/workQueue.test.ts` exit1, **3건 AssertionError/4건 통과**. 신규 환자·상담2건과 기존 queue1건 모두 기존 `?::timestamptz`로 실패했다. 매개변수 원문은 보존됐고, 실패 이유는 첫 cast가 text가 아니라는 점이었다. **GREEN:** 같은 명령 exit0, **7건 통과**.
- `workQueueScenarios`는 기존 reportCheck가 호출하는 각 검사 본문을 감싸 실패 때만 `FAIL <고정 검사 이름> <AssertionError|OTHER>`를 출력하고 원래 예외를 다시 던진다. 메시지·actual/expected·ID·SQL·stack을 읽어 출력하지 않는다. CLI의 PASS 증가·종합 성공 시점·safeFailure/exit1·finally 정리·잠금 종료는 그대로다.
- **진단 RED:** `node --experimental-transform-types --no-warnings --test db/postgres/tools/work-queue-scenarios.test.ts` exit1, 준비2건 통과/신규3건 AssertionError. 실제 첫 검사 store의 SQL 경계에서 AssertionError·일반 Error·AssertionError 이름을 가진 임의 객체를 주입했으나 실패 진단이 없어서 실패했다. **GREEN:** 실패 이름/분류만 출력, 동일 예외 재전파, 실패 PASS 없음·후속 검사 미시작·기존 정리 출력과 소유 기록 제거를 확인한다. 실제 DB 정리 증거가 아니라 임시 파일/SQL 대역 검증이다.
- 첫 도구 전체 실행은 **49건 중48 통과/1 실패**였다. 기존 `work-queue-recovery.test.ts`의 ‘추가 주입 전 소유 기록 보존’ 검사가 새 FAIL 한 줄 때문에 기존 오류 로그1개 기대와 달랐다. 보존된12개 상담/6→7개 링크 및 fixture 단언은 그대로 두고, FAIL OTHER와 기존 CLEANUP FAILED 두 줄을 각각 확인하도록 보완했다. 최종 도구 전체 **49건 통과**(기존46+신규3, 자식 검사는 중복 합산하지 않음).

**이번 검증(이전 회차 수치 재사용 없음)**

| 실행 | 결과/범위 |
| --- | --- |
| 관련 SQL 생성 회귀 | 위 RED 후 GREEN7건. 전체 검사에 포함 |
| `node --test db/postgres/tools/*.test.ts` | 최종 exit0,49건. 실제 DB/Docker 접근 없이 임시 파일·대역 검사 |
| `npm run typecheck` | exit0, 전체 workspace·DB 도구·container 도구 |
| `npm run lint -- --max-warnings=0` | exit0, 경고0 |
| `npm test` | exit0, **1,933건 = Vitest1,709 + Node224(5+155+49+15)**. 이 세션 앞선 분석에서 확인한 샌드박스 HTTP EPERM을 근거로 승인받아 실행. 테스트 소유 임시 HTTP 대역/API production 빌드 포함, 실제 DB·Auth·S3 통합 아님 |
| `npm run build` | exit0, 웹/번들 비밀값 검사 통과. JS1,041.88kB(gzip274.57kB), 기존500kB 경고 유지 |
| 설치된 Deno2.1.4 `check --no-remote --node-modules-dir=manual index.ts` (`supabase/functions/api`에서 실행, `DENO_NO_UPDATE_CHECK=1`) | exit0. 기존 로컬 node_modules만 사용, 의존성 설치/갱신·원격 모듈 없음. 최초 `--cached-only` 시도는 이 버전이 옵션을 지원하지 않아 exit1이었고 타입 검사 전 종료 |
| 변경 범위/공백 | `git diff --check`, 시작 SHA256 대조. 기존725파일 중 이번 코드/테스트5+문서4만 변경, Task15·마이그레이션·계약·의존성/lockfile 불변 |

**경계·다음 단계:** 이 요청에서 DB·Docker·기존 서버·브라우저·원격·private 설정 읽기/변경·패키지 설치/갱신·커밋/푸시·하위 에이전트를 실행하지 않았다. 요청한 루트 테스트의 임시 HTTP 대역만 예외로 포함한다. 원격/M07/M08·Task17 이후는 시작하지 않는다. 검증 로그는 `/private/tmp/outfoot-ui16-request1-*.log`에 두고 Git에 추가하지 않는다. 공용 문서에는 Task16 절만 추가하며 Task15 내용은 보존한다.

**Ruling:** 현재 작업 트리 보존과 사용자 지정 최소 수정/검토 순서를 우선해 같은 트리에서 요청1만 수행하고 자체 diff 대조 후 사용자 전달 Claude 검토를 기다린다. SQLSTATE 없음만으로 JS AssertionError였다고 단정하지 않는다. **Claude 검토 → 별도 요청2 승인 → 기존 A안으로4개 실제 검사 모두 확인**이 다음 순서다. 실패하면 다음 검사/재시도로 진행하지 않고 승인된 정리·잔여 확인·정지만 수행한다. Task16은 DB 검증 미완료이며 실제 DB PASS2/4와 이전 종료/잔여0 기록을 그대로 유지한다.

---

#### Task 16 실제 PostgreSQL 검사 재실행 기록(A안·요청 1 보완 후) — 2026-11-01 (Codex)

**판정: 재개 전 대상 확인 실패로 중단. 실제 UI16 검사4건 모두 미실행 / 실행 절차 Claude 검토 대기.** 사용자 전달 Claude의 요청1 검토는 ‘요청2 준비 가능(P1/P2 없음)’이며 이번에는 기존 M02A A안만 한 회차 승인했다. HEAD9870062·기존41파일(추적22/미추적19)·Task15/16/요청1을 보존하고 공개725파일 SHA256을 `/private/tmp/outfoot-ui16-request2-before.json`에 저장했다. 기존 ledger에 이번 기록을 덧붙인다.

| 단계 | 명령/처리 | 종료 코드·결과 |
| --- | --- | --- |
| 0 기준 | `git log --oneline -3`, `git status --short --untracked-files=all`, `git diff --stat` | 0. HEAD9870062·기존41파일 확인 |
| 0 지문/state/역할 | 공개 파일 SHA256 저장, state 경로 존재만 확인, 역할 migration 경로 Git 상태와 로컬 파일 개수 | 0. 공개725파일, stateExists=true, roleFiles=7, rolePathUnchanged=true. state 원문 출력 없음 |
| 0 이미지 | `docker image inspect postgres:17.11-bookworm --format '{{.RepoTags}}'` | 0. 지정 태그 존재. 처음부터 Docker 접근 승인받음; pull 없음 |
| 0 중지 | `docker ps -a --filter name=^outfoot-m02a-ce08ca6e$ --format '{{.Names}} {{.State}}'` | 0. 지정 M02A exited. 처음부터 Docker 접근 승인받음; 다른 대상 조회/실행 없음 |
| 0 기록 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --status` | 0. mode=files,records=0,incomplete=0,database=NOT_CHECKED |
| 1 재개 전 확인 | 파일 없는 Node 래퍼: 기존 `loadTarget()`→기존 대상 이름 확인→예정된 `npm run pg:up`→포트 전후 비교 | **래퍼1. `{"upAttempted":false,"error":"TARGET_MISMATCH"}`. pg:up 호출 전 중단**. 처음부터 Docker 접근 승인받음 |
| 1 실제 재개 | `npm run pg:up` | **미실행**. 포트 전후 비교 결과도 없음 |
| 2 상태 | `npm run pg:status` | 미실행 |
| 3 역할 원장 | 기존 bootstrap 연결의 읽기 전용 역할 원장/파일 이름·순서·체크섬 대조 | 미실행. 로컬7파일 확인을 DB 원장7개 증거로 쓰지 않음 |
| 4 API 준비/원장 재확인 | `npm run pg:prepare-api` 및 3단계 반복 | 미실행. 새 migration0건을 DB 대조한 것으로 보고하지 않음 |
| 5 설정 대조 | `loadTarget`·`readDatabaseFile`의 설정5항목 비교 | 미실행 |
| 6 UI16 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts` | **미실행**. 실제 검사 실행 횟수0, TARGET/PASS/FAIL/종합 성공 출력 없음 |
| 7 기록/복구 | UI16 `--status`, 필요시 기록별 상태/정리 | 미실행. 0~5 불일치 중단 규칙 적용; 0단계 파일0만 확인됨 |
| 8 DB 잔여 | 승인된 표식 기관 개수 읽기 전용 확인 | 미실행. 이번 DB 잔여0 증거 없음 |
| 9 중지/종료 확인 | `npm run pg:stop`, 종료 시 `docker inspect` | 미실행. 재개하지 않았으므로 정지 불필요; 마지막 직접 상태는0단계 exited |

**검사 이름별 결과(모두 호출 전)**

1. 미실행 — `MINE/organization counts exclude finalized, deleted and the other organization`
2. 미실행 — `each queue returns its exact IDs and agrees with literal contract cases`
3. 미실행 — `queue paging preserves created_at/id order without repeats; unfiltered search retains finalized`
4. 미실행 — `created_at outranks link id; revoked/expired latest link never falls back to older active/submitted`

UI16 `FAIL <검사 이름> <분류>` 줄은 없다. 유일한 실패 출력은 위 래퍼의 안전한 TARGET_MISMATCH다. 원문 오류/접속값/SQL/식별값을 출력하거나 추가 조사하지 않았다. 승인된 Docker 접근으로 시작했으며 **인프라 권한 재시도0, UI16 재시도0**이다.

**실행 순서의 차이와 중단 판단**

- 포트 변경 여부만 출력하려고 Codex가 기존 A안의 `pg:up` 앞에 `loadTarget()`/이름 확인을 추가했다. 기존 `up()`은 저장된 대상을 확인하고 재개·포트 갱신 후 전체 대상을 대조하지만, 이번 선행 확인은 그 갱신보다 앞선다. 따라서 이번 사전 확인 실패를 제품 SQL·커서 보완 실패 또는 실제 A안 검사 실패로 간주하지 않는다. 정확히 어느 조건이 달랐는지는 안전 출력만으로 특정하지 않았고, 추가 진단은 금지 범위라 수행하지 않았다.
- `upAttempted`는 pg:up 자식 명령을 호출하기 직전에만 true가 된다. 이번 false 출력은 **pg:up을 호출하지 않았다는 근거**다. DB 연결·fixture 생성·역할/설정 갱신·잠금 획득·정리가 수행됐다는 근거는 없다. 기존 볼륨/자격증명은 조작하지 않았다.
- **Ruling:** 0~5단계 기대 불일치 시6단계로 가지 않고, 재개했을 때만9단계를 수행하라는 지시를 적용했다. 선행 확인을 생략하고 계속하거나 같은 명령을 재시도하지 않는다. 기존 A안과 이번 선행 확인의 차이를 기록하고 Claude 검토 뒤 별도 재실행 결정을 기다린다.

**문서·검증·제한**

README·docs15·docs26·이 계획과 기존 ledger에 이번 중단 결과만 추가한다. 이전 실제 PASS2/4·정리/잠금/잔여0·정지 기록, 요청1 원인/RED/GREEN은 그대로 보존한다. 시작 공개725파일 지문과 끝 지문을 대조해 **문서4개 외 변경0**을 확인하고 `git diff --check`·변경 문서/ledger 공백을 검사한다. 코드/테스트를 바꾸지 않았으므로 테스트·typecheck·lint·build는 반복하지 않는다.

이번 증거는 사전 로컬 파일/이미지/중지/파일 기록 확인과 재개 전 대상 확인 실패뿐이다. SQL 집계·queue 검색·마이크로초 페이지·최신 링크 규칙은 이번에 미검증이며, API/Auth 업무 흐름·화면·실제 동시 경합·5초 초과 유휴·단절도 미검증이다. M02A 외 대상·M06·Supabase·기존 서버·브라우저·원격·패키지·커밋/푸시·하위 에이전트는 실행하지 않았다. 승인된 기존 loadTarget 내부 확인 외 private 설정 원문 직접 읽기/출력·변경은 없다.

**다음: Claude가 이번 사전 확인 절차와 기존 A안의 순서 차이를 검토 → 별도 재실행 결정.** 실제4건 통과와 실행 기록 검토 후에만 사용자가 Task16 완료·Task15/16 커밋 여부를 결정한다. Task16 DONE·Task17/M07/M08 진행으로 바꾸지 않는다.

---

#### Task 16 실제 PostgreSQL 검사 재실행 기록(A안·재개 전 선행 확인 제거 후) — 2026-11-01 (Codex)

**판정: pg:up 호출 결과 미확인으로 중단. 실제 UI16 검사4건 모두 미실행 / 실행 기록 검토 대기.** 사용자는 앞선 사전 `loadTarget()` 문제를 제거한 보완 절차의 실행을 승인했다. 사전 확인을 통과한 뒤 pg:up을 한 번 호출했으나 도구 응답 잘림으로 완료 출력·종료 코드를 확보하지 못했다. 이번 중단은 실행 응답 확보 문제이며 제품 SQL 또는 pg:up 자체 실패로 판정하지 않는다. HEAD9870062·기존41파일(추적22/미추적19)을 보존하고 공개725파일 SHA256을 `/private/tmp/outfoot-ui16-request2-corrected-before.json`에 저장했다.

| 단계 | 명령/처리 | 종료 코드·결과 |
| --- | --- | --- |
| 0 기준 | `git log --oneline -3`, `git status --short --untracked-files=all`, `git diff --stat` | 0. HEAD9870062·기존41파일 확인 |
| 0 지문/state/역할 | 공개 파일 SHA256 저장, state 경로 존재만 확인, 역할 migration 경로 Git 상태/파일 개수 | 0. 공개725파일, stateExists=true, roleFiles=7, rolePathUnchanged=true |
| 0 이미지 | `docker image inspect postgres:17.11-bookworm --format '{{.RepoTags}}'` | 0. 지정 이미지 존재. 처음부터 Docker 접근 승인 |
| 0 중지 | `docker ps -a --filter name=^outfoot-m02a-ce08ca6e$ --format '{{.Names}} {{.State}}'` | 0. 지정 M02A exited |
| 0 파일 기록 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --status` | 0. mode=files,records=0,incomplete=0,database=NOT_CHECKED |
| 1 재개 | 파일 없는 Node 래퍼의 `npm run pg:up` 1회 호출. 재개 전 loadTarget 없음 | **완료 출력/종료 코드 미확인.** 도구 응답이 잘려 확보하지 못함. 실행하지 않았다고 간주하지 않고 중단/정지로 전환. portChanged=NOT_CHECKED이며 실제 비교 결과 없음 |
| 2 상태 | `npm run pg:status` | 미실행 |
| 3 역할 원장 | bootstrap 읽기 전용 원장/로컬7파일 이름·순서·체크섬 대조 | 미실행. 로컬7파일을 DB 원장 증거로 쓰지 않음 |
| 4 API 준비/원장 재확인 | `npm run pg:prepare-api` 및 3단계 반복 | 미실행. 새 migration0건을 원장 대조한 것으로 보고하지 않음 |
| 5 설정 대조 | `loadTarget`·`readDatabaseFile`의 설정5항목 비교 | 미실행 |
| 6 UI16 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts` | **미실행.** 실제 실행0회, TARGET/PASS/FAIL/CLEANUP/LOCK/종합 성공 출력 없음 |
| 7 파일 기록 | 정지 후 UI16 `--status` 재확인 | 0. records=0,incomplete=0,database=NOT_CHECKED. 기록별 상태/정리는 불필요 |
| 8 DB 잔여 | 승인된 UI16 표식 기관 COUNT | 미실행. 이번 DB 잔여0 증거 없음 |
| 9 정지 | `npm run pg:stop` | **0.** 기존 대상 확인/DB 연결·버전 조회 후 정지. 포트32771, PostgreSQL17.11(Debian17.11-1.pgdg12+2), 업무 migration11. `M02A container stopped; volume and credentials retained` |
| 9 종료 확인 | `docker inspect outfoot-m02a-ce08ca6e --format '{{json .State.Status}} {{json .State.Running}} {{json .State.ExitCode}}'` | **0. exited / false / 0.** 기존 볼륨·자격증명 보존 |

실제 진행 순서는0→1→중단→9→최종 inspect/파일 상태 확인이다. Docker/DB 명령은 처음부터 접근 승인을 요청했다. **인프라 권한 재시도0, pg:up 재호출0, UI16 재시도0**이다. pg:stop이 확인한 DB 연결·버전은 그 명령의 증거이며 미확인 pg:up 종료 코드를0으로 채우는 근거로 사용하지 않는다. `pg:status`를 실행했다고도 기록하지 않는다.

**검사 이름별 결과(모두 호출 전)**

1. 미실행 — `MINE/organization counts exclude finalized, deleted and the other organization`
2. 미실행 — `each queue returns its exact IDs and agrees with literal contract cases`
3. 미실행 — `queue paging preserves created_at/id order without repeats; unfiltered search retains finalized`
4. 미실행 — `created_at outranks link id; revoked/expired latest link never falls back to older active/submitted`

FAIL 줄은 없다. UI16 잠금/소유 자료 준비/정리 경로를 호출하지 않았다. 종료 후 파일 기록0은 DB 잔여 COUNT 또는 잠금 해제의 대체 증거가 아니다. 이전 실제 PASS2/4·요청1 RED/GREEN·이전 정리/잔여0·직전 사전 확인 실패 이력과 이번 결과를 합산하지 않는다.

**문서·검증·범위**

- README·docs15·docs26·이 계획에 이번 회차를 추가하고 기존 ledger에는 append만 한다. 시작 공개725파일 지문 대비 문서4개 외 변경0과 `git diff --check`·문서/ledger 공백을 확인한다. Task15 절/파일·코드/테스트·역할 migration·의존성은 보존한다. 테스트/typecheck/lint/build는 실행하지 않고 이전 수치를 재사용하지 않는다.
- private 설정 원문을 직접 읽거나 출력/수동 수정하지 않았다. 승인된 pg:up 내부 state 갱신 가능성은 있으므로 private 설정 불변을 주장하지 않는다. pg:prepare-api는 미실행이며 볼륨/자격증명은 유지한다. SQL·원문 예외·환자/기관 식별값은 출력하지 않았다.
- 이번 증거는 사전 확인, pg:up 호출, pg:stop 내부 대상 확인/DB 연결·정지, 최종 exited/running=false/exit0와 파일 기록0이다. SQL 집계·queue 검색·마이크로초 커서 페이지·최신 링크는 미검증이다. 환자 목록의 실제 DB 페이지 검사는 기존 UI16 네 검사에 포함되지 않으므로 향후4/4만으로 환자 목록까지 확인했다고 확대하지 않는다. API/Auth 업무 흐름·화면·실제 동시 경합·5초 초과 유휴·연결 단절도 미검증이다.
- 다른 컨테이너·M06·Supabase·기존 서버·브라우저·원격·패키지 설치/갱신·커밋/푸시·하위 에이전트·Task17/M07/M08는 실행하지 않았다.

**다음:** 실행 기록 검토 → 출력·종료 코드를 보존하는 실행 방식으로 별도 A안 재실행 결정 → 실제4건 확인과 기록 검토 후 사용자가 Task16 완료·Task15/16 커밋 여부 결정. Task16을 DONE으로 바꾸지 않는다.

---

#### Task 16 실제 PostgreSQL 검사 재실행 기록(A안·실행 결과 파일 보존 후) — 2026-11-01 (Codex)

**판정: 실제 SQL4/4 통과·실행 기록 검토 대기. Task16 DONE은 사용자 결정 전이다.** 이번 사용자 승인 A안을 기존 M02A에 한 회차 실행했다. HEAD9870062·기존41파일(추적22/미추적19)을 보존했고 공개725파일 SHA256을 이번 전용 디렉터리 `/private/tmp/outfoot-ui16-request2-bjvazydi/public-before.json`에 저장했다. 실행은2026-11-01 23:14~23:16 KST이며 결과 JSON의 시각은 UTC다. 이전 PASS2/4·요청1 RED/GREEN·사전 loadTarget 중단·직전 응답 유실 기록과 합산하거나 대체하지 않는다.

**결과 보존과 실행 경계**

- 사용자 승인 임시 래퍼 `run.mjs`는 저장소 밖 이번 디렉터리에만 둔다. 고정된 단계별 기존 명령을 호출하고 `*.started.json`의 배타적 생성으로 같은 단계의 중복 호출을 거부한다. 재개 전 loadTarget은 호출하지 않는다.
- 허용된 결과만 `*.events.jsonl`에 기록하고, 자식 명령 종료 코드·출력 해석 여부·래퍼 종료 코드·안전한 결과를 `*.result.json`에 fsync 후 rename한 다음 대화에 출력한다. 결과 파일에 SQL/원문 예외/자격증명/자료 식별값을 넣지 않는다. pg:up의 포트 외 접속값은 결과에서 제외한다.
- 이번 시작/완료 파일은 기준 확인을 포함해 각각15개, 미완성 pending0개다. 모든 자식 명령/래퍼 exit0·출력 해석 성공, 알 수 없는 출력0줄이다. 임시 래퍼는 `node --check` exit0을 확인했으며 제품 테스트를 실행한 것으로 세지 않는다.
- Docker/DB 접근은 처음부터 승인 요청했다. **인프라 권한 재시도0·pg:up 재호출0·실제 UI16 실행1회·재시도0**이다. 이전 포트를 직접 읽어 비교하지 않아 portChanged=NOT_CHECKED로 기록한다.

| 단계 | 명령/처리 | 종료 코드·결과 | 완료 파일 |
| --- | --- | --- | --- |
| 0 기준 | `git log --oneline -3`, `git status --short --untracked-files=all`, `git diff --stat`; 공개 SHA256/state 존재/역할 파일 검사 | 0. HEAD9870062·41파일·공개725파일, stateExists=true, 역할7파일/Git 변경 없음 | `00-baseline.result.json` |
| 0 이미지 | `docker image inspect postgres:17.11-bookworm --format '{{.RepoTags}}'` | 0. 지정 이미지 존재, pull 없음 | `00-image.result.json` |
| 0 중지 | `docker ps -a --filter name=^outfoot-m02a-ce08ca6e$ --format '{{.Names}} {{.State}}'` | 0. 기존 M02A exited | `00-stopped.result.json` |
| 0 파일 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts --status` | 0. records0/incomplete0/database NOT_CHECKED | `00-files.result.json` |
| 1 재개 | `npm run pg:up` | 0. 기존 M02A·포트32772·READY, portChanged NOT_CHECKED | `01-up.result.json` |
| 2 상태 | `npm run pg:status` | 0. PostgreSQL17.11(Debian17.11-1.pgdg12+2), 업무 migration11 | `02-status.result.json` |
| 3 원장 | 기존 loadTarget→connectTarget(bootstrap)→read-only 원장과 정렬된 로컬7파일 SHA256 비교 | 0. localFiles7/ledgerRows7, namesMatch/orderMatch/checksumsMatch/allMatch 모두true | `03-roles.result.json` |
| 4 준비 | `npm run pg:prepare-api` | 0. prepared=true, 기존 API 연결 역할, 자격증명 비출력 | `04-prepare.result.json` |
| 4 원장 재확인 | 3단계와 같은 읽기 전용 비교 | 0. 같은7/7·비교 모두true. 준비 전후 일치하므로 새 역할 migration0 | `04b-roles.result.json` |
| 5 설정 | 기존 loadTarget·readDatabaseFile의 설정 비교 | 0. host/port/cluster/identity/database 모두true만 출력 | `05-config.result.json` |
| 6 실제 검사 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-work-queue-local.ts` | **0. TARGET 확인→PASS4→CLEANUP→UI16_LOCK_RELEASED→종합4건 통과** | `06-ui16.result.json` |
| 7 파일 | UI16 `--status` 재실행 | 0. records0/incomplete0/database NOT_CHECKED. 기록별 상태/정리는 불필요 | `07-files.result.json` |
| 8 DB 잔여 | 기존 검증된 bootstrap 연결의 read-only UI16 표식 기관 COUNT | 0. ui16SyntheticOrganizations=0만 출력 | `08-residue.result.json` |
| 9 정지 | `npm run pg:stop` | 0. M02A 정지, 볼륨·자격증명 보존 | `09-stop.result.json` |
| 9 종료 확인 | `docker inspect outfoot-m02a-ce08ca6e --format '{{.State.Status}} {{.State.Running}} {{.State.ExitCode}}'` | 0. **exited / false / 0** | `09b-inspect.result.json` |

**검사 이름별 실제 결과**

| 결과 | 검사 이름 |
| --- | --- |
| PASS | `MINE/organization counts exclude finalized, deleted and the other organization` |
| PASS | `each queue returns its exact IDs and agrees with literal contract cases` |
| PASS | `queue paging preserves created_at/id order without repeats; unfiltered search retains finalized` |
| PASS | `created_at outranks link id; revoked/expired latest link never falls back to older active/submitted` |

FAIL 줄은 없다. 실제 검사 뒤 `CLEANUP UI16 owned synthetic rows absent; record removed; no roles/triggers/configuration changed`, `UI16_LOCK_RELEASED`, `UI16 real PostgreSQL scenarios passed: 4; synthetic SQL state fixtures, not Auth/API workflow evidence`를 순서대로 확인했다. 파일 기록0과 별도 읽기 전용 DB COUNT0을 각각 확인했으며 하나로 다른 증거를 대신하지 않는다. 위 CLEANUP의 roles/configuration 불변 문구는 UI16 시나리오 범위이며 앞선 승인된 pg:prepare-api까지 불변이었다는 뜻이 아니다.

**문서·검증·제한**

- README·docs15·docs26·이 계획 Task16 절에 이번 회차를 추가하고 ledger에는 append만 한다. 이전 문서 내용과 Task15 절을 보존한다. 시작 공개725파일 지문 대비 **허용 문서4개 외 변경0**, `git diff --check`·변경 문서/ledger 공백 검사를 확인한다. 코드/테스트·역할 migration·의존성/lockfile은 변경하지 않는다.
- 테스트·typecheck·lint·build·Deno는 이번에 실행하지 않는다. 이전 요청1 또는 부분 검사 수치를 이번 검증 수치로 재사용하지 않는다. 이번 검증은 실제 UI16 네 검사·정리/상태/잔여/종료와 문서 범위/공백 검사다.
- 승인된 pg:up/pg:prepare-api 내부 state/API 설정 갱신은 포함한다. private 설정 원문 직접 읽기/출력·수동 변경은 없으며 공개 파일 지문 불변을 private 설정 불변으로 확대하지 않는다. 볼륨·자격증명을 보존했다.
- 증거는 **합성 상태 표에 대한 제품 SQL 집계·queue 검색·상담 마이크로초 커서 페이지·최신 링크 규칙과 소유 정리·잠금**이다. 환자 목록의 실제 DB 페이지는 UI16 네 검사에 포함되지 않아 미검증이다. API/Auth 업무 흐름·화면·실제 동시 실행 경합·5초 초과 유휴·연결 단절도 미검증이다.
- 다른 컨테이너·M06·Supabase·기존 서버·브라우저·원격·패키지 설치/갱신·커밋/푸시·하위 에이전트·Task17/M07/M08는 실행하지 않았다. 승인된 pg:prepare-api 밖의 migration·seed·GRANT는 실행하지 않았다.

**다음:** 실행 기록 검토 → 통과 시 사용자가 Task16 완료·Task15/16 커밋 여부 결정 → Task17. 이번에는 Task16 DONE으로 변경하지 않는다.

---

#### Task 15·16 완료·커밋 인계 — 2026-11-01 (Codex)

사용자가 실제SQL4/4 및 필수 보완 없음이라는 이번 실행·기록 범위의 대조 결과 뒤 **커밋과 다음 작업 요청문 작성**을 지시했다. 이를 Task15·16 완료/로컬 커밋 인계 승인으로 반영한다. Task15는 사용자 전달 Claude/P3의 ‘다음 묶음 진행’ 판정이 있었고, Task16 요청1은 사용자 전달 Claude의 ‘요청2 준비 가능(P1/P2 없음)’ 판정 뒤 실제SQL4/4를 확인했다. 이번 실행 기록은 Codex가 대조했으며 별도 Claude 최종 검토를 받았다고 기록하지 않는다.

- Task15 **DONE — 최종결과 UI·로컬 회귀 범위**. Task16 **DONE — 작업함 API·단위/회귀·합성 실제 PostgreSQL4/4 범위**. 기존 실패·미실행·부분 통과·RED/GREEN 이력은 그대로 보존한다.
- 기존41파일(추적22/신규19)을 한 로컬 커밋에 포함한다. 코드/테스트·역할 migration·계약·의존성은 이번 마무리에서 추가 변경하지 않는다. 검증 시점의 공개725파일 SHA256과 대조해 문서4개 외 변경0을 확인하고 stage 경로/내용·공백을 검사한다. private 설정·실행 결과 임시 파일·ignored ledger는 Git에 추가하지 않는다.
- **Ruling:** 사용자의 커밋 선택과 기존 테스트 비반복 지시를 우선해 같은 작업 트리에서 로컬 커밋만 한다. 코드 지문이 동일하므로 완료 스킬의 전체 테스트 반복/선택 메뉴·별도 worktree/merge/PR·정리 절차를 추가하지 않는다. 이번에 테스트/typecheck/lint/build/Deno·DB/Docker/서버/브라우저/원격을 재실행하지 않는다. 이전 통과 수치를 새 검증 결과로 세지 않는다.
- 환자 목록 실제 DB 페이지·API/Auth 업무 흐름·화면·실제 동시 경합·5초 초과 유휴·단절은 미검증이다. Task15 P3-3 모달 Tab 후보 공통화는 Task23 후속으로 유지한다. M07/M08·실자료/원격 운영 승인으로 확대하지 않는다.
- 다음은 Task17 요청문 인계이며, 이번에는 Task17 구현/패키지 설치·Task18 이후·푸시는 수행하지 않는다. 다음 작업은 계획 Task17의 QR·촬영 전 대상 확인·파일 수명·기존 업로드/권한 유지 범위만 별도 요청으로 실행한다.

---

### Task 17: QR 촬영 진입과 휴대폰 촬영 화면

**Files:**
- Modify: `package.json`(apps/web 의존성), `package-lock.json`
- Create: `apps/web/src/components/media/CaptureQr.vue`, `CaptureQr.test.ts`
- Create: `apps/web/src/pages/CapturePage.vue`, `CapturePage.test.ts`
- Modify: `apps/web/src/router/index.ts`(경로 `/capture/:consultationId`, `requiresStaff`), `SummaryPanel.vue`·`MediaSlotCard.vue`·`CaptureSummaryCard.vue`의 QR 버튼(PC에서만, 터치 기기는 ④ 이동 링크 — U3), `MediaPanel.vue`(터치 기기 ④의 올리기 전 확인)

**Interfaces:**
- Consumes: `MediaSlotCard`·`useTouchInput`·`stubMatchMedia`(Task 13), 기존 직원 인증 라우터 가드
- Produces: `<CaptureQr :consultation-id>` — 버튼 → `UiSidePanel` 안 QR + “휴대폰 카메라로 찍어 여세요. QR만으로는 열리지 않고 로그인이 필요합니다.”(U5) + 주소 텍스트. QR 내용: `${location.origin}/capture/${consultationId}`(토큰·권한 없음)

- [x] **Step 1: 라이브러리 확인(코드 전)** — `qrcode`(npm) 최신 안정 버전의 공식 저장소·라이선스(MIT 여부)·브라우저 ESM 지원·의존성 수를 확인해 결과를 이 계획 Task 17 아래에 기록. 조건(MIT 등 허용 라이선스, 런타임 의존성 최소, 2주 이상 된 버전) 불충족 시 중단하고 사용자에게 대안 보고.

Run: `npm view qrcode version license dependencies repository.url --json`
Expected: license `MIT`. 설치: `npm install qrcode@<확인한 정확한 버전> --workspace @outfoot/web --save-exact` (루트 lockfile 갱신 확인)

- [x] **Step 2: 실패 테스트**

```ts
// CaptureQr.test.ts
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async (text: string) => `data:image/png;base64,${btoa(text)}`) } }));
it("QR에는 촬영 경로만 담고 토큰·권한 값을 담지 않는다", async () => {
  const wrapper = mount(CaptureQr, { attachTo: appRoot(), props: { consultationId: captureId } });   // QR 패널은 Teleport(R1·R7)
  await wrapper.get("button").trigger("click"); await flushPromises();
  const encoded = atob(bodyGet('[role="dialog"] img').attributes("src")!.split(",")[1]);   // QR은 Teleport된 패널 안
  expect(encoded).toBe(`${location.origin}/capture/${captureId}`);
  expect(bodyGet('[role="dialog"]').text()).toContain("QR만으로는 열리지 않고 로그인이 필요합니다");
});
// CapturePage.test.ts
it("촬영 화면은 그 상담의 좌우 발도장·사진 카드 4개만 보여 준다", async () => {
  const { wrapper } = await mountCapture({ canEdit: true });
  expect(wrapper.findAll(".media-slot-card")).toHaveLength(4);
});
// V1(2026-10-22): 화면 전체 문자열의 부정 검사는 제목 “… · 발도장·사진 촬영”의 ‘사진 촬영’과 겹쳐, 올리기 행동을 정확히 숨겨도 실패합니다.
// 올리기 행동은 정확한 버튼 이름과 Task 13의 입력 선택자(capture-input·upload-input)로만 셉니다. 제목은 조회 전용에서도 그대로 둡니다.
// 고정 응답: mountCapture는 파일 없는 4칸(syntheticMediaList([], canEdit))이며, 편집 여부는 서버 권한값 canEdit만 따릅니다.
const exactButtons = (wrapper: VueWrapper, name: string) => wrapper.findAll("button").filter((candidate) => candidate.text().trim() === name);
it.each([
  [true, true, { capture: 4, upload: 4 }],    // 터치·편집 가능: 빈 칸마다 [사진 촬영] + [이미지 업로드]
  [false, true, { capture: 0, upload: 4 }],   // PC에서 연 경우·편집 가능: [이미지 업로드]만
  [true, false, { capture: 0, upload: 0 }],   // 터치·조회 전용
  [false, false, { capture: 0, upload: 0 }],  // PC·조회 전용
] as const)("촬영 화면: 터치=%s·편집=%s이면 올리기 버튼·입력이 정해진 수만 있고, 제목은 유지되며 QR은 없다(U3·V1)", async (isTouch, canEdit, expected) => {
  stubMatchMedia(isTouch);                                                   // afterEach에서 vi.unstubAllGlobals()
  const { wrapper } = await mountCapture({ canEdit });
  expect(exactButtons(wrapper, "사진 촬영")).toHaveLength(expected.capture);
  expect(wrapper.findAll('[data-test="capture-input"]')).toHaveLength(expected.capture);
  expect(exactButtons(wrapper, "이미지 업로드")).toHaveLength(expected.upload);
  expect(wrapper.findAll('[data-test="upload-input"]')).toHaveLength(expected.upload);
  if (!canEdit) expect(wrapper.findAll('input[type="file"]')).toHaveLength(0);   // 교체 입력을 포함한 모든 파일 입력 없음
  expect(wrapper.get('[data-test="capture-title"]').text()).toContain("발도장·사진 촬영");   // 제목은 조회 전용에서도 유지
  expect(exactButtons(wrapper, "휴대폰으로 촬영 (QR)")).toHaveLength(0);   // 촬영 화면은 어떤 기기에서도 QR 없음
});
// SummaryPanel.test.ts·CaptureSummaryCard.test.ts(U3)
it.each([[true, "④ 촬영으로 이동 →"], [false, "휴대폰으로 촬영 (QR)"]] as const)("터치=%s이면 요약 패널의 촬영 진입은 '%s'이다", async (isTouch, label) => {
  stubMatchMedia(isTouch);
  const { wrapper } = await mountWorkspace({ route: "visit" });
  const summary = wrapper.get('[data-test="summary-panel"]');
  expect(summary.text()).toContain(label);
  expect(summary.text()).not.toContain(isTouch ? "휴대폰으로 촬영 (QR)" : "④ 촬영으로 이동 →");
});
it("터치 기기의 촬영 요약 카드는 QR 없이 '④에서 촬영 →' 하나만 둔다", async () => {
  stubMatchMedia(true);
  const { wrapper } = await mountWorkspace({ route: "visit" });
  const card = wrapper.get('[data-test="capture-summary"]');
  expect(card.text()).toContain("④에서 촬영 →");
  expect(card.text()).not.toMatch(/QR|④에서 확인/);
});
it("로그인하지 않은 상태로 열면 로그인 후 같은 촬영 화면으로 돌아온다", async () => {
  const { router } = await mountCapture({ authenticated: false });
  expect(router.currentRoute.value.name).toBe("login");
  expect(router.currentRoute.value.query.redirect).toBe(`/capture/${captureId}`);
});
```

- [x] **Step 3: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/media/CaptureQr.test.ts src/pages/CapturePage.test.ts` / Expected: FAIL
- [x] **Step 4: 구현** — `CaptureQr.vue`: `import QRCode from "qrcode"`, 클릭 시 `QRCode.toDataURL(url, { margin: 1, width: 240 })`, `UiSidePanel` 안 `img alt="상담 촬영 화면 QR 코드"`. `CapturePage.vue`: 상단 `h1[data-test="capture-title"]` “환자 · 회차 · 발도장·사진 촬영”(기존 `getConsultationWork`, 조회 전용에서도 같은 제목, V1), `listMedia({ kind: "staff", consultationId })`, `MediaSlotCard` 4개(2열 격자, `<768px`에서도 2열, `MediaPanel :show-qr="false"`), 파일 입력은 Task 13 카드의 기기별 입력을 그대로 씁니다(터치 기기: `capture="environment"` 입력 + 일반 입력, 모두 `accept="image/jpeg,image/png,image/webp"` — 이전 계획의 `accept="image/*"` 단일 입력은 서버 허용 형식과 맞추려고 바꿈, U3), 하단 “PC 화면에서 ‘목록 다시 확인’을 누르면 반영됩니다”. `SummaryPanel`·`CaptureSummaryCard`(`data-test="capture-summary"`)는 `useTouchInput()`이 참이면 `CaptureQr` 대신 `RouterLink`(“④ 촬영으로 이동 →” / “④에서 촬영 →”)를 렌더하고, 요약 패널에는 발도장 등록 여부 한 줄(“왼쪽 등록됨 · 오른쪽 미등록”)을 함께 둡니다. 라우터: `{ path: "capture/:consultationId", name: "capture", component: CapturePage, meta: { requiresStaff: true } }`를 직원 레이아웃 children에 추가(작업 공간 밖, 메뉴 아이콘 막대 없이 단순 머리). 권한·업로드는 기존 서비스 그대로.
- [x] **Step 4a: 촬영 대상 재확인과 선택 파일의 수명(설계 6절 ④·14절, 2026-10-18 Codex 지적 1·2·5 반영)**

  상태 소유: 확인 전 파일은 **부모 `MediaPanel`**이 `captureCandidate`로 보관합니다(카드는 `pick(file)`만 올림).

```ts
type CaptureCandidate = {
  file: File; previewUrl: string; epoch: number;
  consultationId: string; slotKey: "FOOTPRINT-LEFT" | "FOOTPRINT-RIGHT" | "FOOT_PHOTO" | "NAIL_PHOTO";
  selection: MediaSelection; targetLabel: string;     // 예: "합성 환자 다 · 1회 · 왼쪽 발도장"
};
```

  - **확인을 거치는 경우(U3)**: `confirmBeforeUpload` prop이 켜진 촬영 화면, 또는 **고른 순간** `useTouchInput()`이 참인 ④ 단계. 고른 뒤 판별이 바뀌어도 이미 만든 후보는 확인 창을 유지하고 전송하지 않습니다(Review Focus 6). PC의 ④는 현행대로 고르면 바로 진행합니다.
  - **선택**(위 경우만): `pick(file)` → 파일·상담 ID·칸·선택값·대상 문장·현재 `epoch`를 함께 고정하고 `previewUrl = URL.createObjectURL(file)`. 이때는 네트워크 요청이 없습니다.
  - **확인 전 취소**: `URL.revokeObjectURL(previewUrl)`, `captureCandidate = null`, 해당 `input.value = ""`.
  - **확인**: `epoch`·상담 ID가 지금과 같은지 다시 확인한 뒤 `revokeObjectURL(previewUrl)`(미리보기만 해제)하고, `chosenFile = file`로 넘겨 Task 13의 업로드 절차(`prepareMediaUpload` 1회 → `pending` → `execute()`)를 시작합니다. 확인 뒤 결과 불명이면 기존 `pending`이 같은 File·본문·요청 키를 보관하며, 재확인에서 `prepareMediaUpload`를 다시 부르지 않습니다. **미리보기 URL 해제와 업로드용 File 폐기는 별개**입니다.
  - **이탈과 무효화(2026-10-18 Codex 지적 12)** — 세 경우를 구분합니다.
    1. 다른 화면·상담으로 이동하려 할 때: `guard`의 `isDirty`에 `!!captureCandidate.value`를 더해 기존 이탈 확인을 엽니다. **이동 취소 → 후보 보존**, **이탈 확인 → 이동 직후 후보 폐기**(미리보기 해제, 전송 없음).
    2. 강제 세션 종료(`clearPrivate`)·언마운트(`disposed`): 확인 없이 즉시 폐기.
    3. 새로고침·창 닫기: `beforeUnload`(현행 `MediaPanel.vue:211`)의 조건에 `captureCandidate`를 더해 브라우저 확인을 띄웁니다.

  실패 테스트(하네스 `mountCapture`·`chooseFile`):

```ts
it("촬영 화면 맨 위에 환자·회차·상담일을, 카드마다 올릴 곳을 보여 준다", async () => {
  const { wrapper } = await mountCapture();
  expect(wrapper.get('[data-test="capture-target"]').text()).toMatch(/합성 환자 다 · 1회 · \d{4}\. \d{1,2}\. \d{1,2}\./);
  expect(wrapper.get('[data-slot="FOOTPRINT-LEFT"]').text()).toContain("이 사진을 올릴 곳: 왼쪽 발도장");
});
it("고르면 미리보기와 대상 문장만 보이고, 확인 전에는 예약·전송·완료 호출이 0회다", async () => {
  const { wrapper, api } = await mountCapture();
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]'));
  const confirm = bodyGet('[data-test="capture-confirm"]');                               // 확인 창은 Teleport(R7)
  expect(confirm.text()).toContain("합성 환자 다 · 1회 · 왼쪽 발도장");
  expect(confirm.find("img").attributes("src")).toBe("blob:synthetic-preview");
  for (const fn of [api.requestMediaUpload, api.transferMediaFile, api.putMediaFile, api.completeMediaUpload]) expect(fn).not.toHaveBeenCalled();
  await confirm.get('[data-test="confirm"]').trigger("click"); await flushPromises();
  expect(api.prepareMediaUpload).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ mediaType: "FOOTPRINT", laterality: "LEFT" }));
  expect(api.requestMediaUpload).toHaveBeenCalledTimes(1);
});
it("확인 전 취소하면 전송하지 않고 파일 참조·입력값·미리보기 주소를 정리한다", async () => {
  const { wrapper, api } = await mountCapture();
  const input = wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]');
  await chooseFile(input);
  await bodyGet('[data-test="capture-confirm"] .secondary-button').trigger("click"); await flushPromises();
  expect(api.prepareMediaUpload).not.toHaveBeenCalled();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview");
  expect((input.element as HTMLInputElement).value).toBe("");
  expect(bodyFind('[data-test="capture-confirm"]')).toBeNull();
});
it("확인 뒤 응답이 유실되면 같은 File·요청 본문으로 재확인하고 prepareMediaUpload를 다시 부르지 않는다", async () => {
  const { wrapper, api } = await mountCapture();
  api.requestMediaUpload.mockResolvedValueOnce({ asset: syntheticMediaAsset({ status: "PENDING" }), uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z", transport: "NODE_JSON" });
  api.transferMediaFile.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
  const file = await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]'));
  await bodyGet('[data-test="capture-confirm"] [data-test="confirm"]').trigger("click"); await flushPromises();
  await button(wrapper, "같은 파일 요청 다시 확인").trigger("click"); await flushPromises();
  expect(api.prepareMediaUpload).toHaveBeenCalledTimes(1);
  expect(api.transferMediaFile.mock.calls[0]![2]).toBe(file);
  expect(api.completeMediaUpload).toHaveBeenCalledTimes(1);
});
it("확인 전 다른 상담으로 이동하면 이탈 확인이 열리고, 취소하면 후보를 보존한다", async () => {
  const { wrapper, router } = await mountCapture();
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]'));
  await router.push("/capture/00000000-0000-4000-8000-000000000199").catch(() => undefined); await flushPromises();
  expect(router.currentRoute.value.fullPath).toBe(`/capture/${captureId}`);
  expect(bodyGet('[role="dialog"]').text()).toContain("확인하지 않은 파일 작업이 있습니다");   // MediaPanel의 현행 이탈 확인 제목(UiDialog, Teleport)
  await bodyButton("계속 작성").trigger("click"); await flushPromises();
  expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull();
});
it("이탈을 확인하면 이동 뒤 후보를 폐기하고 전송하지 않는다", async () => {
  const { wrapper, router, api } = await mountCapture();
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]'));
  await router.push("/capture/00000000-0000-4000-8000-000000000199").catch(() => undefined); await flushPromises();
  await bodyButton("저장하지 않고 이동").trigger("click"); await flushPromises();   // LeaveGuardDialog 현행 문구(맨 위 층의 버튼)
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview");
  expect(api.prepareMediaUpload).not.toHaveBeenCalled();
});
it("강제 세션 종료 시 확인 없이 즉시 폐기한다", async () => {
  const { wrapper, api, pinia, auth } = await mountCapture();
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]'));
  useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken); await flushPromises();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview");
  expect(api.prepareMediaUpload).not.toHaveBeenCalled();
});
it("확인 전 후보가 있으면 새로고침 확인을 띄운다", async () => {
  const { wrapper } = await mountCapture();
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input[type="file"]'));
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
});
// MediaPanel.test.ts — U3·Review Focus 6: 터치 기기의 ④는 올리기 전 확인, PC의 ④는 현행대로 바로 진행
it("터치 기기의 ④에서 고르면 확인 창이 열리고, 판별이 PC로 바뀌어도 후보·확인 창을 유지하며 전송하지 않는다", async () => {
  const media = stubMatchMedia(true);
  const { wrapper, api } = await openWithFootprints(["LEFT"]);
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-RIGHT"] [data-test="capture-input"]'));
  expect(bodyGet('[data-test="capture-confirm"]').text()).toContain("오른쪽 발도장");
  media.set(false); await flushPromises();                                    // 키보드·트랙패드 연결
  expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull();           // 확인 여부는 고른 순간에 정해짐
  for (const fn of [api.prepareMediaUpload, api.requestMediaUpload, api.transferMediaFile, api.putMediaFile, api.completeMediaUpload]) expect(fn).not.toHaveBeenCalled();
  // 판별 변경 시 버튼 구성 전환은 Task 13(MediaPanel ‘판별값에 따라 카드의 행동을 바꾸고…’)이 검사합니다. 여기서는 확인 창·전송만 봅니다(V3-B).
  await bodyGet('[data-test="capture-confirm"] [data-test="confirm"]').trigger("click"); await flushPromises();
  expect(api.prepareMediaUpload).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ mediaType: "FOOTPRINT", laterality: "RIGHT" }));
});
it("PC의 ④는 고르면 확인 창 없이 기존 업로드 절차를 시작한다", async () => {
  stubMatchMedia(false);
  const { wrapper, api } = await openWithFootprints(["LEFT"]);
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-RIGHT"] [data-test="upload-input"]'));
  expect(bodyFind('[data-test="capture-confirm"]')).toBeNull();
  expect(api.prepareMediaUpload).toHaveBeenCalledTimes(1);
});
```

  (위 기존 사례의 `input[type="file"]` 선택자는 jsdom 기본(판별 거짓 = PC)에서 카드의 `upload-input` 하나를 가리킵니다. 터치 사례는 `stubMatchMedia(true)`와 `data-test` 선택자를 씁니다.)

  (`requestMediaUpload` 응답의 `transport`는 2026-10-18 기준 `packages/contracts/src/media.ts`의 `z.literal("NODE_JSON").optional()`이며 착수 시 다시 대조합니다. 결과 불명 재확인 버튼 문구 “같은 파일 요청 다시 확인”은 현행 `MediaPanel.vue` 문구입니다.)

  구현:
  - `CapturePage.vue` 맨 위에 `div[data-test="capture-target"]`(큰 글씨, `formatDate`)를 둡니다.
  - `MediaPanel`에 `confirmBeforeUpload?: boolean` prop을 추가합니다. 촬영 화면은 true입니다. `pick(file)` 처리에서 `const confirm = props.confirmBeforeUpload || touch.value`를 **그 순간 한 번** 계산해 후보를 만들지 바로 진행할지 정하며, 이후 `touch` 변화는 그 후보에 영향을 주지 않습니다(U3, Review Focus 6). PC 화면의 ④는 현행대로 고르면 바로 진행합니다.
  - 확인 대화상자는 `UiConfirmDialog tone="primary" confirm-label="이 칸에 올리기" data-test="capture-confirm"`이며 미리보기 `img`와 대상 문장을 보여 줍니다.
  - 카드 `targetLabel`은 부모가 `work.consultation`(환자·회차)과 칸 이름으로 만듭니다.
  - 휴대폰 사진첩에 사진이 남는지는 화면에서 단정하지 않고 Task 23 Step 2b(실기기 쓰기 검증)의 관찰 항목으로 기록합니다.

- [x] **Step 5: 통과 확인** — Run: `npm run test --workspace @outfoot/web && npm run build` / Expected: PASS, 번들 비밀값 검사 통과
- [x] **Step 6: 검토 준비**

---

#### Task 17 실행 기록 — 2026-11-01 (Codex)

**구현·로컬 검증 완료 / Claude 검토 대기. Task17 DONE 판정은 아직 하지 않는다.** 사용자가 직전 Task17 요청문 실행을 승인했다. 시작 HEAD `27d051c`(Task15·16 완료 커밋), 작업 트리 깨끗함, 공개725파일 기준 SHA256은 `/private/tmp/outfoot-task17-before.json`에 보존했다. 승인된 설계/Task17 계획을 그대로 실행했으며 별도 설계·범위 승인, worktree·하위 에이전트는 추가하지 않았다. 기존 코드/업무 규칙·원본 보존 원칙과 M07/M08 게이트를 유지한다.

**의존성 대조(코드 전):** 공식 npm metadata와 [node-qrcode 공식 저장소의 Browser/ES6 안내](https://github.com/soldair/node-qrcode#browser)를 확인했다. `qrcode@1.5.4`는 MIT·2024-08-05 공개, 직접 의존성3개(`dijkstrajs`, `pngjs`, `yargs`)다. `browser`는 `./lib/index.js`를 `./lib/browser.js`로 바꾸고 `fs`를 제외한다. CommonJS 패키지의 bundler ES import 지원이며 native ESM이라고 기록하지 않는다. 타입을 내장하지 않아 `@types/qrcode@1.5.6`(MIT·2025-10-24, 직접 의존성 `@types/node`1개)을 추가했다. 둘 다 14일 이상 지난 버전이다.

- `npm install qrcode@1.5.4 --workspace @outfoot/web --save-exact --ignore-scripts --no-audit --no-fund` exit0.
- `npm install @types/qrcode@1.5.6 --workspace @outfoot/web --save-dev --save-exact --ignore-scripts --no-audit --no-fund` exit0.
- 웹 manifest와 루트 lockfile만 변경. lock의 새 package 항목29개, 삭제0, 기존 버전/해시 변경0이다. 기존 `path-exists@4.0.0`은 새 런타임 의존성이 공유해 `dev:true`만 제거됐다. 루트 manifest는 유지한다. 설치본 browser entry를 따라 로컬 require graph28모듈을 대조했으며 외부 import는 `dijkstrajs`뿐, `pngjs`/`yargs`/서버 entry는 없다. 두 웹 빌드의 ES import도 통과했다.
- QR 여백은 계획 예시1 대신 공식 기본값4를 유지했다(240px). 실제 스캔 성공을 뜻하지 않으며 Task23에서 검수한다.

**변경 파일과 동작**

| 파일/묶음 | 구현과 경계 |
| --- | --- |
| `CaptureQr.vue`·테스트 | 클릭 시 같은 출처의 인코딩된 상담 촬영 주소만 QR화. UiSidePanel·로그인 필요 안내·주소·실패 재시도. 닫기/상담 변경/언마운트 때 세대를 무효화해 늦은 생성 결과를 폐기. 공개 질문지 QR·토큰 없음 |
| `SummaryPanel`·`ConsultationWorkspace`, `CaptureSummaryCard`·테스트, `ConnectedVisitForm`·`ConsultationWorkPanel` | 실제 상담 ID/촬영 요약 전달. PC QR, 터치 ④ 링크·요약 상태. ④에 환자·회차 대상 문장 전달. 기존 방문 입력·저장 규칙 유지 |
| `MediaSlotCard`·`MediaPanel`·테스트 | 네 기본 입력 칸과 기존 여러 장/교체·메타데이터 유지. PC 카드에 QR, 촬영 페이지는 showQr=false. 후보는 부모에서 File/preview/epoch/상담/칸/선택값/대상을 고정. 확인 전 준비/예약/전송/완료0, 확인 후 미리보기만 해제하고 같은 File을 기존 pending에 전달. 터치 판별 변경은 이미 선택한 후보에 영향 없음 |
| `CapturePage.vue`·테스트, router, `StaffLayout`·테스트 | 기존 직원 가드·로그인 후 복귀, UUID 확인·상담 조회·늦은 응답 폐기. 서버 파일 canEdit만으로 입력 허용, 조회 전용도 제목 유지. 기관/사용자/로그아웃 머리만 두고 촬영 페이지 메뉴 숨김. 빈 목록 네 칸·휴대폰에서도2열·PC 재조회 안내 |
| `apps/api/src/static.ts`·테스트 | 직접 스캔 주소가 Node에서404가 되는 것을 RED로 확인 후 `/capture/:id` SPA 경로 한 항목 추가. API/인증/업무 계약·SQL 변경 없음. 기존 CSP에 data:/blob: 이미지가 이미 허용됨을 대조했고 CSP는 변경하지 않음 |
| README·docs04·docs14·docs15·이 계획, ignored ledger | 구현/검증/미검증 및 다음 검토 기록. 기존 Task15/16 이력 보존, ledger append만 |

확인 후보는 이탈 취소·다른 가드의 이동 거부 때 보존하고, 실제 이동 뒤 언마운트/상담 변경, 강제 세션 종료에서 폐기한다. beforeunload도 보호한다. 결과 불명은 기존 같은 File/본문/요청 키로 확인하며 준비 함수를 다시 호출하지 않는다. 편집 권한 상실·readonly 전환은 후보를 폐기한다. PC ④는 기존 즉시 업로드, 공개 질문지·읽기 전용 원본은 기존 동작이다.

**RED → GREEN(실행별 증거, 합산하지 않음)**

| 실행 | 결과와 의미 |
| --- | --- |
| 후보 기능 RED (`outfoot-task17-candidate-red.log`) | exit1, 신규 동작13실패/75통과. 확인 전 prepare가 호출되던 기존 즉시 업로드를 단언으로 확인. PC 보호1건은 처음부터 통과 |
| 후보 GREEN (`outfoot-task17-candidate-green.log`) | exit0, 88통과 |
| QR/요약 RED (`outfoot-task17-qr-red.log`) | exit1, 6실패/10통과. 기존 컴포넌트에 QR·터치 상태 진입이 없음 |
| 카드 RED (`outfoot-task17-card-red.log`) | exit1, 2실패/88통과. 카드 QR·대상 표시 없음 |
| QR/카드 중간 (`outfoot-task17-qr-green.log`) | 105통과/기존1실패. 검증 거부 이력 카드에 QR이 생긴 회귀를 발견해 READY 카드에서만 노출하도록 수정. 기존 단언은 유지 |
| 페이지/레이아웃 RED (`outfoot-task17-page-red.log`) | exit1, 15실패/15통과. 촬영 경로가404로 빠지는 기존 상태에서 동작 검사를 실패로 확인 |
| 통합 중간 (`outfoot-task17-related-green.log`) | 134통과/2실패·unhandled1. 새 하네스의 PrimeVue 미등록을 기존 로그인 테스트와 대조해 수정. 페이지의 footprintRequired 문자열 전달도 기존 boolean/undefined 계약에 맞춤 |
| 관련 최종 (`outfoot-task17-related-green2.log`) | exit0, 5파일136통과·Vue 경고/미처리 오류 없음 |
| Node 직접 접속 RED (`outfoot-task17-static-red.log`) | 승인된 테스트 소유 임시 HTTP, exit1, 1실패/5통과. `/capture/:id` 응답404≠200 |
| Node 직접 접속 GREEN | 승인 후 루트 테스트의 API7파일50건(정적6건 포함)에서 통과. 실제 서버/브라우저 실행이 아님 |

**이번 최종 검증**

로그는 `/private/tmp/outfoot-task17-*.log`에 두며 Git에 포함하지 않는다. 첫 루트 `npm test`는 API/스토리지 대역의 임시 loopback listen에서 EPERM으로 exit1; sandbox 권한 실패와 제품 실패를 구분해 동일 루트 명령을 승인받아 재실행했다. 첫 typecheck/build는 QR 함수의 callback/Promise 오버로드를 테스트 mock이 잘못 추론한3오류로 실패했고 Promise mock 타입을 명시했다. 첫 lint의5경고(태그 줄바꿈4/선택 prop 기본값1)를 수정했다. 이 중간 실행을 통과 총계로 세지 않는다.

| 명령 | 종료 | 결과 |
| --- | --- | --- |
| `npm test` (권한 승인 후) | 0 | **1,975건**. API50, 웹1,131(68파일), Worker5, api-core368, contracts128, questionnaire34, server-adapters32, auth-poc5, storage-local3, scripts155, PostgreSQL 도구49, container-local 도구15. 테스트 소유 임시 HTTP/합성 대역 포함, 실제 DB·Docker 연결 없음 |
| `npm run typecheck` | 0 | 전체 workspace와 DB/container 도구 타입 검사 (`typecheck2.log`) |
| `npm run lint -- --max-warnings=0` | 0 | 전체 경고0 (`lint-final.log`) |
| `npm run build` | 0 | 기존 웹·번들 비밀값 검사 (`build2.log`), JS1,074.02kB/gzip286.95kB |
| `npm run web:build-node` | 0 | Node 웹·번들 비밀값 검사 (`node-build.log`), JS1,073.42kB/gzip286.75kB |
| `git diff --check`, 변경 문서/신규 파일 공백·범위 대조 | 0 | 기준 공개725파일 대비 추적21개 변경·신규4개, 범위 밖 변경0·삭제0·공백 문제0. 기존 Task15/16 계획 절·Task18 이후 계획과 이전 문서 본문 보존. Task15/16 제품 코드·테스트, SQL·계약·migration·private 설정 직접 읽기/변경 없음 |

양쪽 빌드의 기존 500kB chunk 경고는 남으며 크기 제한을 올려 숨기지 않았다. 관련136건·첫 실행·RED·이전 Task15/16 결과는 루트1,975건과 합산하지 않는다. Deno는 웹/정적 경로 변경으로 관련 없어 실행하지 않았다.

**남은 범위와 다음**

실제 DB/Auth/S3/API 업무·Docker·기존 서버·브라우저·원격 자원/운영·실기기 카메라/QR 스캔·사진첩 저장/삭제 여부는 미실행/미검증이다. npm 공식 metadata/패키지 취득과 승인된 테스트 자체 임시 HTTP만 사용했다. Task23에서 휴대폰이 도달 가능한 같은 출처, 카메라/파일 선택·허용 형식, 작은 화면2열·대상 가독성·초점/화면 낭독기, 판별 변경과 사진첩 잔류/이탈 확인을 별도 검수한다. Task15 P3-3 모달 Tab 후보 공통화와 Task16 실제 DB 증거 제한도 그대로다.

다음은 **Claude 검토 → 필수 보완 → 사용자 Task17 완료·커밋 판단 → Task18 별도 요청**이다. 이번에 커밋/푸시·Task18 이후·M07/M08는 실행하지 않았다. 아래 Task18 계획은 미착수다.

---

#### Task 17 Codex 자체검토와 P2 보완 — 2026-11-01

사용자가 앞선 검토/보완 업무를 직접 수행하도록 요청했다. Codex가 검토문7항목을 대조했으며 별도 Claude 결과로 기록하지 않는다. HEAD `27d051c`, 시작 변경25파일을 보존했다. 시작 공개729파일의 SHA256은 `/private/tmp/outfoot-task17-review-before.json`에 저장했다. 스킬의 기술 대조/재현/최소 수정 원칙을 적용하되 사용자 지침에 따라 하위 에이전트·worktree·커밋 없이 같은 트리에서 진행했다.

**P2 1건 발견·해소:** `ConnectedVisitForm`의 기존 전체 `fieldset :disabled="disabled"` 안에 Task17 QR 버튼을 추가했다. `useConsultationWork.locked`는 방문 저장 권한 없음·오래된 값/충돌·재조회·저장 중/결과 불명에서도 참이므로, 파일 권한과 별개인 QR 안내까지 브라우저가 비활성화했다. 변경 전 `ConnectedVisitForm.vue:122`가 원인이다. 새 테스트에서 QR의 `matches(':disabled')`가 true로 나와 기대 false와 달랐다.

- 입력 구역별 fieldset에 기존 disabled를 그대로 적용하고, 촬영 요약은 부위별 관찰 구역의 잠금 밖에 둔다. 구역 순서·입력 props/변경 가드·저장/동일 요청 재확인·권한·API 계약은 바꾸지 않는다.
- `ConnectedVisitForm.test.ts`에 잠긴 양식에서도 QR 안내가 열리되 실제 모든 입력은 disabled이고 변경 시도에도 draft가 유지되는 검사를 추가했다. `ConsultationWorkPanel.test.ts`의 기존 결과 불명/권한 상실 검사는 상위 태그 모양 대신 실제 입력의 native disabled를 확인한다.
- 이번 제품 코드 변경은 `ConnectedVisitForm.vue`1개, 테스트2개다. 앞선 Task17 코드·서버 정적 경로·SQL·계약·의존성/lockfile은 그대로 보존한다.

**검토 결과**

| 항목 | 확인과 판정 |
| --- | --- |
| QR 주소·인증 | same-origin `/capture/encodeURIComponent(id)`만 생성, 토큰/권한 값 없음. 기존 직원 라우터 가드·로그인 redirect와 서비스 계층 사용. P1/P2 추가 발견 없음 |
| PC/터치·조회 전용 | 입력 판별은 기존 media query만 사용. 촬영 페이지 QR 없음·파일 canEdit 행렬·조회 전용 제목 유지. 방문 양식 잠금의 QR 연쇄 비활성만 이번 P2로 보완 |
| 후보 고정·확인 | 부모 후보에 File/대상/epoch/선택값 고정, 확인 전 업로드0·확인 후 같은 File, PC④ 기존 즉시 진행. 관련 검사 통과 |
| 취소·이탈·세션 | 성공한 이동 뒤 폐기, 이동 취소/다른 가드 거부 시 보존, 세션/상담/언마운트 및 beforeunload 검사 통과 |
| 결과 불명 | 기존 pending/body/key 유지와 prepare 재호출 금지·409/권한 회귀 검사 통과 |
| 공개 질문지·원본·여러 장 | 기존 코드/계약 보존, 웹 전체 기존 회귀 포함. 실제 Auth/파일 서버에 대한 증거로 확대하지 않음 |
| 정적 경로·의존성·문서 | 앞선 Node 정적 경로와 manifest/lockfile은 이번 시작 지문과 동일. 직접 접속/패키지 검증은 앞선 실행 증거이며 이번 재실행으로 주장하지 않음 |

이번 자체검토 범위에서 P1 및 미해결 필수 P2는 발견하지 않았다. Task23 실기기/접근성·사진첩 잔류·QR 스캔, Task15 P3-3 모달 Tab 후보 공통화, Task16 실제 SQL 증거 제한은 계속 남는다.

**RED/GREEN·이번 검증(이전 회차와 합산하지 않음)**

로그 공통 위치는 `/private/tmp/outfoot-task17-review-*.log`다. `red.log`는 신규 테스트에서 Vue Proxy에 structuredClone을 쓴 하네스 오류1건이고, JSON 값 복제로 고친 뒤 `red2.log`에서 native disabled의 실제 AssertionError를 확인했다. 하네스 오류를 기능 RED로 계산하지 않는다.

| 실행 | 종료 | 결과 |
| --- | --- | --- |
| `npm run test --workspace @outfoot/web -- src/components/work/ConnectedVisitForm.test.ts` (RED2) | 1 | 1실패/25통과, QR disabled true≠false |
| 관련7파일 테스트 (`green.log`) | 0 | **209통과**. 방문 양식/작업 패널·QR/촬영 요약·파일·촬영 페이지·직원 레이아웃 |
| `npm run test --workspace @outfoot/web` | 0 | **68파일1,132통과**, Vue 경고/미처리 오류 없음 |
| `npm run typecheck` | 0 | 전체 workspace·DB/container 도구 타입 검사 |
| `npm run lint -- --max-warnings=0` | 0 | 전체 경고0 |
| `npm run build` | 0 | 기존 웹/번들 비밀값 검사, JS1,074.25kB/gzip286.98kB |
| `npm run web:build-node` | 0 | Node 웹/번들 비밀값 검사, JS1,073.65kB/gzip286.78kB |
| `git diff --check`·공백·시작 지문 대조 | 0 | 이번 코드1·테스트2·문서5 이외 변경0, 기존 자료 삭제0·신규0. 누적 추적23/신규4파일 |

이번에는 수정 범위에 맞춰 웹 전체/타입/린트/빌드를 검증했으며 루트 전체 `npm test`·Node HTTP·DB 도구 테스트는 반복하지 않았다. 앞선 루트1,975건을 이번 결과에 합산하거나 새 통과 총계로 바꾸지 않는다. DB·Docker·기존 서버·브라우저·실기기·원격·패키지 설치/갱신·private 설정 직접 읽기/변경·Deno는 미실행이다. 양쪽 빌드의 기존500kB 경고는 남는다.

**상태:** 구현·Codex 자체검토 보완 완료. 별도 Claude 검토는 미실행이며 Task17 DONE·커밋 여부는 사용자 판단으로 남긴다. Task18 이후 및 M07/M08는 미착수/승인 대기다. 기존 Task15/16 이력과 앞선 Task17 실행 기록은 보존한다.

---

#### Task 17 완료·커밋 인계 — 2026-11-01

사용자가 보완 후 재검토의 ‘필수 보완 없음·완료 판단 준비 가능’ 보고 뒤 **커밋과 다음 작업 요청문 작성**을 지시했다. Task17을 **DONE — QR 촬영 진입·대상 확인 UI와 로컬 회귀 검증 범위**로 기록한다. 이는 Codex의 구현/자체검토·보완/재검토 결과와 사용자 커밋 지시를 반영하며, 별도 Claude 검토가 있었다는 뜻은 아니다.

- 직전 재검토에서 관련7파일209건을 새로 실행해 exit0, diff/공백·공개729파일 지문 보존을 확인했다. 앞선 보완의 웹68파일1,132건·전체 타입/린트0·기존/Node 웹 빌드/번들 통과는 해당 회차 증거로 유지한다. 이전 루트1,975건과 합산하지 않는다.
- 커밋 준비 시작에서도 `/private/tmp/outfoot-task17-rereview-before.json`의 공개729파일과 모두 일치했다. 코드/테스트/계약/의존성을 바꾸지 않고 README·docs15·이 Task17 절에 완료 인계만 추가한다. 기존27파일(추적23·신규4)을 명시적으로 stage하고 공백·경로·내용 지문을 확인한 뒤 한 로컬 커밋으로 묶는다. private 설정·임시 로그·ignored ledger는 Git에 추가하지 않는다.
- **Ruling:** 사용자가 선택한 로컬 커밋을 같은 작업 트리에서 수행한다. 새 코드 변경이나 미해결 검증 문제가 없어 상위 개발 지침의 불필요한 검사 반복 금지에 따라 테스트/typecheck/lint/build를 다시 실행하지 않는다. 완료 스킬의 통합 선택 메뉴·별도 worktree/merge/PR/정리도 추가하지 않는다. 이번 확인 결과는 지문·stage·공백·커밋 상태에 한정한다.
- 실제 DB/Auth/S3 업무·카메라/QR 스캔·사진첩 잔류·모바일/태블릿 배치와 접근성은 미검증이다. Task23·Task15 P3-3·Task16의 실제 SQL 증거 제한과 M07/M08 게이트를 유지한다.
- 다음은 **Task18 메뉴 재구성과 홈(내 작업함)** 요청문 인계다. 이번에는 Task18 코드·새 패키지·DB/Docker/서버/브라우저/원격·푸시를 실행하지 않는다. 아래 Task18 이후 계획은 그대로 보존한다.

---

### Task 18: 메뉴 재구성과 홈(내 작업함)

**2026-11-03 완료:** 사용자 전달 Claude ‘보완 후 커밋’ 판정에 따라 P2/P3 보완과 로컬 회귀를 마쳐 **DONE — 메뉴·홈 UI·로컬 검증 범위**로 기록한다. 아래 최초 계획의 제출 시각/관리자 자리 표시는 후속 연결 전 숨김 기본값으로 보완했다. [이번 기록](#task-18-claude-검토-보완과-완료--2026-11-03-codex)을 현재 기준으로 읽고, 이전 실행의 검토 대기·커밋 없음은 이력으로 보존한다.

**Files:**
- Create: `apps/web/src/pages/HomePage.vue`, `HomePage.test.ts`
- Modify: `apps/web/src/router/index.ts`(`/` → `/home`, `home` 경로, 로그인 후 기본 이동 `/home`), `apps/web/src/app/redirect.ts`(기본값), `apps/web/src/layouts/StaffLayout.vue`, `StaffLayout.test.ts`

**Interfaces:**
- Consumes: `getWorkQueueSummary`(Task 16), `searchConsultations`(+`queue`), `defaultStepFor`·`workSteps`(Task 8), `safetyBadge`(Task 2)
- Produces: 메뉴 `[+ 신규 접수] · 홈 · 상담 · 환자 · 관리(사용자·상담 기록·감사 기록)`

- [x] **Step 1: 실패 테스트**

```ts
it("메뉴는 신규 접수 버튼과 홈·상담·환자, 관리자에게만 관리 3개를 보인다", async () => {
  const practitioner = await mountLayout({ role: "PRACTITIONER" });
  expect(practitioner.findAll(".side-nav a").map((a) => a.text())).toEqual(["홈", "상담", "환자"]);
  expect(practitioner.find(".side-nav-new").text()).toBe("+ 신규 접수");
  const admin = await mountLayout({ role: "ADMIN" });
  expect(admin.findAll(".side-nav a").map((a) => a.text())).toEqual(["홈", "상담", "환자", "사용자", "상담 기록", "감사 기록"]);
});
it("홈은 검색·신규 접수·작업함 5묶음 건수를 보여 주고, 행을 누르면 단계에 맞게 연다", async () => {
  const { wrapper, router } = await mountHome({ counts: { LINK_NEEDED: 1, AWAITING_QUESTIONNAIRE: 4, READY_FOR_VISIT: 3, IN_VISIT: 2, ANALYSIS_REVIEW: 2 } });
  expect(wrapper.findAll('[data-test="queue-tab"]').map((t) => t.text())).toEqual(["링크 발급 필요 1", "질문지 대기 4", "방문 시작 가능 3", "방문·사진 작성 중 2", "분석·결과 작성 2"]);
  await wrapper.find('[data-test="queue-row"]').trigger("click"); await flushPromises();
  expect(router.currentRoute.value.name).toBe("consultation-visit");   // READY_FOR_VISIT 첫 행 → ③ 방문상담(설계 4절)
});
it("시술자는 '내 담당', 관리자는 '기관 전체'로 시작하고 범위를 바꾸면 다시 센다", async () => {
  const { api } = await mountHome({ role: "ADMIN" });
  expect(api.getWorkQueueSummary).toHaveBeenLastCalledWith("ORGANIZATION");
});
it("작업함 조회에 실패하면 건수를 0으로 보이지 않고 다시 시도를 보인다", async () => {
  const { wrapper } = await mountHome({ fail: true });
  expect(wrapper.text()).toContain("작업함을 불러오지 못했습니다");
  expect(wrapper.find('[data-test="queue-tab"]').exists()).toBe(false);
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/pages/HomePage.test.ts src/layouts/StaffLayout.test.ts` / Expected: FAIL
- [x] **Step 3: 구현** — `HomePage.vue`: 인사(`session.displayName`) → 검색 폼(환자 이름·전화번호, 제출 시 `/patients?query=`가 아닌 **메모리 전달**로 환자 목록 검색 실행 — 기존 P32 원칙대로 URL에 검색어를 남기지 않음) + `RouterLink “신규 접수”` → `내 담당 | 기관 전체` 토글(`UiChoiceGroup` 칩) → 5개 `button[data-test="queue-tab"]`(선택 시 `searchConsultations({ queue, assignee, status: "OPEN", limit: 20 })`) → 행 목록(`data-test="queue-row"`: 환자·회차·유형·제출 시각·`safetyBadge`, 클릭 시 `defaultStepFor` 경로). 관리자는 오른쪽에 ‘관리 확인 필요’ 카드 자리(Task 21에서 연결). 767px 이하에서는 검색·작업함 묶음이 첫 화면에 들어오도록 인사 문장을 생략하고, 작업함 위에 “촬영 화면에서 바로 사진을 찍거나 이미지를 올릴 수 있습니다” 한 줄(2026-10-20 문구 갱신, U3)과 ‘방문·사진 작성 중’ 묶음 행의 보조 링크 ‘촬영 화면 열기’(`/capture/:id`)를 둔다(앱 안 QR 스캐너는 만들지 않음 — PC의 QR은 휴대폰 기본 카메라로 읽음). 테스트 추가: 360px 폭 마운트에서 `queue-tab`이 인사 문장보다 앞쪽 DOM 순서에 있고 ‘방문·사진 작성 중’ 행에 `/capture/` 링크가 있다. **태블릿(768~1023px, U1)**: PC와 같은 순서를 유지하고 묶음 탭은 3열 격자(`@media (768px <= width < 1024px) { .queue-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); } }`), 행은 두 줄(환자·주의 표시 / 유형·제출 시각)과 오른쪽 다음 행동으로 둡니다. 폭 흉내로 통과시키는 단위 테스트는 두지 않고 Task 23의 820×1180 캡처로 확인합니다. `StaffLayout.vue`: 메뉴를 위 구성으로(`side-nav-new`는 `primary-button` 모양 링크), 묶음 제목(상담 관리/환자 관리/운영 관리) 삭제, 관리 3개는 ‘관리’ 제목 아래. `redirect.ts` 기본 이동을 `/home`.
- [x] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(로그인 후 이동 기대값 `/home`으로 갱신)
- [x] **Step 5: 검토 준비**

---

#### Task 18 실행 기록 — 2026-11-02 Codex

**상태: 구현·로컬 검증 완료, Claude 검토 대기. DONE 아님.** 사용자 ‘위 작업 요청 프롬프트대로 진행’ 승인에 따라 HEAD `89686066a44cc741b089e8fac2d979eb71c57663`의 깨끗한 기존 작업 트리에서 Task18만 진행했다. 커밋/푸시·별도 worktree·하위 에이전트·Task19 이후·M07/M08는 실행하지 않았다. 기존 Task15~17 기록은 보존한다.

**구현과 변경 범위**

| 파일 | 결과 |
| --- | --- |
| `apps/web/src/pages/HomePage.vue`, `HomePage.test.ts` | 인사·환자 검색·신규 접수, 역할별 범위, 작업함5개, 목록/더 보기/다음 단계, 실패·빈 결과·재시도, 응답 수명 관리 |
| `apps/web/src/layouts/StaffLayout.vue`, `StaffLayout.test.ts` | 상단 신규 접수·홈·상담·환자와 ADMIN 관리3개, 기존 계정/로그아웃/메뉴 포커스/촬영 전용 경계 보존 |
| `apps/web/src/router/index.ts`, `index.test.ts`, `app/redirect.ts`, `env.d.ts`, `pages/LoginPage.test.ts` | `/home` 직원 경로와 기본 이동, nav 타입, 안전한 명시 복귀·촬영 경로 회귀 |
| `apps/api/src/static.ts`, `static.test.ts` | 기존 SPA 경로 허용 목록에 `/home` 추가, 임시 HTTP 직접 접근 검사 |
| `apps/web/src/components/patients/PatientsPage.test.ts` | 새 사이드바 링크와 구별하도록 기존 환자 상세 링크 선택 범위를 본문으로 한정. 기대 URL·제품 환자 화면은 그대로 |
| `README.md`, `docs/04_SCREENS.md`, `docs/14_ACCEPTANCE_TESTS.md`, `docs/15_TASKS.md`, 이 계획 | 최신 상태 추가와 이력 보존. ignored ledger에도 진행/판단 기록 |

기존 `getWorkQueueSummary`/`searchConsultations`를 사용한다. 집계 scope `MINE`은 목록 assignee `MINE`, `ORGANIZATION`은 `ALL`로 매핑한다. 목록은 queue/status OPEN/limit20과 반환된 불투명 cursor를 그대로 보낸다. `defaultStepFor`/`workSteps`로 행의 다음 단계를 정하고 `safetyBadge`의 null은 중립 ‘판정 불가’다. 검색은 제출 시 기존 `usePatientListStore`로 전달한 후 `/patients`로 이동한다. URL/hash·영속 저장소·로그에는 검색어를 넣지 않는다.

범위를 바꾸면 이전 집계·행·커서를 먼저 비운다. 목록 탭 변경과 더 보기에도 요청 세대를 확인하며, 이전 요청의 성공/실패/finally가 새 상태를 덮지 못하게 한다. 세션 종료/계정·기관 교체는 동기 watcher로 무효화하고 검색 입력도 지운다. 언마운트 이후 집계 응답은 목록 요청을 새로 시작하지 않는다. API 실패를 0건/빈 목록으로 표시하지 않으며 더 보기 실패는 이전 행/커서를 유지한다.

**계획 대조와 판단(Ruling)**

- 현행 `ConsultationListItem`에는 제출 시각 필드가 없다. 승인 범위의 계약/SQL 변경 금지를 우선하여 **‘제출 시각 정보 없음’**으로 표시한다. createdAt·updatedAt·expiresAt에서 추정하지 않고 실제 시각 연결은 후속 승인/검토 사항으로 남긴다. 원래 Step3의 제출 시각 요구는 이 한계가 있는 상태이며 충족했다고 보고하지 않는다.
- ADMIN ‘관리 확인 필요’는 제목/자리만 제공한다. 실제 관리 자료와 건수는 Task21이며 합성 건수를 만들어 넣지 않는다.
- 모바일은 CSS로 인사말을 숨기고 검색/작업함·촬영 안내를 앞세운다. 방문·사진 묶음의 `/capture/:id` 보조 링크를 제공한다. 태블릿은 3열 묶음·두 줄 행·오른쪽 다음 행동을 구현했다. 기존 계획의 ‘360px 마운트’ 예시로 실제 배치를 증명하지 않는다. **Task23 실제 360px/820×1180 배치·접근성 검수가 필요**하며 Task17의 `(hover: none) and (pointer: coarse)`는 변경하지 않았다.
- `executing-plans`/TDD/검증·검토 준비 절차를 적용했다. 승인된 설계/요청문을 다시 승인받거나 별도 worktree/리뷰 하위 에이전트를 만들지 않는다. 최신 사용자 범위에 따라 같은 작업 트리에서 직접 구현하고 Claude 검토 요청문만 준비한다.

**RED → GREEN 및 실행별 검증**

| 실행 | 종료 코드 | 직접 확인한 결과 |
| --- | --- | --- |
| 관련 웹 RED: `npm run test --workspace @outfoot/web -- src/pages/HomePage.test.ts src/layouts/StaffLayout.test.ts src/router/index.test.ts` | 1 | 31실패/38통과. 홈 미등록→404, 신규 메뉴 없음, 기본 이동 `/consultations`와 `/home` 기대 불일치 |
| 로그인 RED: `npm run test --workspace @outfoot/web -- src/pages/LoginPage.test.ts` | 1 | 새 기본 도착지 2실패/기존7통과 |
| 정적 RED: apps/api에서 `../../node_modules/.bin/vitest run --config vitest.config.ts src/static.test.ts` | 1 | 첫 실행6건은 `listen EPERM 127.0.0.1` 인프라 차단. 기능 RED로 세지 않음 |
| 같은 정적 명령 접근 승인 후 재실행 | 1 | `/home` HTTP404≠200 단언 실패1/통과5. 제품 기능 RED |
| 관련 GREEN: HomePage/StaffLayout/router/LoginPage/CapturePage 테스트 | 0 | 5파일93건 통과. 최종 전체 검사와 중복이므로 합산하지 않음 |
| 첫 `npm run typecheck` | 2 | 홈 nav 타입2오류·합성 practitioner.role 누락1오류를 확인해 보완 |
| 첫 접근 승인 `npm test` | 1 | 웹1실패/1,158통과. 새 메뉴 링크를 환자 상세 링크로 선택한 테스트 범위 문제. 본문 선택자로 고치고 환자 ID 포함 기대값 유지. scripts 단계는 시작되지 않음 |
| 최종 접근 승인 `npm test` | 0 | **2,003건**, 아래 묶음별 최종 로그로 집계. 실제 DB/Docker 없이 단위·회귀/테스트 소유 임시 HTTP |
| 최종 `npm run typecheck` | 0 | 전체 workspace·PostgreSQL 도구·container 도구 타입 검사 통과 |
| 최종 `npm run lint -- --max-warnings=0` | 0 | 경고0 |
| `npm run build` | 0 | 기존 웹 빌드·번들 비밀값 검사 통과. 청크500kB 경고 유지 |
| `npm run web:build-node` | 0 | Node 웹 빌드·번들 비밀값 검사 통과. 같은 크기 경고 유지 |

최종 루트 총계는 API50 + 웹1,159(69파일) + Worker5 + api-core368 + contracts128 + questionnaire-definitions34 + server-adapters32 + auth-poc5 + storage-local3 + scripts155 + PostgreSQL 도구49 + container 도구15 = **2,003**이다. 이전 Task17/관련 검사/실패 회차 수치를 재사용하거나 합산하지 않았다. 루트에 웹 전체가 포함되어 별도의 웹 전체 반복 실행은 하지 않았다.

로컬 임시 로그는 `/private/tmp/outfoot-task18-` 접두사 아래 `red-web.log`, `red-login.log`, `red-static.log`, `red-static-approved.log`, `green-web.log`, `root-tests.log`, `root-tests-final.log`, `typecheck.log`, `typecheck-final.log`, `lint.log`, `lint-final.log`, `build.log`, `build-node.log`다. 로그는 Git에 넣지 않는다. 시작 공개729파일 SHA256은 `before.json`, 검증 후 코드 지문은 `code-verified.json`으로 같은 접두사에 저장했다. private/ignored 설정 원문은 직접 읽거나 변경하지 않았다.

최종 공개 파일은731개이며 변경17파일(추적15·신규2), 삭제0·범위 밖 변경0·검증 후 문서 외 변경0을 SHA256으로 대조했다. Task18 앞 계획/Task19 이후 계획과 README·화면·검수·작업 문서의 이전 본문은 보존했다. `git diff --check`·문서 공백 검사 통과, stage 비어 있음, HEAD `8968606` 유지. 대조 결과는 `/private/tmp/outfoot-task18-final-scope.json`에 남겼다.

**남은 제한과 다음 단계**

실제 DB/Auth 업무·Docker·기존 서버·브라우저/실기기·원격·Deno는 실행하지 않았다. Deno/SQL/계약/업무 권한·패키지/lockfile·Task17 촬영 제품 로직은 변경하지 않았다. 반응형/키보드·보조기기 접근성/카메라·QR·사진첩 검수(Task23), Task15 P3-3와 Task16 실제 SQL 증거 제한, M07/M08 게이트는 유지한다. 먼저 **Claude 검토 → 필요 보완 → 사용자 Task18 완료·커밋 결정 → 별도 Task19 요청** 순서로 진행한다.

---

#### Task 18 Claude 검토 보완과 완료 — 2026-11-03 Codex

**상태: DONE — 메뉴·홈 UI 및 로컬 회귀 범위.** 사용자가 전달한 Claude ‘보완 후 커밋’ 판정과 이번 요청에 따라, HEAD `8968606` 위 기존 Task18 미커밋17파일을 보존하며 보완했다. 구현과 자체 재검토는 Codex가 직접 수행했다. 별도 Claude 재검토·하위 에이전트·다음 Task 착수는 하지 않았다. 기존 구현과 이번 보완·문서를 하나의 로컬 커밋에 포함한다. 푸시는 요청 범위에 없다.

| 검토 항목 | 확인과 보완 |
| --- | --- |
| P2 · 2026-11-01 사용자 메뉴 결정(이번 사용자 전달) | 첫 글자와 관리자 ‘상’ 중복을 제거했다. 7개 링크에 직접 작성 SVG와 `title`/`aria-label`: 접수표＋·집·말풍선·두 사람·한 사람·기록표·문서 돋보기. SVG는 `aria-hidden`/`focusable=false`, 외부 아이콘 패키지 없음. 구체적인 그림 선택은 구현 기본값이다. |
| P3-1 | 단일 getter가 반환하는 새 배열 대신 세션 상태·사용자 ID·기관 ID를 각각 소스로 감시한다. 같은 신원의 `me` 교체로 집계 재조회/목록·검색 입력 초기화가 일어나지 않는다. 실제 신원 교체·로그아웃의 늦은 응답 폐기는 유지한다. |
| P3-4 | 신규 접수 링크는 nav 밖에 있으므로 aside를 참조해 첫 초점을 명시 지정한다. Escape·선택 뒤 복귀는 유지하고 이미 nav 밖으로 옮긴 링크의 태블릿 `order:-1` 규칙을 삭제했다. SVG에 맞춰 기존 글자용 아이콘 표시 규칙도 조정했다. |
| P3-2 · 제출 시각 | 선택 회신이 없어 **실제 필드 연결 전 숨김**을 구현 기본값으로 적용했다. ‘제출 시각 정보 없음’과 칸을 제거하고 createdAt/updatedAt/만료 시각으로 추정하지 않는다. 계약/SQL 변경 없이 원래 실제 시각 요구는 후속으로 남긴다. 사용자 확정 정책 아님. |
| P3-3 · 관리자 빈 카드 | 같은 이유로 **Task21 연결 전 숨김**을 구현 기본값으로 적용했다. 빈 카드·전용 빈 열 CSS를 제거하고 관리 자료/건수를 만들지 않는다. Task21/22 연결 책임은 유지하며 사용자 확정 정책으로 기록하지 않는다. |

이번 추가 제품 수정은 `StaffLayout.vue`·`HomePage.vue`·`styles/global.css`, 회귀는 두 화면 테스트다. 최초 Task18의 경로/로그인/정적 `/home`과 기존 테스트 변경도 함께 커밋하며 패키지/lockfile·SQL·계약·업무 권한·촬영 제품 로직은 보존했다. README·화면·검수·작업 문서·이 계획을 최신 상태에 맞췄다.

**실행별 검증**

| 실행 | 종료 코드 | 결과 |
| --- | --- | --- |
| 관련2파일 RED | 1 | 툴팁 누락·첫 초점·동일 신원 객체 교체의 중복 조회 3실패/37통과. 최초 테스트의 `$patch`는 객체를 병합해 P3-1을 재현하지 못했으므로 새 `me` 대입으로 고쳐 확인했다. |
| P2/P3-1/P3-4 GREEN | 0 | 2파일40건 통과 |
| 홈 표시 RED | 1 | 두 역할의 제출 시각 숨김 단언 2실패/19통과 |
| 전체 보완 관련 GREEN | 0 | 홈·레이아웃·라우터·로그인·촬영 5파일97건 통과 |
| 첫 `npm test` | 1 | 샌드박스 임시 HTTP `listen EPERM`: API30건·S3 HTTP 어댑터15건 실패. scripts 단계 미실행. 기능 결함으로 세지 않음. |
| 승인 후 `npm test` | 0 | **2,007건**, API50+웹1,163+Worker5+core368+contracts128+questionnaire34+adapters32+auth-poc5+storage3+scripts155+PG도구49+container도구15 |
| `npm run typecheck` | 0 | 전체 workspace·PG/container 도구 타입 검사 |
| 첫 lint / 보완 후 `npm run lint -- --max-warnings=0` | 1 / 0 | SVG 닫는 태그 공백 경고15건 보완 후 경고0 |
| `npm run build` / `npm run web:build-node` | 0 / 0 | 기존·Node 웹 빌드와 번들 비밀값 검사 통과. JS 1,082.43kB / 1,081.82kB, 기존500kB 경고 유지 |

관련 검사·실패 회차·이전2,003건은 최종 총계에 합산하지 않는다. 전체 로그는 `/private/tmp/outfoot-task18-review-root.log`(실패)·`root-approved.log`·`build.log`·`build-node.log`(뒤 세 파일도 같은 `outfoot-task18-review-` 접두사), 검증 코드 SHA256은 `/private/tmp/outfoot-task18-review-verified-code.json`에 보존한다. 공개 비문서671파일 지문을 커밋 전 대조해 검증 뒤 코드 변경0을 확인했다. 최종 변경18파일(추적16·신규2)을 함께 포함하며 삭제는 없다. 로그/지문은 Git에 넣지 않는다.

**남은 제한과 다음 작업:** 실제 DB/Auth 업무·실제 S3·Docker·기존 서버·브라우저/실기기·Deno·원격은 미실행이다. title/초점의 DOM 검사는 실제 마우스/키보드·화면 낭독기·반응형 검수를 대신하지 않는다. Task23·Task15 P3-3 모달 후속·Task16 실제 SQL 증거 제한과 M07/M08 게이트는 유지한다. 다음은 별도 요청으로 Task19 목록 공통화이며 이번에는 시작하지 않는다.

---

### Task 19: 목록 공통(FilterBar·DataList)과 상담·환자 목록

**2026-11-05 완료:** 사용자 커밋·다음 작업 요청문 작성 지시에 따라 **DONE — 목록 공통화·상담/환자 화면·로컬 회귀 범위**로 기록한다. 별도 Claude 검토 결과는 없으며 [완료·커밋 인계](#task-19-완료커밋-인계--2026-11-05)와 아래 이전 실행 이력을 구분한다.

**Files:**
- Create: `apps/web/src/components/lists/FilterBar.vue`, `DataList.vue`, `lists.test.ts`
- Modify: `apps/web/src/components/consultations/ConsultationListPanel.vue`, `apps/web/src/components/patients/PatientListPanel.vue`, `PatientDetailPanel.vue`(회차 행 열기·‘최종결과’ 링크 조건)

**Interfaces:**
- Produces:
  - `<FilterBar v-model:query :chips="Array<{ value: string; label: string }>" v-model:chip :more-count :more-layout="'responsive' | 'inline'" @submit>` + slot `more`(`responsive`(기본): 1024 이상 접힘 영역, 미만 `UiSidePanel side="bottom"` / `inline`: 모든 폭에서 접힘 영역 — 관리자 화면 전용, U2)
  - `<DataList :rows :columns="Array<{ key: string; label: string; class?: string }>" :row-to="(row) => RouteLocationRaw" :next-action="(row) => { label: string; to: RouteLocationRaw } | null" :cards="boolean">` slot `cell-<key>`, slot `card`(767px 이하 카드). `cards`(기본 true)가 거짓이면 모든 폭에서 표를 `div.table-scroll`(자기 영역 안 가로 스크롤) 안에 렌더하고 카드를 만들지 않습니다(관리자 화면 전용, U2)

- [x] **Step 1: 실패 테스트**

```ts
it("DataList 행 전체가 열기 동작이고 다음 행동은 하나만 보인다", async () => {
  const wrapper = mount(DataList, { global: { plugins: [router] }, props: { rows: [{ id: "1", name: "합성 환자 다" }], columns: [{ key: "name", label: "환자" }], rowTo: () => "/x", nextAction: () => ({ label: "다음: 방문상담", to: "/y" }) } });
  expect(wrapper.find("tbody tr a.row-link").attributes("href")).toBe("/x");
  expect(wrapper.findAll("tbody tr .next-action")).toHaveLength(1);
});
it("상담 목록은 단계에 맞는 단계로 열고, 건수가 없는 상담은 사유를 단정하지 않고 ‘판정 불가’로 표시한다(최종 검토 R4)", async () => {
  // 미제출(링크 활성)과 미지원 버전(제출됨) 모두 서버가 null 건수를 보냅니다. 목록은 링크 상태로 사유를 추측하지 않습니다.
  const { wrapper } = await mountConsultationList([
    { status: "IN_VISIT", questionnaireLink: { state: "SUBMITTED" }, safetyFlagCount: null, unreviewedSafetyFlagCount: null },
    { status: "QUESTIONNAIRE", questionnaireLink: { state: "ACTIVE" }, safetyFlagCount: null, unreviewedSafetyFlagCount: null }]);
  expect(wrapper.find("tbody tr a.row-link").attributes("href")).toMatch(/\/visit$/);
  expect(wrapper.findAll("tbody tr").map((row) => row.text())).toEqual([expect.stringContaining("판정 불가"), expect.stringContaining("판정 불가")]);
  expect(wrapper.text()).not.toContain("원답 없음");
  expect(wrapper.text()).not.toContain("지원하지 않는 질문지");
  expect(wrapper.text()).not.toContain("상담 접수·목록은 실제 서버에 연결되어 있습니다");
});
it("필터 더보기에는 담당자·유형·주의를 두고 위쪽에는 검색과 상태 칩만 둔다", async () => {
  const { wrapper } = await mountConsultationList([]);
  expect(wrapper.findAll(".filter-chips [role='radio'], .filter-chips input[type='radio']")).toHaveLength(6);   // 전체·접수·사전질문·방문·분석·종결
  expect(wrapper.find('.filter-bar > label select').exists()).toBe(false);
});
it("환자 상세 회차에서 접수 단계 상담에는 '최종결과' 링크가 없다", async () => {
  const { wrapper } = await mountPatientDetail([{ status: "INTAKE" }]);
  expect(wrapper.text()).not.toContain("최종결과");
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/lists src/components/consultations src/components/patients` / Expected: FAIL
- [x] **Step 3: 구현** — `FilterBar`: `form.filter-bar[role=search]` 안 검색 입력 + `[검색]`, `div.filter-chips`(`UiChoiceGroup` 칩, 선택 즉시 `submit`), `[필터 더보기 (N)]`(적용된 추가 조건 수). `DataList`: `>=1024px` 표(`table.data-table`, 각 행 첫 칸 `RouterLink.row-link`가 행 전체를 덮도록 `::after { position:absolute; inset:0 }`, 마지막 칸 `.next-action`), `768~1023px` 같은 표에서 `class: "compact"` 열은 보조 줄로 합침(태블릿 상담 목록 기준: 환자·회차 칸 아래 유형·접수일, 상태 칸 아래 담당 → 4열 ‘환자·회차 / 상태·담당 / 주의 / 다음 행동’, U1), `<768px` `ul.record-cards`(카드 전체 링크, 진한 버튼 없음). `cards=false`면 `ul.record-cards`를 아예 렌더하지 않고, 표에 폭별 숨김 클래스(`desktop-only` 등)를 붙이지 않은 채 `div.table-scroll { overflow-x: auto; }` 안에 둡니다(페이지 전체 가로 스크롤 없음, U2). 테스트 추가(`lists.test.ts`): `cards=false`이면 `ul.record-cards`가 없고 `div.table-scroll > table.data-table`이 있으며 표에 `desktop-only`·`mobile-only` 클래스가 없음. `FilterBar more-layout="inline"`은 `stubMatchMedia(true)`(좁은 화면 조건 참)에서도 `[필터 더보기]`가 `UiSidePanel`(Teleport)을 열지 않고 폼 안의 `details` 접힘 영역을 엶(`bodyFind('[role="dialog"]')`가 null). `ConsultationListPanel`: 위 안내 상자·장문 도움말 삭제(주의 도움말은 ‘필터 더보기’ 안 `field-help`), 상태 칩 6개, 담당자·유형·주의는 더보기로, `rowTo = workSteps.find(step => step.key === defaultStepFor(row.status, row.questionnaireLink?.state ?? null))!.path(row.id)`, `nextAction`은 ‘다음: {단계 라벨}’. 담당자 열은 ‘시술자 김 · 조회 전용’ 한 줄. `PatientListPanel` 같은 구조(검색 + 표/카드, 신규 환자 등록은 위쪽 보조 버튼). `PatientDetailPanel:367` 회차 행: `rowTo` 동일 규칙, ‘최종결과’ 링크는 `status === "FINALIZED"`일 때만.
- [x] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(필터 메모리 유지·더 보기·검색 결과 없음/데이터 없음 구분 기존 테스트 포함)
- [x] **Step 5: 검토 준비**

### Task 19 실행 기록 — 2026-11-03 Codex

**상태: Task19 구현·로컬 검증 완료 / Claude 검토 대기. DONE 아님.** 사용자 명시 요청에 따라 HEAD `db7e328753dcd96872ec6c9b903d342fbbe78aa8`의 깨끗한 현재 트리에서 직접 구현했다. 하위 에이전트·별도 worktree·커밋/푸시를 만들지 않았다. AGENTS·README·결정·작업·설계 및 Task19를 대조했고 Task20 이후와 M07/M08는 진행하지 않았다.

**구현과 이유**

- `lists/FilterBar.vue`: UiField·UiChoiceGroup·UiSidePanel/기존 modalStack을 재사용한다. 검색/Enter와 칩 선택을 구별하는 `submit('search'|'chip')` 인자를 추가해 아직 제출하지 않은 검색어는 칩/추가 필터 변경으로 보내지 않는다. 기본 인터페이스 외 id·label·error·busy는 기존 검색 ID/검증/요청 중 표시를 보존하기 위한 선택 props다. 추가 조건 수는 성공한 서버 조회의 적용값을 센다. responsive와 inline은 슬롯을 한 번만 렌더하며 폭 변경/언마운트 시 기존 모달 층이 해제된다.
- `lists/DataList.vue`: 제네릭 행과 지정 props/슬롯을 제공한다. 첫 셀/card의 표시 전용 슬롯 안을 RouterLink로 묶고 `::after`로 행/카드를 덮는다. 다음 행동은 형제 링크·별도 z-index와 44px 높이를 가져 본문 링크와 분리한다. 별도 행 click/key 핸들러를 만들지 않아 링크의 Tab/Enter/새 탭 동작을 따른다. tablet의 compact 열 정보는 각 소비자의 보조 줄로 합치고 카드 전환은 768px 경계다. cards=false는 compact 열도 숨기지 않으며 최소720px 표를 자체 스크롤 영역에 유지하고 카드는 생성하지 않는다. 이 구조의 실제 포인터/배치 증거는 Task23이다.
- `ConsultationListPanel.vue`: 6개 칩, 담당자·유형·주의를 더보기로 이동, defaultStepFor/workSteps 기반 행·다음 링크, 유형/가린 전화/질문지·담당·권한/주의 정보 보존. 태블릿 주 열4개와 보조 정보, 중립 null 판정 불가. 주의 안내도 더보기로 이동하고 사유를 단정하지 않는다.
- `PatientListPanel.vue`: 공통 검색/목록, 위쪽 신규 환자 보조 링크, 목록의 연결 안내 상자 제거, 기존 검색·마스킹·회차/담당 정보 보존. `PatientDetailPanel.vue`: 회차 표/카드와 단계 링크, FINALIZED만 최종결과, 원선택/시술자 확인·결론·권한·로컬 상태 필터·환자 편집/충돌/이탈 보호 유지.
- 양쪽 목록에서 새 검색/조건 시작 시 이전 더 보기 로딩을 초기화하고 같은 요청 세대만 finally에서 로딩을 해제한다. 이전 페이지가 대기 중이어도 새 목록을 이어 읽을 수 있고, 이전 응답이 새 로딩을 풀거나 행을 추가하지 않는다.

**계약 차이와 제안 기본값(사용자 확정 정책 아님)**

1. PatientConsultation에는 questionnaireLink가 없다. `defaultStepFor(status, null)`로 현재 상태만 사용한다. QUESTIONNAIRE 회차는 접수로 열고 제출 여부를 추정하지 않는다. 정확한 제출별 분기는 상담 검색 응답에만 가능하며, 회차에서도 필요하면 별도 계약 작업이 필요하다. 행별 조회/API·공유 계약·SQL 추가는 하지 않았다.
2. 환자 검색은 기존 계약의 이름/전화번호만 제공한다. 없는 상태/기간 조건은 만들지 않으며 환자 목록 ‘회차 확인’은 환자 상세로 이동한다. DataList 첫 셀/card 슬롯에는 중첩 링크/버튼을 넣지 않는 표시 전용 사용 계약을 기록했다. 관리자 연결은 Task22다.
3. 승인된 현재 트리/무커밋/무에이전트 인계가 스킬의 worktree·리뷰 에이전트·커밋/완료 도구보다 우선한다. 자체 코드/계약/범위 대조만 수행했으며 별도 Claude 검토를 받은 것으로 기록하지 않는다. 기존 전체검사 로그를 실행 근거로 원장에 기록하고 같은 검사를 기록 도구 때문에 반복하지 않았다.

**RED → GREEN 및 검증**

- 최초 신규/변경 요구 테스트: 13실패/84통과, 3파일 실패. 상태 칩·단계 링크·FINALIZED 제한·목록 안내 제거 실패를 확인했고 lists 모듈 import 실패는 구분한다. `/private/tmp/outfoot-task19-red.log`.
- 최초 연결 후 2실패/103통과: 기존 회차 순서 테스트가 행 전체 문자열을 ` · `로 분할하던 선택자 문제여서 링크 안 회차 표시를 직접 확인하도록 보완했다. 선택자/제네릭 선택 슬롯 타입과 선택 props 기본값의 타입/린트 문제도 해소했다.
- 추가 페이지 경합 RED: 2실패/113통과. 대기 중 이전 페이지가 새 조건의 더 보기를 잠그는 문제를 두 목록에서 재현했다. 세대 분리 후 새 페이지 대기 중 과거 응답을 먼저 풀어도 새 로딩/행을 보존하는 것을 확인했다. `/private/tmp/outfoot-task19-race-red.log`.
- 최종 관련 검사: `npm run test --workspace @outfoot/web -- src/components/lists src/components/consultations src/components/patients src/components/ui` → **9파일158건 통과**. 기존 공통 모달 Tab/Escape/복귀, 필터 패널/inline, 행·다음 링크 독립, cards=false, 상태별 회차/목록, 페이지 실패/재시도, 늦은 응답과 세션 종료를 포함한다. `/private/tmp/outfoot-task19-related.log`.
- 최초 루트 검사는 API30/50·server-adapters15/32의 임시 HTTP `listen EPERM`으로 exit1, scripts는 `&&` 앞 실패로 미실행이다. 환경 차단이며 기능 RED로 세지 않는다. `/private/tmp/outfoot-task19-root-sandbox.log`.
- 권한 절차 후 **`npm test` exit0, 전체2,039건**: API50·웹1,195(70파일)·Worker5·api-core368·contracts128·questionnaire-definitions34·server-adapters32·auth-poc5·storage-local3·scripts155·PostgreSQL 도구49·container 도구15. `/private/tmp/outfoot-task19-root-approved.log`. Task18 홈/메뉴 회귀도 포함한다. 관련/초기/과거 건수를 합산하지 않는다.
- `npm run typecheck`, `npm run lint -- --max-warnings=0`, `npm run build`, `npm run web:build-node` 모두 exit0. `/private/tmp/outfoot-task19-{types,lint,build,build-node}.log`. 기존/Node 번들 비밀값 검사는 각각3/4파일 통과. 두 빌드의 기존 청크500kB 경고는 남긴다. `git diff --check` 통과.

**최종 범위 대조:** 공개 파일731→734개, 변경13파일(추적10·신규3), 삭제0·범위 밖 변경0. README·화면/검수/작업 문서의 이전 본문과 계획 Task19 앞/Task20 이후를 그대로 보존했다. 소스 지문·범위 결과는 `/private/tmp/outfoot-task19-final-scope.json`에 기록했다. 인덱스는 비어 있고 HEAD는 `db7e328` 그대로다.

**미검증·후속 경계**

실제 DB/Auth 업무·Docker·기존 서버·복원 자료/대상·private 설정·볼륨·S3·원격·Deno·브라우저/실기기는 변경/실행하지 않았다. 테스트 소유 임시 HTTP만 승인 후 실행했다. 서버/API·공유 계약·SQL·권한·원본 보존·질문지 문구·패키지/lockfile 변경은 없다. Task18 /home·SVG/title·모바일 신규 접수 첫 초점·동일 신원 me 교체 재조회 억제를 보존하며 제출 시각/관리자 빈 카드 숨김을 확정 정책으로 바꾸거나 연결하지 않는다.

jsdom은 실제 CSS 배치·히트 영역·키보드/화면 낭독기 통과 증거가 아니다. Task23에서 360px 카드·820×1180 4열 표·1024/1440 표·필터, 긴 이름/전화/담당 정보, 행 overlay/다음 링크의 독립 조작, cards=false의 페이지 넘침 없음, 패널 초점/회전/접힘 동작을 확인한다. Task15 P3-3 모달 Tab 후보 공통화와 Task16 실제 SQL/화면/경합의 기존 증거 제한, M07/M08 게이트를 유지한다. 다음은 **현재 미커밋 변경의 Claude 검토**이며 별도 Task20 요청 전 후속 구현을 시작하지 않는다.

#### Task 19 완료·커밋 인계 — 2026-11-05

사용자의 ‘커밋 후 다음 작업 요청 프롬프트’ 지시에 따라 기존 Task19 구현·검증·문서13파일을 한 로컬 커밋으로 보존한다. **Task19 DONE — 목록 공통화·상담/환자 화면 및 로컬 회귀 검증 범위.** 별도 Claude 검토 결과는 전달받지 않았으며 이전 ‘검토 대기’ 기록을 외부 검토 통과로 바꾸지 않는다. 커밋/다음 요청문 작성은 최신 사용자 지시이며 Task20 구현 승인은 이번 실행 범위가 아니다.

커밋 준비 시 공개734파일을 확인했다. 검증 시점 지문과 비교해 Task19 코드/테스트8파일 변경0·기존13파일 밖 변경0·삭제0이다. 앞선 승인 후 전체2,039건(웹70파일1,195건 포함), 전체 타입·린트 경고0·기존/Node 웹 빌드와 번들 검사 통과 로그를 다시 확인했다. 제품 코드가 같으므로 검사를 반복하지 않고 이번 회차는 README·작업 상태·이 실행 기록만 추가한다. 공백 검사와 커밋 대상13파일 대조를 수행한다. 대조 원본은 `/private/tmp/outfoot-task19-commit-before.json`이다.

환자 회차의 `questionnaireLink` 미제공에 따른 `defaultStepFor(status, null)` 기본값, Task18 제출 시각·관리자 빈 카드 숨김 기본값, Task15 P3-3·Task16 증거 제한·Task23 실제 배치/히트 영역/키보드/화면 낭독기 검수와 M07/M08 게이트는 유지한다. 이번에는 테스트 서버·DB/Docker·기존 서버·복원 대상/private 설정/볼륨·원격을 실행/변경하지 않는다. 푸시·별도 worktree·하위 에이전트도 만들지 않는다.

다음 작업 요청문은 **Task20 환자 사전질문지 재배치**다. PublicQuestionnaire·QuestionnairePage 시안·관련 스타일/테스트에서 기존 공통 입력/확인 창을 재사용하고 문항 정의/공유 계약·제출 수명·사진 차단·토큰 보호를 유지하도록 인계한다. 승인된 아래 Task20 계획은 수정하거나 구현하지 않았다.

#### Task 19 사후 전달된 Claude 검토 결과 — 2026-11-05

사용자가 이번 Task20 보완 요청에서 **2026-11-05 Claude 판정 ‘검토 통과(P1/P2 없음)’**를 사후 전달했다. 이전 ‘별도 Claude 검토 결과는 전달받지 않았다’는 문장은 당시 인계 사실로 보존하며, 현재는 이 추가 기록을 함께 읽는다. Task19는 `cf7e57c`에 이미 커밋된 DONE 상태로 유지한다. 검토 결과 기록만 추가했고 Task19 제품/테스트 코드는 변경하지 않았다. 새 Claude 검토를 실행하거나 Task19 검증을 반복했다는 뜻이 아니다.

| 항목 | Task22/23 후속(이번 코드 변경 없음) |
| --- | --- |
| 미확인 위험 · DataList 행 덮개 | `.row-link::after`의 `inset:0`이 `tbody tr { position:relative }`를 기준으로 삼는지 iPad Safari 등에서 Task23 검수한다. 기준이 달라 표 전체를 덮으면 서로 다른 행 클릭이 같은 링크로 갈 수 있으나 이번에 실기기 재현/확정하지 않았다. |
| P3 · 상담 목록 재시도 | `ConsultationListPanel`의 ‘다시 시도’는 `submit()`으로 현재 미제출 검색어도 전송한다. 환자 목록은 `attemptedQuery`를 사용한다. 재시도 기준 통일 여부를 Task22/23에서 판단한다. |
| P3 · 환자 회차 머리글 | ‘상태·담당’과 별도 ‘담당자’ 열의 중복 표현을 Task23에서 검수한다. |
| P3 · 종결 행 행동 문구 | FINALIZED 상담 목록은 ‘다음: 최종결과’, 환자 회차는 ‘최종결과’다. 문구 일관성을 Task23에서 판단한다. |
| P3 · FilterBar 재사용 | 이름·전화번호 검색 도움말과 `진행 상태` legend가 고정이다. Task22 관리자 화면 연결 시 용도에 맞게 지정할 수 있어야 한다. |

---

### Task 20: 환자 사전질문지 재배치

**2026-11-05 완료: DONE — 환자 사전질문지 UI·로컬 회귀 검증 범위.** 사용자 커밋·다음 작업 요청에 따른 [완료·커밋 인계](#task-20-완료커밋-인계--2026-11-05)를 현재 기준으로 읽는다. 별도 Claude 재검토 결과는 전달받지 않았다. 아래 최초 계획·실행·검토 대기는 당시 이력으로 보존한다.

**Files:**
- Modify: `apps/web/src/components/questionnaire/PublicQuestionnaire.vue`, `apps/web/src/pages/QuestionnairePage.vue`(시안 경로도 같은 부품 사용), `apps/web/src/styles/global.css:379,385`
- Test: `apps/web/src/components/questionnaire/PublicQuestionnaire.test.ts`

**Interfaces:**
- Consumes: `UiChoiceGroup`(card/chip)·`UiScoreSelect`·`UiToeSelect`(Task 6), `UiConfirmDialog`(Task 4)
- Produces: 없음(화면)

- [x] **Step 1: 실패 테스트**

```ts
it("상담 유형은 설명이 있는 선택 카드 3개이고 제목이 카드 안에 있다", async () => {
  const wrapper = await openAtStep("상담 내용");
  const group = wrapper.find('[data-question-id="C01"]');
  expect(group.findAll(".choice-cards > .checkbox-row")).toHaveLength(3);
  expect(group.text()).toContain("발톱 질문 3단계 + 사진(선택)");
  expect(group.element.tagName).not.toBe("FIELDSET");      // 테두리 카드는 바깥 div, 질문 묶음은 안쪽 fieldset
});
it("불편한 발톱은 왼발/오른발 묶음, 불편 정도는 0~10 버튼이다", async () => {
  const wrapper = await openAtStep("발톱 상태", { types: ["NAIL"] });
  expect(wrapper.find('[data-field-id="N01"] .toe-side legend').text()).toBe("왼발");
  expect(wrapper.findAll('[data-field-id="C04"] .score-button')).toHaveLength(0);   // C04는 상담 내용 단계
  const content = await openAtStep("상담 내용");
  expect(content.findAll('[data-field-id="C04"] .score-button')).toHaveLength(11);
});
it("점수는 고른 값을 ‘선택 해제’로 미응답으로 되돌릴 수 있고(현행 select와 같은 가능성), 0은 응답으로 남는다(최종 검토 R6)", async () => {
  const wrapper = await openAtStep("상담 내용");
  await wrapper.get('[data-field-id="C04"] input[value="0"]').setValue(true);
  expect(wrapper.get('[data-field-id="C04"] input[value="0"]').element).toHaveProperty("checked", true);
  await wrapper.get('[data-field-id="C04"] [data-test="clear-score"]').trigger("click");
  expect(wrapper.findAll('[data-field-id="C04"] input:checked')).toHaveLength(0);
  expect(wrapper.find('[data-field-id="C04"] [data-test="clear-score"]').exists()).toBe(false);
});
it("답변 확인은 필수 미응답을 글자로 표시하고 첫 미응답으로 이동한다", async () => {
  const wrapper = await openAtStep("답변 확인");
  expect(wrapper.find(".review-missing").text()).toContain("필수 · 미응답");
  await wrapper.find('[data-test="first-missing"]').trigger("click");
  expect(wrapper.find("h1").text()).not.toBe("답변 확인");
});
it("본문 전체를 실시간 알림 영역으로 두지 않고 문항 오류를 입력과 연결한다", async () => {
  const wrapper = await submitWithServerFieldError("C02");
  expect(wrapper.find(".questionnaire-body").attributes("aria-live")).toBeUndefined();
  const textarea = wrapper.find('[data-field-id="C02"] textarea');
  expect(textarea.attributes("aria-invalid")).toBe("true");
  expect(textarea.attributes("aria-describedby")).toContain("error");
});
it("만료 화면은 제목을 한 번만 보이고 할 일 문장을 준다", async () => {
  const wrapper = await openWithState("EXPIRED");
  expect(wrapper.text().match(/링크 사용 기간이 지났습니다/g)).toHaveLength(1);
  expect(wrapper.text()).toContain("상담 기관에 새 링크를 요청해 주세요");
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/questionnaire` / Expected: FAIL
- [x] **Step 3: 구현** — `PublicQuestionnaire.vue:259` `aria-live` 제거(제출 결과 `UiNotice live`만 유지). `:323-330` 상담 유형을 `div.surface-card > UiChoiceGroup variant="card"`(옵션 설명: 발톱 “발톱 질문 3단계 + 사진(선택)”, 통증·인솔 “통증·인솔 질문 3단계”, 둘 다 “공통 질문은 한 번만”). `:334-360` 필드 렌더(그룹 부품의 `id`는 `answer-{field.id}` — 현행 라디오 이름과 같은 접두사, R5): `kind === "score"` → `UiScoreSelect`(minLabel “불편 없음”, maxLabel “가장 심함”, `clearable` — 현행 `select`의 ‘선택하세요’로 되돌릴 수 있는 가능성 유지, R6. 필수 여부·검증 불변), `optionsFrom` 없는 복수 발가락(`N01`, 옵션 값 `/^[LR][1-5]$/`) → `UiToeSelect`, 그 밖의 복수 → `UiChoiceGroup multiple`, 현행 `asRadio`(`optionsFrom` 없는 단일·선택지 6개 이하) → `UiChoiceGroup`(현행 라디오처럼 해제 행동 없음 — 기능을 넓히지 않음), `optionsFrom` 단일(`N01_REP`·`P02`)·그 밖의 단일 → 기존 `select`, 그 외 기존 입력에 `id`·`aria-describedby`·`aria-invalid` 연결. 답변 확인 `:313-317`: `dd` 미응답이 필수면 `<span class="review-missing">필수 · 미응답</span>`, 묶음 제목 옆 `UiStatusBadge label="필수 미응답 N" tone="warning"`, 위쪽 경고 안 `button[data-test="first-missing"]`(첫 미응답 묶음 `goToStep`). 제출 실패 안내를 위쪽(제목 다음)으로 이동. 닫힘 상태 `:273-276`의 `UiNotice` 제목을 행동 문장으로(“새 링크를 요청해 주세요” 등)로 바꿔 h1과 중복 제거. 첫 단계에 “새로고침하면 처음부터 다시 작성해야 합니다.” 추가. `step === 0`에서 ‘이전’ 버튼 숨김. 사진 삭제는 Task 4 대화상자 사용. `global.css:379` `.surface-card.choice-fieldset` 규칙 삭제(테두리는 바깥 카드), `:385` `.review-missing`에 `font-weight: 600` 추가(글자 표시와 함께).
- [x] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(제출 키·결과 불명·버전 불일치·사진 차단 기존 테스트 포함)
- [x] **Step 5: 검토 준비**

### Task 20 실행 기록 — 2026-11-05 Codex

**상태: Task20 구현·로컬 검증 완료 / Claude 검토 대기. DONE 아님.** 기준 `cf7e57cca6486ef7e8e09187b2f577f9e6741ca7`의 깨끗한 기존 작업 트리에서 승인된 Task20만 직접 구현했다. AGENTS·README·결정/작업 문서·설계7절/계획을 대조했다. 사용자 지시에 따라 하위 에이전트·별도 worktree·커밋/푸시 없이 진행했고 Task21 이후·M07/M08는 시작하지 않았다.

**구현과 계약 보존**

- `PublicQuestionnaire.vue`: UiChoiceGroup의 설명 카드3개, 고정 N01의 UiToeSelect, 점수 C04/P05의 UiScoreSelect(0~10·선택 해제), 일반 복수/짧은 단일의 UiChoiceGroup을 연결했다. optionsFrom 단일과 기타 단일은 기존 select다. 질문/필드 정의·라벨·선택지 값·필수/조건부 검증은 변경하지 않는다. 그룹/입력 ID와 오류 연결, C01 오류 후 첫 입력 초점, 오류 수정 해제를 제공한다.
- 필수 미응답은 글자와 묶음별 수로 알리고 첫 미응답 묶음의 단계 제목으로 이동한다. 수정/답변 확인 복귀를 유지한다. 제출 알림을 제목 다음으로 옮기고 본문 전체 aria-live를 제거했다. 첫 단계의 이전 버튼 숨김·새로고침 안내, 닫힘 제목 중복 제거·행동 안내를 적용했다. 완료 제목 초점과 제출 실패 UiNotice live는 유지한다.
- `QuestionnairePage.vue`: 시안도 같은 부품을 사용한다. 답변·사진을 API로 보내지 않는 기존 합성 시안이며 실제 공개 링크 분기와 해시 변경 시 초기화는 그대로다. 점수0/해제·미응답/오류 표시·새로고침 안내·닫힘 제목을 맞췄다.
- `global.css`: 두 화면의 바깥 카드/안쪽 fieldset 분리로 사용처가 없어진 `.surface-card.choice-fieldset` 규칙만 제거하고 `.review-missing` 글자 굵기를 추가했다. 기존 하단/반응형 스타일은 유지했다.
- MediaPanel/UiConfirmDialog 제품 코드는 변경하지 않는다. 이미 적용된 확인 창을 사용하며 공개 사진 최대4장·등록 완료 첨부 선택·사진 조회/변경 실패/결과 불명 시 제출 차단·결과 불명 때 고정 mediaIds를 보존한다. 공개 화면에서 삭제 취소/초점 회귀를 추가 검사했다.

**판단·제안 기본값(업무 확정 정책 아님)**

1. 실제 답변은 정의의 코드/형식을, 시안 답변은 기존 표시 문구를 보존한다. 시안 N01은 정의의 코드↔문구 변환으로 공통 부품을 연결한다. 시안에서 실제 전송을 추가하지 않는다.
2. 공유 effectiveOptions는 읽기 전용 배열이다. 공통 부품의 배열 타입에는 얕은 복사로 전달하며 정의/공통 부품 계약을 바꾸지 않는다. N01의 고정10개 코드 조건을 확인한 경우만 UiToeSelect를 사용한다.
3. 실제 화면의 P02 상위 선택을 해제하면 기존 메모리 값은 남고 공유 검증이 잘못된 선택으로 알린다. 시안은 기존처럼 P02를 비운다. 신규 회귀 검사의 ‘실제도 자동 미응답’ 기대가 틀려 기준 HEAD의 setValue 및 변경 없는 answerText/검증을 대조한 뒤 기존 오류 표시를 검사했다. 자동 삭제/검증 정책 변경은 하지 않는다.
4. 명시된 무에이전트/현재 트리/무커밋 인계가 스킬의 에이전트·worktree·커밋 도구보다 우선한다. 직접 코드/계약/범위를 대조했으며 별도 Claude 검토가 있었다고 기록하지 않는다. 통과한 전체 검사는 원장 기록을 위해 반복하지 않는다.

**RED → GREEN·실행 증거**

- 구현 전 `npm run test --workspace @outfoot/web -- src/components/questionnaire src/pages/QuestionnairePage.test.ts`: **18실패/54통과**. 카드/점수·발가락·미응답/오류 연결·안내/제목 중복 누락을 확인했다. `/private/tmp/outfoot-task20-red.log`.
- 첫 구현 후3파일72건 통과. 이후 사진 확인 창과 복수/동적 선택·두 점수 독립 회귀를 추가했다. 실제 P02의 자동 미응답 기대1실패/104통과는 위 기존 동작 차이로 정정했다. 초기 readonly 선택지 타입1오류와 Vue 템플릿 union 타입 단언의 괄호/속성 순서 린트 문제도 보완했다.
- 최종 관련 검사 `npm run test --workspace @outfoot/web -- src/components/questionnaire src/pages/QuestionnairePage.test.ts src/components/ui`: **8파일105건 통과**. `/private/tmp/outfoot-task20-related.log`. 기존 제출 키·결과 불명 고정 답변·버전/닫힘·토큰 보호·사진 차단과 공통 모달 초점·Tab/Escape/복귀를 포함한다.
- 최초 `npm test`는 API30/50·server-adapters15/32의 임시 HTTP `listen EPERM`으로 exit1. scripts는 앞 명령 실패로 미실행이다. 제품 RED가 아닌 환경 차단으로 구분한다. `/private/tmp/outfoot-task20-root-sandbox.log`.
- 권한 절차 후 `npm test` **exit0, 전체2,052건**: API50·웹1,208(70파일)·Worker5·api-core368·contracts128·questionnaire-definitions34·server-adapters32·auth-poc5·storage-local3·scripts155·PostgreSQL 도구49·container 도구15. `/private/tmp/outfoot-task20-root-approved.log`. Task18·19 회귀도 포함하며 관련105건/초기/이전 실행과 합산하지 않는다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0`, `npm run build`, `npm run web:build-node` 모두 exit0. `/private/tmp/outfoot-task20-{types,lint,build,build-node}.log`. 기존/Node 번들 비밀값 검사는 각각3/4파일 통과, 기존 청크500kB 경고는 유지한다. `git diff --check` 통과.
- 최종 범위 대조: 공개734파일 중 Task20의 화면/테스트/스타일6개와 문서5개만 변경했다. 신규/삭제/범위 밖 변경0, 검증 이후 소스/테스트 변경0이다. README·화면/검수/작업 문서의 이전 본문과 계획의 Task20 이전/Task21 이후를 보존했다. HEAD `cf7e57c`·스테이징 없음. `/private/tmp/outfoot-task20-final-scope.json`.

**미검증과 후속 경계**

실제360px 배치·좌우 발가락 구분·11개 점수 버튼/긴 문구·화면 키보드와 하단 행동·스크롤/초점·화면 낭독기·사진 선택/삭제는 Task23에서 검수한다. jsdom을 실제 브라우저/실기기·접근성 증거로 보지 않는다. 실제 DB/Auth/S3 업무·Docker·기존 서버·복원 대상/자료·private 설정·볼륨·원격·Deno는 변경/실행하지 않았다. 테스트 소유 임시 HTTP만 승인 후 실행했다.

API/공유 계약/SQL/권한/질문 정의·임상/동의 정책·패키지/lockfile 변경은 없다. 기존 원답/제출1회·토큰 보호와 Task18·19, Task15 P3-3 모달 Tab 후보 후속, Task16 증거 제한·Task23·M07/M08 게이트를 유지한다. 다음은 **현재 Task20 미커밋 변경의 Claude 검토**이며 사용자 완료·커밋 결정과 별도 Task21 요청 전 후속을 시작하지 않는다.

#### Task 20 Claude 검토 보완 — 2026-11-05 Codex

**상태: Task20 보완 완료·Claude 재검토 대기. DONE 아님.** 사용자 전달 판정은 ‘보완 필요’(필수 P2-1, 선택 P3)였고, 전달된 Claude 검사는 diff/관련105건/웹 타입/변경 파일 lint 통과다. 이는 이전 외부 검토 근거이며 아래 이번 실행과 구분한다. 착수 시 `main`·HEAD `cf7e57cca6486ef7e8e09187b2f577f9e6741ca7`·기존 미커밋11파일을 확인했다. 공개734파일 지문과 기존 변경 사본을 `/private/tmp/outfoot-task20-review-fixes/`에 보존하고 그 위에서 직접 보완했다.

**항목별 처리**

| 항목 | 보완과 판단 |
| --- | --- |
| P2-1 · 제출 응답 | 서버 catch의 상태/오류 분기 적용 후 기존 `focusStep()`을 호출한다. 같은 화면이면 ‘답변 확인’ 제목으로 초점·상단 스크롤을 요청해 바로 다음 제출 안내를 보여 준다. 상태가 바뀌면 해당 h1에 공통 ref/tabindex=-1을 두어 이미 제출·만료·폐기·닫힘·버전 불일치·대상 없음 제목으로 이동한다. |
| P2-1 · 다시 불러오기 | `load(focusResult=false)`의 기본 첫 진입은 초점을 옮기지 않는다. ‘다시 시도’만 `load(true)`를 호출하고 성공·닫힘·버전 불일치·404·다시 실패 결과 적용 뒤 제목으로 이동한다. loading 상태에는 이동하지 않으며 nextTick 뒤 disposed 확인으로 이탈 후 스크롤도 막는다. |
| 기존 보호 | 제출 키 생성·payload/mediaIds 고정·결과 불명/제출 중 잠금·오류 우선순위를 바꾸지 않았다. 결과 불명 재확인의 NOT_FOUND 등은 기존처럼 고정 답변 화면에 남는다. 완료 제목 초점, 제출 UiNotice live, MediaPanel 자체 live를 유지한다. |
| P3-1 · 첫 버튼 정렬 | 공용 `.questionnaire-actions > :first-child:not(:only-child)`로 단독 다음 버튼의 자동 오른쪽 여백을 없앴다. 사용처는 실제 공개 질문지와 합성 시안 두 곳뿐이다. 768px 미만 grid/단독 전체 폭 규칙을 보존했다. CSS·사용처 대조이며 실제 위치 검수는 Task23이다. |
| P3-2 · 점수 설명 | 실제/시안 C04·P05에서 공통 점수 부품의 연결된 눈금 설명을 남기고 추가 문항 도움말만 숨긴다. 정의 파일·문구·공통 부품 계약은 변경하지 않는다. |
| P3-5 · 선택 정리 미수행 | `questionnairePreview.ts`의 `toggleExclusiveChoice`가 현재 테스트에서만 사용됨을 확인했다. 사용자 선택 항목이며 이번 화면 보완에 필요하지 않아 함수/테스트 정리는 하지 않았다. |

**RED → GREEN·이번 직접 검증**

- 제품 수정 전 새 회귀를 실행해 **20실패/106통과**: 제출 같은 화면4·상태 전환6·재시도 결과6의 초점 누락16건, 실제/시안 C04/P05 설명 중복4건. 새 이탈 후 늦은 재시도 응답1건은 기존에도 통과한 보호 검사이며 실패 재현으로 세지 않는다. 기존 완료 초점 단언도 보강했다. `red.log`.
- 최소 보완 뒤 `npm run test --workspace @outfoot/web -- src/components/questionnaire src/pages/QuestionnairePage.test.ts src/components/ui`: **8파일126건 통과**, exit0. `related.log`. 버튼을 먼저 실제 focus한 뒤 제목 이동을 검사해 단계 이동 때 남아 있던 초점으로 통과하지 않도록 했다. 안내의 제목 다음 위치·status/alert 역할·상단 scrollTo 호출·고정 키/답변/잠금·완료 복귀와 기존 사진 보호 회귀를 포함한다.
- 최초 `npm test`는 API30/50·server-adapters15/32에서 임시 HTTP `listen EPERM`으로 exit1. 앞 workspace 명령 실패 때문에 scripts는 미실행이다. 환경 차단으로 구분한다. `root-sandbox.log`.
- 권한 절차 후 `npm test` exit0, **전체2,073건**: API50·웹1,229(70파일)·Worker5·api-core368·contracts128·questionnaire-definitions34·server-adapters32·auth-poc5·storage-local3·scripts155·PostgreSQL 도구49·container 도구15. `root-approved.log`. 이전2,052/105건·Claude 검사·이번 부분126건·실패 실행은 합산하지 않는다.
- 전체 `npm run typecheck`, `npm run lint -- --max-warnings=0`, `npm run build`, `npm run web:build-node` 모두 exit0. `types.log`·`lint.log`·`build.log`·`build-node.log`. 기존/Node 웹 번들 비밀값 검사3/4파일 통과, 기존 청크500kB 경고 유지. `git diff --check` 통과.
- 보완분은 기존 소스/테스트/스타일5파일과 문서5파일이다. 기존 `PublicQuestionnaire.media.test.ts`를 추가 수정하지 않았으며 이전 미커밋11파일 안에서만 작업했다. 신규/삭제/범위 밖 공개 파일 변경0, HEAD/스테이징 보존. 보완 전 사본과 제품 diff를 직접 재검토했고 별도 Claude 재검토를 수행한 것으로 기록하지 않는다.

**기록만 한 후속**

| 항목 | 기록만 한 후속과 담당 |
| --- | --- |
| P3-3 · N01 도움말/연결 | 도움말은 L/R·번호를 설명하지만 새 부품은 왼발/오른발·엄지~새끼로 표시하고 대표 발톱 select는 `L1 · 왼쪽 엄지`다. 문항 도움말이 선택지·오류 뒤에 있고 공통 묶음에 연결되지 않는 점도 포함한다. O03 문구 확인 전 화면용 문구/연결 방식을 Task22/23에서 판단한다. 이번 문구·공통 부품 변경 없음. |
| P3-4 · 선택 표시 | 공통 부품은 필수만 표시하여 C09·C12·N11·N12·P11 등 선택 문항이 글 입력/select와 다르게 보인다. 공통 부품 계약 변경 여부는 Task22/23에서 판단한다. |
| 미확인 위험 · C01 | 미선택 오류 뒤 첫 라디오 초점은 유지되지만 오류는 묶음의 aria-describedby에 연결된다. 실제 화면 낭독기가 이를 읽는지는 Task23 기기별 검수 대상이며 실패/통과를 단정하지 않는다. |
| 기존 문제 · P12 | 실제 공개 질문지의 P12 칸은 모두 supplementary여서 `!field.supplementary && question.help` 조건상 질문 제목/도움말이 표시되지 않는다. 시안은 표시한다. 알고 있는 환자 입력값을 실제 측정값으로 보지 않는 안내와 관련되며 Task20 이전 문제로 Task23/O03에 남긴다. |
| 기존 문서 불일치 · T18A | `docs/15_TASKS.md` T18A 행의 ‘M06 잔여’는 최신 M06 로컬 DONE과 다르다. 사용자 지정 범위에 따라 해당 행은 이번에 수정하지 않는다. |

Task19 사후 전달 판정과 후속은 바로 앞 Task19 절 및 `docs/15_TASKS.md`에 별도로 기록했다. 기존 Task15 P3-3·Task16 SQL 증거 제한을 유지한다.

**한계·다음 작업:** jsdom의 activeElement/scrollTo 단언은 실제 화면에서 제목·안내가 보이는 위치, 화면 키보드, 읽기 순서/화면 낭독기 발화, Safari 행 덮개, 실기기 촬영의 증거가 아니다. Task23에서 검수한다. 실제 DB/Auth/S3·Docker·기존 서버·복원 대상/자료/private 설정/볼륨·원격·Deno는 실행/변경하지 않았다. 테스트 소유 임시 HTTP만 권한 절차 후 실행했다. 질문 정의/API/공유 계약/SQL/권한/임상/동의·공통 부품·패키지/lockfile 변경 없음. 사용자 지정 무에이전트/현재 트리/무커밋 경계를 스킬의 별도 설계·worktree·위임·커밋 절차보다 우선했다. 다음은 **Claude 재검토 → 필요 보완 → 사용자 완료·커밋 결정**이며 Task21 이후·M07/M08는 시작하지 않는다.

#### Task 20 완료·커밋 인계 — 2026-11-05

사용자가 보완 결과를 받은 뒤 **커밋과 다음 작업 요청 프롬프트 작성**을 지시했다. 기존 Task20 구현·P2-1/P3-1/P3-2 보완·테스트·문서11파일을 한 로컬 커밋으로 보존하고 **Task20 DONE — 환자 사전질문지 UI·로컬 회귀 검증 범위**로 기록한다. 이는 Codex의 보완·직접 재검토·검증과 사용자 커밋 지시를 반영하며, 별도 Claude 재검토 통과를 뜻하지 않는다. 이전 검토 대기·무커밋 표기는 당시 사실로 유지한다.

커밋 준비에서 `/private/tmp/outfoot-task20-review-fixes/verified.json`의 공개734파일 지문과 현재 트리를 대조해 검증 이후 추가 변경0을 확인했다. 소스·테스트는 그대로 두고 이번 완료/인계 문서만 갱신했다. 앞선 관련126건·전체2,073건(웹70파일1,229건 포함)·전체 타입·린트 경고0·양쪽 웹 빌드/번들 통과 기록을 유지하며 동일 검사를 반복하지 않는다. 이번 직접 검사는 지문·공백·스테이징/커밋 범위 대조다. 기존 청크500kB 경고와 임시 HTTP EPERM의 권한 재실행 이력도 보존한다.

Task20 P3-3/4·C01 발화·기존 P12 누락·선택 P3-5, Task19 사후 전달 검토와 Task22/23 후속, T18A 문서 불일치 원문, Task15 P3-3·Task16 증거 제한·Task23 실기기/접근성 검수·M07/M08 게이트를 유지한다. 커밋 준비에서 실제 DB/Auth/S3·Docker·기존 서버·복원 자료/private 설정/볼륨·원격은 실행/변경하지 않았다. 푸시·별도 worktree·하위 에이전트도 만들지 않는다.

다음 요청은 **Task21 관리 확인 필요 요약 API `GET /admin/attention`**이다. 기존 관리자 계정 목록·상담 검색 서비스와 현재 기관/권한을 재사용하고 조회만 제공한다. Task21 설계/계약 예시는 착수 시 실제 타입·반환값·페이지 의미와 대조하도록 인계한다. Task22 관리자 화면/홈 카드 연결과 Task19/20 후속은 이번 커밋 및 Task21의 구현 범위가 아니다. 이번에는 Task21을 구현하지 않고 요청 프롬프트만 작성한다.

---

### Task 21: API — 관리 확인 필요 요약 `GET /admin/attention`

**Files:**
- Create: `packages/contracts/src/adminAttention.ts`, `adminAttention.test.ts`
- Create: `packages/api-core/src/modules/workspace/attention.ts`, `attention.test.ts`
- Modify: `packages/api-core/src/modules/workspace/routes.ts`, `app.test.ts`
- Create: `apps/web/src/services/adminAttention.ts`, `adminAttention.test.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/api-core/src/modules/workspace/routes.test.ts`

**Interfaces:**
- Consumes: `services.accountAdmin.list(principal)`(기존 계정 목록; 공통 인증과 ADMIN 경로 제한을 재사용하고 요약 함수도 역할 확인), `services.consultations.search(principal, { assignee: <id>, status: "OPEN", limit: 50 })`
- Produces:

```ts
// packages/contracts/src/adminAttention.ts
import { z } from "zod";
export const adminAttentionSchema = z.strictObject({
  authSyncRequired: z.int().nonnegative(),
  inactiveAssignees: z.array(z.strictObject({ userId: z.uuid(), displayName: z.string().min(1), openConsultations: z.int().min(1).max(50), atLeast: z.boolean() })),
});
export type AdminAttention = z.infer<typeof adminAttentionSchema>;
```

  2026-11-05 사용자 A안: INACTIVE 직원은 역할과 관계없이 조회하며 응답의 openConsultations는 1~50 정수다. ACTIVE/PENDING·진행0건은 제외한다. 접수·역할 변경 정책은 유지한다.

  `atLeast: true`는 50건 이상(“50건 이상”으로 표시). 자동 재배정·변경 없음(조회만).

- [x] **Step 1: 실패 테스트**

```ts
it("관리자만 들어오고, 사용 중지 계정별 진행 상담 수와 로그인 차단 확인 필요 수를 기존 서비스로 센다", async () => {
  const accountAdmin = { list: vi.fn(async () => ({ users: [
    { id: A, displayName: "시술자 최", status: "INACTIVE", role: "PRACTITIONER", authSyncRequired: true },
    { id: B, displayName: "시술자 김", status: "ACTIVE", role: "PRACTITIONER", authSyncRequired: false }] })) };
  // 실제 ConsultationService.search 반환형 { data, logDetail }(routes.ts의 consultations.search 처리기와 같음)
  const consultations = { search: vi.fn(async () => ({ data: { mode: "ALL", consultations: Array.from({ length: 2 }), nextCursor: null }, logDetail: undefined })) };
  const result = await summarizeAdminAttention(admin, { accountAdmin, consultations } as never);
  expect(consultations.search).toHaveBeenCalledWith(admin, { assignee: A, status: "OPEN", limit: 50 });
  expect(result).toEqual({ authSyncRequired: 1, inactiveAssignees: [{ userId: A, displayName: "시술자 최", openConsultations: 2, atLeast: false }] });
});
it("경로는 ADMIN 역할로 제한되고 시술자는 403", async () => {
  const route = apiRoutes.find((item) => item.name === "admin.attention");
  expect(route).toMatchObject({ method: "GET", access: "staff", roles: ["ADMIN"] });
});
```

  `accountAdmin.list` 응답 필드명은 착수 시 `packages/api-core/src/modules/admin/accounts.ts`의 실제 목록 응답(`adminUserListResponseSchema`)과 대조해 테스트 입력을 맞춘다.

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/api-core -- src/modules/workspace/attention.test.ts` / Expected: FAIL
- [x] **Step 3: 구현**

```ts
// attention.ts — 아래 실행 기록의 실제 타입/권한 대조 결과 반영
import { adminAttentionSchema, type AdminAttention } from "@outfoot/contracts";
import type { RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { StaffPrincipal } from "../../ports.ts";

/** 현재 기관의 기존 조회를 조합합니다. 여러 조회를 하나의 시점으로 고정하지는 않습니다. */
export async function summarizeAdminAttention(principal: StaffPrincipal, services: RouteServices): Promise<AdminAttention> {
  if (principal.role !== "ADMIN") throw new RouteError(403, "FORBIDDEN", { detail: "admin_attention:not_admin" });
  const { accountAdmin, consultations } = services;
  if (!accountAdmin || !consultations) throw new RouteError(500, "CONFIG_INVALID", { detail: "admin_attention:not_configured" });

  const { users } = await accountAdmin.list(principal);
  const inactiveAssignees: AdminAttention["inactiveAssignees"] = [];
  // 직원 수만큼의 동시 조회가 몰리지 않도록 순차 실행합니다. 실패는 그대로 전파합니다.
  for (const user of users) {
    if (user.status !== "INACTIVE") continue;
    const { data } = await consultations.search(principal, { assignee: user.id, status: "OPEN", limit: 50 });
    if (data.consultations.length > 0) {
      inactiveAssignees.push({
        userId: user.id, displayName: user.displayName,
        openConsultations: data.consultations.length, atLeast: data.nextCursor !== null,
      });
    }
  }
  return adminAttentionSchema.parse({ authSyncRequired: users.filter(user => user.authSyncRequired).length, inactiveAssignees });
}
```

  (`search`의 반환 형태 `{ data, logDetail }`는 기존 `consultations.search` 경로 처리기와 같음 — 착수 시 대조.) `workspaceRoutes`에 `{ name: "admin.attention", method: "GET", path: "/admin/attention", access: "staff", roles: ["ADMIN"], handle: async ({ principal, services }) => ({ status: 200, body: { data: await summarizeAdminAttention(principal, services) } }) }`. 웹: `export const getAdminAttention = () => requestData("/admin/attention", adminAttentionSchema);`

- [x] **Step 4: 통과 확인** — Run: `npm run typecheck && npm run test --workspace @outfoot/api-core` / Expected: PASS
- [x] **Step 5: 검토 준비**

---

### Task 21 실행 기록 — 2026-11-05 Codex

아래는 선택 P3 보완 전 구현·검증 이력이다. 현재 역할 무관 조회·1~50 계약과 상태는 뒤의 ‘Task21 Claude 검토 결과’ 및 보완 기록을 따른다.

**상태: Task21 구현·로컬 검증 완료 / Claude 검토 대기. DONE 아님.** 착수 기준은 `main`·HEAD `19040e148b55df0200b30e6126f73a99e44e8593`·미커밋 변경0이며 공개734파일의 지문을 보관했다. AGENTS/README/결정/작업 목록·UI 설계/Task21 계획과 실제 계정 목록·상담 검색·workspace·웹 요청 서비스를 대조했다. Task20의 기존 완료/검토 제한 기록은 보존했고 이번 검증으로 대체하지 않았다.

**구현과 계획 대비 판단**

- 공유 `adminAttentionSchema`/타입과 barrel export, 요약 함수, ADMIN workspace 경로, 웹 `getAdminAttention()`을 추가했다. 기존 `workspaceRoutes`가 이미 app에 등록되어 있어 app 구현 변경은 필요 없고 경로 allowlist·공통 인증 회귀만 확장했다.
- 실제 `accountAdmin.list`는 `{ users }`, `consultations.search`는 `{ data, logDetail }`다. 계획의 ‘계정 목록 함수에 관리자 권한 검사 포함’ 표현은 실제 코드와 달랐다. 공통 직원 인증이 현재 사용자·기관 활성/역할을 검사하고 기존 조회 함수들이 `principal.organizationId`로 범위를 제한한다. 새 경로 ADMIN 제한과 요약 함수의 역할 확인을 적용했으며 기존 조회/권한 정책을 수정하지 않았다.
- 모든 계정의 `authSyncRequired`를 세고 `INACTIVE`·`PRACTITIONER`만 OPEN/담당/limit50으로 조회한다. 0건 직원은 제외하고 페이지 길이와 `nextCursor !== null`만 사용한다. 정확히50건·cursor 없음은 `atLeast=false`, cursor 있으면 `true`다. 계정/상담 원문·logDetail·추가 필드는 응답에 넣지 않는다.
- 초안의 직원별 `Promise.all` 대신 순차 조회를 사용해 직원 수만큼 요청이 동시에 몰리지 않게 했다. 계정 순서 보존·실패 즉시 전파·후속 조회 중단을 검사했다. 이는 구현 기본값이며 정책 확정이 아니다. 계정1회+사용 중지 시술자 N회의 조회 지연과 서로 다른 조회 시점은 남는다. 새로운 집계 SQL/트랜잭션/마이그레이션·자동 변경은 없다.
- 웹은 실제 requestData와 strict 응답 스키마를 사용한다. 기존 인증/오류 처리·응답 검증을 재사용하며 Task18 관리자 카드 숨김을 유지했다. 화면 연결은 Task22다.

**RED → GREEN — 이번 실행**

| 실행 | 결과 | 로그(`/private/tmp/outfoot-task21/`, Git 미포함) |
| --- | --- | --- |
| 계약 테스트 선실행 | 17실패: 미구현 schema export의 parse/safeParse 없음 | `red-contracts.log` |
| core 요약·경로·app 선실행 | 경로/app10실패·42통과(404/경로 allowlist); 요약1파일은 모듈 미구현 import 실패 | `red-core.log` |
| 웹 서비스 선실행 | 새 모듈 미구현 import 실패1파일, 테스트 본문 미실행 | `red-web.log` |
| 구현 후 계약 | 1파일17건 통과 | `green-contracts.log` |
| 구현 후 core 요약·경로·app | 3파일64건 통과 | `green-core.log` |
| 구현 후 웹 서비스 | 1파일12건 통과 | `green-web.log` |

RED의 import/export 미구현 실패와 동작 단언 실패를 구분한다. 구현 전에 새 테스트를 작성했고 구현 후 첫 관련 실행에서 모두 통과했다. 관련 합계는 **5파일93건**이며 전체 실행과 중복 합산하지 않는다.

**직접 실행한 검사**

| 명령 | 결과 | 로그 |
| --- | --- | --- |
| `npm test --workspace @outfoot/contracts -- src/adminAttention.test.ts` | RED 후17건 GREEN | 위 계약 로그 |
| `npm test --workspace @outfoot/api-core -- src/modules/workspace/attention.test.ts src/modules/workspace/routes.test.ts src/app.test.ts` | RED 후64건 GREEN | 위 core 로그 |
| `npm test --workspace @outfoot/web -- src/services/adminAttention.test.ts` | RED 후12건 GREEN | 위 웹 로그 |
| `npm test` 첫 실행 | 종료1. 임시 HTTP listen EPERM: API30/어댑터15 실패. scripts 미실행. 환경 차단으로 구분 | `test.log` |
| `npm test` 권한 절차 후 재실행 | 종료0, **2,124건** 통과 | `test-approved.log` |
| `npm run typecheck` | 종료0, 전체 workspace·DB/container 도구 타입 검사 | `typecheck.log` |
| `npm run lint -- --max-warnings=0` | 종료0, 경고0 | `lint.log` |
| `npm run build` | 종료0, 기존 웹/번들 비밀값 검사 통과 | `build.log` |
| `npm run web:build-node` | 종료0, Node 웹/번들 비밀값 검사 통과 | `build-node.log` |
| `npm run functions:check` 첫 실행 | 종료1. npm registry DNS ENOTFOUND로 Deno 검사 시작 전 차단 | `functions.log` |
| `npm run functions:check` 권한 절차 후 재실행 | 종료0, 공유 서버의 Deno2.1.4 타입 검사 통과 | `functions-approved.log` |
| `git diff --check` | 종료0 | 최종 작업 트리 검사 |

전체2,124건 = API50·웹1,242(71파일)·Worker5·api-core389·contracts145·questionnaire-definitions34·server-adapters32·auth-poc5·storage-local3·scripts155·PostgreSQL 도구49·container 도구15. 명시적으로 추가한 테스트50건과 새 웹 소스 파일을 포함하는 기존 문구 검사1건이 반영됐다. 이전Task20 전체2,073건·부분93건·초기 실패 실행과 합산하지 않는다. Node API build는 전체 npm test의 기존 선행 단계에서 통과했다. 양쪽 웹 빌드의 기존500kB 청크 경고는 유지한다.

**변경 파일과 범위**

- 계약3: `packages/contracts/src/adminAttention.ts`, `adminAttention.test.ts`, `index.ts`.
- core5: `packages/api-core/src/modules/workspace/attention.ts`, `attention.test.ts`, `routes.ts`, `routes.test.ts`, `packages/api-core/src/app.test.ts`.
- 웹 서비스2: `apps/web/src/services/adminAttention.ts`, `adminAttention.test.ts`.
- 문서5: `README.md`, `docs/10_API_CONTRACT.md`, `docs/14_ACCEPTANCE_TESTS.md`, `docs/15_TASKS.md`, 이 계획의 Task21 절.
- 합계15파일(신규6·기존9). UI 컴포넌트·질문 정의·기존 API 계약/권한·임상/동의 정책·SQL·의존성/lockfile은 변경하지 않았다. 커밋/푸시·worktree·하위 에이전트 생성, 기존 DB/Docker/서버·복원 대상/자료/볼륨/private 설정 조작, Task22 이후·M07/M08 착수 없음.
- 최종 공개 파일 지문은734→740파일이며 변경9·추가6·범위 밖 변경0·삭제0·스테이징0, HEAD/브랜치 동일을 확인했다. 계획의 Task21 앞부분(Task19/20 포함)과 Task22 이후 원문은 기준 HEAD와 동일하다. 기록은 `/private/tmp/outfoot-task21/scope.json`·`verified-files.json`에 두고 Git에는 포함하지 않는다.

**검토 핵심과 미검증 범위**

1. Claude 검토 시 공통 인증의 현재 사용자/기관 상태 및 ADMIN 경로 제한·함수 역할 확인, 실제 기존 조회에 전달되는 기관 범위를 확인한다. 인증 대역/메모리 저장소를 실제 DB/Auth 검증으로 해석하지 않는다.
2. 전체 계정의 authSyncRequired 집계, INACTIVE PRACTITIONER/OPEN/limit50 조건, 마지막50건과 cursor 있는50건의 의미, strict DTO 허용 필드를 확인한다.
3. 누락된 서비스/하위 실패가 0건 또는 부분 성공으로 바뀌지 않는지, 읽기 외 호출이 없는지, 두 웹 인증 방식/오류·잘못된 응답 처리를 확인한다.
4. 직원 수에 따른 순차 조회 지연, 여러 조회 사이의 변경, 기존 검색의 상세 DTO 구성 비용을 기록한다. 실제 DB/Auth/S3·원격·대규모 성능·브라우저/실기기·접근성 검수는 미실행이다.
5. Task22 화면 연결은 미착수이며 Task18 숨김과 Task19/20 후속·Task15 P3-3·Task16 증거 제한·Task23 실제 기기/접근성·운영 승인 조건을 유지한다. Claude 검토 통과를 주장하거나 DONE으로 바꾸지 않으며 후속 작업을 자동 시작하지 않는다.

---

### Task21 Claude 검토 결과(2026-11-05)

사용자가 전달한 Claude 판정은 **검토 통과(P1/P2 없음)**이며 아래3건은 모두 선택 P3였다. 기존 요구의 ‘INACTIVE PRACTITIONER만’에 대한 실패 판정으로 바꾸지 않는다. 이후 사용자가 **P3-1 A안(역할 무관)**과 P3-2/3 보완을 요청했다. 아래 Claude 검사는 보완 전 결과이고 Codex의 이번 실행과 합산하지 않는다.

| Claude 직접 실행 결과(사용자 전달) | 보완 전 결과 |
| --- | --- |
| `git diff --check`·신규6파일 줄 끝 공백 | 통과 |
| contracts 관련·api-core 관련3파일·web 관련 | 각각17·64·12건 통과 |
| api-core 전체·contracts 전체 | 각각389·145건 통과 |
| contracts·api-core·web typecheck | 통과 |
| 변경 코드 파일 eslint | 통과 |

| 선택 항목 | 이번 처리 |
| --- | --- |
| P3-1 | 사용자 A안: INACTIVE 직원은 역할과 관계없이 기존 OPEN/담당/limit50 검색. ACTIVE/PENDING·진행0건 제외, 계정 순서·순차 조회·실패 전파와 후속 조회 중단 유지. 응답 필드/권한·P37 관리자 신규 담당 불가·역할 변경·재배정 정책은 그대로 |
| P3-2 | openConsultations를 `z.int().min(1).max(50)`으로 제한. 계약0/51 거부·웹 INVALID_RESPONSE·서버51건 대역 응답의 최종 parse 실패500을 검사. 정상0건 검색은 직원 항목을 제외하므로 오류가 아님 |
| P3-3 | 기존 상세 DTO 비용을 아래와 API 계약에 구체화. 전용 건수 조회는 Task22/성능 검토의 판단 항목으로 기록하며 새 SQL·집계 함수·기존 복호화 동작 변경 없음 |

**P3-3 상세 비용/오류:** 계정1회+INACTIVE 직원 N회의 검색을 순차 수행한다. 건수만 필요해도 직원1명당 첫 페이지 최대50건의 상담 DTO를 만들며, 암호화된 전화번호가 있으면 복호화·마스킹한다. 전화번호 원문·마스킹 값과 검색의 logDetail은 이 요약 응답/로그에 포함하지 않는다. `PatientPhoneUnreadable`은 기존 검색의 `UNREADABLE` 분류로 처리되어 상담 건수는 유지하지만, 그 밖의 복호화 예외는 전파되어 요약 전체가 오류가 된다. 전용 건수 조회 전환은 실제 필요/성능 근거를 보고 후속에서 판단한다.

#### 선택 P3 보완 실행 기록 — Codex

착수 시 `main`·HEAD `19040e1`·기존 Task21 15파일의 지문이 이전 검증과 같음을 확인했다. 사용자 기준과의 차이는 앞선 요청으로 추가한 `docs/plans/2026-11-05-remaining-work-plan.md` 1파일뿐이며, 현재 미커밋은16파일이다. 기존 미추적6파일을 삭제/재생성하지 않고 직접 보완했다. 공개741파일의 보완 전 지문을 `/private/tmp/outfoot-task21-p3/before.json`에 보관했다.

**RED → GREEN:** 새 테스트와 결정에 따른 기존 기대를 먼저 적용해 계약2실패/17통과, core7실패/61통과, 웹2실패/12통과 = **11실패/90통과**를 확인했다. 모두 동작 단언 실패이며 import/환경 실패가 아니다. 제품 수정은 요약의 역할 필터 제거와 공유 스키마 범위 제한2곳이다. 이후 계약19·core68·웹14 = **5파일101건 통과**. 로그는 같은 임시 디렉터리의 `red-contracts.log`·`red-core.log`·`red-web.log`와 `green-contracts.log`·`green-core.log`·`green-web.log`다.

**결정 변경에 따른 기대 수정:** 기존 종합 집계의 ADMIN 제외를 포함으로 바꿨다. 순서/순차 실행·실패 중단 fixture에 INACTIVE ADMIN을 섞었고, 실제 AccountAdmin/ConsultationService를 사용하는 메모리 저장소에도 같은 기관의 사용 중지 관리자 담당 상담을 추가해 기관/OPEN/담당/저장소51행 조건과 읽기 전용을 확인했다. 이4개의 기존 테스트 강화와 신규8건(계약2·core4·웹2)을 구분한다. 신규 ACTIVE/PENDING 미조회1건은 보완 전부터 통과한 보호 검사다. 메모리 저장소·인증 대역을 실제 DB/Auth 격리 증거로 해석하지 않는다.

**이번 직접 실행한 검증** — 로그 기준 디렉터리 `/private/tmp/outfoot-task21-p3/`:

| 명령 | 결과 | 로그 |
| --- | --- | --- |
| `npm test --workspace @outfoot/contracts -- src/adminAttention.test.ts` | RED2실패/17통과 → GREEN19건 | `red-contracts.log`, `green-contracts.log` |
| `npm test --workspace @outfoot/api-core -- src/modules/workspace/attention.test.ts src/modules/workspace/routes.test.ts src/app.test.ts` | RED7실패/61통과 → GREEN68건 | `red-core.log`, `green-core.log` |
| `npm test --workspace @outfoot/web -- src/services/adminAttention.test.ts` | RED2실패/12통과 → GREEN14건 | `red-web.log`, `green-web.log` |
| `npm test` 첫 실행 | 종료1. 임시 HTTP listen EPERM으로 API30/어댑터15 실패, scripts 미실행 | `test.log` |
| `npm test` 권한 절차 후 재실행 | 종료0, **2,132건** 통과 | `test-approved.log` |
| `npm run typecheck` | 종료0, 전체 workspace·DB/container 도구 | `typecheck.log` |
| `npm run lint -- --max-warnings=0` | 종료0, 경고0 | `lint.log` |
| `npm run build` | 종료0, 기존 웹/번들 검사 | `build.log` |
| `npm run web:build-node` | 종료0, Node 웹/번들 검사 | `build-node.log` |
| `npm run functions:check` 첫 실행 | 종료1. npm DNS ENOTFOUND로 검사 시작 전 차단 | `functions.log` |
| `npm run functions:check` 권한 절차 후 재실행 | 종료0, Deno2.1.4 검사 | `functions-approved.log` |
| `git diff --check`·미추적7파일 공백 검사 | 공백 오류 없음(기존 신규6+별도 계획1). no-index 비교의 차이 종료1과 공백 오류 출력을 구분 | 최종 검사 |

전체2,132건 = API50·웹1,244(71파일)·Worker5·api-core393·contracts147·questionnaire-definitions34·server-adapters32·auth-poc5·storage-local3·scripts155·PostgreSQL 도구49·container 도구15. 이전2,124건·93건·이번 부분101건·Claude 검사와 합산하지 않는다. Node API build는 전체 test의 선행 단계로 통과했다. 기존 양쪽 웹500kB 청크 경고는 유지한다. P3-3은 기존 코드 대조/문서 보강이며 이번 복호화 장애 주입 검사를 뜻하지 않는다.

**이번 수정 파일12개**(보완 전16파일 위에서 수정, 새 파일/삭제 없음):

- 제품2: `packages/api-core/src/modules/workspace/attention.ts`, `packages/contracts/src/adminAttention.ts`.
- 테스트4: `packages/api-core/src/modules/workspace/attention.test.ts`, `routes.test.ts`, `packages/contracts/src/adminAttention.test.ts`, `apps/web/src/services/adminAttention.test.ts`.
- 문서6: `README.md`, `docs/10_API_CONTRACT.md`, `docs/14_ACCEPTANCE_TESTS.md`, `docs/15_TASKS.md`, 이 계획의 Task21 절, `docs/plans/2026-11-05-remaining-work-plan.md`의 현재 상태/Task21 대상 설명. 잔여 계획의 Task22 이후 실행 범위는 바꾸지 않았다.

공개741파일 기준 범위 밖 변경0·생성0·삭제0·스테이징0·main/HEAD19040e1 유지를 확인했다. 원 계획의 Task21 앞부분(Task19/20 포함)·Task22 이후와 T18A 원문은 기준 HEAD와 동일하다. 공통 인증/접수/역할 변경/재배정·질문 정의·SQL/마이그레이션·임상/동의 정책·Task18 카드 숨김을 보존했다. 커밋/푸시·worktree·하위 에이전트·기존 DB/Docker/서버·복원 대상/자료/볼륨/private 설정 조작 없음.

**최종 상태: Task21 보완 구현·로컬 검증 완료 / Claude 재검토 대기. DONE 아님.** 실제 DB/Auth/S3 업무·대규모 성능·브라우저/실기기·접근성·원격은 미검증이다. 기존 Task19/20 후속·Task15 P3-3·Task16 증거 제한·Task23·운영 승인 조건과 M07/M08를 유지한다. 다음은 선택 P3 보완의 Claude 재검토이며 Task22 구현을 자동 시작하지 않는다.

---

### Task21 완료·커밋 인계 — 2026-11-06

**Task21 DONE — 관리자 확인 요약 API·계약·웹 서비스와 로컬 회귀 범위.** 사용자가 전달한 Claude 재검토 판정은 ‘재검토 통과, 추가 필수 보완 없음’이다. 선택 P3는 API 엔드포인트 표1줄의 과거 ‘사용 중지 시술자’ 표현이며, 현재 A안에 맞춰 ‘사용 중지 직원(역할 무관)’으로 수정했다. 보완 전 이력 문구는 바꾸지 않았다.

Claude 직접 검사(사용자 전달): `git diff --check`·미추적7파일 공백, 관련contracts19/core68/web14, api-core전체393/contracts전체147, contracts/core/web typecheck, 변경 코드6파일 eslint가 통과했다. 앞선 Codex 전체2,132건·관련101건과 구분하며 이번 완료 준비에서 코드 검사를 반복하지 않는다. 현재 main/HEAD19040e1·미커밋16파일(수정9/미추적7)·공개741파일 지문 동일을 확인했고 문서 수정만 추가했다.

사용자가 로컬 커밋2개를 승인했다. 첫 커밋은 기존 Task21의15파일(소스/테스트/문서), 둘째는 `docs/plans/2026-11-05-remaining-work-plan.md` 1파일이다. 명시한 파일만 스테이징하고 공백·포함 범위·커밋 후 깨끗한 트리를 확인한 뒤 Task22를 시작한다. 푸시하지 않는다. 실제 DB/Auth 격리·복호화 장애 주입·대규모 성능·Task22 화면 연결은 Task21 완료 범위에 포함하지 않는다. 기존 후속·실기기/접근성·운영 승인·인프라 보존 경계를 유지한다.

---

### Task 22: 관리자 화면 재구성

**Files:**
- Modify: `apps/web/src/pages/AdminPage.vue`(탭 삭제, 경로별 제목·경로 안내), `apps/web/src/components/admin/AdminUsersPanel.vue`, `AdminRecordsPanel.vue`, `AdminHistoryView.vue`
- Modify: `apps/web/src/pages/HomePage.vue`(관리 확인 필요 카드)
- Test: `AdminUsersPanel.test.ts`, `AdminRecordsPanel.test.ts`, `HomePage.test.ts`

**Interfaces:**
- Consumes: `FilterBar`·`DataList`(Task 19), `UiSidePanel`(Task 7), `UiConfirmDialog`(Task 4), `getAdminAttention`(Task 21), 기존 관리자 서비스
- Produces: 없음(화면)

- [x] **Step 1: 실패 테스트**

```ts
it("관리자 화면은 중복 탭 없이 화면별 제목과 경로 안내를 갖는다", async () => {
  for (const [path, title] of [["/admin/users", "사용자"], ["/admin/records/consultations", "상담 기록"], ["/admin/records/audit", "감사 기록"]] as const) {
    const { wrapper } = await mountAdmin(path);
    expect(wrapper.find("h1").text()).toBe(title);
    expect(wrapper.find(".breadcrumb").text()).toContain("관리");
    expect(wrapper.find(".local-tabs").exists()).toBe(false);
  }
});
it("사용자 행을 누르면 오른쪽 패널에서 관리하고, 동기화 필요는 할 일 문장으로 보인다", async () => {
  const { wrapper } = await mountAdmin("/admin/users");
  await wrapper.find('tbody tr a.row-link').trigger("click"); await flushPromises();
  expect(bodyGet('[role="dialog"]').text()).toContain("로그인 차단 다시 맞추기");   // UiSidePanel은 Teleport(R7)
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  expect(wrapper.text()).not.toContain("동기화 필요");
});
it("상담 기록 행 행동은 '상담 열기'와 ⋯ 메뉴이고 삭제는 사유 필수 확인 대화상자를 거친다", async () => {
  const { wrapper, api } = await mountRecords();
  const row = wrapper.find("tbody tr");
  expect(row.findAll("button:not([class])")).toHaveLength(0);
  await row.find('[data-test="row-menu"] summary').trigger("click");
  await row.find('[data-test="delete-open"]').trigger("click");
  await flushPromises();
  const dialog = bodyGet('[role="alertdialog"]');
  expect(dialog.text()).toContain("필수");
  expect(dialog.find('[data-test="confirm"]').attributes("disabled")).toBeDefined();
  expect(api.deleteConsultation).not.toHaveBeenCalled();
});
it("삭제 응답이 유실되면 확인 창은 결과 확인 대기로 남고(취소 비활성·Esc로 닫히지 않음) ‘닫고 나중에 확인’만 닫는다(재검토 N5, 현행 동작 유지)", async () => {
  const { wrapper, api } = await mountRecords();
  api.deleteConsultation.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
  await wrapper.get('tbody tr [data-test="row-menu"] summary').trigger("click");
  await wrapper.get('tbody tr [data-test="delete-open"]').trigger("click"); await flushPromises();
  await bodyGet('[role="alertdialog"] textarea').setValue("합성 삭제 사유");
  await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
  const dialog = bodyGet('[role="alertdialog"]');
  expect(dialog.text()).toContain("같은 요청으로 결과 확인");
  expect(bodyButton("취소").attributes("disabled")).toBeDefined();
  expect(dialog.get("textarea").attributes("disabled")).toBeDefined();          // 입력 고정
  dialog.element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  await bodyButton("닫고 나중에 확인").trigger("click"); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull();
  expect(wrapper.text()).toContain("삭제 결과 확인 필요");                          // 대기 줄과 같은 요청 보관 유지
  expect(api.deleteConsultation).toHaveBeenCalledTimes(1);
});
it("삭제가 409로 거부되면 대기 없이 창이 닫히고 다시 조회를 안내한다(현행 4xx 처리)", async () => {
  const { wrapper, api } = await mountRecords();
  api.deleteConsultation.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT"));
  await wrapper.get('tbody tr [data-test="row-menu"] summary').trigger("click");
  await wrapper.get('tbody tr [data-test="delete-open"]').trigger("click"); await flushPromises();
  await bodyGet('[role="alertdialog"] textarea').setValue("합성 삭제 사유");
  await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull();
  expect(wrapper.text()).toContain("다른 변경이 먼저 반영됐습니다");
  expect(wrapper.text()).not.toContain("삭제 결과 확인 필요");
});
it("감사 기록 기본 분류는 '시술자·관리자 업무'이고 기존 필터(actorType=STAFF)로만 조회하며, 총건수 없이 위치를 보인다", async () => {
  const { wrapper, api } = await mountAdmin("/admin/records/audit");
  expect(wrapper.find('.filter-chips input:checked').element.parentElement?.textContent).toContain("시술자·관리자 업무");
  expect(wrapper.text()).not.toContain("직원");   // U5
  expect(api.searchAuditRecords).toHaveBeenLastCalledWith(expect.objectContaining({ actorType: "STAFF" }));
  expect(wrapper.text()).toMatch(/1–\d+번째 기록/);
  expect(wrapper.text()).not.toMatch(/\/ \d+건/);
});
it("분류 칩을 바꾸면 이전 칩의 조건이 남지 않는다(재검토 F7)", async () => {
  const { wrapper, api } = await mountAdmin("/admin/records/audit");
  await wrapper.get('.filter-chips input[value="LOGIN_FAILED"]').setValue(true); await flushPromises();
  const last = api.searchAuditRecords.mock.calls.at(-1)![0];
  expect(last).toMatchObject({ action: "LOGIN_FAILED" });
  expect(last).not.toHaveProperty("actorType");
  await wrapper.get('.filter-chips input[value="QUESTIONNAIRE_SUBMITTED"]').setValue(true); await flushPromises();
  expect(api.searchAuditRecords.mock.calls.at(-1)![0]).toEqual(expect.objectContaining({ action: "QUESTIONNAIRE_SUBMITTED" }));
  expect(api.searchAuditRecords.mock.calls.at(-1)![0]).not.toHaveProperty("actorType");
});
it("관리자 홈에 관리 확인 필요 카드가 보이고 자동 변경 버튼은 없다", async () => {
  const { wrapper } = await mountHome({ role: "ADMIN", attention: { authSyncRequired: 1, inactiveAssignees: [{ userId: A, displayName: "시술자 최", openConsultations: 2, atLeast: false }] } });
  const card = wrapper.find('[data-test="attention"]');
  expect(card.text()).toContain("로그인 차단 확인 필요 1");
  expect(card.text()).toContain("시술자 최 · 진행 상담 2");
  expect(card.findAll("button")).toHaveLength(0);
});
it.each(["/admin/users", "/admin/records/consultations", "/admin/records/audit"])("%s는 PC 최적화 — 좁은 화면 조건에서도 카드·아래 필터 패널 없이 표를 표 영역 안에 둔다(U2)", async (path) => {
  stubMatchMedia(true);
  const { wrapper } = await mountAdmin(path);
  expect(wrapper.find("ul.record-cards").exists()).toBe(false);
  expect(wrapper.find(".table-scroll table.data-table").exists()).toBe(true);
  await wrapper.findAll("button").find((candidate) => candidate.text().startsWith("필터 더보기"))!.trigger("click"); await flushPromises();
  expect(bodyFind('[role="dialog"]')).toBeNull();
});
```

- [x] **Step 2: 실패 확인** — Run: `npm run test --workspace @outfoot/web -- src/components/admin src/pages` / Expected: FAIL
- [x] **Step 3: 구현** — `AdminPage.vue`: 경로별 `UiBreadcrumb [관리, 화면]` + `h1`(사용자/상담 기록/감사 기록) + 한 줄 설명(Task 5 문구), `local-tabs` 삭제. **PC 최적화(U2)**: 세 관리 화면의 목록은 모두 `DataList :cards="false"`(카드 전환 없음, 표 영역 안 가로 스크롤)와 `FilterBar more-layout="inline"`(아래 패널 없음)을 씁니다. 오른쪽 패널(`UiSidePanel`)은 기존 규칙대로 화면 폭을 넘지 않습니다. `AdminUsersPanel`: `FilterBar`(검색 + 칩 전체·사용 중·사용 중지·확인 필요) + `DataList`(카드 전환 없음) + 행 클릭 시 `UiSidePanel title="{이름} 계정"` 안에 기존 계정 관리 대화상자 내용(정보 dl, `[로그인 차단 다시 맞추기]`(문구 변경), 역할 변경, 비밀번호 초기화, 사용 중지/다시 사용 — 기존 2단계 확인 유지)과 “담당 진행 상담 N건”(기존 `searchConsultations({ assignee: id, status: "OPEN", limit: 50 })`, 50 이상이면 “50건 이상”). 배지 ‘로그인 차단 동기화 필요’ → ‘로그인 차단 확인 필요’. `[사용자 등록]`만 대표 버튼. `AdminRecordsPanel`: 이중 `fieldset` 삭제, `FilterBar`(검색 + 칩 전체·일반·삭제됨, 더보기: 담당자·상태·유형 칩·기간), 행 = `RouterLink “상담 열기”` + `details[data-test="row-menu"] > summary “⋯”` 안 `button.secondary-button “개정 이력”` · `hr` · `button.danger-button[data-test="delete-open"] “상담 삭제…”`, 삭제는 `UiConfirmDialog`(대상: 환자·회차·상담일, 본문: 영향 문장 + `UiField label="삭제 사유" required` textarea, `confirm-disabled`=사유 공백), 결과 확인 대기 줄은 기존 동작 유지. **결과 불명 대기 유지(재검토 N5)** — 현행 `AdminRecordsPanel.vue:81`의 조건을 그대로 옮깁니다: `:busy="busy"`, `:cancel-disabled="!!requests.pending[selected.id]"`, `:confirm-disabled="!reason.trim() || !fresh || !!requests.pending[selected.id]"`, 사유 `textarea :disabled="busy || !!requests.pending[selected.id]"`, 대기 중이면 본문에 `[같은 요청으로 결과 확인]`(`data-test="delete-recover"`, `remove(selected.id)`, `:disabled="busy"`)·`[닫고 나중에 확인]`(`selected = null`, `:disabled="busy"`), `@cancel="!busy && !requests.pending[selected.id] && (selected = null)"`(현행 `@close`와 같은 조건), `@confirm="remove()"`. `remove()`·`fail()`의 오류 처리(4xx면 `requests.clear`·`selected = null`로 창 닫힘, 네트워크·5xx면 대기 유지)와 `requests.pending` 보관은 바꾸지 않습니다. 감사(2026-10-18 Codex 지적 14 — **기존 `auditSearchSchema`만 사용, 서버·계약 변경 없음**): 빠른 분류 칩은 기존 단일 값 필터의 조합으로만 만듭니다 — `시술자·관리자 업무(기본)` = `actorType: "STAFF"`(U5: 이름만 변경), `로그인 성공` = `action: "LOGIN_SUCCEEDED"`, `로그인 실패` = `action: "LOGIN_FAILED"`, `계정 관리` = `actorType: "STAFF", entityType: "APP_USER"`, `질문지 제출` = `action: "QUESTIONNAIRE_SUBMITTED"`(재검토 F7: 공개 링크 행위자에는 질문지 사진 업로드 기록도 섞이므로 행위로 거름), `전체` = 조건 없음. 현재 페이지 결과를 화면에서 다시 거르지 않습니다. 기간·행위자·결과는 더보기. 위치 표시는 총건수 없이 `“{start}–{end}번째 기록”` + `[이전] [다음]`(다음은 `nextCursor`가 있을 때만, 이전은 화면이 기억한 커서 스택). 상세는 `UiSidePanel`, 수집 범위 설명은 `details data-tech “수집 범위 안내”`. 모든 버튼에 `primary-button|secondary-button|danger-button` 중 하나. `HomePage`: 관리자면 `getAdminAttention()` 카드(`data-test="attention"`, 각 줄은 `RouterLink`로 사용자 화면·상담 목록 필터 이동).
- [x] **Step 4: 통과 확인** — Run: `npm run test --workspace @outfoot/web` / Expected: PASS(계정관리 결과 불명·FAILED 동기화·삭제 재전송 기존 테스트 포함)
- [x] **Step 5: 검토 준비**

---

### Task22 실행 기록 — 2026-11-06 Codex

**Task22 구현·로컬 검증 완료 / Claude 검토 대기. DONE 아님.** 사용자 요청의 2-1 → 2-2 → 2-3 → 2-4를 현재 main에서 순차 구현했다. Task22 커밋·푸시는 하지 않았다.

**선행 Task21 종료:** 착수 시 main/19040e1·미커밋16파일(수정9/신규7)을 대조하고 기존 공개741파일 지문이 보완 검증 기준과 같음을 확인했다. `docs/10_API_CONTRACT.md:244`의 엔드포인트 표만 ‘사용 중지 직원(역할 무관)의 진행 상담’으로 정리하고 보완 전 이력을 보존했다. 사용자 전달 Claude ‘재검토 통과’와 완료는 위 Task21 절·README·작업 목록에 기록했다. 이 문서 정리 단계에는 코드 테스트를 반복하지 않았다.

- `69bac1088c5b0d80055495d71bf2832b8f436a3a` — Task21 15파일: README.md, apps/web/src/services/adminAttention.ts·adminAttention.test.ts, docs/10_API_CONTRACT.md·14_ACCEPTANCE_TESTS.md·15_TASKS.md, 이 실행 계획, packages/api-core/src/app.test.ts·modules/workspace/attention.ts·attention.test.ts·routes.ts·routes.test.ts, packages/contracts/src/adminAttention.ts·adminAttention.test.ts·index.ts.
- `ca59845e464b473f4833a134650937ab470c10ea` — 잔여 계획 `docs/plans/2026-11-05-remaining-work-plan.md` 1파일.
- 각 커밋은 파일을 명시해 추가하고 포함 목록을 대조했다. 두 번째 커밋 직후 `git status --short` 출력0(깨끗함)을 확인한 뒤에만 Task22를 시작했다. 아래 검사 수치는 Task21의 이전 Codex/Claude 실행과 합산하지 않는다.

**착수 전 확인 1~5와 계획 대비 판단**

1. 실제 테스트는 `appRoot`, `bodyGet`, `bodyButton`과 Teleport 공통 모달 층을 사용한다. 예제의 행 링크는 실제 계정 버튼, 삭제 창은 `role=alertdialog`/공통 `data-test=confirm`으로 바꿨다. 실제 상담/환자 회귀 파일은 `ConsultationsPage.test.ts`·`PatientsPage.test.ts`이며 처음 사용한 개별 Panel 파일 필터는 존재하지 않아 선택되지 않았다. 이후 실제 파일/디렉터리로 검사했다.
2. DataList의 `rowTo`를 선택 사항으로 하고 `primary` 슬롯을 추가했다. 계정은 실제 button, 기록 첫 칸은 정적 내용, 상담 이동은 별도 실제 링크다. 슬롯 사용 시 행 덮개 링크가 생기지 않아 메뉴/패널 버튼과 겹치지 않는다. 기존 상담·환자 행 링크와 CSS 덮개 규칙은 유지했다. Safari의 실제 덮개 위치는 Task23이다.
3. FilterBar는 `help`·`chipLegend`를 받되 기존 이름/전화번호 도움말·‘진행 상태’ 기본값을 유지한다. 감사 자유 검색을 숨기는 `showSearch`, 삭제 대기 입력 잠금을 유지하는 `disabled`, 기존 관리자 검색80자 제한을 위한 `maxLength`도 최소 확장했다. 기본값은 기존 소비자의 동작을 유지한다. 관리자 세 목록은 cards=false, more-layout=inline이다.
4. `listAssignees()`는 사용 중인 시술자만 제공하므로 사용 중지 관리자까지 일반 상담 목록 필터로 표현할 수 없다. 카드 줄은 **`/admin/users?userId=<계정 UUID>`의 계정 패널**로 연결했다. 목록에서 확인한 계정만 열고 닫을 때 대상 query를 지운다. 패널의 ‘담당 진행 상담’에서 처음50건의 수와 상담 링크를 제공한다. 환자 검색 원문은 URL/새 저장소에 넣지 않는다.
5. 웹 `searchConsultations()`는 `{ data, logDetail }`이 아니라 envelope를 벗긴 응답을 반환한다. 패널은 `{ assignee: id, status: 'OPEN', limit: 50 }`로 조회하고 `nextCursor`가 있을 때만 ‘50건 이상’으로 표시한다. Task21 서버/계약은 변경하지 않았다.

**묶음별 구현**

- 2-1: 경로별 사용자/상담 기록/감사 기록 h1·‘관리’ 경로 안내·한 줄 설명, 중복 local-tabs 제거. 공통 목록/필터 최소 확장. 오른쪽 패널은 기존 `min(420px, 100%)` 규칙을 재사용한다.
- 2-2: 전체/사용 중/사용 중지/확인 필요 칩과 이름·아이디 검색, 계정 오른쪽 패널, ‘로그인 차단 확인 필요’ 문구. 기존 인라인 2단계 확인·FAILED 재조회·결과 불명 재확인·예약 이어서 하기/취소·본인 제한·임시 비밀번호1회 전달은 유지한다. 별도 `AssignedConsultations.vue`는 담당 상담 조회의 로딩/실패/0건/페이지 한계를 분리하고 패널 변경·닫힘·세션/기관 변경·언마운트 뒤 응답을 폐기한다. 실제 권한은 기존 API가 검사한다.
- 2-3: 상담 기록 검색·삭제 칩·inline 상세 필터, 상담 열기+행 메뉴, 개정/감사 상세 오른쪽 패널. 삭제는 UiConfirmDialog로 옮겨 사유/대상/영향과 결과 불명 잠금을 유지했다. **remove()/fail() 본문은 착수 코드와 바이트 단위 동일**이고 pending 저장소는 수정하지 않았다. 감사6분류는 단일 값 API 조건만 사용하며 직전 분류 조건을 제거하고 응답 행을 재필터링하지 않는다. 커서 스택·위치·이전/다음과 마지막 제출 조건을 기억하며 새 조회 세대로 늦은 응답을 폐기한다. 뒤 페이지가 비어도 이전은 남긴다. 수집 범위는 기본 접힌 details다.
- 2-4: `AdminAttentionCard.vue`를 HomePage에 연결했다. ADMIN만 요청/표시하고 작업함과 독립적인 로딩/0건/오류/재시도·atLeast를 표시한다. 사용 중지 담당자를 시술자로 한정하지 않으며 정상 카드 행동은 이동 링크뿐이다. 사용자/역할/기관 변경·언마운트 뒤 응답은 폐기한다.
- 별도 조회 부품2개로 비동기 수명을 분리했고, AdminHistoryView는 기존 조회 전용 렌더를 그대로 재사용하여 변경하지 않았다. 기존 시안이 같은 계정 패널을 소비하므로 `PreviewPages.test.ts`의 제목·상태 칩·패널 초점 기대만 변경했다(시안 코드 변경 없음). 이는 Task22 결정에 따른 기대 수정이다. Task18 ADMIN 카드 숨김 기대도 이번 연결에 맞춰 수정했다.

**RED → GREEN — 이번 직접 실행** (로그 디렉터리 `/private/tmp/outfoot-task22/`)

| 묶음 | RED | GREEN | 로그 |
| --- | --- | --- | --- |
| 2-1 공통·틀 | 5실패/8통과 | 2파일13통과 | red-21.log / green-21.log |
| 2-2 계정 패널 | 10실패 | 사용자/공통/기존 상담·환자/Node 계정 서비스 7파일163통과 | red-22.log / green-22.log |
| 2-3 기록 | 9실패/7통과 | 16통과 | red-23.log / green-23.log |
| 2-3 빈 후속 페이지 추가 회귀 | 1실패/16통과 | 17통과 | red-23-empty-page.log / green-23-empty-page.log |
| 2-4 홈 카드 | 7실패/23통과 | 30통과 | red-24.log / green-24.log |
| 시안 소비 테스트 기대 갱신 | 전체 검사에서3실패(이전 제목/select/제목 초점) | 해당10통과 | full-test.log / green-preview-consumer.log |

중간 계정 검사에서 테스트가 `expire()`를 토큰 없이 호출해 로그아웃되지 않은 사례는 실제 `logout()` 흐름으로 고쳤다. 기존 계정 변경 테스트에는 새 담당 상담 조회의 빈 응답 대역을 제공하고, 그 조회의 성공/실패/경계/늦은 응답은 별도 신규 테스트에서 검사했다. 수치들은 서로 겹치는 독립 실행이며 합산하지 않는다.

**최종 직접 검사**

| 명령 | 결과 | 로그 |
| --- | --- | --- |
| 사용자 지정 관련 web 검사 | 11파일234건 통과 | related-final.log |
| npm test (권한 절차 후 최종) | 종료0, **2,170건**. 웹73파일1,282건 포함 | full-test-authorized.log |
| npm run typecheck | 전체 통과 | typecheck-final.log |
| npm run lint -- --max-warnings=0 | 경고0 통과 | lint-final.log |
| npm run build | 기존 웹 빌드·번들 검사 통과 | build.log |
| npm run web:build-node | Node 웹 빌드·번들 검사 통과 | build-node.log |
| git diff --check·미추적 파일 공백·변경 범위 대조 | 통과 | whitespace-scope.log |

최초 전체 실행은 임시 HTTP listen EPERM(API30/어댑터15 실패), contracts의 Vitest fork 시작 대기 시간초과9건, 별도 시안 기대3건 실패로 종료1이었다(`full-test.log`). 권한 절차 후 재실행에서는 HTTP/worker 차단이 재현되지 않았고 시안3건만 남았다(`full-test-authorized-before-preview-update.log`). 기대 갱신 후 위 최종 전체 실행이 통과했다. scripts 단계는 최종 성공 실행에서만 실행됐다. 초기 lint1오류/44경고는 사용하지 않는 구조 분해 변수와 변경 Vue 템플릿 서식이었으며 해당 파일만 고친 뒤 전체 경고0을 확인했다. 양쪽 빌드의 기존500kB 청크 경고는 유지한다. 서버/공유 계약을 바꾸지 않았으므로 `functions:check`는 이번에 생략했다.

**범위·증거 제한 / Claude 확인점**

변경은 웹 소스·소비 테스트와 관련 문서뿐이다. 서버·공유 계약·SQL·마이그레이션·권한·접수/역할 변경/재배정/삭제·감사 정책·질문 정의·임상·동의 정책 변경0. 커밋2개는 Task21/계획만 포함하며 Task22는 미커밋이다. 기존 DB/Docker/서버·복원 대상/자료/볼륨/private 설정·원격·유료 호출·실제 환자 자료 조작 없음. 새 의존성/lockfile 변경 없음.

**Task22 변경 파일22개(수정18·신규4):**

| 위치 | 파일 |
| --- | --- |
| apps/web/src/components/lists | DataList.vue, FilterBar.vue, lists.test.ts |
| apps/web/src/components/admin | AdminUsersPanel.vue, AdminUsersPanel.test.ts, AdminUsersPanel.task22.test.ts(신규), AssignedConsultations.vue(신규), AdminRecordsPanel.vue, AdminRecordsPanel.test.ts, AdminAttentionCard.vue(신규) |
| apps/web/src/pages | AdminPage.vue, AdminPage.test.ts(신규), HomePage.vue, HomePage.test.ts, PreviewPages.test.ts |
| 문서 | README.md, docs/04_SCREENS.md, docs/07_DESIGN_SYSTEM.md, docs/14_ACCEPTANCE_TESTS.md, docs/15_TASKS.md, docs/plans/2026-10-16-ui-flow-layout-redesign-plan.md, docs/plans/2026-11-05-remaining-work-plan.md |

대역·메모리·jsdom 및 테스트 소유 임시 HTTP 검사이며 실제 DB/Auth 격리·복호화 장애 주입·대규모 성능·실제 PC/모바일 배치·키보드/화면 낭독기 검수 증거가 아니다. 실제 버튼의 네이티브 키보드 의미와 공통 모달의 DOM 초점은 유지하지만 Enter/Space·inert·가림/가로 스크롤의 실기기 확인은 Task23이다. Task19 재시도 검색 기준/회차 머리글/종결 문구/Safari 덮개, Task20 N01/선택/P12, Task21 전용 건수 조회, Task15 P3-3·Task16 증거 제한·Task23·운영 승인·M07/M08·T18A 원문을 보존한다.

Claude는 ① DataList 기본 링크와 primary 버튼/메뉴 경계 ② 계정 보호 흐름과 늦은 담당 상담 응답 ③ 삭제 결과 불명 잠금·4xx/5xx와 pending 동일 요청 ④ 감사 칩 조건 초기화/커서 source·필터 변경·빈 페이지 ⑤ 비활성 ADMIN 계정 패널 이동과 독립 홈 요약 수명을 우선 재검토한다. 다음 단계는 Claude 검토이며 Task23 이후를 자동 시작하지 않는다.

---

### Task22 Claude 검토 결과(2026-11-06)

**사용자 전달 Claude 판정: 보완 필요 — 필수 P2 1건, 선택 P3 2건.** 위 ‘Task22 실행 기록 — 2026-11-06 Codex’는 보완 전 실행 이력이며 당시 수치/설명은 수정하지 않는다. 다음은 보완 전 Claude 직접 검사로, 아래 Codex 실행과 합산하지 않는다.

- `git diff --check`, 신규4파일 공백·파일 끝 검사 통과.
- 관련 회귀 명령18파일483건 통과, 웹 typecheck와 변경/신규 코드15파일 eslint 통과.
- 저장소 밖 임시 폴더의 jsdom 재현2건: 삭제 네트워크 실패 뒤 감사 전환/상담 재마운트에서 자동 조회가0회인 현상, 상담2페이지에서 감사 전환·복구409 후 재시도에 상담 조건/커서가 섞이는 현상.
- P2: load()의 새 pending 시작 조건이 자동 조회까지 막음. P3-1: 칩/삭제 후 재조회에 미제출 검색어·더보기 값이 반영되고 숫자도 입력값 기준. P3-2: 홈의 로그인 차단 확인 링크가 사용자 ‘확인 필요’ 칩을 선택하지 않음.

#### Task22 검토 보완 실행 — 2026-11-06 Codex

**Task22 보완 구현·로컬 검증 완료 / Claude 재검토 대기. DONE 아님.** 시작 시 main/HEAD `ca59845e464b473f4833a134650937ab470c10ea`, 기존22파일(수정18·미추적4), 스테이징0을 확인했다. 이전 검증 지문과 공개745파일이 일치했으며 기존 작업을 보존하고 그 위에서만 보완했다. 사용자 지정 현재 트리·무커밋·무하위 에이전트 경계를 따랐다.

| 항목 | 이번 처리와 판단 |
| --- | --- |
| P2 | load() 시작 조건의 pending 검사를 제거하고 busy/권한 검사는 유지했다. 최초 열기·mode/세션 변경 자동 조회는 대기 중에도 실행한다. 별도 auto 인자를 늘리지 않고 사용자 진입점 submit/chooseChip/nextPage/previousPage/retry에서 pending을 검사한다. 기존 FilterBar disabled·페이지 disabled·재시도 숨김·삭제 열기 잠금도 유지한다. |
| P2 상태 초기화 | mode/세션 watch에서 appliedFilters·appliedBody와 attempt를 현재 화면 기본 조건/첫 페이지로 초기화한다. 감사 기본 요청은 `{ cursor: null, actorType: "STAFF" }`이며 상담 query/deletion/concernTypes와 이전 상담 커서를 재사용하지 않는다. |
| P3-1 | filters는 입력 중인 값, appliedFilters/appliedBody는 적용한 조건이다. FilterBar submit 출처 search/chip을 받고 search(검색/Enter/필터 적용)만 현재 입력 전체를 적용한다. chip은 마지막 적용 조건에서 분류만 바꾼다. 감사 actorId/result/from/to도 명시 적용 전에는 보내지 않는다. 더보기 숫자와 삭제 성공 후 load()는 적용한 조건을 따른다. |
| P3-2 | 홈 링크에 `filter=ATTENTION`을 넣고 사용자 화면은 ALL/ACTIVE/INACTIVE/ATTENTION 단일 값만 반영한다. 칩 변경 시 URL도 맞추고 ALL은 filter를 제거한다. 잘못된 값/배열은 무시·제거하며 기존 userId 패널 이동/닫기와 함께 동작한다. 개인정보나 검색 원문을 URL에 추가하지 않는다. |

**보완 전 기록 정정:** 초기 Task22에서 load()에 pending 시작 조건을 추가했지만 실행 기록에는 이 변경을 따로 적지 않았다. 위 ‘결과 불명 잠금을 유지했다’는 기록만으로 자동 조회 차단을 설명할 수 없었다. 이번에 해당 조건을 제거하여 자동 조회와 사용자 조작을 구분했고, 목록과 대기 줄이 함께 보이도록 복구했다. `remove()`·`fail()` 본문은 보완 시작 시점과 동일하며 requests.pending 저장소·동일 대상/키/버전/사유·취소/Esc/입력 잠금·닫고 나중에 확인·4xx 대기 해제/네트워크·5xx 유지 동작은 변경하지 않았다.

#### RED → GREEN

로그 기준 디렉터리: `/private/tmp/outfoot-task22-review-fixes/`. 각 묶음은 중복 테스트를 포함하므로 합산하지 않는다.

| 묶음 | 보완 전 RED | 보완 후 GREEN | 로그 |
| --- | --- | --- | --- |
| P2 | AdminRecordsPanel 4실패/17통과 | 21통과 | red-p2.log / green-p2.log |
| P3-1 | AdminRecordsPanel 4실패/21통과 | 25통과 | red-p3-1.log / green-p3-1.log |
| P3-2 | 사용자 Task22/홈 2파일9실패/40통과 | 기존 사용자·시안까지 4파일87통과 | red-p3-2.log / green-p3-2.log |

- P2는 실제 대기 생성 뒤 재마운트·감사 전환·세션 ID 변경의 조회1회/행/대기 줄, disabled 폼/칩/필터 적용/다음 클릭과 직접 submit 이벤트의 무조회, 재시도 숨김·삭제 잠금을 확인했다. 삭제 실패 시 기존 fresh=false 때문에 이전 버튼도 숨겨진다. 상담2페이지 → 감사 → 복구409 → 다시 시도는 감사 스키마에 맞는 기본 조건만 보낸다. 기존 취소/Esc/사유 고정·동일 요청 재확인·4xx/5xx 테스트를 함께 유지했다.
- P3-1은 미제출 이름+칩, 미적용 더보기+칩/숫자, 삭제 성공 재조회, 감사 행위자/결과/기간+칩을 추가했다. 첫 실행은 adminUsers 전체 mock이 clearAccountRequests export를 가려 로그인 fixture 단계에서25건 실패했다(`p3-1-test-setup-error.log`). 이를 기능 RED로 계산하지 않고 partial mock으로 수정한 뒤 P3-1 구현만 되돌려4건의 기능 실패를 확인하고 다시 구현하여 GREEN을 확인했다.
- P3-2는 홈 링크를 실제 사용자 패널에 연결한 검사1건과 허용4값/잘못된3값/userId 공존8건을 추가했다. 기존 테스트의 정책 기대를 바꾸거나 실패 테스트를 제외하지 않았다.

#### 이번 직접 실행한 검사

| 명령 | 결과 | 로그 |
| --- | --- | --- |
| `npm test --workspace @outfoot/web -- src/components/lists src/components/admin src/components/consultations src/components/patients src/pages/AdminPage.test.ts src/pages/HomePage.test.ts src/pages/PreviewPages.test.ts src/services/adminUsersNode.test.ts src/services/adminAttention.test.ts src/app/uiCopy.test.ts src/components/ui` | 18파일500건 통과, 종료0 | related.log |
| `npm test` | 권한 절차 후 전체2,187건 통과, 종료0. 웹73파일1,299건 포함 | full-test-authorized.log |
| `npm run typecheck` | 전체 통과, 종료0 | typecheck.log |
| `npm run lint -- --max-warnings=0` | 전체 경고0, 종료0 | lint-verified.log |
| `npm run build` | 기존 웹 빌드·번들 비밀값 검사 통과, 종료0 | build-verified.log |
| `npm run web:build-node` | Node 웹 빌드·번들 비밀값 검사 통과, 종료0 | web-build-node.log |
| `git diff --check`, 미추적4파일 줄 끝 공백/파일 끝 검사 | 통과 | whitespace.log |
| 기준 지문·작업 트리·보호 본문/후속 대조 | 기존22파일 보존, 이번 수정13파일, 범위 밖 변경0·추가0·삭제0·스테이징0 | scope.json / verified-files.json |

전체2,187건은 API50 + 웹1,299 + Worker5 + api-core393 + contracts147 + questionnaire34 + adapters32 + Auth PoC5 + storage-local3 + scripts155 + DB 도구49 + container 도구15다. 이번 부분 검사/RED/GREEN과 전체, 이전2,170건/234건, Claude483건을 합산하지 않는다.

첫 전체 실행(`full-test.log`)은 테스트 소유 임시 HTTP listen EPERM으로 API30건·어댑터15건이 실패해 종료1이었고 scripts 단계까지 진행하지 못했다. 환경 차단으로 구분하고 정해진 권한 절차 후 같은 명령을 다시 실행했다. 기존 DB/Docker/업무 서버는 시작·중지·재설정하지 않았다. 최초 lint(`lint.log`)의 Vue 속성 순서 경고4건은 해당 파일 순서를 정리한 뒤 경고0으로 확인했다. 빌드의 기존500kB 청크 경고는 남는다. 서버·공유 계약을 바꾸지 않아 `functions:check`는 생략했다.

#### 변경 범위와 다음 검토

이번에는 기존22파일 중 아래13파일만 추가 수정했다. 미추적4파일도 그대로 보존했으며 새 저장소 파일을 만들지 않았다.

- 웹 소스3: `apps/web/src/components/admin/AdminRecordsPanel.vue`, `AdminUsersPanel.vue`, `AdminAttentionCard.vue`.
- 테스트3: `apps/web/src/components/admin/AdminRecordsPanel.test.ts`, `AdminUsersPanel.task22.test.ts`, `apps/web/src/pages/HomePage.test.ts`.
- 문서7: `README.md`, `docs/04_SCREENS.md`, `docs/07_DESIGN_SYSTEM.md`, `docs/14_ACCEPTANCE_TESTS.md`, `docs/15_TASKS.md`, 이 계획의 Task22 보완 절, `docs/plans/2026-11-05-remaining-work-plan.md` 현재 기준.

서버/공유 계약/SQL/권한, 삭제·감사·계정·접수·역할 변경·재배정 정책, 질문 정의·임상·동의 정책은 바꾸지 않았다. 기존 Task19/20/21 후속·Task15 P3-3·Task16 증거 제한·Task23 이후 계획·운영 승인·M07/M08·T18A 원문을 유지한다. 복원 대상/자료/볼륨/private 설정·원격 자원·유료 호출·실제 환자 자료를 조작하지 않았다. 커밋·푸시·별도 worktree·하위 에이전트 생성 없음.

합성 대역·메모리·jsdom 및 테스트 소유 임시 HTTP 검사이며 실제 DB/Auth 격리·복호화 장애 주입·대규모 성능·실제 PC 배치·키보드·화면 낭독기/실기기 검수는 미실행이다. jsdom의 disabled/초점/DOM 기대를 실제 접근성 검수로 해석하지 않는다. 다음은 **Claude 재검토**로, 자동 조회/사용자 잠금 분리·감사 조건/커서 초기화·적용/입력 분리·filter/userId URL 공존을 확인한다. 후속 작업을 자동 시작하지 않는다.

---

### Task22 완료·커밋 인계 — 2026-11-06

**Task22 DONE — 관리자 화면·홈 확인 카드와 로컬 회귀 범위.** 사용자 전달 Claude 재검토는 ‘재검토 통과, 추가 필수 보완 없음, 새 발견 없음’이다. Claude 직접 공백/신규4파일 파일 끝·관련18파일500건·웹 typecheck·변경 코드11파일 eslint 통과와 저장소 밖 P2 재현2건 재실행 결과를 기록한다. 감사 전환 조회0→1회, 재마운트 조회1→2회(행1), 교차 화면 회복 후 재시도는 `{"cursor":null,"actorType":"STAFF"}`였다. remove()/fail() 본문은 HEAD와 같다는 검토 결과다.

이는 사용자 전달 Claude 증거이며 이전 Codex 전체2,187건 등과 합산하지 않는다. 이번 완료 준비는 이전 검증 지문과 main/ca59845·22파일(수정18·신규4) 일치를 확인한 뒤 문서만 갱신한다. 코드 테스트는 반복하지 않고 공백·미추적 파일 끝·명시적 커밋 대상 범위를 대조한다. 로컬 커밋1개 후 깨끗한 작업 트리에서만 별도 승인된 Task23 3단계를 시작하며 푸시하지 않는다.

실제 PC·좁은 폭 배치, Safari 행 덮개, inert, 키보드·화면 낭독기, 실제 DB/Auth는 이 완료 범위에 포함하지 않는다. 기존 후속·Task16 증거 제한·운영 승인·M07/M08·인프라 보존 경계를 유지한다. 아래 검토 대기 표기는 당시 이력이다.

---

### Task 23: 문서 갱신·4개 폭 시각 확인·전체 회귀

> 2026-11-09 현재: 실제 검수 진행 중. 현행72배치·공개55배치·true/false DOM·정수 경계/터치 흉내·정순 QR 모달 일부를 확인하고 CSS4문제·회귀6건을 보완했다. 최종 전체2,276건 통과. 방문 높이7,734px로 목표 미달, 전체 모달·접근성·소수 경계·실기기 잔여. 아래 체크박스를 전체 통과로 바꾸지 않는다. [최신 상세](../37_UI_REVIEW_LOCAL.md#task23-실제-chrome-검수-중간-기록--2026-11-09).


**Task 13 최종 검토 인계(선택):** 같은 유형·같은 쪽 사진이 여러 장인 ④ 카드와 ② 제출 사진 목록에서 행동의 접근성 이름이 사진별로 구분되는지 확인한다. 필요하면 순번/등록시각을 덧붙인다. DOM 이름 검사와 실제 화면 낭독기 결과를 분리하고, 검수 중 품질 저장/삭제/업로드를 실행하지 않는 기존 쓰기 차단을 유지한다.

**Files:**
- Modify: `docs/04_SCREENS.md`(메뉴·경로·단계 6개·홈·촬영 경로·기기별 사진 올리기), `docs/07_DESIGN_SYSTEM.md`(상태 색·버튼·피드백·공통 컴포넌트·반응형 — 태블릿 768~1023px·입력 방식 판별·관리자 PC 최적화 포함, U1~U3), `docs/18_FRONTEND_SCREEN_CONTENT_PLAN.md`(화면별 구성 갱신 절), `docs/10_API_CONTRACT.md`(`/consultations/:id/steps`, `/consultations/queue-summary`, `queue` 검색 조건, `/admin/attention`), `docs/14_ACCEPTANCE_TESTS.md`(UI 재설계 확인 항목), `docs/15_TASKS.md`(작업 행·기록), `docs/02_DECISIONS.md`(새 구현 제안 P번호: 작업 공간·단계 6개·작업함 묶음 규칙·QR 진입), `README.md`(상태 줄)
- Modify: `docs/plans/2026-10-16-ui-flow-layout-redesign.md`(구현 결과 표시)

- [ ] **Step 1: 전체 검사**

Run: `npm run typecheck && npm run lint && npm test && npm run build` + 전환 후 서버·DB 검사 명령(README 기준)
Expected: 모두 통과. 실패는 그대로 기록하고 통과로 바꾸지 않음.

- [ ] **Step 1b: 환경 띠 빌드 입력 실제 확인 — Step 2 전 환경 준비 전제(Task 5 남은 검증, 구현 재검토 P3)**

Node 웹을 `OUTFOOT_SYNTHETIC_ENVIRONMENT=true`와 미지정(false)으로 각각 빌드해(`npm run web:build-node`, README 기준) 각 산출물을 로컬에서 띄우고 브라우저로 열어 **`.environment-banner` 요소가 렌더되는지(true) / 렌더되지 않는지(false)** 확인합니다. 번들 안 문자열 유무는 합격 기준이 아닙니다. 검수 이미지를 쓰는 경우 `npm run container:build`(명시 true) 결과도 같은 기준으로 확인하고, 인자 없는 Docker 빌드가 false라는 점은 정적 검사(`tools/container-local/build-input.test.ts`)로만 확인된 상태임을 구분해 적습니다. `container:build`는 보존 중인 `outfoot-m06a-api:local`·`outfoot-m06a-worker:local` 태그를 새 이미지로 바꾸므로, 실행 전 보존 대상(M06 원본·복원 대상)과의 관계를 확인하고 별도 승인을 받습니다. 기존 `.env`·private 설정·볼륨은 바꾸지 않습니다.
Expected: true 산출물에서 띠 1개, false 산출물에서 0개. 실행하지 못했으면 미실행으로 적고 Task 5 남은 검증을 완료로 바꾸지 않음.

- [ ] **Step 2: 폭별 캡처 비교(조회만)**

**쓰기 차단(V4)**: Task 0과 같은 요청 가로채기(쓰기 요청 차단, 조회 요청과 Task 0이 허용한 공개 질문지 열기만 통과)를 이 Step 내내 유지하고 풀지 않습니다. 사진 업로드 관련 경로 — 업로드 예약 `POST /consultations/:id/media/upload-request`, 전송 `POST /consultations/:id/media/transfer`(Node) 또는 저장소 `PUT`(서명 주소), 완료 `POST /consultations/:id/media/complete`(현행 `apps/web/src/services/media.ts`, 착수 시 다시 대조) — 도 차단 대상입니다. 캡처·입력 방식 검수는 기준선 A·B 상담에서 조회·선택·취소까지만 합니다. 모달 층 ⑥·⑦은 아래 자체 절차(가로채기·미전송 증거·종료)를 그대로 따릅니다. 실제 업로드와 실기기 확인은 아래 **Step 2b**에서 따로 합니다(설계 12절 ‘합성 데이터·조회만, 쓰기는 별도 승인된 검증에서’).

Task 0 Step 4가 보류됐으므로(Task 0 실행 기록) 이 Step 전에 `BASELINE_COMMIT` 기준선 캡처를 같은 환경에서 먼저 수행합니다. Task 0과 같은 방법·경로로 캡처(+ `/home`, `/capture/:id`). 시술자 경로는 **820×1180**(태블릿 세로, 배율 1)을 더하며 기준선이 없으므로 설계 15절 시안과 비교합니다. 관리자 경로(`/admin/*`)는 1440×900·1024×768만 배치를 비교하고, 768·360에서는 페이지 전체 가로 스크롤이 없는지만 봅니다(U1·U2). 확인 표를 `docs/15_TASKS.md` 작업 기록에 남김:

| 확인 | 기준 |
| --- | --- |
| 첫 화면 첫 할 일 | 고정 화면 크기에서 확인: 1440×900, 1024×768, 820×1180(시술자 경로만), 768×1024, 360×800, 배율 1(관리자 경로는 1440×900·1024×768만). 각 크기의 첫 화면(스크롤 0) 안에 대표 행동 또는 첫 입력이 보임 |
| 방문상담 높이 | 1440×900·배율 1, Task 0의 기준선 합성 상담(발톱+통증·인솔, 고정 응답), 방문 기록 없음(초기 상태), 접힘 영역 기본값 그대로에서 페이지 높이 ≤ 약 3,500px (같은 조건의 Task 0 기준선 약 12,200px) |
| 가로 스크롤 | 모든 폭에서 `scrollWidth === clientWidth`(페이지 전체). 관리자 표는 `.table-scroll` 안에서만 가로로 스크롤됨 |
| 태블릿 배치(U1) | 820×1180에서: 메뉴 막대 72px(글자 포함), 단계 막대 6칸이 한 줄(가로 스크롤 없음)이고 현재 단계 표시가 하나, `[요약·주의]`가 정보 줄 끝에 있고 패널이 화면 폭을 넘지 않음, 하단 행동 바가 한 줄, ⑥ 미리보기가 작성 칸 아래 |
| 입력 방식(U3, V2 화면별 기준) | 같은 1440×900 화면을 ① 기본(마우스) ② 터치 흉내(CDP `Emulation.setTouchEmulationEnabled({ enabled: true, maxTouchPoints: 5 })` 등)로 열고, 각 경우의 `matchMedia("(hover: none) and (pointer: coarse)").matches` **실제 값**을 기록합니다. 판별은 화면 폭이 아니라 `useTouchInput()`의 이 조건 하나입니다. 값이 바뀌지 않으면 ‘미검증’으로 남기고 Step 2b의 실기기 관찰로 확인합니다(흉내 결과를 실기기 통과로 쓰지 않음). 화면별 기준(행동 표시는 기존 조건 — 파일 유무·현재 서버 권한값 — 을 그대로 따르며, 모든 카드에 항상 올리기 버튼이 있다는 뜻이 아님): **④ 올리기 가능한 카드**(파일 없음·`media.canEdit` 참) — 터치: `[사진 촬영]`+`[이미지 업로드]`, QR 없음 / PC: `[이미지 업로드]`+`[휴대폰으로 촬영 (QR)]`, `capture-input` 없음. **요약 패널** — 터치: “④ 촬영으로 이동 →”+발도장 등록 여부, QR 없음 / PC: 기존 계획의 `[휴대폰으로 촬영 (QR)]` 진입. **촬영 요약 카드** — 터치: “④에서 촬영 →” 하나, QR·“④에서 확인 →” 없음 / PC: `[휴대폰으로 촬영 (QR)]`+“④에서 확인 →”. **촬영 전용 화면**(`/capture/:id`) — 터치: `[사진 촬영]`+`[이미지 업로드]` / PC: `[이미지 업로드]` / 모든 기기에서 QR 없음. 요약 패널·촬영 요약 카드에는 업로드 입력을 두지 않습니다. 확인 흐름(쓰기 없이, V4): 촬영 전용 화면은 기기와 관계없이, ④는 **고른 순간** 터치일 때만 — 파일 선택 → 미리보기·대상 확인 → `취소`까지만 합니다. 확인 창이 열린 채 터치 흉내를 끄면 창이 사라지거나 자동 전송되지 않는지 봅니다. 미전송 증거: 가로채기 기록에서 업로드 예약·전송·완료 요청이 **0건**이어야 하며, 한 건이라도 잡히면 `failRequest`로 끝내(서버 미전달) 그 회차를 실패·무효로 기록합니다. PC ④는 고르면 즉시 업로드가 시작되므로 이 Step에서 파일을 고르지 않고 Task 17 Step 4a 단위 테스트로만 확인합니다 |
| 문구 | `uiCopy.test.ts` 통과 + 캡처에 코드·시스템 용어 없음 |
| 경계 폭 | 정수 폭 767·768·1023·1024·1279·1280과 **경계 바로 아래 소수 CSS 폭 767.5·1023.5·1279.5**에서 단계 목록·가로 막대·선택 메뉴 중 정확히 하나만 보이고 겹침·빈 영역이 없음. 소수 폭은 브라우저 확대 200%에서 창 폭 1535·2047·2559px처럼 만들고, 그때의 `window.innerWidth`·`visualViewport.width`·`matchMedia` 결과를 **실제 측정값으로 기록**합니다(배율 계산 추정값만 쓰지 않음). 만들 수 없으면 ‘미검증’으로 남깁니다(재검토 F10) |
| 입력 높이 | 실제 렌더링에서 `getBoundingClientRect().height`로 측정: **직원 화면**(최종결과·관리자 필터 등)의 버튼·입력·선택 상자는 44px 이상, **환자 질문지**의 선택 행·입력·버튼은 48px 이상(전역 제약·설계 9절, 재검토 F10) |
| 공개 질문지 | 시안(`/q/preview-form`)과 별도로, Task 0의 **상담 B(미제출) 발급 링크**(`/q#…`)로 360·768에서 유형 선택·발가락·점수·사진·답변 확인 화면 확인. 제출·사진 업로드는 하지 않고, 토큰은 기록·보고에 남기지 않음(재검토 F9) |
| 모달 층(실제 브라우저, 최종 검토 R1) | JSDOM은 inert의 차단을 구현하지 않으므로 Chrome(headless 또는 일반)에서 확인합니다. 대상: 관리자 사용자 패널(`UiSidePanel`) 안의 인라인 사용 중지 확인(2026-11-09 실제 구현 대조: UiConfirmDialog 중첩이 아님), 요약·주의→QR 중첩, 상담/파일 삭제 확인(`UiConfirmDialog`), 이탈 확인(`UiDialog`). 확인 항목: ① 맨 위 층에서 Tab·Shift+Tab이 그 층 안에서만 돎 ② 아래 층·배경을 클릭해도 반응 없음 ③ Esc는 맨 위 층만 닫음 ④ 닫은 뒤 초점이 연 버튼으로 돌아옴 ⑤ 마지막 층을 닫으면 배경 조작이 다시 됨(`#app.inert === false`) ⑥ 표시 순서(재검토 N1) ⑦ 처리 중 확인 창(재검토 N3) — ⑥·⑦은 표 아래 **‘모달 층 실제 브라우저 절차(⑥·⑦)’**대로 실행합니다(재검토 보완 N5). 기록: 브라우저 버전, 각 항목의 `document.activeElement`·`inert`·`z-index`·`data-modal-depth`. 공통 원칙은 **실제 업무 변경 요청을 서버에 보내지 않음**이며, 확인 창을 닫는 방법은 검사마다 다릅니다: 일반 확인 검사(①~⑥·⑦-1)는 `취소` 또는 Esc, ⑦-2는 서버로 전달하지 않은 409 오류 대역 응답으로 창이 닫힘, ⑦-3은 결과 불명 대기를 유지한 채 `[닫고 나중에 확인]`으로 닫음. 409 대역은 클라이언트의 현행 4xx 처리 확인용이며 성공 응답 조작이나 실제 서버의 충돌 검증이 아닙니다. JSDOM 테스트(Task 4·7)는 DOM·속성·이벤트 차단·focus 호출까지만 검증하므로 이 행은 생략할 수 없는 필수 검사입니다 |
| 휴대폰·태블릿 실기기(V4) | 이 표(조회만)에서는 실행하지 않습니다. 카메라·사진첩·HEIC 처리의 실기기 관찰과 실제 업로드는 아래 **Step 2b 실기기 쓰기 검증**에서 검증 전용 합성 자료로 별도 회차에 합니다. Step 2의 결과로 실기기 항목을 통과 처리하지 않습니다 |

**모달 층 실제 브라우저 절차(⑥·⑦, 재검토 보완 N5)** — 실제 브라우저·서버로 실행하는 것은 구현 후 Task 23 단계이며, 이 문서 작성 시점에는 실행하지 않았습니다.

*증거 구분(⑥).* 같은 ‘역순 표시’라도 증거의 종류를 섞어 기록하지 않습니다.

| 종류 | 무엇으로 | 판정에 쓰는 범위 |
| --- | --- | --- |
| (가) 부품 검사 | Task 7 `panels.test.ts`의 형제 패널 사례(JSDOM, 열기를 **상태로 직접 변경**) | 역순 회귀의 기본 증거. DOM 순서·`data-modal-depth`·인라인 `z-index`·inert·`bodyButton` 선택까지. 실제 겹침 표시는 판정하지 않음 |
| (나) 실제 화면 검사 | 앱 화면에서 **사용자 행동(클릭·키보드)만**으로 모달을 엶 | 그 화면에서 실제로 생기는 순서의 표시 확인. 역순 조건이 성립했을 때만 ‘역순 화면 검사’로 기록 |
| (다) 검증 전용 브라우저 하네스 | (나)에서 역순 조건을 만들 수 없을 때만 사용. 저장소 밖 임시 디렉터리(작업 tmp)의 `index.html`·`main.ts`에서 실제 `UiSidePanel` 두 개를 미리 마운트하고, 위 층 안의 버튼을 **클릭**해 DOM 앞쪽 패널을 엶. Vite는 임시 설정(`root`·`cacheDir` = 임시 디렉터리, `resolve.alias`로 `apps/web/src`, `server.fs.allow`에 저장소)으로 실행 | 역순 조건에서의 실제 겹침 표시(`elementFromPoint`). 저장소 파일·`package.json`·lockfile·앱 라우트·production 빌드에 아무것도 추가하지 않고, 검사 후 임시 디렉터리 삭제 |

*⑥ 절차.*
1. (나) 대상 화면별로 모달을 실제 사용자 행동으로 엽니다: 관리자 사용자 패널 → 사용 중지 확인, 상담 기록 행 메뉴 → 삭제 확인, 작업 공간(1024px) ‘요약·주의’ 패널 → 그 안의 QR 패널, 이탈 확인이 열린 패널 위에 뜨는 경우.
2. 열 때마다 콘솔에서 읽기 전용으로 기록합니다: `[...document.querySelectorAll("#modal-root > .modal-layer")].map((layer) => ({ name: layer.querySelector('[role="dialog"],[role="alertdialog"]')?.getAttribute("aria-label") ?? layer.querySelector("h2")?.textContent, depth: layer.dataset.modalDepth, z: layer.style.zIndex, inert: layer.inert }))` — **DOM 순서와 깊이를 먼저 기록**합니다.
3. 역순 조건 판정: DOM에서 앞에 있는 층의 `data-modal-depth`가 뒤에 있는 층보다 큰 쌍이 있으면 ‘역순 성립’입니다. 성립할 때만 다음 단계를 ‘역순 화면 검사’로 기록하고, 성립하지 않으면(일반 중첩·정순) **‘정순 중첩 표시 확인’으로 따로 기록**하며 역순 회귀 통과로 적지 않습니다.
4. 표시 확인: 최상위 층(가장 큰 `data-modal-depth`) 패널의 중앙과, 아래 층 패널과 겹치는 지점 각각에서 `document.elementFromPoint(x, y)`가 최상위 층 안의 요소인지 확인합니다. 아래 층·배경 지점을 클릭해도 반응이 없는지(②)도 같은 상태에서 확인합니다.
5. (나)의 어떤 화면에서도 역순이 성립하지 않으면 그 사실을 기록하고, (다) 하네스로 같은 3~4단계를 실행합니다. 이때도 상태를 코드로 바꾸지 않고 하네스 화면의 버튼 클릭으로만 엽니다. 앱에 테스트 경로·임의 상태 변경 옵션을 추가하지 않습니다.

*⑦ 공통 준비 — 가로채기와 미전송 증거.*
- 환경: M06 로컬 통합(웹·API **같은 출처**) 구성, 합성 관리자 계정, 기준선 A·B가 아닌 합성 상담. 다른 출처 구성은 사전 요청(preflight)이 서버에 갈 수 있으므로 이 절차를 쓰지 않습니다.
- 가로채기는 **관리자 화면을 열기 전에** 설치합니다(CDP `Fetch.enable({ patterns: [{ urlPattern: "*", requestStage: "Request" }] })`). 요청 단계에서 멈춘 요청은 `continueRequest` 전에는 서버로 전송되지 않습니다. 처리 규칙: `GET`·`HEAD`와 조회용 `POST`(목록·감사 검색 — 착수 시 실제 경로를 확인해 목록에 적음)만 `continueRequest`, `DELETE /consultations/:id`는 **보류**(요청 ID·URL·본문 기록), 그 밖의 변경 요청은 `failRequest`하고 해당 회차를 무효로 기록합니다. 로그아웃(`POST /api/v1/auth/logout` — `apps/web/src/services/nodeAuth.ts`의 `call('logout', …)`)도 변경 요청이므로 측정 구간에서는 하지 않으며, 로그아웃을 허용하려고 이 규칙을 넓히지 않습니다.
- 미전송 증거: 모든 `DELETE`에 대해 `requestPaused`가 기록되고, 그 요청 ID마다 `continueRequest`를 부르지 않았으며 처리는 `failRequest` 또는 ⑦-2의 409 오류 `fulfillRequest` 중 **한 번만** 했음(성공 응답 없음)을 CDP 기록으로 남깁니다. 서버 쪽 확인은 아래 ‘⑦ 종료 절차’ 7단계의 읽기 전용 확인으로 합니다.
- 성공 응답은 만들지 않으며 실제 삭제도 실행하지 않습니다. `requests.pending` 삭제, 취소 조건·오류 처리 변경 같은 앱 상태 조작도 하지 않습니다.

*⑦-1 일반 상태의 Tab 순환(실패 없음, 새 페이지에서 먼저).* 행 메뉴 → `상담 삭제…`로 확인 창을 엽니다. 기대: 초점은 `취소`, Tab·Shift+Tab이 창 안의 조작 요소(사유 입력·`취소`, 사유 입력 뒤에는 `상담 삭제`까지)만 순환, 아래 층·배경으로 나가지 않음. `취소` 또는 Esc로 닫고 연 버튼으로 초점이 돌아오는지 확인합니다. 이 단계의 `DELETE` 보류 건수는 0이어야 합니다.

*⑦-2 (선택) 4xx 거부 — 창이 닫히는 현행 동작.* 새로 고친 페이지에서 사유를 입력하고 `상담 삭제` → 보류된 `DELETE`를 `Fetch.fulfillRequest`로 **409 오류**(계약의 오류 본문 `{ error: { code: "VERSION_CONFLICT", message, requestId } }`)로 응답합니다(서버 미전송, 성공 응답 아님). 기대: 현행 `remove()`의 4xx 처리대로 `requests.clear`·`selected = null` → **확인 창이 닫히고** 대기 줄 없이 ‘다른 변경이 먼저 반영됐습니다. 다시 조회하고 대상과 사유를 확인해 주세요.’ 표시, 목록은 다시 조회 전까지 새 삭제를 열 수 없음(`fresh = false`). 창이 닫히므로 이 회차에서는 처리 중·Tab 검사를 하지 않고, 닫힌 뒤 `document.activeElement`만 기록합니다.

*⑦-3 처리 중 초점 → 네트워크 실패 → 결과 불명 대기(마지막에 실행 — 대기 상태가 남음).*
1. 새로 고친 페이지에서 사유를 입력하고 `상담 삭제` → `DELETE`가 보류되어 처리 중(`busy`)이 됩니다. 기대: `취소`·`상담 삭제`가 비활성, 초점은 패널(`tabindex="-1"`), Tab·Shift+Tab을 여러 번 눌러도 `document.activeElement`가 패널에 머묾(매번 기록), Esc로 닫히지 않음.
2. 보류한 요청을 `Fetch.failRequest(requestId, "ConnectionFailed")`로 실패시킵니다(웹은 `NETWORK_ERROR`). 기대(현행 `remove()`·`fail()`): `busy = false`, `requests.pending`에 **같은 요청(같은 idempotencyKey·version·reason)**이 남음, 오류 문장 ‘삭제 결과 확인 필요 · 같은 요청으로 다시 확인해 주세요.’, 사유 입력 비활성(입력 고정), `취소`·`상담 삭제` 비활성, `[같은 요청으로 결과 확인]`·`[닫고 나중에 확인]` 활성, Esc로 닫히지 않음. 초점은 창 안 첫 조작 요소(`같은 요청으로 결과 확인`)로 오고 Tab은 두 버튼 사이에서만 순환 — 이것은 **실패 복구 상태의 순환**이며 ⑦-1의 일반 순환과 따로 기록합니다.
3. (재확인 요청) `[같은 요청으로 결과 확인]` → 두 번째 `DELETE`도 보류되는지, 본문이 첫 요청과 같은지 비교한 뒤 같은 방식으로 실패시킵니다. 기대: 2와 같은 대기 상태.
4. 대기 확인: 아래 ‘⑦ 종료 절차’ 1단계로 이어집니다.

*⑦ 종료 절차(⑦-1~⑦-3 공통, 이 순서로).* 브라우저 컨텍스트를 닫아 클라이언트 메모리가 정리되는 것을 서버 세션 폐기 성공으로 기록하지 않습니다.
1. 열린 확인 창이 결과 불명 대기면 `[닫고 나중에 확인]`으로 닫고, 목록 위에 ‘삭제 결과 확인 필요 · {환자} {회차}회’와 `[같은 요청으로 결과 확인]`이 남는지(필터 비활성, 현행) 확인합니다. 이 대기 기록(`requests.pending`)은 지우지 않습니다.
2. 아직 처리하지 않은 보류 요청이 있으면 `Fetch.failRequest`로 끝냅니다. 이미 `failRequest` 또는 ⑦-2의 409 `fulfillRequest`로 끝낸 요청 ID는 다시 처리하지 않습니다(요청 ID별 처리 기록으로 확인).
3. 보류 중인 요청이 0건임을 확인합니다.
4. `Fetch.disable`로 가로채기를 해제합니다. 해제 뒤에는 `[같은 요청으로 결과 확인]`을 누르지 않습니다.
5. 검증 전용 브라우저 컨텍스트·프로필을 닫습니다. 메모리 저장소의 대기 기록은 이때 함께 사라집니다(클라이언트 정리일 뿐 서버 세션 폐기가 아님). 로그아웃은 이 종료 방법에 포함하지 않습니다.
6. `requests.pending`을 직접 지우거나 성공 응답을 만들어 정리하지 않습니다.
7. 별도 단계: 새 브라우저 컨텍스트에서 필요한 인증을 준비한 뒤, 읽기 전용으로 상담 기록 검색에서 대상의 삭제 여부(삭제 안 됨)·버전(변경 없음)과 감사 기록에 대상의 삭제 행위가 없음을 확인합니다.

로그아웃 동작(이탈 확인·세션 정리) 검사가 필요하면 ⑦의 측정 구간과 분리한 별도 회차로 실행하고 ⑦ 결과와 섞어 기록하지 않습니다.

- [ ] **Step 2b: 실기기 쓰기 검증(휴대폰·태블릿, Step 2와 별도 회차, V4)**

Step 2(조회만)와 섞지 않는 별도 회차이며, 이 Task에서 실제 업로드(쓰기)를 하는 유일한 절차입니다.

- **승인과 환경**: 실행 당시 사용자가 승인한 **로컬 합성 쓰기 검증 범위**(M06 로컬 통합 구성)에서만 수행합니다. 이 계획 문서와 보완 기록은 실행·원격 접근·운영 승인이 아닙니다. 원격 검증 환경(M07)·운영 환경·실제 자료는 쓰지 않습니다(M07/M08 게이트). 실기기가 로컬 통합 환경에 접속하는 방법(같은 로컬 네트워크 주소, HTTPS 필요 여부 등)도 실행 당시 승인 범위에서 정하고, 정하지 못하면 미실행으로 남깁니다.
- **자료**: Task 0의 기준선 A·B와 다른 **검증 전용 합성 상담**(발톱+통증·인솔, 좌우 발도장 미등록)을 Task 0과 같은 업무 API 흐름으로 만듭니다(DB 직접 쓰기 금지, D29). 합성 시술자 계정을 쓰고 그 계정을 담당으로 둡니다. 상담·환자 ID와 계정 이름을 기록합니다(비밀번호·토큰 제외). 기준선 A·B의 파일·상태는 이 회차에서 바꾸지 않습니다.
- **촬영·업로드 대상**: 사람의 신체가 아닌 합성 검증용 이미지나 테스트 대상(예: 종이에 인쇄한 발 모양 도안, 발 모형)만 씁니다. 실제 환자·실제 환부·사람의 발은 찍거나 올리지 않습니다. HEIC 확인용 사진도 같은 대상을 그 기기 카메라로 찍어 사진첩에 넣은 것만 씁니다.
- **절차**:
  1. *준비(인증 포함)* — 각 기기에서 합성 계정으로 로그인합니다(휴대폰은 PC의 QR 진입 후 로그인). 로그인에 따른 세션·D31 감사 저장은 이 준비 단계의 쓰기로 구분하며 2단계의 ‘파일 업무 쓰기 없음’에 포함하지 않습니다. 현재 `/me`의 `user.id`·`organization.id`, `GET /consultations/:id` 응답의 `consultation.id`·`patient.id`·`practitioner.id`를 준비한 합성 대상과 대조합니다. 같은 상담의 파일 목록(`GET /consultations/:id/media`)을 읽어 파일 ID·종류·좌우·상태를 기록합니다(최초 0건 예상). 기준선 A·B도 허용된 조회 범위에서 파일 ID 목록을 기록해 3단계의 비교 대상으로 둡니다. 기종·OS·브라우저 버전과 **판별 근거**를 기록합니다(V8). 판별 근거는 두 가지이며 어느 쪽을 썼는지 함께 남깁니다. (가) 원격 검사 도구로 읽은 `matchMedia("(hover: none) and (pointer: coarse)").matches` 값(iPhone·iPad Safari는 macOS Safari 웹 검사기, Android Chrome은 원격 디버깅 — 도구 조건은 실행 당시 확인). (나) 화면의 행동 구성: 올리기 가능한 카드(파일 없음·편집 가능)에 `[사진 촬영]`이 있으면 앱의 `useTouchInput()`이 참, 없으면 거짓으로 봅니다(④에서는 거짓일 때 `[휴대폰으로 촬영 (QR)]`도 함께 보임). (나)는 올리기 전 확인 여부를 정하는 값과 출처가 같아 선택 직전 근거로 쓸 수 있습니다. (가)를 쓸 수 있으면 함께 기록합니다. 기기 이름으로 판별값을 추정하지 않습니다. 비밀번호·토큰·서명 URL·요청 본문 원문은 기록하지 않습니다.
  2. *실기기 관찰(인증 준비 후 파일 업무 쓰기 없음)* — 휴대폰(iOS Safari·Android Chrome 각 1대)은 **항상 올리기 전 확인을 거치는 촬영 전용 화면**(`/capture/:id`)에서 대상 표시·파일 선택·미리보기·취소까지만 합니다. ①의 근거로 판별값이 true이면 `[사진 촬영]`이 카메라를 바로 여는지와 `[이미지 업로드]`가 사진첩·선택 창을 여는지 확인하고, false이면 일반 업로드 입력만 확인하며 촬영 입력 관찰은 미실행으로 기록합니다. HEIC 사진의 미리보기·오류 문장은 관찰값으로만 남기고 서버 수용 여부는 3단계에서 구분합니다.
     태블릿(iPad Safari 또는 Android 태블릿 1대, 세로)의 ④에서는 **파일을 고르기 직전 판별값이 true일 때만** 같은 관찰을 하고 취소합니다. 판별값은 고르기 직전에 ①의 (가) 또는 (나)로 다시 확인합니다. false이면 ④에서 파일을 고르지 않고 버튼 구성·QR 표시만 확인하거나 촬영 전용 화면으로 이동합니다(그 화면에서도 QR 없음). (가)·(나) 어느 근거로도 확인할 수 없으면 ④에서 고르지 않고 촬영 전용 화면을 씁니다. 기기 이름만으로 터치 분기·QR 없음·확인 창을 기대하지 않습니다. 키보드·트랙패드 전환은 true일 때 후보를 먼저 만든 뒤 **새 파일을 고르지 않고** 판별값·열린 확인 창 유지·자동 전송 없음을 관찰하고 취소합니다. 확인 창이 열린 동안에는 아래 층(카드)을 조작할 수 없으므로, 버튼 구성 변화((나) 근거)는 취소한 뒤 카드에서 확인합니다. 해당 조건을 만들 수 없으면 그 항목은 미검증입니다. 인증이 끊기면 관찰을 중단하고 1단계로 돌아가며, 끝에 파일 목록을 다시 읽어 1단계와 같은지 확인합니다. 예기치 않은 업로드 요청·파일 변경이 있으면 관찰 통과로 기록하지 않고 같은 요청의 결과를 재확인한 뒤 자기 자료로 확인된 것만 4단계 절차로 정리합니다.
  3. *업로드 확인(쓰기)* — 아래 **칸 배정표**를 실행 전에 고정하고, 각 칸에 `[이 칸에 올리기]`로 올립니다(V7). PC로 판별된 태블릿은 이 확인 흐름을 위해 촬영 전용 화면을 사용합니다. 입력이 제공되지 않는 칸(판별값 false인 기기의 `[사진 촬영]` 등)과 기기가 없는 행은 미실행 사유를 기록합니다.
     - 배정 근거(현행 서버): 발도장은 좌우마다 활성 파일(READY 또는 만료 전 PENDING)을 하나만 둘 수 있어 같은 쪽 새 업로드를 거부하고(`packages/api-core/src/modules/media/media.ts`의 `active`·`footprint_slot_occupied`), 화면도 채워진 칸에는 `[교체]`만 보여 줍니다. 전체 발 사진·발톱 사진은 상담당 한도(`mediaLimits.perConsultation` 20, 논리제거된 파일은 세지 않음) 안에서 여러 장 올릴 수 있습니다.

       | 기기 | `[사진 촬영]` | `[이미지 업로드]` |
       | --- | --- | --- |
       | iOS 휴대폰(촬영 전용 화면) | 왼쪽 발도장 | 전체 발 사진 |
       | Android 휴대폰(촬영 전용 화면) | 오른쪽 발도장 | 전체 발 사진 |
       | 태블릿(④, 판별 false면 촬영 전용 화면) | 발톱 사진(발가락 지정) | 발톱 사진(다른 발가락 지정) |

     - HEIC 확인은 `[이미지 업로드]` 칸 중 하나에서 사진첩의 HEIC 사진을 골라 수행합니다.
     - 이 회차에서는 `[교체]`를 쓰지 않습니다. 배정된 칸이 이미 차 있으면(예: ②의 예기치 않은 업로드) 다른 기기의 칸으로 옮기거나 교체하지 않고, 그 파일이 자기 파일로 확인되면 4단계 절차로 먼저 논리제거한 뒤 다시 올리거나 미실행으로 기록합니다.
     - 중간 실패로 PENDING이 남으면 같은 쪽 발도장 칸은 만료(`mediaLimits.pendingMinutes` 30분) 전까지 점유됩니다. 앱의 같은 요청 재확인으로 끝내거나, 자기 파일로 확인된 PENDING을 4단계 절차로 논리제거한 뒤 다시 시도합니다(서버는 PENDING 논리제거를 허용).
     - 업로드 뒤 대조: 현재 계약에는 파일의 상담 ID·기관 ID가 없으므로, 다음 근거를 **조합**해 대조하며 필드를 추가하지 않습니다.
     - 기관·상담: 1단계의 `/me.organization.id`와 상담 조회 응답, 업로드 예약·전송·완료 요청 경로의 상담 ID가 준비한 대상과 일치하는지 확인합니다. 문서의 경로는 서비스 상대 경로이며 Node의 실제 요청에는 `/api/v1` 접두사가 붙습니다.
     - 파일·칸: 예약 응답의 `asset.id`를 이번 생성 파일 ID로 기록하고, 전송·완료 대상과 같은 상담의 목록 `assets[].id`를 연결합니다. 목록의 `mediaType`·`laterality`·`toeNumber`·`status`(완료 시 `READY`)를 확인하고, 발도장이면 `slots[].mediaId`도 해당 좌우의 ID와 대조합니다. PC ④의 ‘목록 다시 확인’ 뒤 화면과 일치해야 합니다. HEIC로 고른 사진이 올라갔다면 `mimeType`을 기록합니다.
     - 비교·감사: 기준선 A·B 목록에 이번 파일 ID가 없고 기존 목록이 유지됐는지 확인합니다(이 대조 범위를 전체 기관·모든 상담의 격리 검증으로 확대해 기록하지 않음). 감사는 같은 기관 합성 관리자의 별도 조회 세션으로 해당 파일 ID의 예약·완료 기록을 확인하며, 관리자 인증도 2단계 관찰과 분리합니다. 원시 네트워크 본문·이미지·서명 URL을 보관하지 않고 필요한 ID·메서드·경로·결과만 기록합니다.
  4. *소유 확인과 정리* — 3단계의 예약 응답으로 확인한 파일 ID와 예기치 않은 요청의 재확인으로 이번 생성이 확인된 ID만 대상으로 합니다. 현재 `/me.organization.id`·상담 조회·같은 상담의 파일 목록을 생성 기록과 다시 대조한 뒤 앱의 기존 `[삭제…]`(대상 정보 확인 대화상자, 논리제거)로만 정리합니다. 매핑 근거가 없거나 결과가 불명확하면 임의 삭제하지 않고 잔여와 재확인 필요 상태를 기록합니다. 서버는 READY·PENDING만 논리제거하므로(그 밖은 `not_removable`) 실수로 교체가 일어나 생긴 REPLACED 자기 파일은 정리 대상이 아니며, 원본 보존 상태 그대로 ‘예상된 잔여’로 기록하고 다른 방법으로 지우지 않습니다(V7). 원본 객체는 기존 정책대로 보존하며 물리삭제는 하지 않습니다(P47·P48: 자동 정리 실행기 없음, 보존·삭제 기준은 O07·T16·T18B). 저장소 버킷 비우기, 저장소·DB 직접 삭제, 기존 자료·다른 상담 파일 삭제는 정리 방법으로 쓰지 않습니다. 검증 상담은 남기고 ID를 기록합니다(상담 삭제가 필요하면 별도 승인). 기기 사진첩에 남은 시험 사진은 잔존 여부를 기록한 뒤(관찰만, 정책은 O07) 기기에서 지웁니다.
  5. *기록* — `docs/15_TASKS.md` 작업 기록에 기기별로 남깁니다. **인증 준비**, **실기기 관찰**(판별값과 그 근거 (가)·(나)·카메라/사진첩/선택 창·HEIC 처리·사진첩 잔존), **서버 업로드 결과**(성공·실패·표시된 오류 문장)를 구분합니다. 기관/상담/파일의 대조 근거·칸 배정표대로 올린 칸과 미실행 칸·만든 파일 ID·정리 결과·1·2·4단계 목록 비교·남은 자료(REPLACED 등 예상된 잔여 포함)를 함께 적고, 목록에 없는 상담 ID·기관 ID를 읽었다고 기록하지 않습니다. 네이티브 앱 연구(CliniCam)는 브라우저 동작 근거로 쓰지 않습니다.
- **책임**: 기기 조작은 사용자(또는 사용자가 지정한 사람), 실행 순서 안내·결과 대조·기록 작성은 구현 담당(Claude), 결과 검토는 Codex입니다.
- **미실행 처리**: 기기·승인된 환경·접속 방법 중 하나라도 없으면 해당 기기 항목을 ‘미실행 — 사유’로 남깁니다. Step 2의 브라우저 터치 흉내나 단위 테스트(Task 13·17)로 실기기 통과를 대신하지 않습니다.

- [ ] **Step 3: 문서 갱신** — 위 문서를 실제 구현 범위로 갱신(구현 제안·고객 미확정 표시 유지, T04B 확인 항목은 설계 11절 그대로).

- [ ] **Step 4: Codex 검토 요청문 작성** — 변경 범위, 실행한 검사·미실행 검사, Review Focus 6항목, 권한·원본·확정 조건 불변 확인 요청을 한국어로 작성해 사용자에게 전달. 커밋·푸시는 사용자 요청 시.

---

### Task23 3단계 실행 기록 — 2026-11-06 Codex

**Task23 3단계 구현·로컬 검증 완료 / Claude 검토 대기. Task23 전체 DONE 아님.** 이번 요청의 잔여 계획3단계만 수행했으며 4단계 브라우저 조회·5단계 실기기 업로드는 미실행이다. 앞선 Task22 사용자 전달 Claude 재검토와 이번 Codex 검사를 구분한다.

**선행 Task22 마무리:** main/ca59845·22파일(수정18·미추적4)을 확인하고 이전 검증의 공개745파일 지문이 모두 같음을 확인했다. README·작업 목록·화면 명세·Task22 절·잔여 계획 현재 기준의5문서만 완료로 갱신했다. 코드 테스트는 반복하지 않고 공백·미추적4파일 파일 끝·명시적 스테이징22파일을 검사했다. 로컬 커밋 `4ae1bcd6a0944e02f38e1a2152b22589cdd73003` 뒤 git status 출력0을 확인한 다음에만 아래 구현을 시작했다. 푸시 없음.

| Task22 커밋 포함22파일 | 목록 |
| --- | --- |
| admin7 | AdminRecordsPanel.vue/test.ts, AdminUsersPanel.vue/test.ts/Task22 전용 AdminUsersPanel.task22.test.ts, AdminAttentionCard.vue, AssignedConsultations.vue |
| lists3 | DataList.vue, FilterBar.vue, lists.test.ts |
| pages5 | AdminPage.vue/test.ts, HomePage.vue/test.ts, PreviewPages.test.ts |
| 문서7 | README.md, docs/04_SCREENS.md, 07_DESIGN_SYSTEM.md, 14_ACCEPTANCE_TESTS.md, 15_TASKS.md, 이 실행 계획, 2026-11-05-remaining-work-plan.md |

소스/테스트15개+문서7개=22개다. 전체 경로와 완료 준비 기록은 `.local/ui-task23/stage3/task22-commit.txt`, `task22-close-check.log`에 보관했다.

#### 착수 분류·처리와 판단

| 요청 항목 | 분류 | 이번 처리/근거 |
| --- | --- | --- |
| 1 Task15 P3-3 | 재현된 필수 결함 + 4단계 확인 | 3모달이 닫힌 details의 깊은 입력을 Tab 경계로 선택하는 실패를 재현. modalTabStops로 통일해 첫 summary는 남기고 닫힌 모든 조상 안의 숨은 본문/내부 summary는 제외. 최상위 층·busy·취소 제한·초점 복귀 기존 검사 유지. 실제 키보드/inert는 미검증 |
| 2 Task19 | 재시도는 재현된 필수 결함, 문구는 선택 개선, Safari는 4단계 미재현 위험 | 마지막 시도 조건을 복사해 재시도하고 미제출 검색어를 보내지 않음. 회차 머리글은 ‘상태’/‘담당자’, 두 목록 종결 행동은 ‘최종결과’로 통일. 경로/필터 정책은 유지. DataList tr position:relative·row-link::after inset:0/z-index0·다음 행동 z-index1 정적 대조만 했으며 CSS 변경 없음 |
| 3 Task20 | P12는 재현된 필수 결함, 선택/도움말은 선택 개선, N01 문구는 정책 결정, C01/제출 가시성은 4단계 | 보조 칸만 있는 묶음의 기존 제목/도움말을 표시하고 입력에 연결. showOptional/help 추가 속성으로 기본 소비 화면 보존. 실제/시안 질문지 선택 표시, N01 등 묶음 도움말을 선택지 앞/aria-describedby로 연결. 점수 눈금 설명 유지. 질문 정의/문구는 불변 |
| 4 Task13 | 선택 개선(사진 행동 이름 중복 재현) + 4단계 발화 확인 | 같은 종류/쪽/발가락/시각 두 사진의 행동 이름이 같음을 DOM으로 재현. ④ 반복 카드/② 제출 목록에 현재 표시 순번 ‘사진 N’을 덧붙임. 저장 시각도 같을 수 있어 순번을 선택했으며 목록 재조회 때 순번은 달라질 수 있음. 새 DOM 검사 쓰기 호출0, 실제 낭독은 미검증 |
| 5 Task16 | 증거 제한 유지 | 기존 SQL4/4 범위와 미검증 항목을 아래처럼 재기록. DB/API/Auth 실제 검사는 이번에 하지 않음 |
| 6 결과 문서 | 문서 정리 | Task23 Files의 화면/디자인/내용/API/검수/작업/README/설계 구현 결과와 실행 계획을 이번 범위로 갱신. 4·5단계는 ‘미실행 — 사유’로 유지. 새 업무/구현 정책 결정을 만들지 않아 docs/02_DECISIONS.md는 변경하지 않음 |
| 7 환경 준비 | 4단계 착수 전 정책/환경 선택 필요 | 잔여 계획4단계에 승인 요청안만 작성. 기존 TLS 만료·고정 대상 제한·자동 Worker 시작/fixture 정리 명령을 구분. 독립 UI 대상 준비 권장/기존 source 갱신 대안을 제시하되 실제 도구/런처는 미구현이고 이번 환경 실행0 |

**최소 통일안:** 이미 승인된 표시 규칙 안에서 ‘상태’/‘최종결과’, 기본 false인 showOptional·기본 없음인 help/photoNumber를 선택했다. 다른 소비자가 이 속성을 주지 않으면 기존 표시를 유지한다. 네이티브 글 입력의 도움말은 접근성 이름에 섞이지 않도록 라벨 밖 기존 위치를 유지하고, 묶음 도움말만 legend 뒤·선택지 앞으로 옮겼다. 이 판단이 실제 발화에 적합한지는4단계에서 확인한다. 개별 소비 화면마다 새 조건/정책을 복제하지 않았다.

**N01 화면 문구 제안(미적용, O03 대기):** ‘왼발·오른발을 구분해 불편한 발톱을 골라 주세요. 엄지부터 새끼발가락까지 여러 개 고를 수 있습니다.’ 대표 선택지를 ‘왼발 엄지(L1)’처럼 바꿀지도 함께 결정한다. 대표 선택은 여전히 선택 문항이다. 현재 L/R·번호 원문, 대표 ‘L1 · 왼쪽 엄지’, 코드 L1~R5·정의 버전은 그대로다. 문구를 앱/정의에 적용하거나 고객 확정으로 기록하지 않았다. **사용자 결정(2026-11-06): 현행 유지, O03 고객 확인 때 다른 문구 변경과 함께 결정. 제안은 기록만 하고 정의 v1은 바꾸지 않는다.**

**Task16 증거 제한:** 기존 실제 PostgreSQL4/4는 MINE/기관 범위 집계 제외 규칙, queue별 정확한 ID, 상담 created_at/id 마이크로초 페이지 순서/중복 없음·종결 포함, 최신 링크 시각 우선·폐기/만료 뒤 과거 활성/제출 링크로 돌아가지 않음을 합성 SQL 상태로 검사한 것이다. API/Auth 업무 흐름·화면·환자 목록 실제 DB 페이지·동시 경합·5초 초과 유휴/연결 장애는 미검증이다. UI16 당시 소유 정리/잠금 해제 근거를 유지하며 이번 루트 테스트의 DB 도구 단위 검사를 실제 DB 실행으로 해석하지 않는다.

#### RED → GREEN과 직접 검사

로그 디렉터리: `.local/ui-task23/stage3/`. 로그 수치는 서로 겹치므로 합산하지 않는다.

| 묶음 | RED | GREEN | 로그 |
| --- | --- | --- | --- |
| modalStack + components/ui | 3실패/40통과 | 43통과 | red-modal.log / green-modal.log |
| components/consultations + components/patients | 7실패/113통과 | 120통과 | red-lists.log / green-lists.log |
| components/questionnaire + pages/QuestionnairePage.test.ts + components/ui | 7실패/126통과 | 133통과 | red-questionnaire.log / green-questionnaire-final.log |
| components/media | 2실패/106통과 | 108통과 | red-media.log / green-media.log |

문구 통일 검사는 기존 회차/링크 검사의 기대를 보강한 것이며 새 업무 규칙 검사가 아니다. 처음 목록 테스트는 더보기 select가 즉시 조회하는 기존 동작을 미제출 입력으로 잘못 가정했다. 이 설정 오류(`red-lists-initial-setup.log`, `lists-test-setup-error.log`)를 수정하고 해당 구현만 기준 코드로 되돌린 뒤 미제출 검색어의 실제 실패를 다시 확인했다. 질문지 첫 GREEN의1실패는 N01_REP가 발톱 선택 뒤에만 보이는 선행 조건을 테스트에서 빠뜨린 것으로, 발톱 선택을 추가했다(`green-questionnaire.log`). 이런 fixture 오류를 제품 결함/환경 차단으로 세지 않는다.

| 최종 직접 명령 | 결과 | 로그 |
| --- | --- | --- |
| `npm test --workspace @outfoot/web -- src/app/modalStack.test.ts src/components/ui src/components/lists src/components/consultations src/components/patients src/components/questionnaire src/components/media src/components/work src/components/admin src/pages/QuestionnairePage.test.ts src/pages/PreviewPages.test.ts src/app/uiCopy.test.ts` | 41파일998건·종료0 | related-verified.log |
| `npm test` | 2,200건·종료0, 웹73파일1,312건 포함 | full-test-final.log |
| `npm run typecheck` | 전체 종료0 | typecheck-final.log |
| `npm run lint -- --max-warnings=0` | 경고0·종료0 | lint-verified.log |
| `npm run build` | 기존 웹·번들 검사 종료0 | build-final.log |
| `npm run web:build-node` | Node 웹·번들 검사 종료0 | web-build-node-final.log |
| `git diff --check`·미추적 파일 공백/파일 끝·범위 대조 | 통과; 미추적0·스테이징0·범위 밖 변경0 | whitespace.log / scope.json |

첫 관련 명령의 가정 경로 components/visits·components/results는 실제 디렉터리가 아니어서, 실제 방문/최종결과 소비 테스트가 있는 components/work로 고쳐 최종 명령을 실행했다(초기21파일672건은 `related.log`). 최종41파일998건은 실제 경로이며 이전2,187건·234건·Claude500건과 합산하지 않는다.

전체2,200건 = API50 + 웹1,312 + Worker5 + api-core393 + contracts147 + questionnaire34 + adapters32 + Auth PoC5 + storage-local3 + scripts155 + DB 도구49 + container 도구15. 최초 `full-test.log`는 테스트 소유 임시 HTTP listen EPERM(API30/어댑터15건)으로 종료1, 권한 절차 후 `full-test-authorized.log`에서 종료0이었다. 자체 점검에서 일반 입력 라벨의 기존 도움말 위치를 보존한 최종 소스에 대해 전체/타입/린트/양쪽 빌드/관련 검사를 다시 실행한 것이 표의 최종 로그다. 최초 lint9경고는 props 기본값·속성 순서·테스트 호스트 규칙을 정리해 해소했다. 기존500kB 청크 경고는 남는다. 서버·공유 계약 변경이 없어 functions:check는 생략했다.

#### 변경 파일·미검증과 다음 단계

웹20파일: app/modalStack.ts/test.ts; components/ui의 UiDialog.vue·UiSidePanel.vue·UiConfirmDialog.vue·UiChoiceGroup.vue·UiScoreSelect.vue·UiToeSelect.vue·inputs.test.ts; consultations의 ConsultationListPanel.vue·ConsultationsPage.test.ts; patients의 PatientDetailPanel.vue·PatientsPage.test.ts; questionnaire의 PublicQuestionnaire.vue/test.ts; media의 MediaPanel.vue/test.ts·MediaSlotCard.vue; pages의 QuestionnairePage.vue/test.ts.

문서10파일: README.md, docs/04_SCREENS.md, 07_DESIGN_SYSTEM.md, 10_API_CONTRACT.md, 14_ACCEPTANCE_TESTS.md, 15_TASKS.md, 18_FRONTEND_SCREEN_CONTENT_PLAN.md, UI 설계, 이 실행 계획, 잔여 작업 계획. 전체30파일이며 새 파일/삭제/스테이징0이다. Task22 완료 커밋 뒤 지문을 기준으로 범위를 대조했다. 질문 정의 v1·서버·공유 계약·SQL·권한·정책·의존성/lockfile·T18A 원문은 불변이다. Task21 전용 건수 조회는 시작하지 않았다.

4단계 실측은 **미실행 — 환경 사용 미승인, M06A TLS 만료/새 환경 준비 선행**, 5단계는 **미실행 — 기기·접속·합성 쓰기 승인 미확보**다. 기준선0785c3a·환경 띠·PC/좁은 폭·Safari/inert/키보드/화면 낭독기·C01 오류/제출 안내 가시성을 jsdom 통과로 바꾸지 않는다. 승인 요청안은 독립 UI 대상 준비를 권장하지만 지원 CLI는 아직 없으며, 먼저 별도 준비 작업을 구체화/검토해야 한다. 현재 트리에서 별도 worktree 대신 git archive 기준선 추출안을 기록했고 실제 추출/설치/환경 실행은 하지 않았다.

기존 DB·Docker·서버·브라우저·실기기·복원 자료/볼륨/private 설정·원격·유료 호출·실제 환자 자료는 조작하지 않았다. 하위 에이전트·별도 worktree·Task23 커밋·푸시 없음. 다음은 **Claude의 3단계 검토 → 필요한 보완 → 4단계 환경 준비 선택/승인**이며 후속 단계를 자동 시작하지 않는다. 별도 검토를 수행한 것으로 주장하지 않는다.


#### Claude 검토 결과와 보완 · 2026-11-06

**Task23 3단계 보완 구현·로컬 검증 완료 / Claude 재검토 대기. Task23 전체 DONE 아님.** 위 3단계 최초 실행의 상태/수치는 당시 이력이다. 이번에는 사용자가 전달한 Claude 검토 결과와 선택 P3 2건·증거 보관·사용자 결정 기록만 반영했다. main/HEAD `4ae1bcd`·미커밋30파일(웹20/문서10)·신규/스테이징0이 요청 기준과 같음을 확인한 뒤 기존 작업 위에서 보완했다. 커밋하지 않았다.

**사용자 전달 Claude 검사(이번 Codex 실행과 별개):** 같은 작업 트리를2회 검토했으며 판정은 ‘검토 통과 — Task23 3단계/UI·로컬 회귀 범위’, P1/P2 없음·선택 P3 2건이다. 공백 검사, 수정30/신규·스테이징0 범위 대조, 관련41파일998건, 웹 typecheck, 변경 웹20파일 eslint --max-warnings=0을 직접 통과했다고 전달받았다. 문서 삭제 기존 줄은 잔여 계획 체크박스3줄·바로 다음 요청1줄뿐이고 T18A 원문은 유지됐다는 결과다.

Claude의 저장소 밖 jsdom 감사는 공개 NAIL7단계·PAIN_INSOLE6단계·BOTH10단계와 시안12단계 각각 빈/응답 상태에서 중복ID0·끊긴 aria-describedby/aria-labelledby0·카드 도움말 중복0이었다. Codex RED 로그4개의 실패 이름은 보완 대상과 일치했지만 직접 되돌려 재현하지 않았다. container:start의 api/worker/worker2 시작, container:finish의 fixture 정리, M06A 인증서 만료 기록을 코드와 대조했다. Claude는 전체 npm test·build·web:build-node·저장소 전체 lint를 실행하지 않았다. 이 증거는 이번 보완 후 재검토 통과가 아니다.

| 선택 보완 | 처리 결과 |
| --- | --- |
| P3-1 P12 묶음 | 기존 카드 안에서 보조 칸만 있는 질문을 fieldset.choice-fieldset로 묶고 legend에 원문 질문 이름을 표시한다. 하위 required가 하나도 없을 때만 ‘선택’을 붙인다. help는 legend 다음/입력 앞이고 기존 세 입력의 answer-P12-help 연결을 유지한다. 참조 없는 answer-P12-label과 문항 안 h2를 없앴다. 일반 문항은 같은 입력 루프를 form-stack 안에 둔다. 후속 P3-A 보완으로 `.question-card > .form-stack`에 `gap: var(--space-3)`를 지정해 카드의 기존12px 간격을 복원했다. 공통 form-stack 기본16px·P12 fieldset·시안 구조는 불변이며 브라우저 실측은 미실행이다. 질문 정의 v1/문구/저장값/환자 입력과 실측값 구분은 불변 |
| P3-2 두 목록 표기 | 상담·환자 회차 모두 머리글 ‘상태’. 태블릿 상태 칸은 ‘담당 {이름} · 수정 가능/조회 전용’, 환자 회차 내 담당은 ‘담당 {이름}(내 담당) · 수정 가능/조회 전용’. PC 담당자 열·휴대폰 카드·권한 값·필터·행/최종결과 링크는 불변 |

**이번 RED → GREEN:** 기존 P12/머리글 기대를 사용자 결정에 맞게 보강했으며 새 검사 수를 목표로 삼지 않았다.

| 묶음/실제 경로 | RED | GREEN | 새 로그(.local/ui-task23/stage3/) |
| --- | --- | --- | --- |
| `src/components/questionnaire src/pages/QuestionnairePage.test.ts src/components/ui` | 3실패/133통과 | 8파일136통과 | supplement-red-questionnaire.log / supplement-green-questionnaire.log |
| `src/components/consultations src/components/patients src/components/lists src/app/uiCopy.test.ts` | 8실패/330통과 | 5파일338통과 | supplement-red-lists.log / supplement-green-lists.log |

각 명령은 `npm test --workspace @outfoot/web -- <위 경로>`다. P12 이름/legend·원문 도움말·세 입력 연결·문항 내부 제목 없음과 공개3유형의 전 단계 빈/응답 상태 ID/참조를 검사했다. 기존 P12/선택/N01/제출 보호 회귀를 유지한다. 목록은 머리글·태블릿 담당 줄·내 담당·기존 행 링크/종결 행동을 검사한다. 최초 목록 테스트의 환자 상태 칸 선택자를4번째 열로 잘못 지정한 준비 오류는3번째로 고친 뒤 제품 수정 전에 RED를 재실행했다(`supplement-red-lists-setup-error.log`). 그 오류를 제품 결함으로 계산하지 않는다.

**로그 이전:** `.gitignore`의 `.local/` 제외 규칙을 먼저 확인했다. 기존 임시 폴더의 텍스트 증거39개(검사 로그·상태/범위·지문·소스 보존본)를 개인키/JWT/Bearer/비밀값 대입·자격증명 URL/서명 URL·연락처 형태로 검사하고 출처/내용을 대조했다. 민감정보·토큰·서명 URL·실제 환자 자료 발견0. 전화번호 형태 후보3개는 모두 SHA-256 지문 일부였고 URL은 쿼리/자격증명 없는 Vitest·Rolldown 문서 링크였다. 검사한39개를 `.local/ui-task23/stage3/`로 복사해 원본과 SHA-256 일치, 디렉터리0700·파일0600을 확인했다. 기존 임시 원본은 보존하고 문서의 활성 로그 참조를 새 위치로 바꿨다. 이번 보완 로그는 처음부터 같은 디렉터리의 `supplement-*`에0600으로 기록한다. 이전 검사 파일을 덮어쓰지 않았다. 상세 목록은 `supplement-log-migration.json`이다. 다른 기존 `.local` 하위 디렉터리/자료는 읽거나 바꾸지 않았다.

**이번 Codex 직접 검사**(보완 전998/2,200, Claude998 및 서로 중복되는 부분 검사를 합산하지 않음):

| 명령 | 결과 | 로그(.local/ui-task23/stage3/) |
| --- | --- | --- |
| `npm test --workspace @outfoot/web -- src/app/modalStack.test.ts src/components/ui src/components/lists src/components/consultations src/components/patients src/components/questionnaire src/components/media src/components/work src/components/admin src/pages/QuestionnairePage.test.ts src/pages/PreviewPages.test.ts src/app/uiCopy.test.ts` | 41파일1,001건 통과·종료0 | supplement-related.log |
| `npm test` | 2,203건 통과·종료0(웹73파일1,315건 포함) | supplement-full-test-authorized.log |
| `npm run typecheck` | 전체 통과·종료0 | supplement-typecheck.log |
| `npm run lint -- --max-warnings=0` | 전체 경고0·종료0 | supplement-lint.log |
| `npm run build` | 기존 웹/번들 검사 통과·종료0 | supplement-build.log |
| `npm run web:build-node` | Node 웹/번들 검사 통과·종료0 | supplement-web-build-node.log |
| `git diff --check`·새 파일 공백·범위/권한 대조 | 공백 통과·미추적0(새 코드 파일 검사 대상 없음)·범위 밖0·0700/0600 | supplement-whitespace.log / supplement-scope.json |

전체2,203 = API50 + 웹1,315 + Worker5 + api-core393 + contracts147 + questionnaire34 + adapters32 + Auth PoC5 + storage-local3 + scripts155 + DB 도구49 + container 도구15. 최초 전체 검사(`supplement-full-test.log`)는 테스트 소유 임시 HTTP listen EPERM으로 API30/어댑터15건이 차단되고 scripts 단계가 실행되지 않았다. 권한 절차 후 같은 명령으로 재실행해 통과했다. 제품 실패/실제 DB 또는 기존 서버 조작과 구분한다. 두 빌드의 기존500kB 청크 경고는 유지한다. 서버·공유 계약 변경이 없어 functions:check는 생략했다.

**사용자 결정6건:** [4·5단계 착수 전 사용자 결정 · 2026-11-06](2026-11-05-remaining-work-plan.md#45단계-착수-전-사용자-결정--2026-11-06)에 사용자 표를 그대로 기록했다. 독립 검수 환경은 사용자 결정, 기존 M06A 인증서 갱신은 미채택이다. 기준선 archive/npm 네트워크 설치와 새 환경의 합성 준비 쓰기는 허용 범위만 기록했다. 기준선이 현재 API와 호환되지 않으면 맞추지 않고 사유와 함께 기준선 캡처를 생략해 현재 화면만 검수한다. N01 현행 유지/O03 고객 확인 대기, 보완 재검토 뒤3단계만 커밋, 4단계 종료 뒤5단계 기기/접속/합성 업로드·정리 승인을 기록했다. 업무/임상 정책 결정이 아니어서 docs/02_DECISIONS.md와 질문 정의는 변경하지 않았다.

**범위/다음:** 이번 직접 보완은 웹6파일(PublicQuestionnaire.vue/test.ts, ConsultationListPanel.vue/ConsultationsPage.test.ts, PatientDetailPanel.vue/PatientsPage.test.ts)과 기존 변경 문서 안에서만 수행했다. 전체 미커밋 범위는30파일(웹20/문서10), 신규/삭제/스테이징0을 유지한다. 승인된 Git 제외 증거 디렉터리는 별도다. 서버/계약/SQL/정책/정의/의존성·T18A 원문은 보존한다. 준비 도구 파일·git archive·설치·합성 자료 생성·환경/브라우저/기기 실행·커밋/푸시·worktree/하위 에이전트는 수행하지 않았다. Task16 실제 SQL4/4 제한과 실제 배치/Safari/inert/키보드/낭독·실제 DB/Auth·4/5단계 미검증은 유지한다. 다음은 **이번 보완 Claude 재검토 → 통과 뒤3단계만 커밋(별도 요청) → 독립 UI 검수 대상 준비 도구 작성(별도 요청)**이다.


#### 두 P3 추가 보완 — 2026-11-06

**두 P3 추가 보완·관련 검증 완료 / 해당 diff Claude 확인 대기. Task23 전체 DONE 아님.** main/HEAD `4ae1bcd6a0944e02f38e1a2152b22589cdd73003`·기존 수정30파일(웹20/문서10)·신규/삭제/스테이징0 일치를 확인하고 기존 변경/증거를 보존했다. 이번 범위는 P3-A CSS 간격 복원과 P3-B 검사 주체 명시뿐이다.

사용자 전달 Claude 최신 판정(2026-11-06 09:05 UTC)은 재검토 통과(P1/P2 없음)이며 기존 P12/목록 보완·로그39파일 이전·사용자 결정6건이 적합했다. Claude 직접 diff --check·관련13파일474건·웹 typecheck·기존 보완 웹6파일 eslint 통과는 **아래 새 수정 전 증거**다. 기존 Codex 관련1,001/전체2,203과 합산하거나 새 수정 후 검사로 쓰지 않는다.

- **P3-A:** PublicQuestionnaire의 일반 문항 직계 div.form-stack은 공통16px gap을 적용받아 기존 question-card의12px과 달랐다. `global.css`에 `.question-card > .form-stack { gap: var(--space-3); }` 한 줄만 추가했다. 실제 소비 화면2곳과 부품 루트를 정적으로 대조했다. P12 choice-fieldset과 시안의 직계 자식은 선택자에 해당하지 않고 공통 form-stack16px은 유지한다. DOM/폼/제출/권한 로직·테스트는 변경하지 않았다. 07문서와 위 ‘간격 유지’ 설명을 최종 CSS와 맞췄다. 브라우저 실측은 미실행이다.
- **P3-B:** README·15작업 목록·잔여 계획의 기존1,001/2,203건·타입/린트/빌드 검사 문장에 실행 주체 ‘Codex가’를 명시했다. 과거 수치와 사용자 전달 Claude 이력은 불변이다.

**이번 Codex 직접 검사:** 로그는 Git 제외 `.local/ui-task23/stage3/p3-final-*`에 새로 보관한다(0700/0600). 기존 로그·스냅샷을 덮어쓰지 않았다.

| 명령/대조 | 이번 결과 | 새 로그 |
| --- | --- | --- |
| `npm test --workspace @outfoot/web -- src/components/questionnaire src/pages/QuestionnairePage.test.ts src/components/ui src/components/consultations src/components/patients src/components/lists src/app/uiCopy.test.ts` | 13파일474건 통과·종료0 | p3-final-related.log |
| `npm run typecheck --workspace @outfoot/web` | 통과·종료0 | p3-final-typecheck.log |
| `npm run web:build-node` | CSS 빌드/번들 검사 통과·종료0; 기존500kB 경고 유지 | p3-final-web-build-node.log |
| 정적 CSS/DOM 계약·`git diff --check`·시작점 대비 범위/증거 보존 | CSS 한 줄, 허용6파일만 변경; 기존 증거58파일 보존 | p3-final-css-contract.log / p3-final-whitespace.log / p3-final-scope.json |

전체 npm test·전체 서버 검사·전체 lint·기존 웹 build는 이번에 반복하지 않았다. 서버/계약이 불변이므로 functions:check도 생략했다. 새 테스트 파일/검사 수 확대는 없다. 이번 작은 diff는 `p3-final-diff.patch`, 시작점은 `p3-final-before.json`으로 분리했다. 전체 미커밋은 global.css가 더해진31파일(웹21/문서10), 신규/삭제/스테이징0이며 범위 밖 변경0이다. 실제 배치·낭독·4/5단계 실환경 검증은 미실행이고 기존 미검증 한계를 유지한다. 커밋/푸시·환경/기기 조작·후속 작업은 하지 않았으며 다음은 이 diff의 Claude 확인만이다.

---

## 실행 순서와 의존 관계

```text
Task 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16 → 17 → 18 → 19 → 20 → 21 → 22 → 23
         (1~7: 공통 기반·즉시 수정)  (8~10: 작업 공간 틀)  (11~15: 단계 화면)  (16~19: 작업함·QR·홈·목록)  (20: 환자)  (21~22: 관리자)
```

- Task 2·3·4는 단독으로도 배포 가치가 있는 안전·실수 방지 수정입니다.
- Task 4는 공통 모달 층(`modalStack`)을 만들고 기존 `UiDialog`와 그 소비 테스트를 옮깁니다(R1·R7). Task 4가 끝날 때 웹 테스트 전체가 기대값 변경 없이 통과해야 Task 5로 넘어가며, Task 7·10·13·15·17·22는 이 층과 하네스(`appRoot`·`bodyGet`·`bodyFind`·`bodyButton`)를 그대로 씁니다.
- Task 6의 그룹 부품 `id`·`clearable`(R5·R6)은 Task 12(방문)·Task 20(환자)이 소비합니다. Task 2의 `workSafetyBadge`(R4)는 Task 10의 정보 줄·요약 패널이 소비합니다.
- 서버 변경은 Task 9·16·21뿐이며 SQL 추가는 Task 16(기존 원본 `supabase/functions/api/database.ts` 확장)뿐입니다. 감사 기록(Task 22)은 기존 계약만 씁니다. Task 5는 Node 웹 빌드 설정(`vite.node.config.ts`)에 공개 표시값 하나를 더하며, **예외로 서버 쪽 문구 1건**을 바꿉니다(U5·V3-A): `packages/api-core/src/modules/ai/input.ts`의 합성 초안 문구 ‘상담 내용을 직원이 검토 중입니다’ → ‘상담 내용을 시술자가 검토 중입니다’와, 이 문구를 고정한 테스트의 기대값 갱신에 한정합니다. 새로 만드는 합성 결과에만 적용되고 이미 저장된 AI 원본·결과·입력 해시·확정본은 수정하지 않습니다. 서버 계약·권한·업무 규칙·SQL은 추가하거나 바꾸지 않으며, Task 9·16·21의 책임과 Node 웹 빌드 설정 변경은 그대로입니다.
- Task 17은 새 패키지가 필요해 Step 1의 라이선스 확인이 막히면 QR 대신 ‘주소 복사’ 버튼으로 축소하고 사용자 결정을 받습니다.


### Task23 방문 높이·모달 후속 실행 · 2026-11-09

같은 A의1440px 높이7,734→5,814px, 기존 항목·상태·정정 임시값/주의 규칙 보존. 목표3,000~3,500px은 미달이므로 추가 접힘/단계 분리 또는 목표 조정의 UX 결정 전 전체 완료로 표시하지 않는다. 인라인 계정 확인 초점 보완5회귀, 실제 이탈/일반 삭제/409/처리 중·결과 불명과 별도 하네스 역순 표시를 확인했다. C DELETE3건 서버 미전송·버전/미삭제/감사 확인, A/B 보존. 전체2,287건. 파일0건으로 파일 삭제 화면은 미검증이며 소수 경계·전체 접근성·Safari·실기기/합성 업로드 기준도 남는다. [후속 실행 상세](../37_UI_REVIEW_LOCAL.md#방문-높이모달-후속-검수--2026-11-09).
