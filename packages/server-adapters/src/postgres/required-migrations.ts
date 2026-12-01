/** Bundled SQL contract. Builds verify this list against the source files; runtime never reads SQL. */
export const requiredMigrations:readonly {name:string;sha256:string}[]=[
 {
  "name": "0001_business_baseline.sql",
  "sha256": "eede5e793b74090fc7bb321c04b854649492ba6b308a6efaa809bce989be1175"
 },
 {
  "name": "0002_owner_and_audit_boundary.sql",
  "sha256": "5ba6722c80f58c323e6b10c0d8683c0d500e84eeb59bb6998b05fc0e15a752ca"
 },
 {
  "name": "0003_node_auth.sql",
  "sha256": "3fcfd65f917f6b41517cfa4618d8cc08b0fb6f274a6a746b11fcc53e8e06f6b5"
 },
 {
  "name": "0004_auth_revocation_races.sql",
  "sha256": "9cb273caea9d0fab50f6d6391af7cb835c67bbdc5b6e5f6363659bc8356af3f0"
 },
 {
  "name": "0005_staff_revocation_generation.sql",
  "sha256": "a15b20830f8863386aa5f946c0b80b79bfbe98cdab184b66cac92ed2b0dc847d"
 },
 {
  "name": "0006_account_management.sql",
  "sha256": "a3c9066aff6bba8d5c285c6d16879f51be382a9c746c7571a2c6416b5699239f"
 },
 {
  "name": "0007_admin_auth_records.sql",
  "sha256": "fd81148be68ad5303059f738a6a74a8cc333ecfd34162efe73b8693c161a392b"
 },
 {
  "name": "0008_auth_archive.sql",
  "sha256": "c4918de3d14f5e89debd25f30c317471d6fce8ee246a273028a447f6f47d9c7f"
 },
 {
  "name": "0009_media_locations.sql",
  "sha256": "b54d86ab86e511f0bc2a9e5490ac29d752b3f00e27dba801522dac37a230874e"
 },
 {
  "name": "0010_storage_configuration_probe.sql",
  "sha256": "41d4bd3eeeb1d709d2dcc7369f157ddd476444da29dc6076786750ca72e6d4d8"
 },
 {
  "name": "0011_worker_dispatch_identity.sql",
  "sha256": "d7fbdff832db46afe666c8c75e611cc7bf90cf14c3755b817eddf939809e1419"
 },
 {
  "name": "0012_request_login_audit.sql",
  "sha256": "4c4c3d70bacc65f8a0528384ef4c0c1452eb206851f6b7ecc202c83cf33bc38a"
 },
 {
  "name": "0013_request_login_insert_fence.sql",
  "sha256": "d6816deaf48a30cc62d597eaa3dd17cf44f94b8eb10272335753170637042392"
 },
 {
  "name": "0014_request_login_read_committed.sql",
  "sha256": "cd98ae33789258d7f46d5080ac490f32abe062f08d7068fff0a6566e3b7839a2"
 },
 {
  "name": "0015_staff_temporary_password_change.sql",
  "sha256": "611b9ec6cf682349004a893c0c653535b859b2084b717c69460debca19046e99"
 },
 {
  "name": "0016_patient_address.sql",
  "sha256": "5068f70b1fde4be7c62da527b7e54d6fb4c6a7029f9db224108c1d1b9d0ebf7b"
 },
 {
  "name": "0017_patient_address_update.sql",
  "sha256": "88e010e981cacd355b2c72570947ea68051416429fbbea2c506cea4e7c2252cd"
 },
 {
  "name": "0018_questionnaire_revisions.sql",
  "sha256": "f0e44471139f6bcd07a6658b8ce12d8f9aa7c289963c13201020530e516da8e5"
 },
 {
  "name": "0019_practitioner_consultation_deletion.sql",
  "sha256": "4dfb0560bd745204052e00c28818e075464d38de4d8fa926f2e8f56b8439d8ee"
 },
 {
  "name": "0020_questionnaire_photo_revisions.sql",
  "sha256": "849d8ec7bb2cd226b26b308734125ebbe48ac0d0cca7164bb897fbc9d33b15bf"
 },
 {
  "name": "0021_care_analysis_runs.sql",
  "sha256": "781b91d9605676261af6affb852fbc091e7b8936eb88c54958c4ab80d6d790a2"
 }
];
export function requiredMigrationsMatch(value:readonly {name:string;sha256:string}[]):boolean{
 return value.length===requiredMigrations.length&&requiredMigrations.every((m,i)=>m.name===value[i]?.name&&m.sha256===value[i]?.sha256);
}
