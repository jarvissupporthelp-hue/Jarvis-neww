create table jarvis_private.library_editors (
  student uuid primary key references public.memberships(user_id) on delete cascade,
  state text not null check(state in ('pending','approved','denied','revoked')),
  reason text not null default '', changed timestamptz not null default now()
);
create table jarvis_private.digital_catalog (
  id text primary key, title text not null, book jsonb, removed boolean not null default false
);
insert into jarvis_private.digital_catalog(id,title) values
('fr-bastiat-loi','La Loi'),
('openstax-business-law-i-essentials','Business Law I Essentials'),
('openstax-business-ethics','Business Ethics'),
('openstax-introduction-intellectual-property','Introduction to Intellectual Property'),
('openstax-principles-management','Principles of Management'),
('openstax-organizational-behavior','Organizational Behavior'),
('openstax-entrepreneurship','Entrepreneurship'),
('openstax-principles-marketing','Principles of Marketing'),
('openstax-principles-finance','Principles of Finance'),
('openstax-principles-financial-accounting','Principles of Accounting, Volume 1: Financial Accounting'),
('openstax-principles-economics-3e','Principles of Economics 3e'),
('openstax-introductory-business-statistics-2e','Introductory Business Statistics 2e'),
('openstax-introduction-computer-science','Introduction to Computer Science'),
('openstax-introduction-python-programming','Introduction to Python Programming'),
('openstax-calculus-volume-1','Calculus Volume 1'),
('exo7-algebre','Algèbre — Cours de première année'),
('exo7-analyse','Analyse — Cours de première année'),
('exo7-logique','Logique'),
('exo7-geometrie','Géométrie'),
('exo7-algorithmes','Algorithmes'),
('exo7-quantum','Quantum — Mathématiques pour l’informatique quantique'),
('exo7-formules','Formules de mathématiques'),
('exo7-python','Python au lycée — Tome 1'),
('hy-verq','Վերք Հայաստանի'),
('hy-samvel','Սամվել'),
('hy-khente','Խենթը'),
('hy-khamsa','Խամսայի մելիքությունները'),
('hy-kaytser','Կայծեր'),
('hy-gevorg','Գևորգ Մարզպետունի'),
('hy-nairi','Երկիր Նաիրի'),
('hy-khatabala','Խաթաբալա'),
('hy-sako','Լոռեցի Սաքոն'),
('hy-giqor','Գիքորը'),
('fr-contrat-social','Du contrat social'),
('fr-esprit-lois','De l’esprit des lois'),
('fr-candide','Candide'),
('fr-miserables','Les Misérables'),
('fr-monte-cristo','Le Comte de Monte-Cristo'),
('fr-mme-bovary','Madame Bovary'),
('fr-cyrano','Cyrano de Bergerac'),
('ru-war-and-peace','Война и мир'),
('ru-onegin','Евгений Онегин'),
('ru-crime-and-punishment','Преступление и наказание'),
('ru-idiot','Идиот'),
('ru-hero','Герой нашего времени'),
('ru-woe-from-wit','Горе от ума'),
('ru-dead-souls','Мёртвые души'),
('ru-inspector','Ревизор'),
('ru-mumu','Муму'),
('ru-overcoat','Шинель'),
('ru-geometry','О началах геометрии, соч. Г. Лобачевского'),
('1342','Pride and Prejudice'),
('158','Emma'),
('1260','Jane Eyre'),
('161','Sense and Sensibility'),
('935','Self Help'),
('2274','How to Live on 24 Hours a Day'),
('4507','As a Man Thinketh'),
('2680','Meditations'),
('1998','Thus Spake Zarathustra'),
('1497','The Republic'),
('174','The Picture of Dorian Gray'),
('84','Frankenstein'),
('1661','The Adventures of Sherlock Holmes'),
('11','Alice’s Adventures in Wonderland'),
('120','Treasure Island'),
('76','Adventures of Huckleberry Finn'),
('1232','The Prince'),
('3300','The Wealth of Nations'),
('43','The Strange Case of Dr. Jekyll and Mr. Hyde'),
('55','The Wonderful Wizard of Oz');
create unique index digital_catalog_source on jarvis_private.digital_catalog ((book->>'source')) where book is not null and not removed;
revoke all on jarvis_private.library_editors, jarvis_private.digital_catalog from public, anon, authenticated;

create function jarvis_private.reset_editor() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update jarvis_private.library_editors set state='revoked',changed=now()
    where student=new.user_id and state in ('approved','pending');
  return new;
end $$;
create trigger reset_editor after update of role,status on public.memberships for each row
  when (new.role <> 'student' or new.status <> 'active') execute function jarvis_private.reset_editor();

create function jarvis_private.digital_library(op text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  member text;
  manager boolean:=false;
  editor boolean:=false;
  target uuid;
  item text:=payload->>'id';
  label text:=btrim(payload->>'title');
  writer text:=btrim(payload->>'author');
  link text:=btrim(payload->>'source');
  note text:=btrim(payload->>'reason');
  prior text;
begin
  select role::text into member from public.memberships where user_id=actor and status='active' for share;
  manager:=coalesce(member='admin' and auth.jwt()->>'aal'='aal2',false);
  if member='student' then
    select state into prior from jarvis_private.library_editors where student=actor for share;
    editor:=coalesce(prior='approved',false);
  end if;
  if op='list' then
    return jsonb_build_object(
      'books',coalesce((select jsonb_agg(book order by title) from jarvis_private.digital_catalog where not removed and book is not null),'[]'),
      'hidden',coalesce((select jsonb_agg(id) from jarvis_private.digital_catalog where removed and book is null),'[]'),
      'state',case when member='student' then coalesce(prior,'none') end,
      'manager',manager,
      'archive',case when manager then (select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title) order by title),'[]') from jarvis_private.digital_catalog where removed) end,
      'requests',case when manager then (select coalesce(jsonb_agg(jsonb_build_object('id',e.student,'name',p.display_name,'email',u.email,'reason',e.reason,'state',e.state) order by e.changed desc),'[]')
        from jarvis_private.library_editors e join public.profiles p on p.id=e.student join auth.users u on u.id=e.student where e.state in ('pending','approved')) end);
  end if;
  if actor is null or member is null then raise insufficient_privilege; end if;
  if op='request' and member='student' then
    if note is null or length(note) not between 3 and 300 then raise invalid_parameter_value; end if;
    insert into jarvis_private.library_editors as e(student,state,reason) values(actor,'pending',note)
      on conflict(student) do update set state='pending',reason=note,changed=now() where e.state in ('denied','revoked');
    if not found then raise sqlstate 'PT409'; end if;
    target:=actor;
  elsif manager and op in ('grant','approve','deny','revoke') then
    target:=item::uuid;
    perform 1 from public.memberships where user_id=target and role='student' and status='active' for update;
    if not found then raise invalid_parameter_value; end if;
    if op='grant' then
      insert into jarvis_private.library_editors as e(student,state) values(target,'approved')
      on conflict(student) do update set state='approved',changed=now() where e.state<>'approved';
    else
      update jarvis_private.library_editors set state=case op when 'approve' then 'approved' when 'deny' then 'denied' else 'revoked' end,changed=now()
      where student=target and state=case when op='revoke' then 'approved' else 'pending' end;
    end if;
    if not found then raise sqlstate 'PT409'; end if;
  elsif (manager or editor) and op='add' then
    if not coalesce(length(label) between 1 and 180 and length(writer) between 1 and 120
      and length(link)<=1500 and link ~ '^https://([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,63}(/[^[:space:][:cntrl:]]*)?$'
      and payload->>'language' in ('en','hy','fr','ru')
      and payload->>'category' in ('literature','romance','fiction','mystery','adventure','motivation','philosophy','history','politics','business','law','economics','mathematics','computing')
      and payload->>'faculty' in ('','law','management','finance','marketing','informatics'),false) then raise invalid_parameter_value; end if;
    target:=gen_random_uuid();
    item:=target::text;
    insert into jarvis_private.digital_catalog(id,title,book) values(item,label,jsonb_build_object(
      'id',item,'title',label,'author',writer,'source',link,'language',payload->>'language','category',payload->>'category',
      'faculties',case when payload->>'faculty'='' then '[]'::jsonb else jsonb_build_array(payload->>'faculty') end));
  elsif ((manager or editor) and op='remove') or (manager and op='restore') then
    update jarvis_private.digital_catalog set removed=(op='remove') where id=item and removed=(op='restore') returning title into label;
    if not found then raise sqlstate 'PT409'; end if;
  else raise insufficient_privilege;
  end if;
  insert into jarvis_private.admin_audit(actor_id,action,resource_id,details)
    values(actor,'library '||op||case when op in ('add','remove','restore') then ' · '||left(label,70) else '' end,
      coalesce(target,actor),jsonb_build_object('item',left(item,100)));
  return jsonb_build_object('ok',true);
end $$;
revoke all on function jarvis_private.digital_library(text,jsonb) from public,anon,authenticated;
grant execute on function jarvis_private.digital_library(text,jsonb) to authenticated;
create function public.digital_library(op text,payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select jarvis_private.digital_library(op,payload); $$;
revoke all on function public.digital_library(text,jsonb) from public,anon;
grant execute on function public.digital_library(text,jsonb) to authenticated;
create function public.digital_catalog_read() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('books',coalesce(jsonb_agg(book order by title) filter(where not removed and book is not null),'[]'),
 'hidden',coalesce(jsonb_agg(id) filter(where removed and book is null),'[]')) from jarvis_private.digital_catalog;
$$;
grant execute on function public.digital_catalog_read() to anon,authenticated;