// One SQL source for Node and Deno. These legacy-location files contain only
// PostgreSQL queries + neutral contracts, no Deno globals or environment reads.
// Keep the original implementation intact during transition; do not fork business SQL.
export { withApiRole, createPostgresStaffDirectory, createPostgresAccountStore, createPostgresPatientStore,
 createPostgresConsultationStore, createPostgresPublicQuestionnaireStore, createPostgresVisitStore } from '../../../../supabase/functions/api/database.ts';
export { createPostgresMediaStore } from '../../../../supabase/functions/api/mediaDatabase.ts';
export { createPostgresFootprintJobStore } from '../../../../supabase/functions/api/footprintDatabase.ts';
export { createPostgresAiJobStore } from '../../../../supabase/functions/api/aiDatabase.ts';
export { createPostgresFinalReportStore } from '../../../../supabase/functions/api/finalReportDatabase.ts';
export { createPostgresAdminRecordsStore } from '../../../../supabase/functions/api/adminRecordsDatabase.ts';
// No Worker/invocation factory, Supabase AuthAdmin/Storage or old privileged pool export.
export { createPostgresCareAnalysisStore } from './care-analysis.ts';
