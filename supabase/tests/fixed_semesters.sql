begin;
-- Use an isolated future academic year; never overwrite an imported term.
insert into public.semesters(code,name,starts_on,ends_on)
values ('FIXTURE-2090','Imported term','2090-09-10','2091-01-25');
select jarvis_private.ensure_fixed_semesters('2090-12-24');
select jarvis_private.ensure_fixed_semesters('2091-01-20');

do $$
begin
  if (select count(*) from public.semesters where code like 'UFAR-209%') <> 3 then
    raise exception 'Expected one retained and three generated terms';
  end if;
  if not exists(select 1 from public.semesters where code='FIXTURE-2090' and starts_on='2090-09-10' and ends_on='2091-01-25') then
    raise exception 'Existing official term changed';
  end if;
  if exists(select 1 from public.semesters where code like 'UFAR-209%' and
    (extract(month from starts_on) not in (2,9) or extract(month from ends_on) not in (1,6))) then
    raise exception 'Generated term includes summer or invalid boundaries';
  end if;
  if has_function_privilege('authenticated','jarvis_private.ensure_fixed_semesters(date)','execute') then
    raise exception 'Authenticated users can generate arbitrary years';
  end if;
  if has_table_privilege('authenticated','public.semesters','insert,update,delete') then
    raise exception 'Authenticated users can directly alter semesters';
  end if;
end $$;
rollback;
