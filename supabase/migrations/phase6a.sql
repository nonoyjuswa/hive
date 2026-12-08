begin;

do $migration$
declare
  v_items bigint;
  v_audit bigint;
begin
  select count(*) into v_items from public.clearance_items;
  select count(*) into v_audit from public.audit_logs;
  create temporary table phase6a_preserved_counts(items bigint, audit_logs bigint) on commit drop;
  insert into pg_temp.phase6a_preserved_counts values(v_items, v_audit);
end;
$migration$;

alter table public.clearance_items
  add column if not exists amount_paid numeric(10,2) not null default 0;

alter table public.clearance_items
  drop constraint if exists clearance_items_amount_paid_check,
  add constraint clearance_items_amount_paid_check
    check (amount_paid >= 0 and amount_paid <= amount);

alter table public.clearance_items disable trigger clearance_items_audit;
alter table public.clearance_items disable trigger clearance_items_touch_updated_at;

update public.clearance_items
set amount_paid = amount
where status = 'complete' and amount > 0;

alter table public.clearance_items enable trigger clearance_items_audit;
alter table public.clearance_items enable trigger clearance_items_touch_updated_at;

do $migration$
declare
  v_original record;
begin
  select * into v_original from pg_temp.phase6a_preserved_counts;
  if (select count(*) from public.clearance_items) <> v_original.items then
    raise exception 'Phase 6A changed the clearance-item count.';
  end if;
  if (select count(*) from public.audit_logs) <> v_original.audit_logs then
    raise exception 'Phase 6A changed the audit-log count.';
  end if;
end;
$migration$;

create or replace function public.sync_clearance_item_status()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_status public.statuses;
begin
  if tg_op = 'UPDATE' and new.status_id is distinct from old.status_id then
    select * into v_status from public.statuses
    where id = new.status_id and is_active;
  elsif new.status_id is not null
    and (tg_op = 'INSERT' or new.status is not distinct from old.status) then
    select * into v_status from public.statuses
    where id = new.status_id and is_active;
  else
    select * into v_status
    from public.statuses s
    where s.key = new.status
      and s.is_active
      and (
        s.scope = 'core'
        or (s.scope = 'optional' and exists(
          select 1 from public.task_statuses ts
          where ts.task_id = new.task_id and ts.status_id = s.id
        ))
        or (s.scope = 'task' and s.task_id = new.task_id)
      )
    order by case s.scope when 'core' then 1 when 'optional' then 2 else 3 end
    limit 1;
  end if;

  if v_status.id is null then raise exception 'Unknown or inactive clearance status.'; end if;
  if not (
    v_status.scope = 'core'
    or (v_status.scope = 'optional' and exists(
      select 1 from public.task_statuses ts
      where ts.task_id = new.task_id and ts.status_id = v_status.id
    ))
    or (v_status.scope = 'task' and v_status.task_id = new.task_id)
  ) then raise exception 'Status is not enabled for this task.'; end if;
  if v_status.requires_note and nullif(trim(coalesce(new.note,'')), '') is null then
    raise exception 'This status requires a note.';
  end if;

  if v_status.key = 'lacking'
    and new.amount > 0
    and new.amount_paid >= new.amount
    and (tg_op = 'INSERT' or new.amount_paid is distinct from old.amount_paid) then
    select * into v_status from public.statuses
    where key = 'complete' and scope = 'core' and task_id is null and is_active
    limit 1;
  end if;
  if v_status.key = 'complete' and new.amount > 0 then
    new.amount_paid := new.amount;
  end if;
  if tg_op = 'UPDATE'
    and old.status = 'complete'
    and v_status.key = 'lacking'
    and new.amount_paid is not distinct from old.amount_paid
    and new.amount > 0 then
    new.amount_paid := 0;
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
  select p.full_name, p.role::text into v_actor_name, v_actor_role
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
    elsif new.amount_paid is distinct from old.amount_paid then
      v_summary := 'Recorded payment on ''' || new.title || ''': ' ||
        public.format_peso_summary(new.amount_paid) || ' of ' ||
        public.format_peso_summary(new.amount) || ' paid';
    else
      v_summary := 'Updated ' || new.item_type::text || ' ''' || new.title || '''';
    end if;
  end if;

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, item_id, action_summary, old_value, new_value
  ) values(
    auth.uid(), v_actor_name, v_actor_role, v_student_id, v_student_name,
    v_category, v_item_id, v_summary,
    case when tg_op in ('DELETE','UPDATE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists clearance_items_audit on public.clearance_items;
create trigger clearance_items_audit
after insert or update or delete on public.clearance_items
for each row execute function public.log_clearance_change();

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
    select 1 from jsonb_array_elements(p_links) l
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
          'session_count', jsonb_array_length(event->'sessions'),
          'absences', case event->>'key'
            when 'u_week' then pr.u_week
            when 'general_assembly' then pr.general_assembly
            when 'alt_tab' then pr.alt_tab
            else 0 end
        ) order by event_order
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

create or replace function public.import_task_updates(
  p_task_id uuid,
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
  v_student_number text;
  v_full_name text;
  v_last_name text;
  v_first_name text;
  v_status_text text;
  v_status_key text;
  v_amount_paid numeric;
  v_receipt_ref text;
  v_paid_on_text text;
  v_paid_on date;
  v_note text;
  v_student public.students;
  v_match_count integer;
  v_assignment public.clearance_items;
  v_task public.tasks;
  v_status_row public.statuses;
  v_errors jsonb := '[]'::jsonb;
  v_errors_truncated boolean := false;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_preview jsonb := '[]'::jsonb;
  v_seen_students uuid[] := '{}'::uuid[];
  v_old_amount_paid numeric;
  v_old_status text;
  v_new_amount_paid numeric;
  v_new_status text;
  v_new_note text;
  v_new_receipt_ref text;
  v_new_paid_on date;
  v_effective_status public.statuses;
  v_student_name text;
  v_row_changed boolean;
  v_normalized_full text;
  v_actor_name text;
begin
  if not public.is_mayor() then raise exception 'Only a mayor can import task updates.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'p_rows must be a JSON array.'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'A task update import cannot contain more than 2000 rows.'; end if;

  select * into v_task from public.tasks where id = p_task_id;
  if v_task.id is null then raise exception 'Task not found.'; end if;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    begin
      v_row_number := nullif(trim(coalesce(v_row->>'row','')), '')::integer;
    exception when others then v_row_number := 0; end;
    if v_row_number is null then v_row_number := 0; end if;

    v_student_number := nullif(trim(coalesce(v_row->>'student_number','')), '');
    v_full_name := nullif(trim(coalesce(v_row->>'full_name','')), '');
    v_last_name := nullif(trim(coalesce(v_row->>'last_name','')), '');
    v_first_name := nullif(trim(coalesce(v_row->>'first_name','')), '');
    v_status_text := nullif(trim(coalesce(v_row->>'status','')), '');
    v_amount_paid := null;
    if v_row ? 'amount_paid' and coalesce(v_row->>'amount_paid','') <> '' then
      begin
        v_amount_paid := (v_row->>'amount_paid')::numeric;
      exception when others then
        if jsonb_array_length(v_errors) < 200 then
          v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Amount paid must be a number.');
        else v_errors_truncated := true; end if;
      end;
    end if;
    v_receipt_ref := nullif(trim(coalesce(v_row->>'receipt_ref','')), '');
    v_paid_on_text := nullif(trim(coalesce(v_row->>'paid_on','')), '');
    v_paid_on := null;
    if v_paid_on_text is not null then
      if v_paid_on_text !~ '^\d{4}-\d{2}-\d{2}$' then
        if jsonb_array_length(v_errors) < 200 then
          v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Use YYYY-MM-DD');
        else v_errors_truncated := true; end if;
      else
        begin
          v_paid_on := v_paid_on_text::date;
        exception when others then
          if jsonb_array_length(v_errors) < 200 then
            v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Use YYYY-MM-DD');
          else v_errors_truncated := true; end if;
        end;
      end if;
    end if;
    v_note := nullif(trim(coalesce(v_row->>'note','')), '');
    if char_length(coalesce(v_note,'')) > 300 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Note must be 300 characters or fewer');
      else v_errors_truncated := true; end if;
    end if;
    if char_length(coalesce(v_receipt_ref,'')) > 100 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Receipt reference must be 100 characters or fewer');
      else v_errors_truncated := true; end if;
    end if;

    v_student := null;
    v_match_count := 0;
    if v_student_number is not null then
      select * into v_student from public.students
      where is_active and lower(trim(student_number)) = lower(v_student_number)
      limit 1;
      if v_student.id is null then
        if jsonb_array_length(v_errors) < 200 then
          v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','No matching active student');
        else v_errors_truncated := true; end if;
      end if;
    elsif v_last_name is not null and v_first_name is not null then
      select count(*) into v_match_count from public.students
      where is_active
        and public.norm_name(last_name) = public.norm_name(v_last_name)
        and public.norm_name(first_name) = public.norm_name(v_first_name);
      if v_match_count = 0 then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','No matching active student'); else v_errors_truncated := true; end if;
      elsif v_match_count > 1 then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','More than one matching student'); else v_errors_truncated := true; end if;
      else
        select * into v_student from public.students
        where is_active
          and public.norm_name(last_name) = public.norm_name(v_last_name)
          and public.norm_name(first_name) = public.norm_name(v_first_name)
        limit 1;
      end if;
    elsif v_full_name is not null then
      v_normalized_full := public.norm_name(replace(v_full_name, ',', ''));
      select count(*) into v_match_count from public.students
      where is_active
        and (
          public.norm_name(full_name) = v_normalized_full
          or public.norm_name(first_name || ' ' || last_name) = v_normalized_full
          or public.norm_name(last_name || ' ' || first_name) = v_normalized_full
        );
      if v_match_count = 0 then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','No matching active student'); else v_errors_truncated := true; end if;
      elsif v_match_count > 1 then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','More than one matching student'); else v_errors_truncated := true; end if;
      else
        select * into v_student from public.students
        where is_active
          and (
            public.norm_name(full_name) = v_normalized_full
            or public.norm_name(first_name || ' ' || last_name) = v_normalized_full
            or public.norm_name(last_name || ' ' || first_name) = v_normalized_full
          )
        limit 1;
      end if;
    else
      if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','No matching active student'); else v_errors_truncated := true; end if;
    end if;

    v_assignment := null;
    if v_student.id is not null then
      if v_student.id = any(v_seen_students) then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Duplicate student in this file'); else v_errors_truncated := true; end if;
      else
        v_seen_students := array_append(v_seen_students, v_student.id);
      end if;
      select * into v_assignment from public.clearance_items
      where task_id = p_task_id and student_id = v_student.id
      limit 1;
      if v_assignment.id is null then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Student is not assigned to this task'); else v_errors_truncated := true; end if;
      end if;
    end if;

    if v_assignment.id is not null and v_amount_paid is not null then
      if v_amount_paid < 0 then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Amount paid cannot be negative.'); else v_errors_truncated := true; end if;
      elsif v_amount_paid > v_assignment.amount then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Amount paid cannot exceed the amount due'); else v_errors_truncated := true; end if;
      elsif v_assignment.amount = 0 and v_amount_paid > 0 then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Amount paid cannot exceed the amount due'); else v_errors_truncated := true; end if;
      end if;
    end if;

    v_status_row := null;
    if v_assignment.id is not null and v_status_text is not null then
      select * into v_status_row from public.statuses
      where is_active
        and (lower(key) = lower(v_status_text) or lower(name) = lower(v_status_text));
      if v_status_row.id is null then
        v_status_key := public.normalize_import_status(v_status_text);
        select * into v_status_row from public.statuses
        where is_active and key = v_status_key
        limit 1;
      end if;
      if v_status_row.id is null then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Unknown or inactive status'); else v_errors_truncated := true; end if;
      elsif not (
        v_status_row.scope = 'core'
        or (v_status_row.scope = 'optional' and exists(
          select 1 from public.task_statuses ts where ts.task_id = p_task_id and ts.status_id = v_status_row.id
        ))
        or (v_status_row.scope = 'task' and v_status_row.task_id = p_task_id)
      ) then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','Status is not allowed for this task'); else v_errors_truncated := true; end if;
      end if;
    end if;

    if v_assignment.id is not null then
      v_new_amount_paid := coalesce(v_amount_paid, v_assignment.amount_paid);
      v_new_status := coalesce(v_status_row.key, v_assignment.status);
      v_new_note := coalesce(v_note, v_assignment.note);
      v_new_receipt_ref := coalesce(v_receipt_ref, v_assignment.receipt_ref);
      v_new_paid_on := coalesce(v_paid_on, v_assignment.paid_on);
      if v_status_row.requires_note and nullif(trim(coalesce(v_new_note,'')), '') is null then
        if jsonb_array_length(v_errors) < 200 then v_errors := v_errors || jsonb_build_object('row',v_row_number,'message','This status requires a note'); else v_errors_truncated := true; end if;
      end if;

      v_student_name := v_student.full_name;
      v_old_amount_paid := v_assignment.amount_paid;
      v_old_status := v_assignment.status;
      v_row_changed :=
        v_new_amount_paid is distinct from v_assignment.amount_paid
        or v_new_status is distinct from v_assignment.status
        or v_new_note is distinct from v_assignment.note
        or v_new_receipt_ref is distinct from v_assignment.receipt_ref
        or v_new_paid_on is distinct from v_assignment.paid_on;
      if jsonb_array_length(v_preview) < 200 then
        v_preview := v_preview || jsonb_build_object(
          'row',v_row_number,
          'student_name',v_student_name,
          'student_number',v_student.student_number,
          'old_amount_paid',v_old_amount_paid,
          'new_amount_paid',v_new_amount_paid,
          'old_status',v_old_status,
          'new_status',v_new_status
        );
      end if;

      if v_row_changed then v_updated := v_updated + 1; else v_unchanged := v_unchanged + 1; end if;
    end if;
  end loop;

  if jsonb_array_length(v_errors) = 0 and not coalesce(p_dry_run,true) then
    v_updated := 0;
    v_unchanged := 0;
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_row_number := null;
      v_student_number := nullif(trim(coalesce(v_row->>'student_number','')), '');
      v_full_name := nullif(trim(coalesce(v_row->>'full_name','')), '');
      v_last_name := nullif(trim(coalesce(v_row->>'last_name','')), '');
      v_first_name := nullif(trim(coalesce(v_row->>'first_name','')), '');
      v_student := null;
      v_assignment := null;
      if v_student_number is not null then
        select * into v_student from public.students
        where is_active and lower(trim(student_number)) = lower(v_student_number) limit 1;
      elsif v_last_name is not null and v_first_name is not null then
        select * into v_student from public.students
        where is_active and public.norm_name(last_name)=public.norm_name(v_last_name)
          and public.norm_name(first_name)=public.norm_name(v_first_name) limit 1;
      elsif v_full_name is not null then
        v_normalized_full := public.norm_name(replace(v_full_name, ',', ''));
        select * into v_student from public.students
        where is_active and (
          public.norm_name(full_name)=v_normalized_full
          or public.norm_name(first_name || ' ' || last_name)=v_normalized_full
          or public.norm_name(last_name || ' ' || first_name)=v_normalized_full
        ) limit 1;
      end if;
      if v_student.id is not null then
        select * into v_assignment from public.clearance_items
        where task_id=p_task_id and student_id=v_student.id limit 1;
      end if;
      if v_assignment.id is not null then
        v_amount_paid := null;
        if v_row ? 'amount_paid' and coalesce(v_row->>'amount_paid','') <> '' then
          begin v_amount_paid := (v_row->>'amount_paid')::numeric; exception when others then v_amount_paid := null; end;
        end if;
        v_status_text := nullif(trim(coalesce(v_row->>'status','')), '');
        v_status_row := null;
        if v_status_text is not null then
          select * into v_status_row from public.statuses
          where is_active and (lower(key)=lower(v_status_text) or lower(name)=lower(v_status_text));
          if v_status_row.id is null then
            select * into v_status_row from public.statuses
            where is_active and key=public.normalize_import_status(v_status_text) limit 1;
          end if;
        end if;
        v_note := nullif(trim(coalesce(v_row->>'note','')), '');
        v_receipt_ref := nullif(trim(coalesce(v_row->>'receipt_ref','')), '');
        v_paid_on_text := nullif(trim(coalesce(v_row->>'paid_on','')), '');
        v_paid_on := null;
        if v_paid_on_text is not null then begin v_paid_on := v_paid_on_text::date; exception when others then v_paid_on := null; end; end if;
        v_new_amount_paid := coalesce(v_amount_paid,v_assignment.amount_paid);
        v_new_status := coalesce(v_status_row.key,v_assignment.status);
        v_new_note := coalesce(v_note,v_assignment.note);
        v_new_receipt_ref := coalesce(v_receipt_ref,v_assignment.receipt_ref);
        v_new_paid_on := coalesce(v_paid_on,v_assignment.paid_on);
        v_row_changed :=
          v_new_amount_paid is distinct from v_assignment.amount_paid
          or v_new_status is distinct from v_assignment.status
          or v_new_note is distinct from v_assignment.note
          or v_new_receipt_ref is distinct from v_assignment.receipt_ref
          or v_new_paid_on is distinct from v_assignment.paid_on;
        if v_row_changed then
          update public.clearance_items
          set amount_paid=v_new_amount_paid,
              status=v_new_status,
              note=v_new_note,
              receipt_ref=v_new_receipt_ref,
              paid_on=v_new_paid_on
          where id=v_assignment.id;
          v_updated := v_updated + 1;
        else v_unchanged := v_unchanged + 1; end if;
      end if;
    end loop;

    select full_name into v_actor_name from public.profiles where id=auth.uid();
    insert into public.audit_logs(
      actor_id,actor_name,actor_role,student_id,student_name,category,item_id,action_summary,old_value,new_value
    ) values(
      auth.uid(),v_actor_name,(select role::text from public.profiles where id=auth.uid()),null,null,
      'Import',null,
      'Imported updates for task ''' || v_task.title || ''': ' || v_updated || ' updated',
      null,null
    );
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors)=0,
    'dry_run', coalesce(p_dry_run,true),
    'updated', v_updated,
    'unchanged', v_unchanged,
    'errors', v_errors,
    'errors_truncated', v_errors_truncated,
    'preview', v_preview
  );
end;
$$;

revoke execute on function public.import_task_updates(uuid,jsonb,boolean) from public, anon;
grant execute on function public.import_task_updates(uuid,jsonb,boolean) to authenticated;

do $migration$
begin
  if not exists(
    select 1 from pg_constraint
    where conname = 'clearance_items_amount_paid_check'
      and conrelid = 'public.clearance_items'::regclass
  ) then raise exception 'Phase 6A amount-paid constraint is missing.'; end if;
  if exists(select 1 from public.clearance_items where amount_paid > amount) then
    raise exception 'Phase 6A found amount_paid greater than amount.';
  end if;
  if has_function_privilege('anon','public.import_task_updates(uuid,jsonb,boolean)','EXECUTE') then
    raise exception 'Anon can execute import_task_updates.';
  end if;
end;
$migration$;

commit;
