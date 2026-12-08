begin;

alter table public.clearance_items
  add column if not exists status text,
  add column if not exists note text,
  add column if not exists receipt_ref text,
  add column if not exists paid_on date,
  add column if not exists receipt_amount numeric(10,2),
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists source text;

update public.clearance_items
set
  status = case when is_settled then 'complete' else 'lacking' end,
  source = 'new'
where status is null or source is null;

alter table public.clearance_items
  alter column status set default 'lacking',
  alter column status set not null,
  alter column source set default 'new',
  alter column source set not null,
  add constraint clearance_items_status_check
    check (status in ('complete','lacking','pending','exempt')),
  add constraint clearance_items_note_check
    check (note is null or char_length(note) <= 300),
  add constraint clearance_items_source_check
    check (source in ('new','legacy')),
  add constraint clearance_items_exempt_note_check
    check (status <> 'exempt' or length(trim(coalesce(note,''))) > 0);

create or replace function public.sync_clearance_item_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'lacking' or new.is_settled = false then
      new.is_settled := new.status in ('complete','exempt');
    else
      new.status := case when new.is_settled then 'complete' else 'lacking' end;
    end if;
  elsif new.status is distinct from old.status then
    new.is_settled := new.status in ('complete','exempt');
  elsif new.is_settled is distinct from old.is_settled then
    new.status := case when new.is_settled then 'complete' else 'lacking' end;
  end if;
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
    elsif new.status is distinct from old.status then
      if new.status = 'complete' then
        v_summary := 'Marked ''' || new.title || ''' as ' ||
          case when new.item_type = 'requirement' then 'COMPLETED' else 'PAID' end;
      elsif new.status = 'pending' then
        v_summary := 'Marked ''' || new.title || ''' as PENDING';
      elsif new.status = 'exempt' then
        v_summary := 'Marked ''' || new.title || ''' as EXEMPT';
      elsif new.status = 'lacking' then
        v_summary := 'Marked ''' || new.title || ''' as UNSETTLED';
      end if;
    elsif new.is_settled is distinct from old.is_settled then
      v_summary := 'Marked ''' || new.title || ''' as ' ||
        case when new.is_settled then 'PAID/COMPLETED' else 'UNSETTLED' end;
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

  select coalesce(sum(ci.amount) filter (
    where ci.is_settled = false
      and ci.item_type in ('fee', 'penalty')
  ), 0)::numeric(10,2)
  into v_total
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'category', ci.category,
      'org_name', o.name,
      'title', ci.title,
      'description', ci.description,
      'amount', ci.amount,
      'item_type', ci.item_type,
      'is_settled', ci.is_settled,
      'status', ci.status,
      'note', ci.note,
      'receipt_ref', ci.receipt_ref,
      'paid_on', ci.paid_on,
      'receipt_amount', ci.receipt_amount,
      'source', ci.source
    )
    order by o.name nulls first, ci.category::text, ci.item_type::text, ci.title
  ), '[]'::jsonb)
  into v_items
  from public.clearance_items ci
  left join public.organizations o on o.id = ci.org_id
  where ci.student_id = v_student.id;

  select max(ci.updated_at)
  into v_last_updated
  from public.clearance_items ci
  where ci.student_id = v_student.id;

  select exists(
    select 1
    from public.student_pins sp
    where sp.student_id = v_student.id
  )
  into v_has_pin;

  return jsonb_build_object(
    'ok', true,
    'student',
      jsonb_build_object(
        'student_number', v_student.student_number,
        'full_name', v_student.full_name,
        'status', v_status,
        'has_pin', v_has_pin
      ),
    'total_balance_due', v_total,
    'items', v_items,
    'last_updated', v_last_updated
  );
end;
$$;

revoke execute on function public.lookup_student(text, text, text) from public;
grant execute on function public.lookup_student(text, text, text) to anon, authenticated;

create or replace function public.assign_requirement(
  p_category public.clearance_category,
  p_org_id uuid,
  p_item_type public.item_type,
  p_title text,
  p_description text,
  p_amount numeric,
  p_regular_only boolean
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created integer := 0;
  v_student public.students;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can assign requirements.';
  end if;
  if p_category = 'minor_org' and p_org_id is null then
    raise exception 'An organization is required for minor_org.';
  end if;
  if p_category <> 'minor_org' and p_org_id is not null then
    raise exception 'Organization must be empty outside minor_org.';
  end if;
  if p_item_type <> 'requirement' then
    raise exception 'Assign requirement only accepts item_type requirement.';
  end if;
  if coalesce(p_amount, 0) <> 0 then
    raise exception 'Requirement amount must be 0.';
  end if;
  if nullif(trim(coalesce(p_title, '')), '') is null then
    raise exception 'Title is required.';
  end if;

  for v_student in
    select s.*
    from public.students s
    where s.is_active = true
      and (coalesce(p_regular_only, false) = false or s.student_type = 'regular')
  loop
    if not exists (
      select 1
      from public.clearance_items ci
      where ci.student_id = v_student.id
        and ci.category = p_category
        and ci.org_id is not distinct from p_org_id
        and ci.item_type = p_item_type
        and ci.title = p_title
    ) then
      insert into public.clearance_items(
        student_id, category, org_id, item_type, title, description,
        amount, is_settled, status, source
      )
      values(
        v_student.id, p_category, p_org_id, p_item_type,
        trim(p_title), nullif(trim(coalesce(p_description, '')), ''),
        0, false, 'lacking', 'new'
      );
      v_created := v_created + 1;
    end if;
  end loop;

  return v_created;
end;
$$;

revoke execute on function public.assign_requirement(
  public.clearance_category, uuid, public.item_type, text, text, numeric, boolean
) from public, anon;
grant execute on function public.assign_requirement(
  public.clearance_category, uuid, public.item_type, text, text, numeric, boolean
) to authenticated;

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
  v_existing_count integer;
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
    v_row_number := nullif(trim(coalesce(v_row->>'row', '')), '')::integer;
    if v_row_number is null then v_row_number := 0; end if;
    v_number := nullif(trim(coalesce(v_row->>'student_number', '')), '');
    v_category := lower(trim(coalesce(v_row->>'category', '')));
    v_org_name := nullif(trim(coalesce(v_row->>'organization', '')), '');
    v_item_type := lower(trim(coalesce(v_row->>'item_type', '')));
    v_title := nullif(trim(coalesce(v_row->>'title', '')), '');
    v_description := nullif(trim(coalesce(v_row->>'description', '')), '');
    v_amount_text := trim(coalesce(v_row->>'amount', ''));
    v_settled_text := lower(trim(coalesce(v_row->>'is_settled', '')));
    v_status_text := lower(trim(coalesce(v_row->>'status', '')));
    v_note := nullif(trim(coalesce(v_row->>'note', '')), '');
    v_receipt_ref := nullif(trim(coalesce(v_row->>'receipt_ref', '')), '');
    v_paid_on_text := trim(coalesce(v_row->>'paid_on', ''));

    select * into v_student
    from public.students
    where lower(student_number) = lower(coalesce(v_number, ''))
    limit 1;
    if v_student.id is null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Unknown student number');
    end if;

    if v_category not in ('student_council', 'minor_org', 'class') then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Invalid category');
    end if;
    if v_category = 'minor_org' then
      if v_org_name is null then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Organization is required for minor_org');
      else
        select * into v_org
        from public.organizations
        where lower(name) = lower(v_org_name)
        limit 1;
        if v_org.id is null and not p_create_orgs then
          v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Unknown organization');
        end if;
      end if;
    elsif v_org_name is not null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Organization must be empty unless category is minor_org');
    end if;

    if v_item_type not in ('fee', 'penalty', 'requirement') then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Invalid item type');
    end if;
    if v_title is null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Title is required');
    elsif char_length(v_title) > 200 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Title must be 200 characters or fewer');
    end if;

    v_amount := null;
    if v_amount_text ~ '^[-]?[0-9]+(\.[0-9]{1,2})?$' then
      v_amount := v_amount_text::numeric;
    else
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Amount must be numeric with at most 2 decimal places');
    end if;
    if v_amount is not null and v_amount < 0 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Amount cannot be negative');
    end if;
    if v_item_type = 'requirement' and v_amount is distinct from 0 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Requirements must have amount 0');
    end if;

    if v_settled_text not in ('true', 'false') then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'is_settled must be true or false');
    else
      v_settled := v_settled_text::boolean;
    end if;

    v_status := null;
    if v_status_text <> '' then
      if v_status_text in ('complete','green','paid','done') then
        v_status := 'complete';
      elsif v_status_text in ('lacking','red','unpaid','missing') then
        v_status := 'lacking';
      elsif v_status_text in ('pending','yellow') then
        v_status := 'pending';
      elsif v_status_text in ('exempt','gray','grey','not received') then
        v_status := 'exempt';
      else
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Invalid status');
      end if;
    else
      v_status := case when v_settled then 'complete' else 'lacking' end;
    end if;

    if v_status = 'exempt' and char_length(coalesce(v_note, '')) = 0 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Exempt items require a note');
    end if;
    if v_note is not null and char_length(v_note) > 300 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Note must be 300 characters or fewer');
    end if;
    if v_paid_on_text <> '' then
      begin
        v_paid_on := v_paid_on_text::date;
      exception when others then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'paid_on must be a valid date');
      end;
    end if;

    v_settled := v_status in ('complete','exempt');
    v_source := case
      when v_status = 'complete' and v_item_type in ('fee','penalty') then 'legacy'
      else 'new'
    end;

    if jsonb_array_length(v_errors) >= 200 then
      v_errors_truncated := true;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 200 then
    v_errors := (
      select jsonb_agg(value)
      from jsonb_array_elements(v_errors) with ordinality e(value, ord)
      where ord <= 200
    );
  end if;

  if jsonb_array_length(v_errors) = 0 then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_number := trim(coalesce(v_row->>'student_number', ''));
      v_category := lower(trim(coalesce(v_row->>'category', '')));
      v_org_name := nullif(trim(coalesce(v_row->>'organization', '')), '');
      v_item_type := lower(trim(coalesce(v_row->>'item_type', '')));
      v_title := trim(coalesce(v_row->>'title', ''));
      v_description := nullif(trim(coalesce(v_row->>'description', '')), '');
      v_amount := trim(coalesce(v_row->>'amount', '0'))::numeric;
      v_settled_text := lower(trim(coalesce(v_row->>'is_settled', '')));
      v_status_text := lower(trim(coalesce(v_row->>'status', '')));
      v_note := nullif(trim(coalesce(v_row->>'note', '')), '');
      v_receipt_ref := nullif(trim(coalesce(v_row->>'receipt_ref', '')), '');
      v_paid_on_text := trim(coalesce(v_row->>'paid_on', ''));

      if v_status_text in ('complete','green','paid','done') then
        v_status := 'complete';
      elsif v_status_text in ('lacking','red','unpaid','missing') then
        v_status := 'lacking';
      elsif v_status_text in ('pending','yellow') then
        v_status := 'pending';
      elsif v_status_text in ('exempt','gray','grey','not received') then
        v_status := 'exempt';
      elsif v_status_text = '' then
        v_status := case
          when lower(trim(v_settled_text)) = 'true' then 'complete'
          else 'lacking'
        end;
      end if;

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
          v_orgs_created := v_orgs_created + 1;
        elsif v_org.id is null and p_create_orgs and p_dry_run then
          select * into v_org
          from public.organizations
          where lower(name) = lower(v_org_name)
          limit 1;
          if v_org.id is null then v_orgs_created := v_orgs_created + 1; end if;
        end if;
      end if;

      v_file_key := lower(v_number) || '|' || v_category || '|' ||
                    lower(coalesce(v_org_name, '')) || '|' || v_item_type || '|' ||
                    v_title || '|' || v_amount::text;
      if v_file_key = any(v_seen_keys) then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      v_seen_keys := array_append(v_seen_keys, v_file_key);

      select count(*) into v_existing_count
      from public.clearance_items ci
      where ci.student_id = v_student.id
        and ci.category::text = v_category
        and ci.org_id is not distinct from v_org.id
        and ci.item_type::text = v_item_type
        and ci.title = v_title
        and ci.amount = v_amount;
      if v_existing_count > 0 then
        v_skipped := v_skipped + 1;
      elsif not p_dry_run then
        insert into public.clearance_items(
          student_id, category, org_id, item_type, title, description,
          amount, is_settled, status, note, receipt_ref, paid_on, source
        )
        values(
          v_student.id, v_category::public.clearance_category,
          v_org.id, v_item_type::public.item_type,
          v_title, v_description, v_amount, v_settled, v_status,
          v_note, v_receipt_ref, v_paid_on, v_source
        );
        v_inserted := v_inserted + 1;
      else
        v_inserted := v_inserted + 1;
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
    values(auth.uid(), v_actor_name, v_actor_role, null, null,
           'Import', v_summary, null, null);
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'dry_run', coalesce(p_dry_run, false),
    'inserted', v_inserted,
    'updated', 0,
    'skipped', v_skipped,
    'errors', v_errors,
    'errors_truncated', v_errors_truncated,
    'orgs_created', v_orgs_created
  );
end;
$$;

revoke execute on function public.import_clearance_items(jsonb, boolean, boolean)
  from public, anon;
grant execute on function public.import_clearance_items(jsonb, boolean, boolean)
  to authenticated;

commit;
