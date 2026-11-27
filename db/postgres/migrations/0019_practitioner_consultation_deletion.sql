-- Expand the existing delete operation while preserving its locks, audit and replay.
-- The Node and legacy Supabase functions differ in their audit and login branches.
do $migration$
declare
  definition text := pg_get_functiondef('public.admin_records(uuid,uuid,text,jsonb,uuid,text)'::regprocedure);
  original text[] := array[
    $fragment$if u.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403'; end if;$fragment$,
    $fragment$return prior.response||jsonb_build_object('replayed',true);$fragment$,
    $fragment$if not found then raise exception 'NOT_FOUND' using errcode='PT404'; end if;
 if operation='history' then$fragment$
  ];
  replacement text[] := array[
    $fragment$if u.role<>'ADMIN' and (u.role<>'PRACTITIONER' or operation is distinct from 'delete') then
  raise exception 'FORBIDDEN' using errcode='PT403';
 end if;$fragment$,
    $fragment$if u.role='ADMIN' then return prior.response||jsonb_build_object('replayed',true); end if;$fragment$,
    $fragment$if not found then raise exception 'NOT_FOUND' using errcode='PT404'; end if;
 if u.role='PRACTITIONER' then
  if c.practitioner_id is distinct from actor then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
  if c.status='FINALIZED' then raise exception 'INVALID_STATE' using errcode='PT409'; end if;
  if prior.idempotency_key is not null then return prior.response||jsonb_build_object('replayed',true); end if;
 end if;
 if operation='history' then$fragment$
  ];
begin
  for i in 1..cardinality(original) loop
    if length(definition)-length(replace(definition,original[i],''))<>length(original[i]) then
      raise exception 'T16 consultation deletion migration mismatch (fragment %)', i;
    end if;
    definition:=replace(definition,original[i],replacement[i]);
  end loop;
  execute definition;
end $migration$;
