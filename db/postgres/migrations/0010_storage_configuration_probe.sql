-- Read-only exact configuration check; no bucket listing or health-time object write.
create function file_storage.configuration_matches(p_id text,p_bucket text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from file_storage.configurations where id=p_id and provider='S3' and final_bucket=p_bucket)
$$;
revoke all on function file_storage.configuration_matches(text,text) from public;
grant execute on function file_storage.configuration_matches(text,text) to outfoot_storage_verifier;
