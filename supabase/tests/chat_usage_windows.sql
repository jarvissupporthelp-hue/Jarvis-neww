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
-- Carry forward existing reported usage without counting another student or prior week.
insert into jarvis_private.chat_daily_usage
(student_id,usage_day,attempts,input_tokens,output_tokens,token_reported_attempts) values
('00000000-0000-4000-8000-000000000191',(now() at time zone 'UTC')::date,50,100,50,1),
('00000000-0000-4000-8000-000000000191',date_trunc('week',now() at time zone 'UTC')::date-1,20,999,999,20),
('00000000-0000-4000-8000-000000000192',(now() at time zone 'UTC')::date,3,300,150,3);
insert into jarvis_private.chat_daily_usage
(student_id,usage_day,attempts,input_tokens,output_tokens,token_reported_attempts)
select '00000000-0000-4000-8000-000000000191'::uuid,date_trunc('week',now() at time zone 'UTC')::date,10,500,250,10
where date_trunc('week',now() at time zone 'UTC')::date < (now() at time zone 'UTC')::date;

set local role authenticated;
do $$
declare snapshot jsonb; total bigint := case when date_trunc('week',now() at time zone 'UTC')::date = (now() at time zone 'UTC')::date then 150 else 900 end;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000191',true);
  snapshot := public.get_chat_token_usage();
  if (snapshot->>'remaining')::integer <> 249850 or (snapshot->>'limit')::integer <> 250000
     or (snapshot->'weekly'->>'limit')::integer <> 1000000
     or (snapshot->'weekly'->>'used')::bigint <> total
     or (snapshot->'weekly'->>'remaining')::bigint <> 1000000-total
     or (snapshot->'weekly'->>'resetsAt') <> ((date_trunc('week',now() at time zone 'UTC')::date+7)::text || 'T00:00:00Z')
  then raise exception 'Incorrect starting token allowance: %',snapshot; end if;
  begin
    perform public.reserve_chat_tokens(auth.uid(),gen_random_uuid(),100);
    raise exception 'Browser could mutate quota';
  exception when insufficient_privilege then null; end;
  begin
    perform public.settle_chat_tokens(auth.uid(),gen_random_uuid(),0,0,false,true);
    raise exception 'Browser could release quota';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000192',true);
  snapshot := public.get_chat_token_usage();
  if (snapshot->'weekly'->>'used')::integer <> 450 or (snapshot->'weekly'->>'inputTokens')::integer <> 300
  then raise exception 'Another student received foreign usage'; end if;
end $$;
reset role;

set local role service_role;
do $$
declare owner_id uuid := '00000000-0000-4000-8000-000000000191'; other_id uuid := '00000000-0000-4000-8000-000000000192'; request uuid := gen_random_uuid(); second uuid := gen_random_uuid(); short_request uuid;
begin
  -- The old 50-message limit is already exhausted, but tokens are available.
  if public.reserve_chat_tokens(owner_id,request,1000) <> 'reserved' then raise exception '51st request blocked by legacy message limit'; end if;
  if public.reserve_chat_tokens(owner_id,request,1000) <> 'duplicate' then raise exception 'Duplicate reservation accepted'; end if;
  if public.reserve_chat_tokens(owner_id,second,249000) <> 'daily' then raise exception 'Concurrent reservation exceeded daily remaining'; end if;
  if public.settle_chat_tokens(other_id,request,5,5,false,false) then raise exception 'Cross-student settlement succeeded'; end if;
  if not public.settle_chat_tokens(owner_id,request,100,50,false,false) or not public.settle_chat_tokens(owner_id,request,100,50,false,false)
  then raise exception 'Actual settlement or idempotent retry failed'; end if;
  if public.settle_chat_tokens(owner_id,request,0,0,false,true) then raise exception 'Settled usage refunded'; end if;
  if public.reserve_chat_tokens(owner_id,second,1000) <> 'reserved' or not public.settle_chat_tokens(owner_id,second,0,0,false,true)
  then raise exception 'Failed provider reservation did not release'; end if;
  for i in 1..51 loop
    short_request := gen_random_uuid();
    if public.reserve_chat_tokens(owner_id,short_request,10) <> 'reserved' or not public.settle_chat_tokens(owner_id,short_request,1,1,true,false)
    then raise exception 'Token allowance incorrectly counts messages'; end if;
  end loop;
end $$;
reset role;

-- A crashed model worker cannot keep opening fresh requests without accounting
-- for the uncertain provider call. Active and expired holds count differently.
insert into jarvis_private.chat_token_requests(request_id,student_id,usage_day,reserved_tokens,expires_at)
values(gen_random_uuid(),'00000000-0000-4000-8000-000000000191',(now() at time zone 'UTC')::date,1000,now()-interval '1 minute'),
      (gen_random_uuid(),'00000000-0000-4000-8000-000000000191',(now() at time zone 'UTC')::date,500,now()+interval '1 minute');
set local role authenticated;
do $$
declare snapshot jsonb;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000191',true);
  snapshot := public.get_chat_token_usage();
  if (snapshot->>'used')::integer <> 1402 or (snapshot->>'pendingTokens')::integer <> 500
     or (snapshot->>'remaining')::integer <> 248098 or (snapshot->>'estimatedTokens')::integer <> 1102
     or (snapshot->>'unclassifiedTokens')::integer <> 1000
     or (snapshot->>'inputTokens')::integer <> 251 or (snapshot->>'outputTokens')::integer <> 151
  then raise exception 'Incorrect settlement/pending/expiry counters: %',snapshot; end if;
end $$;
reset role;

-- A weekly allowance must deny independently of remaining daily tokens.
-- Seed an over-limit provider report to exercise the defensive weekly gate
-- on any day of the week, including Monday.
insert into jarvis_private.chat_token_requests(request_id,student_id,usage_day,reserved_tokens,expires_at,state,input_tokens,output_tokens)
values(gen_random_uuid(),'00000000-0000-4000-8000-000000000191',date_trunc('week',now() at time zone 'UTC')::date,1000,now(),'settled',999900,100);
set local role service_role;
do $$ begin
  if public.reserve_chat_tokens('00000000-0000-4000-8000-000000000191',gen_random_uuid(),1) <> 'weekly'
  then raise exception 'Weekly token gate failed'; end if;
end $$;
reset role;
update public.memberships set status='disabled' where user_id='00000000-0000-4000-8000-000000000191';
set local role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000191',true);
  begin
    perform public.get_chat_token_usage();
    raise exception 'Disabled student received usage';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
