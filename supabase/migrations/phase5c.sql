begin;

do $migration$
declare
  v_students bigint;
  v_items bigint;
  v_statuses bigint;
  v_pins bigint;
  v_audit bigint;
  v_tasks bigint;
  v_orgs bigint;
  v_penalties bigint;
begin
  select count(*) into v_students from public.students;
  select count(*) into v_items from public.clearance_items;
  select count(*) into v_statuses from public.statuses;
  select count(*) into v_pins from public.student_pins;
  select count(*) into v_audit from public.audit_logs;
  select count(*) into v_tasks from public.tasks;
  select count(*) into v_orgs from public.organizations;
  select count(*) into v_penalties from public.penalty_records;

  create temporary table phase5c_preserved_counts(
    students bigint,
    items bigint,
    statuses bigint,
    pins bigint,
    audit_logs bigint,
    tasks bigint,
    organizations bigint,
    penalties bigint
  ) on commit drop;
  insert into pg_temp.phase5c_preserved_counts
  values(v_students, v_items, v_statuses, v_pins, v_audit, v_tasks, v_orgs, v_penalties);
end;
$migration$;

create table if not exists public.penalty_settings(
  id smallint primary key default 1 check (id = 1),
  events jsonb not null default
    '[{"key":"u_week","label":"University Week","sessions":[1,2,3,4,5,6]},{"key":"general_assembly","label":"1st General Assembly","sessions":[7]},{"key":"alt_tab","label":"Alt+Tab","sessions":[8,9]}]'::jsonb,
  sheet_url text null check (sheet_url is null or sheet_url ~ '^https?://')
);

insert into public.penalty_settings(id)
values(1)
on conflict(id) do nothing;

alter table public.penalty_settings enable row level security;
revoke all on table public.penalty_settings from anon, authenticated;
grant select, insert, update, delete on table public.penalty_settings to authenticated;

drop policy if exists "penalty_settings_authenticated_read" on public.penalty_settings;
create policy "penalty_settings_authenticated_read"
on public.penalty_settings for select to authenticated
using (true);

drop policy if exists "penalty_settings_mayor_write" on public.penalty_settings;
create policy "penalty_settings_mayor_write"
on public.penalty_settings for all to authenticated
using (public.is_mayor()) with check (public.is_mayor());

create or replace function public.validate_penalty_settings()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_event jsonb;
  v_key text;
  v_label text;
  v_session_text text;
  v_session integer;
  v_keys text[] := '{}'::text[];
  v_sessions integer[] := '{}'::integer[];
begin
  if jsonb_typeof(new.events) is distinct from 'array' then
    raise exception 'Penalty settings must define events as a JSON array.';
  end if;
  if jsonb_array_length(new.events) <> 3 then
    raise exception 'Penalty settings must define exactly three attendance events.';
  end if;

  for v_event in select value from jsonb_array_elements(new.events)
  loop
    v_key := nullif(trim(coalesce(v_event->>'key','')), '');
    v_label := nullif(trim(coalesce(v_event->>'label','')), '');
    if v_key is null or v_key not in ('u_week','general_assembly','alt_tab') then
      raise exception 'Invalid penalty event key.';
    end if;
    if v_key = any(v_keys) then
      raise exception 'Penalty event keys must be unique.';
    end if;
    if v_label is null or char_length(v_label) > 100 then
      raise exception 'Each penalty event needs a label of 1 to 100 characters.';
    end if;
    if jsonb_typeof(v_event->'sessions') is distinct from 'array' then
      raise exception 'Each penalty event needs at least one session.';
    end if;
    if jsonb_array_length(v_event->'sessions') = 0 then
      raise exception 'Each penalty event needs at least one session.';
    end if;
    v_keys := array_append(v_keys, v_key);

    for v_session_text in
      select jsonb_array_elements_text(v_event->'sessions')
    loop
      if v_session_text is null then
        raise exception 'Penalty session numbers must be integers from 1 to 9.';
      end if;
      begin
        v_session := v_session_text::integer;
      exception when others then
        raise exception 'Penalty session numbers must be integers from 1 to 9.';
      end;
      if v_session < 1 or v_session > 9 then
        raise exception 'Penalty session numbers must be integers from 1 to 9.';
      end if;
      if v_session = any(v_sessions) then
        raise exception 'Each attendance session must belong to exactly one event.';
      end if;
      v_sessions := array_append(v_sessions, v_session);
    end loop;
  end loop;

  if cardinality(v_keys) <> 3 or cardinality(v_sessions) <> 9 then
    raise exception 'Penalty settings must assign all nine sessions to three events.';
  end if;
  if new.sheet_url is not null and new.sheet_url !~ '^https?://[^[:space:]]+$' then
    raise exception 'The penalty sheet URL must start with http:// or https://.';
  end if;
  new.id := 1;
  return new;
end;
$$;

drop trigger if exists penalty_settings_validate on public.penalty_settings;
create trigger penalty_settings_validate
before insert or update on public.penalty_settings
for each row execute function public.validate_penalty_settings();

alter table public.penalty_records
  add column if not exists sessions smallint[] not null
    default array_fill(0::smallint, array[18]),
  add column if not exists source_filename text null;

do $migration$
begin
  if exists(
    select 1
    from public.penalty_records
    where u_week > 12 or general_assembly > 2 or alt_tab > 4
  ) then
    raise exception 'Existing penalty counts exceed the 18 attendance cells and cannot be safely migrated.';
  end if;
end;
$migration$;

update public.penalty_records pr
set sessions = (
  select array_agg(
    case
      when cell_no <= 12 and cell_no <= pr.u_week then 1
      when cell_no between 13 and 14 and cell_no - 12 <= pr.general_assembly then 1
      when cell_no between 15 and 18 and cell_no - 14 <= pr.alt_tab then 1
      else 0
    end::smallint
    order by cell_no
  )
  from generate_series(1,18) as cells(cell_no)
);

alter table public.penalty_records
  drop constraint if exists penalty_records_sessions_shape_check,
  add constraint penalty_records_sessions_shape_check
    check (
      cardinality(sessions) = 18
      and array_position(sessions, null::smallint) is null
      and sessions <@ array[0::smallint,1::smallint]
    );

create or replace function public.recompute_penalty_record()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_settings public.penalty_settings;
  v_event jsonb;
  v_session_text text;
  v_session integer;
  v_count integer;
  v_u_week integer := 0;
  v_general_assembly integer := 0;
  v_alt_tab integer := 0;
begin
  if cardinality(new.sessions) <> 18
     or array_position(new.sessions, null::smallint) is not null
     or not (new.sessions <@ array[0::smallint,1::smallint]) then
    raise exception 'Penalty sessions must contain exactly 18 values of 0 or 1.';
  end if;

  select * into v_settings
  from public.penalty_settings
  where id = 1;
  if not found then
    raise exception 'Penalty settings are missing.';
  end if;

  for v_event in select value from jsonb_array_elements(v_settings.events)
  loop
    v_count := 0;
    for v_session_text in
      select jsonb_array_elements_text(v_event->'sessions')
    loop
      v_session := v_session_text::integer;
      v_count := v_count
        + coalesce(new.sessions[(v_session - 1) * 2 + 1], 0)
        + coalesce(new.sessions[(v_session - 1) * 2 + 2], 0);
    end loop;
    case v_event->>'key'
      when 'u_week' then v_u_week := v_count;
      when 'general_assembly' then v_general_assembly := v_count;
      when 'alt_tab' then v_alt_tab := v_count;
    end case;
  end loop;

  new.u_week := v_u_week;
  new.general_assembly := v_general_assembly;
  new.alt_tab := v_alt_tab;
  new.absences := v_u_week + v_general_assembly + v_alt_tab;
  new.total_penalties := greatest(
    0,
    new.absences
      - case when new.voting_done then 1 else 0 end
      - case when new.designs_prep_done then 1 else 0 end
      - case when new.designs_setup_done then 1 else 0 end
  );
  return new;
end;
$$;

drop trigger if exists penalty_records_recompute on public.penalty_records;
create trigger penalty_records_recompute
before insert or update on public.penalty_records
for each row execute function public.recompute_penalty_record();

create or replace function public.sync_penalty_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid;
  v_total integer;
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
      'Bring the items listed in your penalty breakdown',
      null, '[]'::jsonb, 'selected', true, 'css_penalty'
    )
    returning id into v_task_id;
  else
    update public.tasks
    set category = 'minor_org',
        org_id = v_org_id,
        type_tag = 'penalty',
        title = 'CSS penalty items',
        description = 'Bring the items listed in your penalty breakdown',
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
        or description is distinct from 'Bring the items listed in your penalty breakdown'
        or amount is not null
        or links is distinct from '[]'::jsonb
        or applies_to is distinct from 'selected'
        or is_system is distinct from true
        or system_key is distinct from 'css_penalty'
      );
    update public.clearance_items
    set category = 'minor_org',
        org_id = v_org_id,
        item_type = 'penalty',
        title = 'CSS penalty items',
        description = 'Bring the items listed in your penalty breakdown',
        amount = 0
    where task_id = v_task_id
      and (
        category is distinct from 'minor_org'::public.clearance_category
        or org_id is distinct from v_org_id
        or
        item_type is distinct from 'penalty'::public.item_type
        or title is distinct from 'CSS penalty items'
        or description is distinct from 'Bring the items listed in your penalty breakdown'
        or amount is distinct from 0
      );
  end if;

  select * into v_assignment
  from public.clearance_items
  where task_id = v_task_id and student_id = v_student_id;

  if v_total > 0 then
    if not found then
      insert into public.clearance_items(
        task_id, student_id, category, org_id, item_type, title,
        description, amount, is_settled, status, source
      )
      values(
        v_task_id, v_student_id, 'minor_org', v_org_id, 'penalty',
        'CSS penalty items', 'Bring the items listed in your penalty breakdown',
        0, false, 'lacking', 'new'
      )
      on conflict(task_id, student_id) do nothing;
    elsif v_assignment.status = 'exempt'
       and v_assignment.note = 'No penalties after offsets' then
      update public.clearance_items
      set status = 'lacking', note = null
      where id = v_assignment.id;
    end if;
  elsif found and v_assignment.status in ('lacking','pending') then
    update public.clearance_items
    set status = 'exempt', note = 'No penalties after offsets'
    where id = v_assignment.id;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists penalty_records_sync_task on public.penalty_records;
create trigger penalty_records_sync_task
after insert or update or delete on public.penalty_records
for each row execute function public.sync_penalty_task();

create or replace function public.recompute_penalties_after_settings_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.events is distinct from new.events then
    update public.penalty_records set sessions = sessions;
  end if;
  return new;
end;
$$;

drop trigger if exists penalty_settings_recompute_records on public.penalty_settings;
create trigger penalty_settings_recompute_records
after update of events on public.penalty_settings
for each row execute function public.recompute_penalties_after_settings_change();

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

create or replace function public.import_penalties(
  p_rows jsonb,
  p_dry_run boolean,
  p_source_filename text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_row_number integer;
  v_last_name text;
  v_first_name text;
  v_name_key text;
  v_match_count integer;
  v_student_id uuid;
  v_seen_names text[] := '{}'::text[];
  v_student_ids uuid[] := '{}'::uuid[];
  v_errors jsonb := '[]'::jsonb;
  v_errors_truncated boolean := false;
  v_sessions_json jsonb;
  v_cell text;
  v_index integer;
  v_sessions smallint[];
  v_voting boolean;
  v_prep boolean;
  v_setup boolean;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_deleted integer := 0;
  v_now timestamptz := now();
  v_filename text := nullif(trim(coalesce(p_source_filename,'')), '');
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can import penalties.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array.';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'The import must contain at least one student row.';
  end if;
  if char_length(coalesce(v_filename,'')) > 255 then
    raise exception 'The source filename must be 255 characters or fewer.';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    begin
      v_row_number := coalesce(nullif(trim(coalesce(v_row->>'row','')), '')::integer, 0);
    exception when others then
      v_row_number := 0;
    end;
    if jsonb_typeof(v_row) is distinct from 'object' then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Each row must be an object.');
      continue;
    end if;

    v_last_name := nullif(trim(coalesce(v_row->>'last_name','')), '');
    v_first_name := nullif(trim(coalesce(v_row->>'first_name','')), '');
    if v_last_name is null or v_first_name is null then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Last name and first name are required.');
    else
      v_name_key := public.norm_name(v_last_name) || '|' || public.norm_name(v_first_name);
      if v_name_key = any(v_seen_names) then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Duplicate student name in file.');
      else
        v_seen_names := array_append(v_seen_names,v_name_key);
      end if;

      select count(*) into v_match_count
      from public.students s
      where s.is_active
        and public.norm_name(s.last_name) = public.norm_name(v_last_name)
        and public.norm_name(s.first_name) = public.norm_name(v_first_name);
      if v_match_count = 0 then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','No matching active student.');
      elsif v_match_count > 1 then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','More than one matching active student.');
      else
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

    v_sessions_json := v_row->'sessions';
    if jsonb_typeof(v_sessions_json) is distinct from 'array' then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Sessions must contain exactly 18 cells.');
    elsif jsonb_array_length(v_sessions_json) <> 18 then
      v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Sessions must contain exactly 18 cells.');
    else
      for v_index in 0..17
      loop
        v_cell := trim(coalesce(v_sessions_json->>v_index,''));
        if v_cell not in ('','0','1') then
          v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Session values must be blank, 0, or 1.');
          exit;
        end if;
      end loop;
    end if;

    if jsonb_array_length(v_errors) >= 200 then
      v_errors_truncated := true;
      exit;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 200 then
    v_errors := (
      select jsonb_agg(value)
      from jsonb_array_elements(v_errors) with ordinality e(value, ord)
      where ord <= 200
    );
    v_errors_truncated := true;
  end if;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object(
      'ok', false,
      'dry_run', coalesce(p_dry_run,false),
      'inserted', 0,
      'updated', 0,
      'deleted', 0,
      'skipped', 0,
      'errors', v_errors,
      'errors_truncated', v_errors_truncated
    );
  end if;

  select count(*) into v_deleted
  from public.penalty_records pr
  where not (pr.student_id = any(v_student_ids));

  if coalesce(p_dry_run,false) then
    return jsonb_build_object(
      'ok', true,
      'dry_run', true,
      'inserted', v_inserted,
      'updated', v_updated,
      'deleted', v_deleted,
      'skipped', 0,
      'errors', '[]'::jsonb,
      'errors_truncated', false,
      'source_filename', v_filename
    );
  end if;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_last_name := trim(coalesce(v_row->>'last_name',''));
    v_first_name := trim(coalesce(v_row->>'first_name',''));
    select s.id into v_student_id
    from public.students s
    where s.is_active
      and public.norm_name(s.last_name) = public.norm_name(v_last_name)
      and public.norm_name(s.first_name) = public.norm_name(v_first_name)
    limit 1;

    v_sessions := '{}'::smallint[];
    v_sessions_json := v_row->'sessions';
    for v_index in 0..17
    loop
      v_cell := trim(coalesce(v_sessions_json->>v_index,''));
      v_sessions := array_append(v_sessions, case when v_cell = '1' then 1::smallint else 0::smallint end);
    end loop;
    v_voting := public.penalty_offset_done(v_row->'offset_voting');
    v_prep := public.penalty_offset_done(v_row->'offset_designs_prep');
    v_setup := public.penalty_offset_done(v_row->'offset_designs_setup');

    insert into public.penalty_records(
      student_id, sessions, voting_done, designs_prep_done, designs_setup_done,
      imported_at, imported_by, source_filename
    )
    values(
      v_student_id, v_sessions, v_voting, v_prep, v_setup,
      v_now, auth.uid(), v_filename
    )
    on conflict(student_id) do update
    set sessions = excluded.sessions,
        voting_done = excluded.voting_done,
        designs_prep_done = excluded.designs_prep_done,
        designs_setup_done = excluded.designs_setup_done,
        imported_at = excluded.imported_at,
        imported_by = excluded.imported_by,
        source_filename = excluded.source_filename;
  end loop;

  delete from public.penalty_records pr
  where not (pr.student_id = any(v_student_ids));

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, action_summary, old_value, new_value
  )
  values(
    auth.uid(),
    (select p.full_name from public.profiles p where p.id = auth.uid()),
    (select p.role::text from public.profiles p where p.id = auth.uid()),
    null,
    null,
    'Penalties',
    'Imported CSS penalties from ' || coalesce(v_filename,'unspecified file')
      || ': ' || v_inserted || ' added, ' || v_updated || ' updated, ' || v_deleted || ' removed',
    jsonb_build_object('source_filename',v_filename),
    jsonb_build_object('inserted',v_inserted,'updated',v_updated,'deleted',v_deleted)
  );

  return jsonb_build_object(
    'ok', true,
    'dry_run', false,
    'inserted', v_inserted,
    'updated', v_updated,
    'deleted', v_deleted,
    'skipped', 0,
    'errors', '[]'::jsonb,
    'errors_truncated', false,
    'source_filename', v_filename
  );
end;
$$;

create or replace function public.import_penalties(
  p_rows jsonb,
  p_dry_run boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_row_number integer;
  v_event jsonb;
  v_events jsonb;
  v_event_key text;
  v_session_text text;
  v_session integer;
  v_absences integer;
  v_u_week integer;
  v_general_assembly integer;
  v_alt_tab integer;
  v_remaining integer;
  v_slot integer;
  v_sessions smallint[];
  v_converted jsonb := '[]'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_error_message text;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can import penalties.';
  end if;

  if jsonb_typeof(p_rows) is distinct from 'array' then
    return public.import_penalties(p_rows,p_dry_run,null);
  end if;
  if jsonb_array_length(p_rows) = 0 then
    return public.import_penalties(p_rows,p_dry_run,null);
  end if;

  if exists(
    select 1
    from jsonb_array_elements(p_rows) as rows(value)
    where jsonb_typeof(value) = 'object' and value ? 'sessions'
  ) then
    return public.import_penalties(p_rows,p_dry_run,null);
  end if;

  select events into v_events
  from public.penalty_settings
  where id = 1;
  if v_events is null then
    raise exception 'Penalty settings are missing.';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_row_number := 0;
    begin
      if jsonb_typeof(v_row) is distinct from 'object' then
        raise exception 'Each row must be an object.';
      end if;
      begin
        v_row_number := coalesce(nullif(trim(coalesce(v_row->>'row','')), '')::integer, 0);
      exception when others then
        v_row_number := 0;
      end;

      v_u_week := coalesce(nullif(trim(coalesce(v_row->>'u_week','')), '')::integer, 0);
      v_general_assembly := coalesce(nullif(trim(coalesce(v_row->>'general_assembly','')), '')::integer, 0);
      v_alt_tab := coalesce(nullif(trim(coalesce(v_row->>'alt_tab','')), '')::integer, 0);
      v_absences := coalesce(nullif(trim(coalesce(v_row->>'absences','')), '')::integer,
        v_u_week + v_general_assembly + v_alt_tab);
      if v_u_week < 0 or v_general_assembly < 0 or v_alt_tab < 0
         or v_absences < 0
         or v_absences <> v_u_week + v_general_assembly + v_alt_tab then
        raise exception 'Absence counts must be non-negative and their event counts must sum to total absences.';
      end if;

      v_sessions := array_fill(0::smallint, array[18]);
      for v_event in select value from jsonb_array_elements(v_events)
      loop
        v_event_key := v_event->>'key';
        v_remaining := case v_event_key
          when 'u_week' then v_u_week
          when 'general_assembly' then v_general_assembly
          when 'alt_tab' then v_alt_tab
          else 0
        end;
        for v_session_text in
          select jsonb_array_elements_text(v_event->'sessions')
        loop
          v_session := v_session_text::integer;
          for v_slot in 1..2
          loop
            if v_remaining > 0 then
              v_sessions[(v_session - 1) * 2 + v_slot] := 1;
              v_remaining := v_remaining - 1;
            end if;
          end loop;
        end loop;
        if v_remaining > 0 then
          raise exception 'An event count exceeds its configured attendance-session capacity.';
        end if;
      end loop;

      v_converted := v_converted || jsonb_build_array(
        v_row || jsonb_build_object(
          'sessions', to_jsonb(v_sessions),
          'offset_voting', v_row->'voting_done',
          'offset_designs_prep', v_row->'designs_prep_done',
          'offset_designs_setup', v_row->'designs_setup_done'
        )
      );
    exception when others then
      get stacked diagnostics v_error_message = message_text;
      v_errors := v_errors || jsonb_build_object(
        'row', coalesce(v_row_number,0),
        'message', v_error_message
      );
    end;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object(
      'ok', false,
      'dry_run', coalesce(p_dry_run,false),
      'inserted', 0,
      'updated', 0,
      'deleted', 0,
      'skipped', 0,
      'errors', v_errors,
      'errors_truncated', false
    );
  end if;

  return public.import_penalties(v_converted,p_dry_run,null);
end;
$$;

revoke execute on function public.import_penalties(jsonb,boolean,text) from public, anon;
revoke execute on function public.import_penalties(jsonb,boolean) from public, anon;
grant execute on function public.import_penalties(jsonb,boolean,text) to authenticated;
grant execute on function public.import_penalties(jsonb,boolean) to authenticated;

create or replace function public.penalty_tier_counts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can view penalty tier counts.';
  end if;

  select jsonb_build_object(
    'zero_penalty_count',
      (select count(*) from public.students s
       left join public.penalty_records pr on pr.student_id = s.id
       where s.is_active and coalesce(pr.total_penalties,0) = 0),
    'tiers',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'min_penalties', t.min_penalties,
            'max_penalties', t.max_penalties,
            'count', coalesce(c.student_count,0)
          )
          order by t.min_penalties
        )
        from public.penalty_tiers t
        left join lateral (
          select count(*) as student_count
          from public.students s
          left join public.penalty_records pr on pr.student_id = s.id
          where s.is_active
            and coalesce(pr.total_penalties,0) > 0
            and coalesce(pr.total_penalties,0) >= t.min_penalties
            and (t.max_penalties is null or coalesce(pr.total_penalties,0) <= t.max_penalties)
        ) c on true
        where t.option = 'individual'
      ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.penalty_tier_counts() from public, anon;
grant execute on function public.penalty_tier_counts() to authenticated;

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
      'type_tag', t.type_tag,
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

  select * into v_settings from public.penalty_settings where id = 1;
  select jsonb_build_object(
    'absences', pr.absences,
    'events', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', event->>'key',
          'label', event->>'label',
          'session_count', jsonb_array_length(event->'sessions'),
          'absences', case event->>'key'
            when 'u_week' then pr.u_week
            when 'general_assembly' then pr.general_assembly
            when 'alt_tab' then pr.alt_tab
            else 0
          end
        )
        order by event_order
      )
      from jsonb_array_elements(v_settings.events) with ordinality e(event,event_order)
    ), '[]'::jsonb),
    'voting_done', pr.voting_done,
    'designs_prep_done', pr.designs_prep_done,
    'designs_setup_done', pr.designs_setup_done,
    'offsets', jsonb_build_array(
      jsonb_build_object('key','voting','label','Voting','done',pr.voting_done),
      jsonb_build_object('key','designs_prep','label','Design prep','done',pr.designs_prep_done),
      jsonb_build_object('key','designs_setup','label','Design setup','done',pr.designs_setup_done)
    ),
    'total_penalties', pr.total_penalties,
    'imported_at', pr.imported_at,
    'sheet_url', v_settings.sheet_url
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

do $migration$
declare
  v_original record;
begin
  select * into v_original from pg_temp.phase5c_preserved_counts;
  if (select count(*) from public.students) <> v_original.students then
    raise exception 'Phase 5C changed the student count.';
  end if;
  if (select count(*) from public.clearance_items) <> v_original.items then
    raise exception 'Phase 5C changed the clearance-item count.';
  end if;
  if (select count(*) from public.statuses) <> v_original.statuses then
    raise exception 'Phase 5C changed the status count.';
  end if;
  if (select count(*) from public.student_pins) <> v_original.pins then
    raise exception 'Phase 5C changed the student PIN count.';
  end if;
  if (select count(*) from public.audit_logs) <> v_original.audit_logs then
    raise exception 'Phase 5C changed the audit-log count.';
  end if;
  if (select count(*) from public.tasks) <> v_original.tasks then
    raise exception 'Phase 5C changed the task count.';
  end if;
  if (select count(*) from public.organizations) <> v_original.organizations then
    raise exception 'Phase 5C changed the organization count.';
  end if;
  if (select count(*) from public.penalty_records) <> v_original.penalties then
    raise exception 'Phase 5C changed the penalty-record count.';
  end if;
  if exists(select 1 from public.clearance_items where task_id is null or status_id is null) then
    raise exception 'Phase 5C found a clearance assignment without a task or status.';
  end if;
  if exists(
    select 1 from public.penalty_records
    where cardinality(sessions) <> 18
       or absences <> u_week + general_assembly + alt_tab
  ) then
    raise exception 'Phase 5C penalty session backfill verification failed.';
  end if;
end;
$migration$;

commit;
