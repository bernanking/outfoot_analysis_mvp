-- Repair local first application as well as assert ACL under the actual owner.
-- Supabase postgres is not a superuser; revoke/grant after ownership transfer
-- requires assuming the dedicated owner, then dropping the temporary membership.
grant outfoot_auth_audit_owner to postgres;
set local role outfoot_auth_audit_owner;
revoke all on function public.hook_password_verification_attempt(jsonb) from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
grant execute on function public.hook_password_verification_attempt(jsonb) to supabase_auth_admin;
reset role;
revoke outfoot_auth_audit_owner from postgres;
