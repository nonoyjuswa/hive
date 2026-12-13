begin;

drop table if exists pg_temp.phase7a_preserved_counts;
drop table if exists pg_temp.phase7a_preserved_penalties;

create temporary table phase7a_preserved_counts on commit preserve rows as
select
  (select count(*) from public.students) as students,
  (select count(*) from public.clearance_items) as clearance_items,
  (select count(*) from public.statuses) as statuses,
  (select count(*) from public.audit_logs) as audit_logs,
  (select count(*) from public.tasks) as tasks,
  (select count(*) from public.organizations) as organizations,
  (select count(*) from public.penalty_records) as penalty_records;

create temporary table phase7a_preserved_penalties (
  student_id uuid primary key,
  total_penalties integer not null
);

insert into pg_temp.phase7a_preserved_penalties(student_id, total_penalties)
select student_id, total_penalties
from public.penalty_records;

create table public.penalty_columns (
  id uuid primary key default gen_random_uuid(),
  key text unique not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null check (char_length(label) between 1 and 100),
  kind text not null check (kind in ('attendance','offset')),
  event_key text null,
  sort integer not null default 0,
  is_active boolean not null default true,
  check (
    (kind = 'attendance' and event_key is not null)
    or (kind = 'offset' and event_key is null)
  )
);

alter table public.penalty_columns enable row level security;
revoke all on table public.penalty_columns from anon, authenticated;
grant select, insert, update, delete on table public.penalty_columns to authenticated;

create policy "penalty_columns_authenticated_read"
on public.penalty_columns for select to authenticated
using (true);

create policy "penalty_columns_mayor_write"
on public.penalty_columns for all to authenticated
using (public.is_mayor())
with check (public.is_mayor());

create or replace function public.validate_penalty_column()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('penalty_columns.max_100'));
  select count(*) into v_count
  from public.penalty_columns pc
  where tg_op <> 'UPDATE' or pc.id <> old.id;
  if v_count >= 100 then
    raise exception 'At most 100 penalty columns are allowed.';
  end if;

  if new.kind = 'attendance' then
    if new.event_key is null or not exists (
      select 1
      from public.penalty_settings ps,
           jsonb_array_elements(ps.events) event
      where ps.id = 1 and event->>'key' = new.event_key
    ) then
      raise exception 'Attendance penalty columns must reference an event in penalty settings.';
    end if;
  elsif new.kind = 'offset' and new.event_key is not null then
    raise exception 'Offset penalty columns cannot reference an event.';
  end if;
  return new;
end;
$$;

create trigger penalty_columns_validate
before insert or update on public.penalty_columns
for each row execute function public.validate_penalty_column();

insert into public.penalty_columns(key, label, kind, event_key, sort)
select
  's' || session_no || '_' || direction.direction_key,
  'Session ' || session_no || ' ' || direction.direction_label,
  'attendance',
  event->>'key',
  (session_no - 1) * 2 + direction.direction_sort
from generate_series(1,9) as sessions(session_no)
cross join (values ('in','In',1),('out','Out',2)) as direction(direction_key,direction_label,direction_sort)
cross join lateral (
  select value as event
  from public.penalty_settings ps,
       jsonb_array_elements(ps.events) value
  where ps.id = 1
    and exists (
      select 1
      from jsonb_array_elements_text(value->'sessions') session_value
      where session_value::integer = session_no
    )
) configured_event
on conflict(key) do nothing;

insert into public.penalty_columns(key, label, kind, event_key, sort)
values
  ('voting','Voting','offset',null,101),
  ('designs_prep','Design prep','offset',null,102),
  ('designs_setup','Design setup','offset',null,103)
on conflict(key) do nothing;

drop trigger if exists penalty_settings_validate on public.penalty_settings;
drop trigger if exists penalty_settings_recompute_records on public.penalty_settings;
drop function if exists public.recompute_penalties_after_settings_change();

create or replace function public.validate_penalty_settings()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_event jsonb;
  v_key text;
  v_label text;
  v_keys text[] := '{}'::text[];
begin
  if jsonb_typeof(new.events) is distinct from 'array'
     or jsonb_array_length(new.events) < 1 then
    raise exception 'Penalty settings must define at least one event.';
  end if;

  for v_event in select value from jsonb_array_elements(new.events)
  loop
    if jsonb_typeof(v_event) is distinct from 'object'
       or not (v_event ? 'key')
       or not (v_event ? 'label')
       or v_event - 'key' - 'label' <> '{}'::jsonb then
      raise exception 'Each penalty event must contain only a key and label.';
    end if;
    v_key := nullif(trim(coalesce(v_event->>'key','')), '');
    v_label := nullif(trim(coalesce(v_event->>'label','')), '');
    if v_key is null or v_key !~ '^[a-z][a-z0-9_]*$' then
      raise exception 'Penalty event keys must match ^[a-z][a-z0-9_]*$.';
    end if;
    if v_key = any(v_keys) then
      raise exception 'Penalty event keys must be unique.';
    end if;
    if v_label is null or char_length(v_label) > 100 then
      raise exception 'Each penalty event needs a label of 1 to 100 characters.';
    end if;
    v_keys := array_append(v_keys, v_key);
  end loop;

  if new.sheet_url is not null and new.sheet_url !~ '^https?://[^[:space:]]+$' then
    raise exception 'The penalty sheet URL must start with http:// or https://.';
  end if;
  new.id := 1;
  return new;
end;
$$;

update public.penalty_settings ps
set events = (
  select jsonb_agg(
    jsonb_build_object('key', event->>'key', 'label', event->>'label')
    order by event_order
  )
  from jsonb_array_elements(ps.events) with ordinality configured(event,event_order)
)
where ps.id = 1;

create trigger penalty_settings_validate
before insert or update on public.penalty_settings
for each row execute function public.validate_penalty_settings();

alter table public.penalty_records
  drop constraint if exists penalty_absences_events_check,
  drop constraint if exists penalty_records_sessions_shape_check,
  add column if not exists cells jsonb not null default '{}'::jsonb,
  add column if not exists event_counts jsonb not null default '{}'::jsonb;

drop trigger if exists penalty_records_recompute on public.penalty_records;
drop trigger if exists penalty_records_sync_task on public.penalty_records;

update public.penalty_records pr
set cells = coalesce((
  select jsonb_object_agg(
    pc.key,
    case
      when pc.kind = 'attendance' then to_jsonb(coalesce(
        pr.sessions[
          (substring(pc.key from '^s([0-9]+)_')::integer - 1) * 2
          + case when pc.key like '%_in' then 1 else 2 end
        ],
        0
      )::integer)
      when pc.key = 'voting' then to_jsonb(pr.voting_done)
      when pc.key = 'designs_prep' then to_jsonb(pr.designs_prep_done)
      when pc.key = 'designs_setup' then to_jsonb(pr.designs_setup_done)
      else 'false'::jsonb
    end
  )
  from public.penalty_columns pc
), '{}'::jsonb);

create or replace function public.recompute_penalty_record()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_column record;
  v_cell jsonb;
  v_absences integer := 0;
  v_offsets_done integer := 0;
  v_event_count integer;
  v_event_counts jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(new.cells) is distinct from 'object' then
    raise exception 'Penalty cells must be a JSON object.';
  end if;

  for v_column in
    select key, kind, event_key
    from public.penalty_columns
    where is_active
  loop
    v_cell := new.cells->v_column.key;
    if v_column.kind = 'attendance' then
      if v_cell is null then
        v_cell := '0'::jsonb;
      end if;
      if v_cell not in ('0'::jsonb,'1'::jsonb) then
        raise exception 'Attendance cells must be 0 or 1.';
      end if;
      if v_cell = '1'::jsonb then
        v_absences := v_absences + 1;
        v_event_count := coalesce((v_event_counts->>v_column.event_key)::integer,0) + 1;
        v_event_counts := jsonb_set(
          v_event_counts,
          array[v_column.event_key],
          to_jsonb(v_event_count),
          true
        );
      else
        v_event_counts := coalesce(v_event_counts, '{}'::jsonb);
        if not (v_event_counts ? v_column.event_key) then
          v_event_counts := jsonb_set(v_event_counts,array[v_column.event_key],'0'::jsonb,true);
        end if;
      end if;
    else
      if v_cell is null then
        v_cell := 'false'::jsonb;
      end if;
      if jsonb_typeof(v_cell) is distinct from 'boolean' then
        raise exception 'Offset cells must be boolean.';
      end if;
      if v_cell = 'true'::jsonb then
        v_offsets_done := v_offsets_done + 1;
      end if;
    end if;
  end loop;

  select coalesce(jsonb_object_agg(events.key,event_counts.count), '{}'::jsonb)
  into v_event_counts
  from (
    select distinct pc.event_key as key,
      count(*) filter (where new.cells->pc.key = '1'::jsonb)::integer as count
    from public.penalty_columns pc
    where pc.is_active and pc.kind = 'attendance'
    group by pc.event_key
  ) event_counts
  join lateral (select event_counts.key) events on true;

  new.event_counts := v_event_counts;
  new.absences := v_absences;
  new.total_penalties := greatest(0, v_absences - v_offsets_done);
  new.u_week := 0;
  new.general_assembly := 0;
  new.alt_tab := 0;
  return new;
end;
$$;

create trigger penalty_records_recompute
before insert or update on public.penalty_records
for each row execute function public.recompute_penalty_record();

create or replace function public.penalty_individual_cost(p_n integer)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_n is null or p_n <= 0 then 0::numeric
    else coalesce((
      select sum(item.qty * item.unit_price)
      from public.penalty_tiers tier
      join public.penalty_tier_items item on item.tier_id = tier.id
      where tier.option = 'individual'
        and tier.min_penalties <= p_n
        and (tier.max_penalties is null or tier.max_penalties >= p_n)
      group by tier.id
      order by tier.min_penalties desc
      limit 1
    ),0::numeric)
  end;
$$;

revoke execute on function public.penalty_individual_cost(integer) from public, anon;
grant execute on function public.penalty_individual_cost(integer) to authenticated;

create or replace function public.sync_penalty_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid;
  v_total integer;
  v_amount numeric;
  v_org_id uuid;
  v_task_id uuid;
  v_assignment public.clearance_items;
begin
  if tg_op = 'DELETE' then
    v_student_id := old.student_id;
    v_total := 0;
  else
    v_student_id := new.student_id;
    v_total := new.total_penalties;
  end if;

  if not exists(select 1 from public.students where id = v_student_id) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  select id into v_org_id
  from public.organizations
  where lower(trim(name)) = 'css'
  limit 1;
  if v_org_id is null then
    raise exception 'The CSS organization must exist before penalty assignments can be synchronized.';
  end if;

  perform pg_advisory_xact_lock(hashtext('sync_penalty_task.css_penalty'));
  select id into v_task_id
  from public.tasks
  where system_key = 'css_penalty';

  if v_task_id is null then
    select id into v_task_id
    from public.tasks
    where category = 'minor_org'
      and org_id = v_org_id
      and type_tag = 'requirement'
      and lower(trim(title)) = 'css penalty items'
      and system_key is null
    order by created_at, id
    limit 1
    for update;
  end if;

  if v_task_id is null then
    insert into public.tasks(
      category, org_id, type_tag, title, description, amount, links,
      applies_to, is_system, system_key
    )
    values(
      'minor_org', v_org_id, 'penalty', 'CSS penalty items',
      'Estimated cost based on your penalty tier. Bring the items listed in your penalty breakdown.',
      null, '[]'::jsonb, 'selected', true, 'css_penalty'
    )
    returning id into v_task_id;
  else
    update public.tasks
    set category = 'minor_org',
        org_id = v_org_id,
        type_tag = 'penalty',
        title = 'CSS penalty items',
        description = 'Estimated cost based on your penalty tier. Bring the items listed in your penalty breakdown.',
        amount = null,
        links = '[]'::jsonb,
        applies_to = 'selected',
        is_system = true,
        system_key = 'css_penalty'
    where id = v_task_id
      and (
        category is distinct from 'minor_org'::public.clearance_category
        or org_id is distinct from v_org_id
        or type_tag is distinct from 'penalty'::public.item_type
        or title is distinct from 'CSS penalty items'
        or description is distinct from 'Estimated cost based on your penalty tier. Bring the items listed in your penalty breakdown.'
        or amount is not null
        or links is distinct from '[]'::jsonb
        or applies_to is distinct from 'selected'
        or is_system is distinct from true
        or system_key is distinct from 'css_penalty'
      );
  end if;

  select * into v_assignment
  from public.clearance_items
  where task_id = v_task_id and student_id = v_student_id;

  if v_total > 0 then
    v_amount := public.penalty_individual_cost(v_total);
    if not found then
      insert into public.clearance_items(
        task_id, student_id, category, org_id, item_type, title,
        description, amount, is_settled, status, source
      )
      values(
        v_task_id, v_student_id, 'minor_org', v_org_id, 'penalty',
        'CSS penalty items',
        'Estimated cost based on your penalty tier. Bring the items listed in your penalty breakdown.',
        v_amount, false, 'lacking', 'new'
      )
      on conflict(task_id, student_id) do nothing;
    elsif v_assignment.status = 'exempt'
       and v_assignment.note = 'No penalties after offsets' then
      update public.clearance_items
      set amount = v_amount,
          amount_paid = least(amount_paid,v_amount),
          status = 'lacking',
          note = null
      where id = v_assignment.id;
    else
      update public.clearance_items
      set amount = v_amount,
          amount_paid = least(amount_paid,v_amount)
      where id = v_assignment.id
        and (amount is distinct from v_amount or amount_paid > v_amount);
    end if;
  elsif found then
    update public.clearance_items
    set amount = 0,
        amount_paid = 0,
        status = case when status in ('lacking','pending') then 'exempt' else status end,
        note = case when status in ('lacking','pending')
          then 'No penalties after offsets' else note end
    where id = v_assignment.id
      and (
        amount is distinct from 0
        or amount_paid is distinct from 0
        or status in ('lacking','pending')
      );
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger penalty_records_sync_task
after insert or update or delete on public.penalty_records
for each row execute function public.sync_penalty_task();

create or replace function public.resync_penalty_records()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.penalty_records
  set cells = cells
  where student_id is not null;
  return null;
end;
$$;

create trigger penalty_columns_resync_records
after insert or update or delete on public.penalty_columns
for each statement execute function public.resync_penalty_records();

create trigger penalty_settings_resync_records
after update of events on public.penalty_settings
for each statement execute function public.resync_penalty_records();

create trigger penalty_tiers_resync_records
after insert or update or delete on public.penalty_tiers
for each statement execute function public.resync_penalty_records();

create trigger penalty_tier_items_resync_records
after insert or update or delete on public.penalty_tier_items
for each statement execute function public.resync_penalty_records();

drop trigger if exists clearance_items_audit on public.clearance_items;
update public.penalty_records set cells = cells;
create trigger clearance_items_audit
after insert or update or delete on public.clearance_items
for each row execute function public.log_clearance_change();

create or replace function public.penalty_offset_done(p_value jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_text text := lower(trim(coalesce(p_value #>> '{}','')));
begin
  if v_text = '' then return false; end if;
  if v_text like 'not%'
     or v_text like 'no%'
     or v_text like 'n/a%'
     or v_text like 'false%'
     or v_text like '0%'
     or v_text like '-%'
     or v_text like 'undone%' then
    return false;
  end if;
  return true;
end;
$$;

revoke execute on function public.penalty_offset_done(jsonb) from public, anon, authenticated;

drop function if exists public.import_penalties(jsonb, boolean);
drop function if exists public.import_penalties(jsonb, boolean, text);

create or replace function public.import_penalties(
  p_rows jsonb,
  p_dry_run boolean,
  p_source_filename text,
  p_columns jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_row_number integer;
  v_cells jsonb;
  v_cell jsonb;
  v_cell_key text;
  v_cell_text text;
  v_column jsonb;
  v_effective_columns jsonb;
  v_row_error text;
  v_last_name text;
  v_first_name text;
  v_name_key text;
  v_match_count integer;
  v_student_id uuid;
  v_seen_names text[] := '{}'::text[];
  v_student_ids uuid[] := '{}'::uuid[];
  v_errors jsonb := '[]'::jsonb;
  v_errors_truncated boolean := false;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_deleted integer := 0;
  v_columns_added integer := 0;
  v_sort_base integer;
  v_column_index integer;
  v_now timestamptz := now();
  v_filename text := nullif(trim(coalesce(p_source_filename,'')), '');
  v_existing record;
  v_new_cells jsonb;
  v_actor_name text;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can import penalties.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows) = 0 then
    raise exception 'p_rows must be a non-empty JSON array.';
  end if;
  if char_length(coalesce(v_filename,'')) > 255 then
    raise exception 'The source filename must be 255 characters or fewer.';
  end if;
  if p_columns is not null and jsonb_typeof(p_columns) is distinct from 'array' then
    raise exception 'p_columns must be a JSON array.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_columns,'[]'::jsonb)) col
    group by col->>'key'
    having count(*) > 1
  ) then
    raise exception 'New penalty column keys must be unique.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_columns,'[]'::jsonb)) col
    where jsonb_typeof(col) is distinct from 'object'
       or coalesce(col->>'key','') !~ '^[a-z][a-z0-9_]{0,39}$'
       or char_length(trim(coalesce(col->>'label',''))) not between 1 and 100
       or coalesce(col->>'kind','') not in ('attendance','offset')
       or (col->>'kind' = 'attendance' and nullif(trim(coalesce(col->>'event_key','')),'') is null)
       or (col->>'kind' = 'offset' and col ? 'event_key' and col->'event_key' <> 'null'::jsonb)
  ) then
    raise exception 'A new penalty column has an invalid key, label, kind, or event key.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_columns,'[]'::jsonb)) col
    where col->>'kind' = 'attendance'
      and not exists (
        select 1
        from public.penalty_settings ps,
             jsonb_array_elements(ps.events) event
        where ps.id = 1 and event->>'key' = col->>'event_key'
      )
  ) then
    raise exception 'New attendance columns must reference an event in penalty settings.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', pc.key, 'label', pc.label, 'kind', pc.kind, 'event_key', pc.event_key
    ) order by pc.sort, pc.key
  ),'[]'::jsonb)
  into v_effective_columns
  from public.penalty_columns pc
  where not exists (
    select 1
    from jsonb_array_elements(coalesce(p_columns,'[]'::jsonb)) supplied
    where supplied->>'key' = pc.key
  );
  v_effective_columns := v_effective_columns || coalesce(p_columns,'[]'::jsonb);

  if jsonb_array_length(v_effective_columns) > 100 then
    raise exception 'At most 100 penalty columns are allowed.';
  end if;
  select count(*) into v_columns_added
  from jsonb_array_elements(coalesce(p_columns,'[]'::jsonb)) supplied
  where not exists (
    select 1 from public.penalty_columns pc where pc.key = supplied->>'key'
  );

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_row_error := null;
    begin
      v_row_number := coalesce(nullif(trim(coalesce(v_row->>'row','')), '')::integer,0);
    exception when others then
      v_row_number := 0;
    end;

    if jsonb_typeof(v_row) is distinct from 'object' then
      v_row_error := 'Each row must be an object.';
    else
      v_last_name := nullif(trim(coalesce(v_row->>'last_name','')), '');
      v_first_name := nullif(trim(coalesce(v_row->>'first_name','')), '');
      if v_last_name is null or v_first_name is null then
        v_row_error := 'Last name and first name are required.';
      else
        v_name_key := public.norm_name(v_last_name) || '|' || public.norm_name(v_first_name);
        if v_name_key = any(v_seen_names) then
          v_row_error := 'Duplicate student name in file.';
        else
          v_seen_names := array_append(v_seen_names,v_name_key);
        end if;
        select count(*) into v_match_count
        from public.students s
        where s.is_active
          and public.norm_name(s.last_name) = public.norm_name(v_last_name)
          and public.norm_name(s.first_name) = public.norm_name(v_first_name);
        if v_row_error is null and v_match_count = 0 then
          v_row_error := 'No matching active student.';
        elsif v_row_error is null and v_match_count > 1 then
          v_row_error := 'More than one matching active student.';
        elsif v_row_error is null then
          select s.id into v_student_id
          from public.students s
          where s.is_active
            and public.norm_name(s.last_name) = public.norm_name(v_last_name)
            and public.norm_name(s.first_name) = public.norm_name(v_first_name)
          limit 1;
          v_student_ids := array_append(v_student_ids,v_student_id);
          if exists(select 1 from public.penalty_records pr where pr.student_id = v_student_id) then
            v_updated := v_updated + 1;
          else
            v_inserted := v_inserted + 1;
          end if;
        end if;
      end if;

      v_cells := v_row->'cells';
      if v_row_error is null and jsonb_typeof(v_cells) is distinct from 'object' then
        v_row_error := 'Cells must be an object keyed by penalty column.';
      end if;
      if v_row_error is null then
        for v_cell_key, v_cell in select key, value from jsonb_each(v_cells)
        loop
          select value into v_column
          from jsonb_array_elements(v_effective_columns) configured(value)
          where value->>'key' = v_cell_key
          limit 1;
          if v_column is null then
            v_row_error := 'Cell key "' || v_cell_key || '" is not a configured penalty column.';
            exit;
          end if;
          v_cell_text := trim(coalesce(v_cell #>> '{}',''));
          if v_column->>'kind' = 'attendance' and v_cell_text not in ('','0','1') then
            v_row_error := 'Attendance values must be blank, 0, or 1.';
            exit;
          end if;
        end loop;
      end if;
    end if;

    if v_row_error is not null then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message',v_row_error);
      else
        v_errors_truncated := true;
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object(
      'ok',false,'dry_run',coalesce(p_dry_run,false),
      'inserted',0,'updated',0,'deleted',0,'skipped',0,
      'errors',v_errors,'errors_truncated',v_errors_truncated,
      'source_filename',v_filename,'columns_added',v_columns_added
    );
  end if;

  select count(*) into v_deleted
  from public.penalty_records pr
  where not (pr.student_id = any(v_student_ids));

  if coalesce(p_dry_run,false) then
    return jsonb_build_object(
      'ok',true,'dry_run',true,
      'inserted',v_inserted,'updated',v_updated,'deleted',v_deleted,'skipped',0,
      'errors','[]'::jsonb,'errors_truncated',false,
      'source_filename',v_filename,'columns_added',v_columns_added
    );
  end if;

  select coalesce(max(sort),0) into v_sort_base from public.penalty_columns;
  v_column_index := 0;
  for v_column in select value from jsonb_array_elements(coalesce(p_columns,'[]'::jsonb))
  loop
    v_column_index := v_column_index + 1;
    insert into public.penalty_columns(key,label,kind,event_key,sort,is_active)
    values(
      v_column->>'key',
      trim(v_column->>'label'),
      v_column->>'kind',
      case when v_column->>'kind' = 'attendance' then v_column->>'event_key' else null end,
      v_sort_base + v_column_index,
      true
    )
    on conflict(key) do update
    set label = excluded.label,
        kind = excluded.kind,
        event_key = excluded.event_key,
        sort = excluded.sort,
        is_active = true;
  end loop;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_last_name := trim(v_row->>'last_name');
    v_first_name := trim(v_row->>'first_name');
    select s.id into v_student_id
    from public.students s
    where s.is_active
      and public.norm_name(s.last_name) = public.norm_name(v_last_name)
      and public.norm_name(s.first_name) = public.norm_name(v_first_name)
    limit 1;

    v_new_cells := '{}'::jsonb;
    for v_column in select value from jsonb_array_elements(v_effective_columns)
    loop
      v_cell := v_row->'cells'->(v_column->>'key');
      if v_column->>'kind' = 'attendance' then
        v_cell_text := trim(coalesce(v_cell #>> '{}',''));
        v_new_cells := jsonb_set(
          v_new_cells,
          array[v_column->>'key'],
          to_jsonb(case when v_cell_text = '1' then 1 else 0 end),
          true
        );
      else
        v_new_cells := jsonb_set(
          v_new_cells,
          array[v_column->>'key'],
          to_jsonb(public.penalty_offset_done(v_cell)),
          true
        );
      end if;
    end loop;

    insert into public.penalty_records(
      student_id,cells,imported_at,imported_by,source_filename
    )
    values(v_student_id,v_new_cells,v_now,auth.uid(),v_filename)
    on conflict(student_id) do update
    set cells = excluded.cells,
        imported_at = excluded.imported_at,
        imported_by = excluded.imported_by,
        source_filename = excluded.source_filename;
  end loop;

  delete from public.penalty_records pr
  where not (pr.student_id = any(v_student_ids));

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  insert into public.audit_logs(
    actor_id,actor_name,actor_role,student_id,student_name,
    category,action_summary,old_value,new_value
  )
  values(
    auth.uid(),v_actor_name,
    (select role::text from public.profiles where id = auth.uid()),
    null,null,'Penalties',
    'Imported CSS penalties from ' || coalesce(v_filename,'unspecified file')
      || ': ' || v_inserted || ' added, ' || v_updated || ' updated, '
      || v_deleted || ' removed; ' || v_columns_added || ' columns added',
    jsonb_build_object('source_filename',v_filename),
    jsonb_build_object(
      'inserted',v_inserted,'updated',v_updated,'deleted',v_deleted,
      'columns_added',v_columns_added
    )
  );

  return jsonb_build_object(
    'ok',true,'dry_run',false,
    'inserted',v_inserted,'updated',v_updated,'deleted',v_deleted,'skipped',0,
    'errors','[]'::jsonb,'errors_truncated',false,
    'source_filename',v_filename,'columns_added',v_columns_added
  );
end;
$$;

revoke execute on function public.import_penalties(jsonb,boolean,text,jsonb) from public, anon;
grant execute on function public.import_penalties(jsonb,boolean,text,jsonb) to authenticated;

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
  v_task public.tasks;
begin
  if not public.is_mayor() then raise exception 'Only a mayor can update tasks.'; end if;
  if nullif(trim(coalesce(p_title,'')), '') is null or char_length(p_title) > 200 then raise exception 'Title must be 1 to 200 characters.'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'Amount cannot be negative.'; end if;
  if p_links is null or jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 5 then raise exception 'Links must be an array of at most 5 entries.'; end if;
  if exists(
    select 1 from jsonb_array_elements(p_links) l
    where nullif(trim(coalesce(l->>'label','')), '') is null
       or char_length(coalesce(l->>'label','')) > 200
       or nullif(trim(coalesce(l->>'url','')), '') is null
       or l->>'url' !~ '^https?://'
  ) then raise exception 'Every link needs a label and an http(s) URL.'; end if;

  select * into v_task from public.tasks where id = p_task_id;
  if not found then raise exception 'Task not found.'; end if;
  if v_task.is_system then
    update public.tasks
    set due_date = p_due_date, links = p_links
    where id = p_task_id;
    select count(*) into v_count from public.clearance_items where task_id = p_task_id;
    return jsonb_build_object('task_id',p_task_id,'assigned',v_count);
  end if;

  update public.tasks
  set title = trim(p_title),
      description = nullif(trim(coalesce(p_description,'')), ''),
      amount = p_amount,
      due_date = p_due_date,
      links = p_links
  where id = p_task_id;

  update public.clearance_items ci
  set title = trim(p_title),
      description = nullif(trim(coalesce(p_description,'')), ''),
      amount = coalesce(p_amount,0),
      amount_paid = least(ci.amount_paid, coalesce(p_amount,0))
  where ci.task_id = p_task_id;
  get diagnostics v_count = row_count;

  return jsonb_build_object('task_id', p_task_id, 'assigned', v_count);
end;
$$;

revoke execute on function public.update_task(uuid,text,text,numeric,date,jsonb) from public, anon;
grant execute on function public.update_task(uuid,text,text,numeric,date,jsonb) to authenticated;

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
  v_settings public.penalty_settings;
begin
  v_verification := public._verify_student(p_student_number, p_last_name, p_pin);
  if coalesce((v_verification->>'ok')::boolean, false) = false then return v_verification; end if;
  select * into v_student from public.students
  where id = (v_verification->>'student_id')::uuid;
  select ss.status into v_status from public.student_status ss
  where ss.student_id = v_student.id;
  select coalesce(sum(greatest(ci.amount - ci.amount_paid, 0)) filter (where ci.status = 'lacking'), 0)::numeric(10,2)
  into v_total
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', ci.id,
      'task_id', ci.task_id,
      'category', ci.category,
      'source_label', case ci.category
        when 'student_council' then 'Student Council (CCISC)'
        when 'minor_org' then 'Organization (CSS)'
        else 'Class (BSCS 4B)' end,
      'org_name', o.name,
      'title', ci.title,
      'description', ci.description,
      'amount', ci.amount,
      'amount_paid', ci.amount_paid,
      'item_type', ci.item_type,
      'type_tag', t.type_tag,
      'is_system', t.is_system,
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
    ) order by ci.category::text, ci.item_type::text, ci.title
  ), '[]'::jsonb)
  into v_items
  from public.clearance_items ci
  join public.statuses st on st.id = ci.status_id
  left join public.tasks t on t.id = ci.task_id
  left join public.organizations o on o.id = ci.org_id
  where ci.student_id = v_student.id;

  select coalesce(jsonb_agg(
    jsonb_build_object('key', legend.key, 'name', legend.name, 'color', legend.color, 'definition', legend.definition)
    order by legend.sort, legend.name
  ), '[]'::jsonb)
  into v_legend
  from (
    select distinct st.key, st.name, st.color, st.definition, st.sort
    from public.clearance_items ci
    join public.statuses st on st.id = ci.status_id
    where ci.student_id = v_student.id
  ) legend;

  select max(ci.updated_at) into v_last_updated
  from public.clearance_items ci where ci.student_id = v_student.id;
  select exists(select 1 from public.student_pins sp where sp.student_id = v_student.id) into v_has_pin;

  select * into v_settings from public.penalty_settings where id = 1;
  select jsonb_build_object(
    'absences', pr.absences,
    'events', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', event->>'key',
          'label', event->>'label',
          'session_count', (
            select count(*)::integer
            from public.penalty_columns pc
            where pc.is_active and pc.kind = 'attendance'
              and pc.event_key = event->>'key'
          ),
          'absences', coalesce((pr.event_counts->>(event->>'key'))::integer,0)
        ) order by event_order
      )
      from jsonb_array_elements(v_settings.events) with ordinality e(event,event_order)
    ), '[]'::jsonb),
    'offsets', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', pc.key,
          'label', pc.label,
          'done', coalesce((pr.cells->>pc.key)::boolean,false)
        ) order by pc.sort, pc.key
      )
      from public.penalty_columns pc
      where pc.is_active and pc.kind = 'offset'
    ), '[]'::jsonb),
    'total_penalties', pr.total_penalties,
    'imported_at', pr.imported_at,
    'sheet_url', v_settings.sheet_url
  ) into v_penalty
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

do $migration$
declare
  v_original record;
begin
  select * into v_original from pg_temp.phase7a_preserved_counts;
  if (select count(*) from public.students) <> v_original.students then
    raise exception 'Phase 7A changed the student count.';
  end if;
  if (select count(*) from public.clearance_items) <> v_original.clearance_items then
    raise exception 'Phase 7A changed the clearance-item count.';
  end if;
  if (select count(*) from public.statuses) <> v_original.statuses then
    raise exception 'Phase 7A changed the status count.';
  end if;
  if (select count(*) from public.audit_logs) <> v_original.audit_logs then
    raise exception 'Phase 7A changed the audit-log count.';
  end if;
  if (select count(*) from public.tasks) <> v_original.tasks then
    raise exception 'Phase 7A changed the task count.';
  end if;
  if (select count(*) from public.organizations) <> v_original.organizations then
    raise exception 'Phase 7A changed the organization count.';
  end if;
  if (select count(*) from public.penalty_records) <> v_original.penalty_records then
    raise exception 'Phase 7A changed the penalty-record count.';
  end if;
  if exists (
    select 1
    from pg_temp.phase7a_preserved_penalties before
    full join public.penalty_records after_record
      on after_record.student_id = before.student_id
    where before.student_id is null
       or after_record.student_id is null
       or before.total_penalties is distinct from after_record.total_penalties
  ) then
    raise exception 'Phase 7A changed a student penalty total.';
  end if;
  if exists(select 1 from public.clearance_items where amount_paid > amount) then
    raise exception 'Phase 7A found amount_paid greater than amount.';
  end if;
  if exists (
    select 1
    from public.penalty_records pr
    join public.clearance_items ci on ci.student_id = pr.student_id
    join public.tasks task on task.id = ci.task_id and task.system_key = 'css_penalty'
    where pr.total_penalties > 0
      and exists (
        select 1
        from public.penalty_tiers tier
        where tier.option = 'individual'
          and tier.min_penalties <= pr.total_penalties
          and (tier.max_penalties is null or tier.max_penalties >= pr.total_penalties)
      )
      and ci.amount is distinct from public.penalty_individual_cost(pr.total_penalties)
  ) then
    raise exception 'Phase 7A CSS penalty assignment amounts do not match their individual tiers.';
  end if;
end;
$migration$;

commit;
