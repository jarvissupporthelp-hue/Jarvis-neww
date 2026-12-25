-- Extend the existing, owner-only quota snapshot without changing the 50/day policy.
-- A UTC calendar week contains seven daily allowances, so its maximum is 350.
-- Token counts are provider-reported consumption, not a separate token ceiling.
create or replace function jarvis_private.get_chat_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  week_start date := date_trunc('week', now() at time zone 'UTC')::date;
  daily_limit integer := 50;
  usage jarvis_private.chat_daily_usage;
  week_used bigint;
  week_input bigint;
  week_output bigint;
  week_reported bigint;
begin
  perform 1 from public.memberships
    where user_id = caller and role = 'student' and status = 'active';
  if not found then raise insufficient_privilege; end if;
  select * into usage from jarvis_private.chat_daily_usage
    where student_id = caller and usage_day = today;
  select coalesce(sum(attempts), 0), coalesce(sum(input_tokens), 0),
         coalesce(sum(output_tokens), 0), coalesce(sum(token_reported_attempts), 0)
    into week_used, week_input, week_output, week_reported
    from jarvis_private.chat_daily_usage
    where student_id = caller and usage_day between week_start and today;
  return jsonb_build_object(
    'limit', daily_limit, 'used', coalesce(usage.attempts, 0),
    'remaining', daily_limit - coalesce(usage.attempts, 0),
    'inputTokens', coalesce(usage.input_tokens, 0),
    'outputTokens', coalesce(usage.output_tokens, 0),
    'tokenReportedAttempts', coalesce(usage.token_reported_attempts, 0),
    'resetsAt', (today + 1)::text || 'T00:00:00Z',
    'weekly', jsonb_build_object(
      'limit', daily_limit * 7, 'used', week_used,
      'remaining', daily_limit * 7 - week_used,
      'inputTokens', week_input, 'outputTokens', week_output,
      'tokenReportedAttempts', week_reported,
      'resetsAt', (week_start + 7)::text || 'T00:00:00Z'
    )
  );
end;
$$;
