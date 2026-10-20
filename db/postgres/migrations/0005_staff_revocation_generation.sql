-- A credential attempt begun before disable/reactivate or remapping must also
-- be invalidated; deleting only already-issued sessions leaves that race open.
create or replace function staff_auth.revoke_on_change() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_table_schema='public' then
  if new.status is distinct from old.status or new.auth_user_id is distinct from old.auth_user_id or new.login_id is distinct from old.login_id then
   update staff_auth."user" set "authVersion"="authVersion"+1
    where id=old.auth_user_id or id=new.auth_user_id;
   delete from staff_auth.session where "userId"=old.auth_user_id or "userId"=new.auth_user_id;
  end if;
 elsif tg_table_name='account' then
  if new.password is distinct from old.password then delete from staff_auth.session where "userId"=new."userId";end if;
 else
  if new.banned is distinct from old.banned or new.username is distinct from old.username then delete from staff_auth.session where "userId"=new.id;end if;
 end if;
 return new;
end$$;
