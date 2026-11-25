-- Address changes use the existing patient permission and version checks.
grant update (address_encrypted) on public.patients to outfoot_api;
