begin;

do $migration$
declare
  v_students bigint;
  v_items bigint;
  v_pins bigint;
  v_audit bigint;
  v_tasks bigint;
  v_orgs bigint;
begin
  select count(*) into v_students from public.students;
  select count(*) into v_items from public.clearance_items;
  select count(*) into v_pins from public.student_pins;
  select count(*) into v_audit from public.audit_logs;
  select count(*) into v_tasks from public.tasks;
  select count(*) into v_orgs from public.organizations;

  create temporary table phase5b_preserved_counts(
    students bigint,
    items bigint,
    pins bigint,
    audit_logs bigint,
    tasks bigint,
    organizations bigint
  ) on commit drop;
  insert into phase5b_preserved_counts
  values(v_students, v_items, v_pins, v_audit, v_tasks, v_orgs);
end;
$migration$;

create table if not exists public.statuses(
  id uuid primary key default gen_random_uuid(),
  key text not null,
  name text not null,
  color text not null check (
    color in ('green','red','yellow','blue','orange','gray','purple','pink')
  ),
  definition text not null,
  blocks_clearance boolean not null,
  needs_follow_up boolean not null default false,
  requires_note boolean not null default false,
  scope text not null check (scope in ('core','optional','task')),
  task_id uuid null references public.tasks(id) on delete cascade,
  sort integer not null default 0,
  is_active boolean not null default true,
  constraint statuses_scope_task_check check (
    (scope = 'task' and task_id is not null)
    or (scope in ('core','optional') and task_id is null)
  ),
  constraint statuses_scope_task_key_unique unique(scope, task_id, key)
);

insert into public.statuses(
  key, name, color, definition, blocks_clearance, needs_follow_up,
  requires_note, scope, task_id, sort
)
select seed.key, seed.name, seed.color, seed.definition,
       seed.blocks_clearance, seed.needs_follow_up, seed.requires_note,
       seed.scope, null, seed.sort
from (values
  ('complete','Complete','green','Done, or paid and verified',false,false,false,'core',1),
  ('lacking','Lacking','red','Not yet done',true,false,false,'core',2),
  ('pending','Pending','yellow','Submitted or paid, not yet verified',true,false,false,'core',3),
  ('exempt','Exempt','gray','Not applicable; a note is required',false,false,true,'core',4),
  ('paid_not_received','Paid - Not received','blue','Paid and verified, but the item (e.g. shirt, pin) has not been given out yet',false,true,false,'optional',5),
  ('paid_not_on_list','Paid - Not on SC list','orange','Paid, but did not respond to the earlier list, so the SC has not ordered their item (e.g. pin)',false,true,false,'optional',6)
) as seed(key,name,color,definition,blocks_clearance,needs_follow_up,requires_note,scope,sort)
where not exists(
  select 1
  from public.statuses s
  where s.scope = seed.scope
    and s.task_id is null
    and s.key = seed.key
);

create table if not exists public.task_statuses(
  task_id uuid not null references public.tasks(id) on delete cascade,
  status_id uuid not null references public.statuses(id) on delete cascade,
  primary key(task_id, status_id)
);

alter table public.statuses enable row level security;
alter table public.task_statuses enable row level security;
revoke all on table public.statuses, public.task_statuses from anon, authenticated;
grant select, insert, update, delete on table public.statuses to authenticated;
grant select on table public.task_statuses to authenticated;

drop policy if exists "statuses_authenticated_read" on public.statuses;
create policy "statuses_authenticated_read"
on public.statuses for select to authenticated
using (true);

drop policy if exists "statuses_mayor_write" on public.statuses;
create policy "statuses_mayor_write"
on public.statuses for all to authenticated
using (public.is_mayor()) with check (public.is_mayor());

drop policy if exists "task_statuses_authenticated_read" on public.task_statuses;
create policy "task_statuses_authenticated_read"
on public.task_statuses for select to authenticated
using (true);

alter table public.clearance_items
  add column if not exists status_id uuid references public.statuses(id);

alter table public.clearance_items disable trigger clearance_items_audit;

update public.clearance_items ci
set status_id = s.id
from public.statuses s
where s.scope = 'core'
  and s.task_id is null
  and s.key = ci.status
  and ci.status_id is null;

do $migration$
begin
  if exists(select 1 from public.clearance_items where status_id is null) then
    raise exception 'Phase 5B could not map every clearance item to a core status.';
  end if;
end;
$migration$;

alter table public.clearance_items
  drop constraint if exists clearance_items_status_check,
  drop constraint if exists clearance_items_exempt_note_check,
  alter column status_id set not null;

alter table public.clearance_items enable trigger clearance_items_audit;

create or replace function public.sync_clearance_item_status()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_status public.statuses;
begin
  if tg_op = 'UPDATE' and new.status_id is distinct from old.status_id then
    select * into v_status
    from public.statuses
    where id = new.status_id and is_active;
  elsif new.status_id is not null
    and (tg_op = 'INSERT' or new.status is not distinct from old.status) then
    select * into v_status
    from public.statuses
    where id = new.status_id and is_active;
  else
    select * into v_status
    from public.statuses s
    where s.key = new.status
      and s.is_active
      and (
        s.scope = 'core'
        or (
          s.scope = 'optional'
          and exists(
            select 1 from public.task_statuses ts
            where ts.task_id = new.task_id and ts.status_id = s.id
          )
        )
        or (s.scope = 'task' and s.task_id = new.task_id)
      )
    order by case s.scope when 'core' then 1 when 'optional' then 2 else 3 end
    limit 1;
  end if;

  if v_status.id is null then
    raise exception 'Unknown or inactive clearance status.';
  end if;
  if not (
    v_status.scope = 'core'
    or (
      v_status.scope = 'optional'
      and exists(
        select 1 from public.task_statuses ts
        where ts.task_id = new.task_id and ts.status_id = v_status.id
      )
    )
    or (v_status.scope = 'task' and v_status.task_id = new.task_id)
  ) then
    raise exception 'Status is not enabled for this task.';
  end if;
  if v_status.requires_note and nullif(trim(coalesce(new.note,'')), '') is null then
    raise exception 'This status requires a note.';
  end if;

  new.status_id := v_status.id;
  new.status := v_status.key;
  new.is_settled := not v_status.blocks_clearance;
  return new;
end;
$$;

drop trigger if exists aaa_sync_clearance_item_status on public.clearance_items;
create trigger aaa_sync_clearance_item_status
before insert or update on public.clearance_items
for each row execute function public.sync_clearance_item_status();

create or replace function public.sync_status_clearance_flag()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.blocks_clearance is distinct from new.blocks_clearance then
    update public.clearance_items
    set is_settled = not new.blocks_clearance
    where status_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists statuses_sync_clearance_flag on public.statuses;
create trigger statuses_sync_clearance_flag
after update of blocks_clearance on public.statuses
for each row execute function public.sync_status_clearance_flag();

create or replace function public.enable_task_status(
  p_task_id uuid,
  p_status_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_mayor() then raise exception 'Only a mayor can enable task statuses.'; end if;
  if not exists(select 1 from public.tasks where id = p_task_id) then
    raise exception 'Task not found.';
  end if;
  if not exists(
    select 1 from public.statuses
    where id = p_status_id and scope = 'optional' and is_active
  ) then
    raise exception 'Only active optional statuses can be enabled.';
  end if;
  insert into public.task_statuses(task_id, status_id)
  values(p_task_id, p_status_id)
  on conflict(task_id, status_id) do nothing;
  return true;
end;
$$;

create or replace function public.disable_task_status(
  p_task_id uuid,
  p_status_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_mayor() then raise exception 'Only a mayor can disable task statuses.'; end if;
  if exists(
    select 1 from public.clearance_items
    where task_id = p_task_id and status_id = p_status_id
  ) then
    raise exception 'Cannot disable a status used by an assignment.';
  end if;
  delete from public.task_statuses
  where task_id = p_task_id and status_id = p_status_id;
  return found;
end;
$$;

create or replace function public.create_task_status(
  p_task_id uuid,
  p_name text,
  p_color text,
  p_definition text,
  p_blocks boolean,
  p_follow_up boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.statuses;
begin
  if not public.is_mayor() then raise exception 'Only a mayor can create task statuses.'; end if;
  if not exists(select 1 from public.tasks where id = p_task_id) then
    raise exception 'Task not found.';
  end if;
  if nullif(trim(coalesce(p_name,'')), '') is null or char_length(p_name) > 100 then
    raise exception 'Status name must be 1 to 100 characters.';
  end if;
  if nullif(trim(coalesce(p_definition,'')), '') is null then
    raise exception 'Status definition is required.';
  end if;
  if p_color not in ('green','red','yellow','blue','orange','gray','purple','pink') then
    raise exception 'Invalid status color.';
  end if;

  insert into public.statuses(
    key, name, color, definition, blocks_clearance, needs_follow_up,
    requires_note, scope, task_id, sort
  )
  values(
    'task_' || gen_random_uuid()::text,
    trim(p_name),
    p_color,
    trim(p_definition),
    p_blocks,
    coalesce(p_follow_up,false),
    false,
    'task',
    p_task_id,
    coalesce((select max(sort) + 1 from public.statuses where task_id = p_task_id), 1)
  )
  returning * into v_status;

  return jsonb_build_object(
    'id', v_status.id,
    'key', v_status.key,
    'name', v_status.name,
    'color', v_status.color,
    'definition', v_status.definition,
    'blocks_clearance', v_status.blocks_clearance,
    'needs_follow_up', v_status.needs_follow_up
  );
end;
$$;

create or replace function public.delete_task_status(p_status_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_mayor() then raise exception 'Only a mayor can delete task statuses.'; end if;
  if not exists(
    select 1 from public.statuses
    where id = p_status_id and scope = 'task'
  ) then
    raise exception 'Task-only status not found.';
  end if;
  if exists(select 1 from public.clearance_items where status_id = p_status_id) then
    raise exception 'Cannot delete a status used by an assignment.';
  end if;
  delete from public.statuses where id = p_status_id;
  return true;
end;
$$;

revoke execute on function public.enable_task_status(uuid,uuid) from public, anon;
revoke execute on function public.disable_task_status(uuid,uuid) from public, anon;
revoke execute on function public.create_task_status(uuid,text,text,text,boolean,boolean) from public, anon;
revoke execute on function public.delete_task_status(uuid) from public, anon;
grant execute on function public.enable_task_status(uuid,uuid) to authenticated;
grant execute on function public.disable_task_status(uuid,uuid) to authenticated;
grant execute on function public.create_task_status(uuid,text,text,text,boolean,boolean) to authenticated;
grant execute on function public.delete_task_status(uuid) to authenticated;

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
  v_status_name text;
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
    select name into v_status_name from public.statuses where id = new.status_id;
    if tg_op = 'INSERT' then
      v_summary := 'Added ' || new.item_type::text || ' ''' || new.title || '''';
    elsif new.status_id is distinct from old.status_id then
      v_summary := 'Marked ''' || new.title || ''' as ' || v_status_name;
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
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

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
  if coalesce((v_verification->>'ok')::boolean, false) = false then
    return v_verification;
  end if;

  select * into v_student
  from public.students
  where id = (v_verification->>'student_id')::uuid;

  select ss.status into v_status
  from public.student_status ss
  where ss.student_id = v_student.id;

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
      'status', jsonb_build_object(
        'key', st.key,
        'name', st.name,
        'color', st.color,
        'definition', st.definition
      ),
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
  join public.statuses st on st.id = ci.status_id
  left join public.tasks t on t.id = ci.task_id
  left join public.organizations o on o.id = ci.org_id
  where ci.student_id = v_student.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', legend.key,
      'name', legend.name,
      'color', legend.color,
      'definition', legend.definition
    )
    order by legend.sort, legend.name
  ), '[]'::jsonb)
  into v_legend
  from (
    select distinct st.key, st.name, st.color, st.definition, st.sort
    from public.clearance_items ci
    join public.statuses st on st.id = ci.status_id
    where ci.student_id = v_student.id
  ) legend;

  select max(ci.updated_at)
  into v_last_updated
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  select exists(
    select 1 from public.student_pins sp where sp.student_id = v_student.id
  ) into v_has_pin;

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

create or replace function public.normalize_import_status(p_value text)
returns text
language sql
immutable
set search_path = public
as $$
  select case lower(trim(coalesce(p_value,'')))
    when 'complete' then 'complete'
    when 'green' then 'complete'
    when 'paid' then 'complete'
    when 'done' then 'complete'
    when 'lacking' then 'lacking'
    when 'red' then 'lacking'
    when 'unpaid' then 'lacking'
    when 'missing' then 'lacking'
    when 'pending' then 'pending'
    when 'yellow' then 'pending'
    when 'exempt' then 'exempt'
    when 'gray' then 'exempt'
    when 'grey' then 'exempt'
    when 'not received' then 'exempt'
    else lower(trim(coalesce(p_value,'')))
  end;
$$;

create or replace function public.import_clearance_items(
  p_rows jsonb,
  p_dry_run boolean,
  p_create_orgs boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_row_number integer;
  v_number text;
  v_category text;
  v_org_name text;
  v_item_type text;
  v_title text;
  v_description text;
  v_amount_text text;
  v_amount numeric;
  v_settled_text text;
  v_settled boolean;
  v_status_text text;
  v_status text;
  v_note text;
  v_receipt_ref text;
  v_paid_on_text text;
  v_paid_on date;
  v_source text;
  v_student public.students;
  v_org public.organizations;
  v_task public.tasks;
  v_status_row public.statuses;
  v_errors jsonb := '[]'::jsonb;
  v_errors_truncated boolean := false;
  v_inserted integer := 0;
  v_skipped integer := 0;
  v_orgs_created integer := 0;
  v_actor_name text;
  v_actor_role text;
  v_summary text;
  v_file_key text;
  v_seen_keys text[] := '{}'::text[];
  v_seen_orgs text[] := '{}'::text[];
  v_existing_count integer;
  v_task_created boolean;
  v_task_result jsonb;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can import clearance items.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array.';
  end if;
  if jsonb_array_length(p_rows) > 2000 then
    raise exception 'A clearance item import cannot contain more than 2000 rows.';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_row_number := nullif(trim(coalesce(v_row->>'row','')), '')::integer;
    if v_row_number is null then v_row_number := 0; end if;
    v_number := nullif(trim(coalesce(v_row->>'student_number','')), '');
    v_category := lower(trim(coalesce(v_row->>'category','')));
    v_org_name := nullif(trim(coalesce(v_row->>'organization','')), '');
    v_item_type := lower(trim(coalesce(v_row->>'item_type','')));
    v_title := nullif(trim(coalesce(v_row->>'title','')), '');
    v_description := nullif(trim(coalesce(v_row->>'description','')), '');
    v_amount_text := trim(coalesce(v_row->>'amount',''));
    v_settled_text := lower(trim(coalesce(v_row->>'is_settled','')));
    v_status_text := lower(trim(coalesce(v_row->>'status','')));
    v_note := nullif(trim(coalesce(v_row->>'note','')), '');
    v_receipt_ref := nullif(trim(coalesce(v_row->>'receipt_ref','')), '');
    v_paid_on_text := trim(coalesce(v_row->>'paid_on',''));
    v_student := null;
    v_org := null;
    v_task := null;
    v_status_row := null;
    v_settled := null;

    select * into v_student
    from public.students
    where lower(student_number) = lower(coalesce(v_number,''))
    limit 1;
    if v_student.id is null then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Unknown student number');
    end if;

    if v_category not in ('student_council','minor_org','class') then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Invalid category');
    end if;
    if v_category = 'minor_org' then
      if v_org_name is null then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Organization is required for minor_org');
      else
        select * into v_org
        from public.organizations
        where lower(name) = lower(v_org_name)
        limit 1;
        if v_org.id is null and not coalesce(p_create_orgs,false) then
          v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Unknown organization');
        end if;
      end if;
    elsif v_org_name is not null then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Organization must be empty unless category is minor_org');
    end if;

    if v_item_type not in ('fee','penalty','requirement','other') then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Invalid item type');
    end if;
    if v_title is null then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Title is required');
    elsif char_length(v_title) > 200 then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Title must be 200 characters or fewer');
    end if;

    v_amount := null;
    if v_amount_text ~ '^[0-9]+(\.[0-9]{1,2})?$' then
      v_amount := v_amount_text::numeric;
    else
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Amount must be numeric with at most 2 decimal places');
    end if;

    if v_settled_text not in ('true','false') then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','is_settled must be true or false');
    else
      v_settled := v_settled_text::boolean;
    end if;

    if v_org.id is not null or v_category <> 'minor_org' then
      select * into v_task
      from public.tasks t
      where t.category::text = v_category
        and t.org_id is not distinct from v_org.id
        and t.type_tag::text = v_item_type
        and t.title = v_title
        and t.description is not distinct from v_description
        and t.amount is not distinct from v_amount
      order by t.created_at
      limit 1;
    end if;

    v_status := case
      when v_status_text = '' then case when coalesce(v_settled,false) then 'complete' else 'lacking' end
      else public.normalize_import_status(v_status_text)
    end;

    if v_status_text <> '' or v_settled_text in ('true','false') then
      select * into v_status_row
      from public.statuses s
      where s.key = v_status
        and s.is_active
        and (
          s.scope = 'core'
          or (
            v_task.id is not null
            and s.scope = 'optional'
            and exists(
              select 1 from public.task_statuses ts
              where ts.task_id = v_task.id and ts.status_id = s.id
            )
          )
          or (v_task.id is not null and s.scope = 'task' and s.task_id = v_task.id)
        )
      order by case s.scope when 'core' then 1 when 'optional' then 2 else 3 end
      limit 1;
      if v_status_row.id is null then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Invalid or unavailable status');
      elsif v_status_row.requires_note and v_note is null then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','This status requires a note');
      end if;
    end if;

    if v_note is not null and char_length(v_note) > 300 then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Note must be 300 characters or fewer');
    end if;
    if v_paid_on_text <> '' then
      begin
        v_paid_on := v_paid_on_text::date;
      exception when others then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','paid_on must be a valid date');
      end;
    end if;

    if v_status_row.id is null and v_status_text <> '' then
      select * into v_status_row
      from public.statuses s
      where s.key = v_status and s.is_active and s.scope = 'core'
      limit 1;
      if v_status_row.id is null then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Invalid status key');
      end if;
    end if;

    if v_task.id is not null and v_status_row.id is not null
       and v_status_row.scope <> 'core'
       and not (
         (v_status_row.scope = 'optional' and exists(
           select 1 from public.task_statuses ts
           where ts.task_id = v_task.id and ts.status_id = v_status_row.id
         ))
         or (v_status_row.scope = 'task' and v_status_row.task_id = v_task.id)
       ) then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Status is not enabled for the matched task');
    end if;

    if jsonb_array_length(v_errors) >= 200 then
      v_errors_truncated := true;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 200 then
    v_errors := (
      select jsonb_agg(value)
      from jsonb_array_elements(v_errors) with ordinality e(value,ord)
      where ord <= 200
    );
  end if;

  if jsonb_array_length(v_errors) = 0 then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_number := trim(coalesce(v_row->>'student_number',''));
      v_category := lower(trim(coalesce(v_row->>'category','')));
      v_org_name := nullif(trim(coalesce(v_row->>'organization','')), '');
      v_item_type := lower(trim(coalesce(v_row->>'item_type','')));
      v_title := trim(coalesce(v_row->>'title',''));
      v_description := nullif(trim(coalesce(v_row->>'description','')), '');
      v_amount := trim(coalesce(v_row->>'amount','0'))::numeric;
      v_settled_text := lower(trim(coalesce(v_row->>'is_settled','')));
      v_status_text := lower(trim(coalesce(v_row->>'status','')));
      v_note := nullif(trim(coalesce(v_row->>'note','')), '');
      v_receipt_ref := nullif(trim(coalesce(v_row->>'receipt_ref','')), '');
      v_paid_on_text := trim(coalesce(v_row->>'paid_on',''));
      v_status := case
        when v_status_text = '' then case when v_settled_text = 'true' then 'complete' else 'lacking' end
        else public.normalize_import_status(v_status_text)
      end;
      v_settled := v_status in ('complete','exempt');
      v_paid_on := null;
      if v_paid_on_text <> '' then v_paid_on := v_paid_on_text::date; end if;
      v_source := case
        when v_status = 'complete' and v_item_type in ('fee','penalty') then 'legacy'
        else 'new'
      end;

      select * into v_student
      from public.students
      where lower(student_number) = lower(v_number)
      limit 1;

      v_org := null;
      if v_category = 'minor_org' then
        select * into v_org
        from public.organizations
        where lower(name) = lower(v_org_name)
        limit 1;
        if v_org.id is null and p_create_orgs and not p_dry_run then
          insert into public.organizations(name)
          values(v_org_name)
          on conflict(name) do update set name = excluded.name
          returning * into v_org;
          if not v_org_name = any(v_seen_orgs) then
            v_orgs_created := v_orgs_created + 1;
            v_seen_orgs := array_append(v_seen_orgs, v_org_name);
          end if;
        elsif v_org.id is null and p_create_orgs and p_dry_run then
          if not v_org_name = any(v_seen_orgs) then
            v_orgs_created := v_orgs_created + 1;
            v_seen_orgs := array_append(v_seen_orgs, v_org_name);
          end if;
        end if;
      end if;

      v_file_key := lower(v_number) || '|' || v_category || '|' ||
                    lower(coalesce(v_org_name,'')) || '|' || v_item_type || '|' ||
                    v_title || '|' || v_amount::text;
      if v_file_key = any(v_seen_keys) then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      v_seen_keys := array_append(v_seen_keys, v_file_key);

      v_task := null;
      if v_org.id is not null or v_category <> 'minor_org' then
        select * into v_task
        from public.tasks t
        where t.category::text = v_category
          and t.org_id is not distinct from v_org.id
          and t.type_tag::text = v_item_type
          and t.title = v_title
          and t.description is not distinct from v_description
          and t.amount is not distinct from v_amount
        order by t.created_at
        limit 1;
      end if;

      if p_dry_run then
        if v_task.id is not null then
          select count(*) into v_existing_count
          from public.clearance_items ci
          where ci.student_id = v_student.id and ci.task_id = v_task.id;
        else
          v_existing_count := 0;
        end if;
        if v_existing_count > 0 then
          v_skipped := v_skipped + 1;
        else
          v_inserted := v_inserted + 1;
        end if;
        continue;
      end if;

      v_task_created := false;
      if v_task.id is null then
        v_task_result := public.create_task(
          v_category::public.clearance_category,
          v_org.id,
          v_item_type::public.item_type,
          v_title,
          v_description,
          v_amount,
          null::date,
          '[]'::jsonb,
          'selected',
          array[v_student.id]
        );
        select * into v_task
        from public.tasks
        where id = (v_task_result->>'task_id')::uuid;
        v_task_created := true;
      end if;

      select count(*) into v_existing_count
      from public.clearance_items ci
      where ci.student_id = v_student.id and ci.task_id = v_task.id;
      if v_existing_count > 0 and not v_task_created then
        v_skipped := v_skipped + 1;
        continue;
      end if;

      if v_existing_count = 0 then
        insert into public.clearance_items(
          student_id, task_id, category, org_id, item_type, title, description,
          amount, is_settled, status, note, receipt_ref, paid_on, source
        )
        values(
          v_student.id, v_task.id, v_task.category, v_task.org_id,
          v_task.type_tag, v_task.title, v_task.description,
          coalesce(v_task.amount,0), v_settled, v_status, v_note,
          v_receipt_ref, v_paid_on, v_source
        );
      else
        update public.clearance_items ci
        set status = v_status,
            note = v_note,
            receipt_ref = v_receipt_ref,
            paid_on = v_paid_on,
            source = v_source
        where ci.student_id = v_student.id and ci.task_id = v_task.id;
      end if;
      v_inserted := v_inserted + 1;
    end loop;
  elsif p_dry_run and p_create_orgs then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_org_name := nullif(trim(coalesce(v_row->>'organization','')), '');
      if v_org_name is not null then
        if not exists(select 1 from public.organizations where lower(name) = lower(v_org_name))
           and not lower(v_org_name) = any(v_seen_orgs) then
          v_seen_orgs := array_append(v_seen_orgs, lower(v_org_name));
          v_orgs_created := v_orgs_created + 1;
        end if;
      end if;
    end loop;
  end if;

  if not p_dry_run and jsonb_array_length(v_errors) = 0 then
    select p.full_name, p.role::text into v_actor_name, v_actor_role
    from public.profiles p where p.id = auth.uid();
    v_summary := 'Imported clearance items: ' || v_inserted || ' added, 0 updated, ' ||
                 v_skipped || ' skipped';
    insert into public.audit_logs(
      actor_id, actor_name, actor_role, student_id, student_name,
      category, action_summary, old_value, new_value
    )
    values(auth.uid(),v_actor_name,v_actor_role,null,null,'Import',v_summary,null,null);
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'dry_run', coalesce(p_dry_run,false),
    'inserted', v_inserted,
    'updated', 0,
    'skipped', v_skipped,
    'errors', v_errors,
    'errors_truncated', v_errors_truncated,
    'orgs_created', v_orgs_created
  );
end;
$$;

revoke execute on function public.normalize_import_status(text) from public;
grant execute on function public.normalize_import_status(text) to authenticated;
revoke execute on function public.import_clearance_items(jsonb,boolean,boolean) from public, anon;
grant execute on function public.import_clearance_items(jsonb,boolean,boolean) to authenticated;

select scope, key, name, color, blocks_clearance, needs_follow_up, requires_note
from public.statuses
order by scope, sort;

do $migration$
declare
  v_original record;
begin
  select * into v_original from pg_temp.phase5b_preserved_counts;
  if (select count(*) from public.students) <> v_original.students
  then raise exception 'Phase 5B changed the student row count.'; end if;
  if (select count(*) from public.clearance_items) <> v_original.items
  then raise exception 'Phase 5B changed the clearance item row count.'; end if;
  if (select count(*) from public.student_pins) <> v_original.pins
  then raise exception 'Phase 5B changed the student PIN row count.'; end if;
  if (select count(*) from public.audit_logs) <> v_original.audit_logs
  then raise exception 'Phase 5B changed the audit log row count.'; end if;
  if (select count(*) from public.tasks) <> v_original.tasks
  then raise exception 'Phase 5B changed the task row count.'; end if;
  if (select count(*) from public.organizations) <> v_original.organizations
  then raise exception 'Phase 5B changed the organization row count.'; end if;
  if exists(select 1 from public.clearance_items where task_id is null or status_id is null)
  then raise exception 'Phase 5B found an assignment without a task or status.'; end if;
end;
$migration$;

commit;

