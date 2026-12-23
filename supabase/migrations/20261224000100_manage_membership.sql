-- Serialise privileged changes. A different active administrator must remain in control.
create function jarvis_private.manage_membership(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target uuid := (p_data->>'id')::uuid;
  prior public.memberships%rowtype;
  result public.memberships%rowtype;
  new_role public.membership_role;
  new_group uuid;
begin
  if actor is null or target is null or actor = target or auth.jwt()->>'aal' is distinct from 'aal2'
    or not exists (select 1 from public.memberships where user_id=actor and role='admin' and status='active')
  then raise insufficient_privilege; end if;
  perform pg_catalog.pg_advisory_xact_lock(191537, 24);
  perform 1 from public.memberships where user_id=actor and role='admin' and status='active' for update;
  if not found then raise insufficient_privilege; end if;
  select * into prior from public.memberships where user_id=target for update;
  if not found or prior.role::text is distinct from p_data->>'expectedRole'
    or prior.status::text is distinct from p_data->>'expectedStatus' then
    raise sqlstate 'PT409' using message='Account changed. Refresh before editing.';
  end if;
  if p_action='user_role' then
    new_role := (p_data->>'role')::public.membership_role;
    if prior.status <> 'active' or new_role is null or new_role=prior.role
      or new_role not in ('admin','student','lecturer') then raise invalid_parameter_value; end if;
    if exists (select 1 from public.enrollments where student_id=target)
       or exists (select 1 from public.lecturer_assignments where lecturer_id=target) then
      raise sqlstate 'PT409' using message='Remove existing course assignments before changing roles.';
    end if;
    if new_role='student' then
      new_group := (p_data->>'groupId')::uuid;
      if new_group is null then raise invalid_parameter_value; end if;
    end if;
    update public.memberships set role=new_role, student_group_id=new_group
      where user_id=target returning * into result;
  elsif p_action='admin_status' and prior.role='admin' and prior.status in ('active','disabled')
      and p_data->>'status' in ('active','disabled') and prior.status::text <> p_data->>'status' then
    update public.memberships set status=(p_data->>'status')::public.membership_status
      where user_id=target returning * into result;
  else raise invalid_parameter_value;
  end if;
  insert into jarvis_private.admin_audit(actor_id,action,resource_id,details)
    values(actor,p_action || ':' || prior.role::text || '/' || prior.status::text || ' -> ' ||
      result.role::text || '/' || result.status::text,target,
      jsonb_build_object('before',to_jsonb(prior),'after',to_jsonb(result)));
  return jsonb_build_object('id',target);
end;
$$;
revoke all on function jarvis_private.manage_membership(text,jsonb) from public, anon;
grant execute on function jarvis_private.manage_membership(text,jsonb) to authenticated;
create function public.manage_membership(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select jarvis_private.manage_membership(p_action,p_data);
$$;
revoke all on function public.manage_membership(text,jsonb) from public, anon;
grant execute on function public.manage_membership(text,jsonb) to authenticated;
