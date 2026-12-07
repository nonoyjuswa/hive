-- Class Clearance & Accountability Tracker
-- Paste this entire file into the Supabase SQL Editor once.

begin;

-- Allowed roles.
do $$ begin
  create type public.user_role as enum ('mayor', 'officer');
exception when duplicate_object then null;
end $$;

-- Where a clearance item belongs.
do $$ begin
  create type public.clearance_category as enum ('student_council', 'minor_org', 'class');
exception when duplicate_object then null;
end $$;

-- The kind of clearance requirement.
do $$ begin
  create type public.item_type as enum ('fee', 'penalty', 'requirement');
exception when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role public.user_role not null default 'officer',
  -- Example: {"categories":["student_council","class"],"orgs":["<org_id>"],
  -- "can_edit_financial":true,"can_edit_requirements":true}
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on column public.profiles.permissions is
  'Permission shape: {"categories":["student_council","class"],"orgs":["<org_id>"],"can_edit_financial":true,"can_edit_requirements":true}.';

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  student_number text unique not null,
  full_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.clearance_items (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  category public.clearance_category not null,
  org_id uuid null references public.organizations(id),
  item_type public.item_type not null,
  title text not null,
  description text,
  amount numeric(10,2) not null default 0 check (amount >= 0),
  is_settled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clearance_org_scope check (
    (category = 'minor_org' and org_id is not null)
    or (category <> 'minor_org' and org_id is null)
  ),
  constraint clearance_requirement_amount check (
    (item_type = 'requirement' and amount = 0)
    or (item_type <> 'requirement')
  )
);

create index if not exists clearance_items_student_id_idx
  on public.clearance_items(student_id);
create index if not exists clearance_items_category_idx
  on public.clearance_items(category);
create index if not exists clearance_items_org_id_idx
  on public.clearance_items(org_id);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_name text,
  actor_role text,
  student_id uuid,
  student_name text,
  category text,
  action_summary text not null,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

-- Mayors are the only users who receive elevated database permissions.
create or replace function public.is_mayor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'mayor'
  );
$$;

-- Officers must match category scope, organization scope, and item type flag.
create or replace function public.can_edit_item(
  p_category public.clearance_category,
  p_org_id uuid,
  p_item_type public.item_type
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when public.is_mayor() then true
      else exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role = 'officer'
          and p.permissions->'categories' @> to_jsonb(p_category::text)
          and (
            p_category <> 'minor_org'
            or p.permissions->'orgs' @> to_jsonb(p_org_id::text)
          )
          and (
            (p_item_type = 'requirement'
              and coalesce((p.permissions->>'can_edit_requirements')::boolean, false))
            or
            (p_item_type in ('fee', 'penalty')
              and coalesce((p.permissions->>'can_edit_financial')::boolean, false))
          )
      )
    end;
$$;

-- Automatically updates updated_at whenever an item changes.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists clearance_items_touch_updated_at on public.clearance_items;
create trigger clearance_items_touch_updated_at
before update on public.clearance_items
for each row execute function public.touch_updated_at();

-- A non-anonymous view used for inside-the-database status calculations.
create or replace view public.student_status
with (security_invoker = false) as
select
  s.id as student_id,
  s.student_number,
  s.full_name,
  s.is_active,
  count(ci.id) filter (where ci.is_settled = false) as open_items_count,
  case
    when count(ci.id) filter (where ci.is_settled = false) = 0
      then 'Cleared'
    else 'With Lackings'
  end as status
from public.students s
left join public.clearance_items ci on ci.student_id = s.id
group by s.id, s.student_number, s.full_name, s.is_active;

-- Public summary: deliberately contains no amounts or item details.
create or replace function public.get_public_class_summary()
returns table(
  student_id uuid,
  student_number text,
  full_name text,
  status text,
  items_remaining bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    ss.student_id,
    ss.student_number,
    ss.full_name,
    ss.status,
    ss.open_items_count
  from public.student_status ss
  where ss.is_active = true
  order by ss.full_name;
$$;

create or replace function public.get_class_progress()
returns table(cleared_count bigint, total_count bigint, percent numeric)
language sql
stable
security definer
set search_path = public
as $$
  with active_students as (
    select * from public.student_status where is_active = true
  )
  select
    count(*) filter (where status = 'Cleared')::bigint,
    count(*)::bigint,
    case
      when count(*) = 0 then 0
      else round(count(*) filter (where status = 'Cleared') * 100.0 / count(*), 2)
    end
  from active_students;
$$;

create or replace function public.get_student_breakdown(p_student_id uuid)
returns table(
  student_id uuid,
  student_number text,
  full_name text,
  status text,
  total_balance_due numeric,
  items jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    s.student_number,
    s.full_name,
    ss.status,
    coalesce(sum(ci.amount) filter (
      where ci.is_settled = false and ci.item_type in ('fee', 'penalty')
    ), 0)::numeric(10,2),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'category', ci.category,
          'org_id', ci.org_id,
          'org_name', o.name,
          'title', ci.title,
          'description', ci.description,
          'amount', ci.amount,
          'item_type', ci.item_type,
          'is_settled', ci.is_settled
        )
        order by ci.category::text, o.name nulls first, ci.title
      ) filter (where ci.id is not null),
      '[]'::jsonb
    )
  from public.students s
  join public.student_status ss on ss.student_id = s.id
  left join public.clearance_items ci on ci.student_id = s.id
  left join public.organizations o on o.id = ci.org_id
  where s.id = p_student_id and s.is_active = true
  group by s.id, s.student_number, s.full_name, ss.status;
$$;

comment on function public.get_student_breakdown(uuid) is
  'Anyone with the link can call this breakdown for a student id, as required by the current public-access specification. It can later be tightened with lookup by student number plus a PIN.';

-- Keep profile role and permissions under mayor control.
create or replace function public.protect_profile_elevation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_mayor()
     and (new.role is distinct from old.role
       or new.permissions is distinct from old.permissions) then
    raise exception 'Only a mayor can change role or permissions.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_elevation on public.profiles;
create trigger profiles_protect_elevation
before update on public.profiles
for each row execute function public.protect_profile_elevation();

-- Helper that turns a numeric amount into a friendly peso summary.
create or replace function public.format_peso_summary(p_amount numeric)
returns text
language sql
immutable
set search_path = public
as $$
  select '₱' || to_char(p_amount, 'FM999999990.00');
$$;

-- Audit any clearance item insert, update, or delete.
create or replace function public.log_clearance_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_name text;
  v_actor_role text;
  v_student_name text;
  v_summary text;
  v_student_id uuid;
  v_category text;
begin
  select p.full_name, p.role::text
  into v_actor_name, v_actor_role
  from public.profiles p
  where p.id = auth.uid();

  if tg_op = 'DELETE' then
    v_student_id := old.student_id;
    v_category := old.category::text;
    select full_name into v_student_name
    from public.students where id = old.student_id;
    v_summary := 'Deleted ' || old.item_type::text || ' ''' || old.title || '''';
  else
    v_student_id := new.student_id;
    v_category := new.category::text;
    select full_name into v_student_name
    from public.students where id = new.student_id;

    if tg_op = 'INSERT' then
      if new.item_type = 'requirement' then
        v_summary := 'Added requirement ''' || new.title || '''';
      elsif new.item_type = 'fee' then
        v_summary := 'Added fee ''' || new.title || ''' (' || public.format_peso_summary(new.amount) || ')';
      else
        v_summary := 'Added penalty ''' || new.title || ''' (' || public.format_peso_summary(new.amount) || ')';
      end if;
    elsif new.is_settled is distinct from old.is_settled and new.is_settled then
      if new.item_type = 'requirement' then
        v_summary := 'Marked requirement ''' || new.title || ''' as COMPLETED';
      else
        v_summary := 'Marked ''' || new.title || ''' as PAID';
      end if;
    elsif new.is_settled is distinct from old.is_settled and not new.is_settled then
      v_summary := 'Marked ''' || new.title || ''' as UNSETTLED';
    else
      v_summary := 'Updated ' || new.item_type::text || ' ''' || new.title || '''';
    end if;
  end if;

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, action_summary, old_value, new_value
  )
  values(
    auth.uid(), v_actor_name, v_actor_role, v_student_id, v_student_name,
    v_category, v_summary,
    case when tg_op = 'DELETE' or tg_op = 'UPDATE' then to_jsonb(old) else null end,
    case when tg_op = 'INSERT' or tg_op = 'UPDATE' then to_jsonb(new) else null end
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists clearance_items_audit on public.clearance_items;
create trigger clearance_items_audit
after insert or update or delete on public.clearance_items
for each row execute function public.log_clearance_change();

-- Audit student records independently of clearance item logs.
create or replace function public.log_student_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_name text;
  v_actor_role text;
  v_summary text;
begin
  select p.full_name, p.role::text
  into v_actor_name, v_actor_role
  from public.profiles p
  where p.id = auth.uid();

  if tg_op = 'INSERT' then
    v_summary := 'Added student ''' || new.full_name || '''';
  elsif tg_op = 'DELETE' then
    v_summary := 'Deleted student ''' || old.full_name || '''';
  else
    v_summary := 'Updated student ''' || new.full_name || '''';
  end if;

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, action_summary, old_value, new_value
  )
  values(
    auth.uid(), v_actor_name, v_actor_role,
    case when tg_op = 'DELETE' then old.id else new.id end,
    case when tg_op = 'DELETE' then old.full_name else new.full_name end,
    null, v_summary,
    case when tg_op = 'DELETE' or tg_op = 'UPDATE' then to_jsonb(old) else null end,
    case when tg_op = 'INSERT' or tg_op = 'UPDATE' then to_jsonb(new) else null end
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists students_audit on public.students;
create trigger students_audit
after insert or update or delete on public.students
for each row execute function public.log_student_change();

-- Enable Row Level Security on every data table.
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.students enable row level security;
alter table public.clearance_items enable row level security;
alter table public.audit_logs enable row level security;

-- Profile policies.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
for select using (auth.uid() = id);

drop policy if exists "profiles_mayor_select_all" on public.profiles;
create policy "profiles_mayor_select_all" on public.profiles
for select using (public.is_mayor());

drop policy if exists "profiles_mayor_insert" on public.profiles;
create policy "profiles_mayor_insert" on public.profiles
for insert with check (public.is_mayor());

drop policy if exists "profiles_mayor_update" on public.profiles;
create policy "profiles_mayor_update" on public.profiles
for update using (public.is_mayor()) with check (public.is_mayor());

-- Organization policies.
drop policy if exists "organizations_authenticated_select" on public.organizations;
create policy "organizations_authenticated_select" on public.organizations
for select to authenticated using (true);

drop policy if exists "organizations_mayor_insert" on public.organizations;
create policy "organizations_mayor_insert" on public.organizations
for insert to authenticated with check (public.is_mayor());

drop policy if exists "organizations_mayor_update" on public.organizations;
create policy "organizations_mayor_update" on public.organizations
for update to authenticated using (public.is_mayor()) with check (public.is_mayor());

drop policy if exists "organizations_mayor_delete" on public.organizations;
create policy "organizations_mayor_delete" on public.organizations
for delete to authenticated using (public.is_mayor());

-- Student policies.
drop policy if exists "students_authenticated_select" on public.students;
create policy "students_authenticated_select" on public.students
for select to authenticated using (true);

drop policy if exists "students_mayor_insert" on public.students;
create policy "students_mayor_insert" on public.students
for insert to authenticated with check (public.is_mayor());

drop policy if exists "students_mayor_update" on public.students;
create policy "students_mayor_update" on public.students
for update to authenticated using (public.is_mayor()) with check (public.is_mayor());

drop policy if exists "students_mayor_delete" on public.students;
create policy "students_mayor_delete" on public.students
for delete to authenticated using (public.is_mayor());

-- Clearance item policies check both the current row and the requested new row.
drop policy if exists "clearance_authenticated_select" on public.clearance_items;
create policy "clearance_authenticated_select" on public.clearance_items
for select to authenticated using (true);

drop policy if exists "clearance_scoped_insert" on public.clearance_items;
create policy "clearance_scoped_insert" on public.clearance_items
for insert to authenticated
with check (public.can_edit_item(category, org_id, item_type));

drop policy if exists "clearance_scoped_update" on public.clearance_items;
create policy "clearance_scoped_update" on public.clearance_items
for update to authenticated
using (public.can_edit_item(category, org_id, item_type))
with check (public.can_edit_item(category, org_id, item_type));

drop policy if exists "clearance_mayor_delete" on public.clearance_items;
create policy "clearance_mayor_delete" on public.clearance_items
for delete to authenticated using (public.is_mayor());

-- Only mayors can read audit logs. No client insert/update/delete policy exists.
drop policy if exists "audit_mayor_select" on public.audit_logs;
create policy "audit_mayor_select" on public.audit_logs
for select to authenticated using (public.is_mayor());

-- Remove accidental direct table access and expose only the public RPCs to anon.
revoke all on table public.profiles, public.organizations, public.students,
  public.clearance_items, public.audit_logs from anon;
revoke all on table public.audit_logs from authenticated;

grant select on table public.profiles, public.organizations,
  public.students, public.clearance_items to authenticated;
grant select on table public.audit_logs to authenticated;

revoke all on function public.get_public_class_summary() from public;
revoke all on function public.get_class_progress() from public;
revoke all on function public.get_student_breakdown(uuid) from public;
grant execute on function public.get_public_class_summary() to anon, authenticated;
grant execute on function public.get_class_progress() to anon, authenticated;
grant execute on function public.get_student_breakdown(uuid) to anon, authenticated;

commit;
