begin;

-- This migration uses the same table privileges as the other admin migrations.
grant select, insert, update, delete on table public.clearance_items to authenticated;

-- Import a student master list. The function checks every row before any
-- insert or update, so a bad row makes the whole import all-or-nothing.
create or replace function public.import_students(
  p_rows jsonb,
  p_dry_run boolean,
  p_update_existing boolean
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
  v_name text;
  v_existing public.students;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_errors jsonb := '[]'::jsonb;
  v_errors_truncated boolean := false;
  v_actor_name text;
  v_actor_role text;
  v_summary text;
  v_seen_numbers text[] := '{}'::text[];
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can import students.';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array.';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_row_number := nullif(trim(coalesce(v_row->>'row', '')), '')::integer;
    v_number := nullif(trim(coalesce(v_row->>'student_number', '')), '');
    v_name := nullif(trim(coalesce(v_row->>'full_name', '')), '');

    if v_row_number is null then
      v_row_number := 0;
    end if;
    if v_number is null then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Student number is required');
      else
        v_errors_truncated := true;
      end if;
    elsif char_length(v_number) > 40 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Student number must be 40 characters or fewer');
      else
        v_errors_truncated := true;
      end if;
    end if;
    if v_name is null then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Full name is required');
      else
        v_errors_truncated := true;
      end if;
    elsif char_length(v_name) > 150 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Full name must be 150 characters or fewer');
      else
        v_errors_truncated := true;
      end if;
    end if;
    if v_number is not null and lower(v_number) = any(v_seen_numbers) then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Duplicate student number in this file');
      else
        v_errors_truncated := true;
      end if;
    elsif v_number is not null then
      v_seen_numbers := array_append(v_seen_numbers, lower(v_number));
    end if;
  end loop;

  if jsonb_array_length(v_errors) = 0 then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_row_number := nullif(trim(coalesce(v_row->>'row', '')), '')::integer;
      v_number := trim(coalesce(v_row->>'student_number', ''));
      v_name := trim(coalesce(v_row->>'full_name', ''));

      select * into v_existing
      from public.students
      where lower(student_number) = lower(v_number)
      limit 1;

      if v_existing.id is not null then
        if p_update_existing then
          v_updated := v_updated + 1;
          if not p_dry_run then
            update public.students
            set full_name = v_name, is_active = true
            where id = v_existing.id;
          end if;
        else
          v_skipped := v_skipped + 1;
        end if;
      else
        v_inserted := v_inserted + 1;
        if not p_dry_run then
          insert into public.students(student_number, full_name, is_active)
          values(v_number, v_name, true);
        end if;
      end if;
    end loop;
  end if;

  if not p_dry_run and jsonb_array_length(v_errors) = 0 then
    select p.full_name, p.role::text into v_actor_name, v_actor_role
    from public.profiles p where p.id = auth.uid();
    v_summary := 'Imported students: ' || v_inserted || ' added, ' ||
                 v_updated || ' updated, ' || v_skipped || ' skipped';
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
    'updated', v_updated,
    'skipped', v_skipped,
    'errors', v_errors,
    'errors_truncated', v_errors_truncated
  );
end if;
$$;

revoke execute on function public.import_students(jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_students(jsonb, boolean, boolean) to authenticated;

-- Import clearance items. Organizations may be created as part of the import,
-- but no rows are written unless every supplied item passes validation.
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

    select * into v_student
    from public.students
    where lower(student_number) = lower(coalesce(v_number, ''))
    limit 1;
    if v_student.id is null then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Unknown student number');
      else v_errors_truncated := true; end if;
    end if;

    if v_category not in ('student_council', 'minor_org', 'class') then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Invalid category');
      else v_errors_truncated := true; end if;
    end if;
    if v_category = 'minor_org' then
      if v_org_name is null then
        if jsonb_array_length(v_errors) < 200 then
          v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Organization is required for minor_org');
        else v_errors_truncated := true; end if;
      else
        select * into v_org from public.organizations
        where lower(name) = lower(v_org_name) limit 1;
        if v_org.id is null and not p_create_orgs then
          if jsonb_array_length(v_errors) < 200 then
            v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Unknown organization');
          else v_errors_truncated := true; end if;
        end if;
      end if;
    elsif v_org_name is not null then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Organization must be empty unless category is minor_org');
      else v_errors_truncated := true; end if;
    end if;

    if v_item_type not in ('fee', 'penalty', 'requirement') then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Invalid item type');
      else v_errors_truncated := true; end if;
    end if;
    if v_title is null then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Title is required');
      else v_errors_truncated := true; end if;
    elsif char_length(v_title) > 200 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Title must be 200 characters or fewer');
      else v_errors_truncated := true; end if;
    end if;

    v_amount := null;
    if v_amount_text ~ '^[-]?[0-9]+(\.[0-9]{1,2})?$' then
      v_amount := v_amount_text::numeric;
    else
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Amount must be numeric with at most 2 decimal places');
      else v_errors_truncated := true; end if;
    end if;
    if v_amount is not null and v_amount < 0 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Amount cannot be negative');
      else v_errors_truncated := true; end if;
    end if;
    if v_item_type = 'requirement' and v_amount is distinct from 0 then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Requirements must have amount 0');
      else v_errors_truncated := true; end if;
    end if;

    if v_settled_text not in ('true', 'false') then
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'is_settled must be true or false');
      else v_errors_truncated := true; end if;
    else
      v_settled := v_settled_text::boolean;
    end if;
  end loop;

  if jsonb_array_length(v_errors) = 0 then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_number := trim(coalesce(v_row->>'student_number', ''));
      v_category := lower(trim(coalesce(v_row->>'category', '')));
      v_org_name := nullif(trim(coalesce(v_row->>'organization', '')), '');
      v_item_type := lower(trim(coalesce(v_row->>'item_type', '')));
      v_title := trim(coalesce(v_row->>'title', ''));
      v_amount := (trim(coalesce(v_row->>'amount', '0')))::numeric;
      v_settled := (lower(trim(coalesce(v_row->>'is_settled', 'false')))::boolean);

      select * into v_student from public.students
      where lower(student_number) = lower(v_number) limit 1;
      v_org := null;
      if v_category = 'minor_org' then
        select * into v_org from public.organizations
        where lower(name) = lower(v_org_name) limit 1;
        if v_org.id is null and p_create_orgs and not p_dry_run then
          insert into public.organizations(name) values(v_org_name)
          on conflict(name) do update set name = excluded.name
          returning * into v_org;
          v_orgs_created := v_orgs_created + 1;
        elsif v_org.id is null and p_create_orgs and p_dry_run then
          select * into v_org from public.organizations
          where lower(name) = lower(v_org_name) limit 1;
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
          student_id, category, org_id, item_type, title, description, amount, is_settled
        )
        values(
          v_student.id, v_category::public.clearance_category,
          v_org.id, v_item_type::public.item_type,
          v_title, nullif(trim(coalesce(v_row->>'description', '')), ''),
          v_amount, v_settled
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

revoke execute on function public.import_clearance_items(jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_clearance_items(jsonb, boolean, boolean) to authenticated;

commit;

-- Verification (run separately):
-- select has_function_privilege('anon', 'public.import_students(jsonb,boolean,boolean)', 'EXECUTE');
-- select has_function_privilege('anon', 'public.import_clearance_items(jsonb,boolean,boolean)', 'EXECUTE');
