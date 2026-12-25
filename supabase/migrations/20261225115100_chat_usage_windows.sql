-- Token-based student allowance. Preserve the old message quota RPCs during rollout;
-- older application instances can finish their requests. The new chat route uses
-- only this service-authorized ledger. Previously reported tokens are carried forward.
create table jarvis_private.chat_token_requests (
  request_id uuid primary key,
  student_id uuid not null references public.memberships(user_id) on delete cascade,
  usage_day date not null,
  reserved_tokens integer not null check (reserved_tokens between 1 and 250000),
  expires_at timestamptz not null,
  state text not null default 'reserved' check (state in ('reserved','settled','released')),
  input_tokens integer not null default 0 check (input_tokens between 0 and 1000000),
  output_tokens integer not null default 0 check (output_tokens between 0 and 1000000),
  estimated boolean not null default false,
  check (state = 'settled' or (input_tokens = 0 and output_tokens = 0 and not estimated))
);
create index chat_token_requests_student_day_idx on jarvis_private.chat_token_requests(student_id, usage_day);
alter table jarvis_private.chat_token_requests enable row level security;
revoke all on jarvis_private.chat_token_requests from public, anon, authenticated;

-- Only the owning security-definer functions below call this internal helper.
create function jarvis_private.chat_token_window(p_student uuid, p_from date, p_end date, p_limit integer)
returns jsonb language sql volatile set search_path = '' as $$
  with legacy as (
    select coalesce(sum(input_tokens::bigint),0) as inputs,
           coalesce(sum(output_tokens::bigint),0) as outputs
    from jarvis_private.chat_daily_usage
    where student_id=p_student and usage_day>=p_from and usage_day<p_end
  ), current_usage as (
    select coalesce(sum(input_tokens::bigint) filter (where state='settled'),0) as inputs,
           coalesce(sum(output_tokens::bigint) filter (where state='settled'),0) as outputs,
           coalesce(sum((input_tokens::bigint+output_tokens) ) filter (where state='settled' and estimated),0) as estimates,
           coalesce(sum(reserved_tokens::bigint) filter (where state='reserved' and expires_at<=now()),0) as expired,
           coalesce(sum(reserved_tokens::bigint) filter (where state='reserved' and expires_at>now()),0) as pending
    from jarvis_private.chat_token_requests
    where student_id=p_student and usage_day>=p_from and usage_day<p_end
  ), totals as (
    select l.inputs+c.inputs as inputs, l.outputs+c.outputs as outputs,
      c.estimates+c.expired as estimates, c.expired, c.pending
    from legacy l cross join current_usage c
  )
  select jsonb_build_object(
    'limit',p_limit,'used',inputs+outputs+expired,
    'remaining',greatest(0,p_limit-inputs-outputs-expired-pending),
    'inputTokens',inputs,'outputTokens',outputs,'estimatedTokens',estimates,
    'pendingTokens',pending,'unclassifiedTokens',expired,
    'resetsAt',p_end::text || 'T00:00:00Z'
  ) from totals;
$$;
revoke execute on function jarvis_private.chat_token_window(uuid,date,date,integer) from public, anon, authenticated, service_role;

create function jarvis_private.get_chat_token_usage()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  week_start date := date_trunc('week', now() at time zone 'UTC')::date;
begin
  perform 1 from public.memberships where user_id=caller and role='student' and status='active';
  if not found then raise insufficient_privilege; end if;
  return jarvis_private.chat_token_window(caller,today,today+1,250000)
    || jsonb_build_object('weekly',jarvis_private.chat_token_window(caller,week_start,week_start+7,1000000));
end;
$$;
revoke execute on function jarvis_private.get_chat_token_usage() from public, anon, authenticated;
grant execute on function jarvis_private.get_chat_token_usage() to authenticated;
create function public.get_chat_token_usage() returns jsonb language sql volatile security invoker set search_path = '' as $$
  select jarvis_private.get_chat_token_usage();
$$;
revoke execute on function public.get_chat_token_usage() from public, anon, authenticated;
grant execute on function public.get_chat_token_usage() to authenticated;

-- Serialize reservations for the same student. No provider call can be made
-- before a successful reservation for both allowance windows.
create function jarvis_private.reserve_chat_tokens(p_student uuid,p_request uuid,p_tokens integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  week_start date := date_trunc('week', now() at time zone 'UTC')::date;
  daily jsonb;
  weekly jsonb;
begin
  if p_student is null or p_request is null or p_tokens is null or p_tokens<1 or p_tokens>250000
    then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_student::text,0));
  perform 1 from public.memberships where user_id=p_student and role='student' and status='active' for share;
  if not found then raise insufficient_privilege; end if;
  if exists(select 1 from jarvis_private.chat_token_requests where request_id=p_request)
    then return 'duplicate'; end if;
  daily := jarvis_private.chat_token_window(p_student,today,today+1,250000);
  weekly := jarvis_private.chat_token_window(p_student,week_start,week_start+7,1000000);
  if (weekly->>'remaining')::bigint < p_tokens then return 'weekly'; end if;
  if (daily->>'remaining')::bigint < p_tokens then return 'daily'; end if;
  insert into jarvis_private.chat_token_requests(request_id,student_id,usage_day,reserved_tokens,expires_at)
    values(p_request,p_student,today,p_tokens,now()+interval '2 minutes');
  return 'reserved';
end;
$$;
revoke execute on function jarvis_private.reserve_chat_tokens(uuid,uuid,integer) from public, anon, authenticated, service_role;
create function public.reserve_chat_tokens(p_student uuid,p_request uuid,p_tokens integer)
returns text language sql security definer set search_path = '' as $$
  select jarvis_private.reserve_chat_tokens(p_student,p_request,p_tokens);
$$;
revoke execute on function public.reserve_chat_tokens(uuid,uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.reserve_chat_tokens(uuid,uuid,integer) to service_role;

-- The service settles actual provider tokens (or a clearly marked fallback)
-- and releases failed requests. Never allow browser callers to refund tokens.
create function jarvis_private.settle_chat_tokens(p_student uuid,p_request uuid,p_input integer,p_output integer,p_estimated boolean,p_release boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_state text;
begin
  if p_student is null or p_request is null or p_input is null or p_output is null or
    p_estimated is null or p_release is null or p_input not between 0 and 1000000 or
    p_output not between 0 and 1000000 or (p_release and (p_input<>0 or p_output<>0 or p_estimated))
    then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_student::text,0));
  target_state := case when p_release then 'released' else 'settled' end;
  update jarvis_private.chat_token_requests
    set state=target_state,input_tokens=p_input,output_tokens=p_output,estimated=p_estimated
    where request_id=p_request and student_id=p_student and state='reserved';
  if found then return true; end if;
  return exists(select 1 from jarvis_private.chat_token_requests
    where request_id=p_request and student_id=p_student and state=target_state
      and input_tokens=p_input and output_tokens=p_output and estimated=p_estimated);
end;
$$;
revoke execute on function jarvis_private.settle_chat_tokens(uuid,uuid,integer,integer,boolean,boolean) from public, anon, authenticated, service_role;
create function public.settle_chat_tokens(p_student uuid,p_request uuid,p_input integer,p_output integer,p_estimated boolean,p_release boolean)
returns boolean language sql security definer set search_path = '' as $$
  select jarvis_private.settle_chat_tokens(p_student,p_request,p_input,p_output,p_estimated,p_release);
$$;
revoke execute on function public.settle_chat_tokens(uuid,uuid,integer,integer,boolean,boolean) from public, anon, authenticated, service_role;
grant execute on function public.settle_chat_tokens(uuid,uuid,integer,integer,boolean,boolean) to service_role;
