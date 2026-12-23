-- Run against a migrated database with a student group.
begin;
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); g uuid; d jsonb;
begin
  select id into strict g from public.student_groups limit 1;
  insert into auth.users(id,email) values(a,a||'@example.invalid'),(b,b||'@example.invalid');
  insert into public.profiles(id,display_name) values(a,'Test admin'),(b,'Test lecturer');
  insert into public.memberships(user_id,role,status) values(a,'admin','active'),(b,'lecturer','active');
  d:=jsonb_build_object('id',b,'expectedRole','lecturer','expectedStatus','active','role','admin');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'aal','aal1')::text,true);
  begin perform public.manage_membership('user_role',d); raise exception 'MFA'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'aal','aal2')::text,true);
  begin perform public.manage_membership('user_role',d||jsonb_build_object('id',a,'expectedRole','admin','role','lecturer')); raise exception 'role'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'aal','aal2')::text,true);
  begin perform public.manage_membership('user_role',d||jsonb_build_object('id',a,'expectedRole','admin','role','lecturer')); raise exception 'self'; exception when insufficient_privilege then null; end;
  perform public.manage_membership('user_role',d);
  begin perform public.manage_membership('user_role',d); raise exception 'stale'; exception when sqlstate 'PT409' then null; end;
  d:=d||'{"expectedRole":"admin","role":"student","status":"disabled"}';
  perform public.manage_membership('admin_status',d);
  perform public.manage_membership('admin_status',d||'{"expectedStatus":"disabled","status":"active"}');
  begin perform public.manage_membership('user_role',d); raise exception 'missing group'; exception when invalid_parameter_value then null; end;
  perform public.manage_membership('user_role',d||jsonb_build_object('groupId',g));
  if not exists(select from public.memberships where user_id=b and role='student' and student_group_id=g)
    or (select count(*) from jarvis_private.admin_audit where actor_id=a)<>4 then raise exception 'audit'; end if;
end;
$test$;
rollback;
