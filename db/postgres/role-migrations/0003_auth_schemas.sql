-- Bootstrap prepares only these named schemas; owner gets no database-wide CREATE grant.
create schema staff_auth authorization outfoot_owner;
create schema staff_auth_audit authorization outfoot_owner;
revoke all on schema staff_auth,staff_auth_audit from public;
