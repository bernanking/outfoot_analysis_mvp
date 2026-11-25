-- Optional registration address. Only authenticated API routes may decrypt it.
alter table public.patients add column address_encrypted bytea
  check (address_encrypted is null or (
    case when octet_length(address_encrypted) between 30 and 8192
      then get_byte(address_encrypted, 0) = 1 else false end
  ));
grant select (address_encrypted), insert (address_encrypted) on public.patients to outfoot_api;
