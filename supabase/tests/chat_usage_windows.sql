begin;
insert into auth.users (id,email) values
  ('00000000-0000-4000-8000-000000000191','quota-owner@example.test'),
  ('00000000-0000-4000-8000-000000000192','quota-other@example.test');
insert into public.profiles (id,display_name) values
  ('00000000-0000-4000-8000-000000000191','Quota owner'),
  ('00000000-0000-4000-8000-000000000192','Quota other');
insert into public.memberships (user_id,role,status,student_group_id)
select p.id,'student','active',g.id from public.profiles p cross join public.student_groups g
where p.id in ('00000000-0000-4000-8000-000000000191','00000000-0000-4000-8000-000000000192')
and g.code='DEMO-IMA-Y2';

-- Prior week and other user data must never enter the weekly totals.
insert into jarvis_private.chat_daily_usage
(student_id,usage_day,attempts,input_tokens,output_tokens,token_reported_attempts) values
('00000000-0000-4000-8000-000000000191',(now() at time zone 'UTC')::date,2,100,50,1),
('00000000-0000-4000-8000-000000000191',date_trunc('week',now() at time zone 'UTC')::date-1,20,999,999,20),
('00000000-0000-4000-8000-000000000192',(now() at time zone 'UTC')::date,3,300,150,3);
insert into jarvis_private.chat_daily_usage
(student_id,usage_day,attempts,input_tokens,output_tokens,token_reported_attempts)
select '00000000-0000-4000-8000-000000000191'::uuid,date_trunc('week',now() at time zone 'UTC')::date,10,500,250,10
where date_trunc('week',now() at time zone 'UTC')::date < (now() at time zone 'UTC')::date;

set local role authenticated;
do $$
declare
  snapshot jsonb;
  total integer := case when date_trunc('week',now() at time zone 'UTC')::date = (now() at time zone 'UTC')::date then 2 else 12 end;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000191',true);
  snapshot := public.get_chat_usage();
  if (snapshot->>'remaining')::integer <> 48
     or (snapshot->'weekly'->>'limit')::integer <> 350
     or (snapshot->'weekly'->>'used')::integer <> total
     or (snapshot->'weekly'->>'remaining')::integer <> 350-total
     or (snapshot->'weekly'->>'inputTokens')::integer <> (case when total=2 then 100 else 600 end)
     or (snapshot->'weekly'->>'outputTokens')::integer <> (case when total=2 then 50 else 300 end)
     or (snapshot->'weekly'->>'tokenReportedAttempts')::integer <> total-1
     or (snapshot->'weekly'->>'resetsAt') <> ((date_trunc('week',now() at time zone 'UTC')::date+7)::text || 'T00:00:00Z')
  then raise exception 'Incorrect usage windows: %',snapshot; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000192',true);
  snapshot := public.get_chat_usage();
  if (snapshot->'weekly'->>'used')::integer <> 3 or (snapshot->'weekly'->>'inputTokens')::integer <> 300
  then raise exception 'Another student received foreign usage'; end if;
end $$;
reset role;
update public.memberships set status='disabled' where user_id='00000000-0000-4000-8000-000000000191';
set local role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000191',true);
  begin
    perform public.get_chat_usage();
    raise exception 'Disabled student received usage';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
