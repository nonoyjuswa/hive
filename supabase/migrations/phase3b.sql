begin;

-- Make audit records independent of a linked student.
alter table public.audit_logs alter column student_id drop not null;
alter table public.audit_logs alter column student_name drop not null;

-- Phase 3B writes. anon receives no new privileges.
grant insert, update, delete on table public.students to authenticated;
grant insert, update, delete on table public.organizations to authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.clearance_items to authenticated;
grant select on table public.audit_logs to authenticated;

-- Mayor-only profile deletion policy.
drop policy if exists "profiles_mayor_delete" on public.profiles;
create policy "profiles_mayor_delete" on public.profiles
for delete to authenticated using (public.is_mayor());

-- Reconfirm mayor-only student, organization, and audit policies.
drop policy if exists "students_mayor_insert" on public.students;
create policy "students_mayor_insert" on public.students
for insert to authenticated with check (public.is_mayor());
drop policy if exists "students_mayor_update" on public.students;
create policy "students_mayor_update" on public.students
for update to authenticated using (public.is_mayor()) with check (public.is_mayor());
drop policy if exists "students_mayor_delete" on public.students;
create policy "students_mayor_delete" on public.students
for delete to authenticated using (public.is_mayor());

drop policy if exists "organizations_mayor_insert" on public.organizations;
create policy "organizations_mayor_insert" on public.organizations
for insert to authenticated with check (public.is_mayor());
drop policy if exists "organizations_mayor_update" on public.organizations;
create policy "organizations_mayor_update" on public.organizations
for update to authenticated using (public.is_mayor()) with check (public.is_mayor());
drop policy if exists "organizations_mayor_delete" on public.organizations;
create policy "organizations_mayor_delete" on public.organizations
for delete to authenticated using (public.is_mayor());

drop policy if exists "audit_mayor_select" on public.audit_logs;
create policy "audit_mayor_select" on public.audit_logs
for select to authenticated using (public.is_mayor());

-- Refuse to demote or remove the final mayor.
create or replace function public.guard_last_mayor()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  remaining_mayors integer;
  removing_last boolean;
begin
  removing_last :=
    (tg_op = 'DELETE' and old.role = 'mayor')
    or (tg_op = 'UPDATE' and old.role = 'mayor' and new.role <> 'mayor');

  if removing_last then
    select count(*) into remaining_mayors
    from public.profiles
    where role = 'mayor'
      and id <> case when tg_op = 'DELETE' then old.id else new.id end;
    if remaining_mayors = 0 then
      raise exception 'Cannot remove or demote the last mayor.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists profiles_guard_last_mayor on public.profiles;
create trigger profiles_guard_last_mayor
before update or delete on public.profiles
for each row execute function public.guard_last_mayor();

-- Mayor-only helpers for auth metadata and linking accounts.
create or replace function public.list_officers()
returns table(
  id uuid,
  email text,
  full_name text,
  role public.user_role,
  permissions jsonb,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can list officers.';
  end if;
  return query
  select p.id, u.email, p.full_name, p.role, p.permissions,
         p.created_at, u.last_sign_in_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  order by p.full_name nulls last, p.created_at;
end;
$$;
revoke execute on function public.list_officers() from public, anon;
grant execute on function public.list_officers() to authenticated;

create or replace function public.link_officer(
  p_email text,
  p_full_name text,
  p_permissions jsonb
)
returns public.profiles
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user auth.users;
  v_profile public.profiles;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can link officers.';
  end if;
  if nullif(trim(p_email), '') is null then
    raise exception 'Enter the officer email.';
  end if;

  select * into v_user
  from auth.users
  where lower(email) = lower(trim(p_email))
  limit 1;
  if v_user.id is null then
    raise exception 'No login exists for that email. Create the login in Authentication first.';
  end if;
  if exists (select 1 from public.profiles where id = v_user.id) then
    raise exception 'That login already has app access.';
  end if;

  insert into public.profiles(id, full_name, role, permissions)
  values(v_user.id, nullif(trim(p_full_name), ''), 'officer', p_permissions)
  returning * into v_profile;
  return v_profile;
end;
$$;
revoke execute on function public.link_officer(text, text, jsonb) from public, anon;
grant execute on function public.link_officer(text, text, jsonb) to authenticated;

-- Audit access changes with human-readable summaries.
create or replace function public.log_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_name text;
  v_actor_role text;
  v_name text;
  v_summary text;
begin
  select p.full_name, p.role::text into v_actor_name, v_actor_role
  from public.profiles p where p.id = auth.uid();

  v_name := coalesce(case when tg_op = 'DELETE' then old.full_name else new.full_name end,
                     'Unnamed officer');
  if tg_op = 'INSERT' then
    v_summary := 'Linked officer ''' || v_name || '''';
  elsif tg_op = 'DELETE' then
    v_summary := 'Removed officer access for ''' || v_name || '''';
  elsif new.role is distinct from old.role then
    v_summary := 'Changed role for ''' || v_name || '''';
  else
    v_summary := 'Changed scopes for ''' || v_name || '''';
  end if;

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, action_summary, old_value, new_value
  )
  values(auth.uid(), v_actor_name, v_actor_role, null, null,
    'Officer Access', v_summary,
    case when tg_op <> 'INSERT' then to_jsonb(old) else null end,
    case when tg_op <> 'DELETE' then to_jsonb(new) else null end);
  return coalesce(new, old);
end;
$$;

drop trigger if exists profiles_audit on public.profiles;
create trigger profiles_audit
after insert or update or delete on public.profiles
for each row execute function public.log_profile_change();

-- Audit organization changes.
create or replace function public.log_organization_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_name text;
  v_actor_role text;
  v_name text;
  v_summary text;
begin
  select p.full_name, p.role::text into v_actor_name, v_actor_role
  from public.profiles p where p.id = auth.uid();
  v_name := coalesce(case when tg_op = 'DELETE' then old.name else new.name end, 'organization');

  if tg_op = 'INSERT' then v_summary := 'Added organization ''' || v_name || '''';
  elsif tg_op = 'DELETE' then v_summary := 'Deleted organization ''' || v_name || '''';
  else v_summary := 'Renamed organization to ''' || v_name || '''';
  end if;

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, action_summary, old_value, new_value
  )
  values(auth.uid(), v_actor_name, v_actor_role, null, null,
    'Organizations', v_summary,
    case when tg_op <> 'INSERT' then to_jsonb(old) else null end,
    case when tg_op <> 'DELETE' then to_jsonb(new) else null end);
  return coalesce(new, old);
end;
$$;

drop trigger if exists organizations_audit on public.organizations;
create trigger organizations_audit
after insert or update or delete on public.organizations
for each row execute function public.log_organization_change();

create index if not exists audit_logs_created_at_idx
  on public.audit_logs(created_at desc);
create index if not exists audit_logs_actor_id_idx
  on public.audit_logs(actor_id);
create index if not exists audit_logs_student_id_idx
  on public.audit_logs(student_id);
create index if not exists audit_logs_category_idx
  on public.audit_logs(category);

commit;

-- Verification (run separately):
-- select has_table_privilege('authenticated','public.students','INSERT') as students_insert,
--        has_table_privilege('authenticated','public.profiles','DELETE') as profiles_delete,
--        has_table_privilege('authenticated','public.audit_logs','SELECT') as audit_select,
--        has_table_privilege('authenticated','public.audit_logs','INSERT') as audit_insert_denied;
