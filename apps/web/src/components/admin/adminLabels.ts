// 직원 화면 표시용. API 식별자는 그대로 유지합니다.
const labels:Record<string,string>={
 reason:'사유',collectedAt:'수집시각',PASSWORD_MISMATCH:'비밀번호 불일치',
 STAFF:'시술자·관리자',QUESTIONNAIRE_LINK:'환자(질문지 링크)',INTERNAL:'내부 실행기',AUTH:'인증 서버',UNVERIFIED:'행위자 미확인',UNKNOWN:'미확인',
 APP_USER:'사용자 계정',PATIENT:'환자',CONSULTATION:'상담',QUESTIONNAIRE_SUBMISSION:'환자 제출',MEDIA_ASSET:'파일',AI_JOB:'AI 작업',FOOTPRINT_JOB:'발도장 작업',
 SUCCEEDED:'성공',FAILED:'실패',OUTCOME_UNKNOWN:'결과 불명',REQUESTED:'요청 접수',
 INTAKE:'접수',QUESTIONNAIRE:'사전질문',IN_VISIT:'방문상담',ANALYSIS_REVIEW:'분석 검토',FINALIZED:'종결',CARE_PLANNED:'합성 관리 결론',REFER_MEDICAL:'의료기관 우선',ON_HOLD:'보류',
 ACTIVE:'사용 중',INACTIVE:'사용 중지',PENDING:'준비 중',NAIL:'발톱',PAIN_INSOLE:'통증·인솔',
 USER_CREATED:'계정 생성',USER_DEACTIVATED:'계정 사용 중지',USER_REACTIVATED:'계정 재활성',USER_ROLE_CHANGED:'역할 변경',USER_PASSWORD_RESET:'비밀번호 초기화',USER_PASSWORD_CHANGED:'본인 비밀번호 변경',USER_PROVISIONING_CANCELLED:'계정 생성 취소',
 PATIENT_CREATED:'환자 등록',PATIENT_UPDATED:'환자 수정',CONSULTATION_CREATED:'상담 접수',CONSULTATION_REASSIGNED:'담당자 변경',QUESTIONNAIRE_LINK_ISSUED:'질문지 링크 발급',QUESTIONNAIRE_LINK_REVOKED:'질문지 링크 폐기',QUESTIONNAIRE_SUBMITTED:'환자 질문지 제출',
 VISIT_SAVED:'방문 개정 저장',MEDIA_RESERVED:'파일 등록 요청',MEDIA_COMPLETED:'파일 등록 완료',MEDIA_REMOVED:'파일 논리제거',MEDIA_ASSESSED:'파일 품질 개정',FOOTPRINT_SLOT_UPDATED:'발도장 슬롯 개정',
 FOOTPRINT_JOB_REQUESTED:'발도장 분석 요청',FOOTPRINT_JOB_RETRIED:'발도장 수동 재시도',AI_JOB_REQUESTED:'AI 초안 요청',AI_JOB_RETRIED:'AI 수동 재시도',FINAL_REPORT_FINALIZED:'최종본 확정',FINAL_REPORT_REVISED:'최종본 개정',CONSULTATION_DELETED:'상담 논리삭제',FOOTPRINT_JOB_FINISHED:'발도장 실행 종결',AI_JOB_FINISHED:'AI 실행 종결',LOGIN_SUCCEEDED:'로그인 성공',LOGIN_FAILED:'로그인 실패'
};
export const adminLabel=(value:string)=>labels[value]??value;
