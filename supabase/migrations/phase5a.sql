begin;

do $migration$
declare
  v_students bigint;
  v_items bigint;
  v_pins bigint;
  v_audit bigint;
begin
  select count(*) into v_students from public.students;
  select count(*) into v_items from public.clearance_items;
  select count(*) into v_pins from public.student_pins;
  select count(*) into v_audit from public.audit_logs;

  create temporary table phase5a_preserved_counts(
    students bigint,
    items bigint,
    pins bigint,
    audit_logs bigint
  ) on commit drop;
  insert into phase5a_preserved_counts values(v_students, v_items, v_pins, v_audit);
end;
$migration$;

-- Move Student Council data out of the CCISC organization and remove it.
alter table public.profiles disable trigger profiles_protect_elevation;
alter table public.profiles disable trigger profiles_audit;
alter table public.organizations disable trigger organizations_audit;

do $migration$
declare
  v_ccisc_id uuid;
  v_profile record;
begin
  -- These data migrations must not create synthetic audit entries.
  drop trigger if exists clearance_items_audit on public.clearance_items;

  select id into v_ccisc_id
  from public.organizations
  where lower(trim(name)) = 'ccisc'
  limit 1;

  if v_ccisc_id is not null then
    update public.clearance_items
    set category = 'student_council',
        org_id = null
    where org_id = v_ccisc_id;

    for v_profile in
      select id, permissions
      from public.profiles
      where permissions->'orgs' @> jsonb_build_array(v_ccisc_id::text)
    loop
      update public.profiles
      set permissions = jsonb_set(
        jsonb_set(
          permissions,
          '{orgs}',
          coalesce((
            select jsonb_agg(org_id)
            from jsonb_array_elements_text(
              coalesce(permissions->'orgs', '[]'::jsonb)
            ) as orgs(org_id)
            where org_id <> v_ccisc_id::text
          ), '[]'::jsonb),
          true
        ),
        '{categories}',
        case
          when coalesce(permissions->'categories', '[]'::jsonb)
            @> '["student_council"]'::jsonb
            then coalesce(permissions->'categories', '[]'::jsonb)
          else coalesce(permissions->'categories', '[]'::jsonb)
            || '["student_council"]'::jsonb
        end,
        true
      )
      where id = v_profile.id;
    end loop;

    delete from public.organizations where id = v_ccisc_id;
  end if;
end;
$migration$;

alter table public.profiles enable trigger profiles_protect_elevation;
alter table public.profiles enable trigger profiles_audit;
alter table public.organizations enable trigger organizations_audit;

select ci.id, ci.title, ci.category, ci.org_id
from public.clearance_items ci
where ci.category = 'student_council'
order by ci.title;

create table if not exists public.source_links(
  category public.clearance_category primary key,
  label text not null,
  url text null,
  constraint source_links_url_check
    check (url is null or url ~ '^https?://')
);

insert into public.source_links(category, label, url)
values
  ('student_council', 'CCISC', null),
  ('minor_org', 'CSS', null),
  ('class', 'BSCS 4B', null)
on conflict(category) do update
set label = excluded.label;

alter table public.source_links enable row level security;
revoke all on table public.source_links from anon, authenticated;
grant select on table public.source_links to authenticated;
grant insert, update, delete on table public.source_links to authenticated;

drop policy if exists "source_links_authenticated_read" on public.source_links;
create policy "source_links_authenticated_read"
on public.source_links for select to authenticated
using (true);

drop policy if exists "source_links_mayor_write" on public.source_links;
create policy "source_links_mayor_write"
on public.source_links for all to authenticated
using (public.is_mayor()) with check (public.is_mayor());

create or replace function public.get_source_links()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'category', category,
      'label', label,
      'url', url
    )
    order by category
  ), '[]'::jsonb)
  from public.source_links;
$$;

revoke execute on function public.get_source_links() from public;
grant execute on function public.get_source_links() to anon, authenticated;

create table if not exists public.tasks(
  id uuid primary key default gen_random_uuid(),
  category public.clearance_category not null,
  org_id uuid null references public.organizations(id),
  type_tag public.item_type not null,
  title text not null,
  description text,
  amount numeric(10,2) null,
  due_date date null,
  links jsonb not null default '[]'::jsonb,
  applies_to text not null default 'selected',
  is_system boolean not null default false,
  system_key text unique,
  created_at timestamptz not null default now(),
  created_by uuid null references public.profiles(id),
  constraint tasks_title_length check (char_length(title) between 1 and 200),
  constraint tasks_amount_check check (amount is null or amount >= 0),
  constraint tasks_applies_check check (applies_to in ('all','regular','irregular','selected')),
  constraint tasks_org_scope check (
    (category = 'minor_org' and org_id is not null)
    or (category <> 'minor_org' and org_id is null)
  ),
  constraint tasks_links_array check (jsonb_typeof(links) = 'array')
);

alter table public.tasks enable row level security;
revoke all on table public.tasks from anon, authenticated;
grant select on table public.tasks to authenticated;

drop policy if exists "tasks_authenticated_select" on public.tasks;
create policy "tasks_authenticated_select"
on public.tasks for select to authenticated
using (true);

alter table public.clearance_items
  add column if not exists task_id uuid references public.tasks(id) on delete cascade,
  add column if not exists link text;

alter table public.clearance_items
  drop constraint if exists clearance_requirement_amount,
  drop constraint if exists clearance_items_link_check;

alter table public.clearance_items
  add constraint clearance_items_link_check
    check (link is null or link ~ '^https?://');

-- Backfill existing assignments into one task per existing distinct combination.
insert into public.tasks(
  category, org_id, type_tag, title, description, amount,
  due_date, links, applies_to, is_system, created_by
)
select distinct
  ci.category,
  ci.org_id,
  ci.item_type,
  ci.title,
  ci.description,
  ci.amount,
  null::date,
  '[]'::jsonb,
  'selected',
  false,
  null::uuid
from public.clearance_items ci
where ci.task_id is null;

update public.clearance_items ci
set task_id = t.id
from public.tasks t
where ci.task_id is null
  and t.category is not distinct from ci.category
  and t.org_id is not distinct from ci.org_id
  and t.type_tag = ci.item_type
  and t.title = ci.title
  and t.description is not distinct from ci.description
  and t.amount is not distinct from ci.amount
  and t.applies_to = 'selected';

do $migration$
begin
  if exists(select 1 from public.clearance_items where task_id is null) then
    raise exception 'Phase 5A backfill left clearance_items with null task_id.';
  end if;
end;
$migration$;

alter table public.clearance_items
  alter column task_id set not null;

create unique index if not exists clearance_items_task_student_uq
  on public.clearance_items(task_id, student_id);

-- Assign applicable tasks when students are created or active/type changes.
create or replace function public.sync_student_task_assignments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_active then
    insert into public.clearance_items(
      student_id, task_id, category, org_id, item_type,
      title, description, amount, is_settled, status, source
    )
    select
      new.id,
      t.id,
      t.category,
      t.org_id,
      t.type_tag,
      t.title,
      t.description,
      coalesce(t.amount, 0),
      false,
      'lacking',
      'new'
    from public.tasks t
    where t.applies_to = 'all'
       or (t.applies_to = 'regular' and new.student_type = 'regular')
       or (t.applies_to = 'irregular' and new.student_type = 'irregular')
    on conflict(task_id, student_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists students_sync_tasks_insert on public.students;
create trigger students_sync_tasks_insert
after insert on public.students
for each row execute function public.sync_student_task_assignments();

drop trigger if exists students_sync_tasks_update on public.students;
create trigger students_sync_tasks_update
after update of is_active, student_type on public.students
for each row execute function public.sync_student_task_assignments();

-- Mayor-only unified task RPCs.
create or replace function public.create_task(
  p_category public.clearance_category,
  p_org_id uuid,
  p_type_tag public.item_type,
  p_title text,
  p_description text,
  p_amount numeric,
  p_due_date date,
  p_links jsonb,
  p_applies_to text,
  p_student_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_assigned integer := 0;
begin
  if not public.is_mayor() then raise exception 'Only a mayor can create tasks.'; end if;
  if p_category = 'minor_org' and p_org_id is null then raise exception 'Organization is required for minor_org.'; end if;
  if p_category <> 'minor_org' and p_org_id is not null then raise exception 'Organization must be empty outside minor_org.'; end if;
  if nullif(trim(coalesce(p_title,'')), '') is null or char_length(p_title) > 200 then raise exception 'Title must be 1 to 200 characters.'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'Amount cannot be negative.'; end if;
  if p_applies_to not in ('all','regular','irregular','selected') then raise exception 'Invalid applies_to.'; end if;
  if p_applies_to = 'selected' and coalesce(array_length(p_student_ids,1),0) = 0 then raise exception 'Selected tasks require at least one student.'; end if;
  if p_links is null or jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 5 then raise exception 'Links must be an array of at most 5 entries.'; end if;
  if exists(
    select 1
    from jsonb_array_elements(p_links) l
    where nullif(trim(coalesce(l->>'label','')), '') is null
       or char_length(coalesce(l->>'label','')) > 200
       or nullif(trim(coalesce(l->>'url','')), '') is null
       or l->>'url' !~ '^https?://'
  ) then raise exception 'Every link needs a label and an http(s) URL.'; end if;

  insert into public.tasks(
    category, org_id, type_tag, title, description, amount,
    due_date, links, applies_to, created_by
  )
  values(
    p_category, p_org_id, p_type_tag, trim(p_title),
    nullif(trim(coalesce(p_description,'')), ''),
    p_amount, p_due_date, p_links, p_applies_to, auth.uid()
  )
  returning * into v_task;

  insert into public.clearance_items(
    student_id, task_id, category, org_id, item_type, title, description,
    amount, is_settled, status, source
  )
  select
    s.id, v_task.id, v_task.category, v_task.org_id, v_task.type_tag,
    v_task.title, v_task.description, coalesce(v_task.amount,0),
    false, 'lacking', 'new'
  from public.students s
  where s.is_active
    and (
      v_task.applies_to = 'all'
      or (v_task.applies_to = 'regular' and s.student_type = 'regular')
      or (v_task.applies_to = 'irregular' and s.student_type = 'irregular')
      or (v_task.applies_to = 'selected' and s.id = any(p_student_ids))
    )
  on conflict(task_id, student_id) do nothing;

  get diagnostics v_assigned = row_count;
  return jsonb_build_object('task_id', v_task.id, 'assigned', v_assigned);
end;
$$;

revoke execute on function public.create_task(
  public.clearance_category, uuid, public.item_type, text, text,
  numeric, date, jsonb, text, uuid[]
) from public, anon;
grant execute on function public.create_task(
  public.clearance_category, uuid, public.item_type, text, text,
  numeric, date, jsonb, text, uuid[]
) to authenticated;

create or replace function public.update_task(
  p_task_id uuid,
  p_title text,
  p_description text,
  p_amount numeric,
  p_due_date date,
  p_links jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if not public.is_mayor() then raise exception 'Only a mayor can update tasks.'; end if;
  if nullif(trim(coalesce(p_title,'')), '') is null or char_length(p_title) > 200 then raise exception 'Title must be 1 to 200 characters.'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'Amount cannot be negative.'; end if;
  if p_links is null or jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 5 then raise exception 'Links must be an array of at most 5 entries.'; end if;
  if exists(
    select 1
    from jsonb_array_elements(p_links) l
    where nullif(trim(coalesce(l->>'label','')), '') is null
       or char_length(coalesce(l->>'label','')) > 200
       or nullif(trim(coalesce(l->>'url','')), '') is null
       or l->>'url' !~ '^https?://'
  ) then raise exception 'Every link needs a label and an http(s) URL.'; end if;

  update public.tasks
  set title = trim(p_title),
      description = nullif(trim(coalesce(p_description,'')), ''),
      amount = p_amount,
      due_date = p_due_date,
      links = p_links
  where id = p_task_id;
  if not found then raise exception 'Task not found.'; end if;

  update public.clearance_items ci
  set title = trim(p_title),
      description = nullif(trim(coalesce(p_description,'')), ''),
      amount = coalesce(p_amount,0)
  where ci.task_id = p_task_id;
  get diagnostics v_count = row_count;

  return jsonb_build_object('task_id', p_task_id, 'assigned', v_count);
end;
$$;

revoke execute on function public.update_task(uuid,text,text,numeric,date,jsonb) from public, anon;
grant execute on function public.update_task(uuid,text,text,numeric,date,jsonb) to authenticated;

create or replace function public.delete_task(p_task_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_mayor() then raise exception 'Only a mayor can delete tasks.'; end if;
  delete from public.tasks where id = p_task_id;
  return found;
end;
$$;

revoke execute on function public.delete_task(uuid) from public, anon;
grant execute on function public.delete_task(uuid) to authenticated;

create or replace function public.add_students_to_task(
  p_task_id uuid,
  p_student_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_added integer := 0;
begin
  if not public.is_mayor() then raise exception 'Only a mayor can add task assignments.'; end if;
  select * into v_task from public.tasks where id = p_task_id;
  if v_task.id is null then raise exception 'Task not found.'; end if;
  if v_task.applies_to <> 'selected' then raise exception 'Only selected tasks can add individual students.'; end if;

  insert into public.clearance_items(
    student_id, task_id, category, org_id, item_type, title, description,
    amount, is_settled, status, source
  )
  select
    s.id, v_task.id, v_task.category, v_task.org_id, v_task.type_tag,
    v_task.title, v_task.description, coalesce(v_task.amount,0),
    false, 'lacking', 'new'
  from public.students s
  where s.is_active and s.id = any(p_student_ids)
  on conflict(task_id, student_id) do nothing;
  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

revoke execute on function public.add_students_to_task(uuid,uuid[]) from public, anon;
grant execute on function public.add_students_to_task(uuid,uuid[]) to authenticated;

drop function if exists public.assign_requirement(public.clearance_category,uuid,public.item_type,text,text,numeric,boolean);

-- Financial permissions use amount as well as item type.
drop policy if exists "clearance_scoped_insert" on public.clearance_items;
drop policy if exists "clearance_scoped_update" on public.clearance_items;
drop function if exists public.can_edit_item(
  public.clearance_category, uuid, public.item_type
);

create or replace function public.can_edit_item(
  p_category public.clearance_category,
  p_org_id uuid,
  p_item_type public.item_type,
  p_amount numeric default 0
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
            (
              (p_item_type in ('fee','penalty') or coalesce(p_amount,0) > 0)
              and coalesce((p.permissions->>'can_edit_financial')::boolean, false)
            )
            or
            (
              p_item_type not in ('fee','penalty') and coalesce(p_amount,0) = 0
              and coalesce((p.permissions->>'can_edit_requirements')::boolean, false)
            )
          )
      )
    end;
$$;

create policy "clearance_scoped_insert"
on public.clearance_items for insert to authenticated
with check (public.can_edit_item(category, org_id, item_type, amount));

create policy "clearance_scoped_update"
on public.clearance_items for update to authenticated
using (public.can_edit_item(category, org_id, item_type, amount))
with check (public.can_edit_item(category, org_id, item_type, amount));

-- Audit item identity and status names are available to item history.
alter table public.audit_logs
  add column if not exists item_id uuid references public.clearance_items(id) on delete set null;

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
  v_item_id uuid;
begin
  select p.full_name, p.role::text
  into v_actor_name, v_actor_role
  from public.profiles p where p.id = auth.uid();

  if tg_op = 'DELETE' then
    v_student_id := old.student_id;
    v_category := old.category::text;
    v_item_id := null;
    select full_name into v_student_name from public.students where id = old.student_id;
    v_summary := 'Deleted ' || old.item_type::text || ' ''' || old.title || '''';
  else
    v_student_id := new.student_id;
    v_category := new.category::text;
    v_item_id := new.id;
    select full_name into v_student_name from public.students where id = new.student_id;
    if tg_op = 'INSERT' then
      v_summary := 'Added ' || new.item_type::text || ' ''' || new.title || '''';
    elsif new.status is distinct from old.status then
      v_summary := 'Marked ''' || new.title || ''' as ' || initcap(new.status);
    else
      v_summary := 'Updated ' || new.item_type::text || ' ''' || new.title || '''';
    end if;
  end if;

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, item_id, action_summary, old_value, new_value
  )
  values(
    auth.uid(), v_actor_name, v_actor_role, v_student_id, v_student_name,
    v_category, v_item_id, v_summary,
    case when tg_op in ('DELETE','UPDATE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists clearance_items_audit on public.clearance_items;
create trigger clearance_items_audit
after insert or update or delete on public.clearance_items
for each row execute function public.log_clearance_change();

create or replace function public.item_history(p_item_id uuid)
returns table(actor_name text, created_at timestamptz, action_summary text)
language sql
stable
security definer
set search_path = public
as $$
  select al.actor_name, al.created_at, al.action_summary
  from public.audit_logs al
  where al.item_id = p_item_id
    and (
      public.is_mayor()
      or exists (
        select 1
        from public.clearance_items ci
        where ci.id = p_item_id
          and public.can_edit_item(ci.category, ci.org_id, ci.item_type, ci.amount)
      )
    )
  order by al.created_at desc
  limit 50;
$$;

revoke execute on function public.item_history(uuid) from public;
grant execute on function public.item_history(uuid) to authenticated;

-- Public lookup now exposes task identity, links, source, and status assignments.
create or replace function public.lookup_student(
  p_student_number text,
  p_last_name text,
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_verification jsonb;
  v_student public.students;
  v_status text;
  v_total numeric;
  v_items jsonb;
  v_last_updated timestamptz;
  v_has_pin boolean;
  v_penalty jsonb;
  v_legend jsonb;
begin
  v_verification := public._verify_student(p_student_number, p_last_name, p_pin);
  if coalesce((v_verification->>'ok')::boolean, false) = false then return v_verification; end if;

  select * into v_student
  from public.students
  where id = (v_verification->>'student_id')::uuid;

  select ss.status into v_status
  from public.student_status ss where ss.student_id = v_student.id;

  select coalesce(sum(ci.amount) filter (where ci.status = 'lacking'), 0)::numeric(10,2)
  into v_total
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', ci.id,
      'task_id', ci.task_id,
      'category', ci.category,
      'source_label',
        case ci.category
          when 'student_council' then 'Student Council (CCISC)'
          when 'minor_org' then 'Organization (CSS)'
          else 'Class (BSCS 4B)'
        end,
      'org_name', o.name,
      'title', ci.title,
      'description', ci.description,
      'amount', ci.amount,
      'item_type', ci.item_type,
      'type_tag', ci.item_type,
      'due_date', t.due_date,
      'task_links', t.links,
      'link', ci.link,
      'is_settled', ci.is_settled,
      'status', ci.status,
      'note', ci.note,
      'receipt_ref', ci.receipt_ref,
      'paid_on', ci.paid_on,
      'receipt_amount', ci.receipt_amount,
      'source', ci.source
    )
    order by ci.category::text, ci.item_type::text, ci.title
  ), '[]'::jsonb)
  into v_items
  from public.clearance_items ci
  left join public.tasks t on t.id = ci.task_id
  left join public.organizations o on o.id = ci.org_id
  where ci.student_id = v_student.id;

  select max(ci.updated_at)
  into v_last_updated
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  select exists(select 1 from public.student_pins sp where sp.student_id = v_student.id)
  into v_has_pin;

  select jsonb_build_object(
    'absences', pr.absences,
    'u_week', pr.u_week,
    'general_assembly', pr.general_assembly,
    'alt_tab', pr.alt_tab,
    'voting_done', pr.voting_done,
    'designs_prep_done', pr.designs_prep_done,
    'designs_setup_done', pr.designs_setup_done,
    'total_penalties', pr.total_penalties,
    'imported_at', pr.imported_at
  )
  into v_penalty
  from public.penalty_records pr
  where pr.student_id = v_student.id;

  select coalesce(jsonb_agg(distinct ci.status order by ci.status), '[]'::jsonb)
  into v_legend
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  return jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'student_number', v_student.student_number,
      'full_name', v_student.full_name,
      'status', v_status,
      'has_pin', v_has_pin
    ),
    'total_balance_due', v_total,
    'items', v_items,
    'legend', v_legend,
    'last_updated', v_last_updated,
    'penalty', v_penalty
  );
end;
$$;

revoke execute on function public.lookup_student(text,text,text) from public;
grant execute on function public.lookup_student(text,text,text) to anon, authenticated;

select category, label, url
from public.source_links
order by category;

select t.category, t.title, t.type_tag, t.applies_to, count(ci.id) as assignments
from public.tasks t
left join public.clearance_items ci on ci.task_id = t.id
group by t.id, t.category, t.title, t.type_tag, t.applies_to
order by t.category, t.title;

do $migration$
declare
  v_original record;
begin
  select * into v_original from pg_temp.phase5a_preserved_counts;
  if (select count(*) from public.students) <> v_original.students
  then raise exception 'Phase 5A changed the student row count.'; end if;
  if (select count(*) from public.clearance_items) <> v_original.items
  then raise exception 'Phase 5A changed the clearance item row count.'; end if;
  if (select count(*) from public.student_pins) <> v_original.pins
  then raise exception 'Phase 5A changed the student PIN row count.'; end if;
  if (select count(*) from public.audit_logs) <> v_original.audit_logs
  then raise exception 'Phase 5A changed the audit log row count.'; end if;
  if exists(select 1 from public.clearance_items where task_id is null)
  then raise exception 'Phase 5A found a clearance_items.task_id set to null.'; end if;
end;
$migration$;

commit;
