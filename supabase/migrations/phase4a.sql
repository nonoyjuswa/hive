begin;

create extension if not exists pgcrypto with schema extensions;

alter table public.students
  add column if not exists last_name text,
  add column if not exists first_name text,
  add column if not exists student_type text;

update public.students
set
  last_name = case
    when position(',' in coalesce(full_name, '')) > 0
      then btrim(split_part(full_name, ',', 1))
    else btrim(regexp_replace(coalesce(full_name, ''), '^.*\s+', ''))
  end,
  first_name = case
    when position(',' in coalesce(full_name, '')) > 0
      then btrim(split_part(full_name, ',', 2))
    else btrim(regexp_replace(coalesce(full_name, ''), '\s+\S+\s*$', ''))
  end,
  student_type = coalesce(nullif(student_type, ''), 'regular');

alter table public.students
  alter column last_name set not null,
  alter column first_name set not null,
  alter column student_type set not null,
  alter column student_type set default 'regular';

alter table public.students
  drop constraint if exists students_student_type_check;
alter table public.students
  add constraint students_student_type_check
  check (student_type in ('regular', 'irregular'));

select id, student_number, full_name, last_name, first_name, student_type
from public.students
order by full_name;

create table if not exists public.student_pins (
  student_id uuid primary key references public.students(id) on delete cascade,
  pin_hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.lookup_attempts (
  id bigserial primary key,
  key text,
  ok boolean,
  created_at timestamptz not null default now()
);

create index if not exists lookup_attempts_key_created_at_idx
  on public.lookup_attempts(key, created_at);

alter table public.student_pins enable row level security;
alter table public.lookup_attempts enable row level security;

revoke all on table public.student_pins, public.lookup_attempts
  from anon, authenticated;

create or replace function public.norm_name(p_text text)
returns text
language sql
immutable
set search_path = public
as $$
  select regexp_replace(
    trim(
      regexp_replace(
        translate(
          lower(coalesce(p_text, '')),
          'áàâäãéèêëíìîïóòôöõúùûüñ',
          'aaaaaeeeeiiiiooooouuun'
        ),
        '\.',
        '',
        'g'
      )
    ),
    '\s+',
    ' ',
    'g'
  )
$$;

create or replace function public._verify_student(
  p_number text,
  p_last text,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key text;
  v_student public.students;
  v_pin public.student_pins;
  v_failed integer;
begin
  v_key := lower(trim(coalesce(p_number, '')));

  select count(*) into v_failed
  from public.lookup_attempts
  where key = v_key
    and ok = false
    and created_at >= now() - interval '15 minutes';

  if v_failed >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;

  select * into v_student
  from public.students s
  where s.is_active = true
    and lower(trim(s.student_number)) = v_key
    and public.norm_name(s.last_name) = public.norm_name(p_last)
  limit 1;

  if v_student.id is null then
    insert into public.lookup_attempts(key, ok) values(v_key, false);
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_pin
  from public.student_pins
  where student_id = v_student.id;

  if v_pin.student_id is not null then
    if nullif(trim(coalesce(p_pin, '')), '') is null then
      return jsonb_build_object('ok', false, 'reason', 'pin_required');
    end if;

    if extensions.crypt(p_pin, v_pin.pin_hash) is distinct from v_pin.pin_hash then
      insert into public.lookup_attempts(key, ok) values(v_key, false);
      return jsonb_build_object('ok', false, 'reason', 'bad_pin');
    end if;
  end if;

  insert into public.lookup_attempts(key, ok) values(v_key, true);
  return jsonb_build_object('ok', true, 'student_id', v_student.id);
end;
$$;

revoke execute on function public._verify_student(text, text, text)
  from public, anon, authenticated;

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
  v_verification := public._verify_student(
    p_student_number,
    p_last_name,
    p_pin
  );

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
      'is_settled', ci.is_settled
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

revoke execute on function public.lookup_student(text, text, text)
  from public;
grant execute on function public.lookup_student(text, text, text)
  to anon, authenticated;

create or replace function public.set_student_pin(
  p_student_number text,
  p_last_name text,
  p_current_pin text,
  p_new_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_verification jsonb;
  v_student_id uuid;
begin
  v_verification := public._verify_student(
    p_student_number,
    p_last_name,
    p_current_pin
  );

  if coalesce((v_verification->>'ok')::boolean, false) = false then
    return v_verification;
  end if;

  v_student_id := (v_verification->>'student_id')::uuid;

  if nullif(trim(coalesce(p_new_pin, '')), '') is null then
    delete from public.student_pins
    where student_id = v_student_id;
    return jsonb_build_object('ok', true);
  end if;

  if p_new_pin !~ '^[0-9]{4,8}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_pin');
  end if;

  insert into public.student_pins(student_id, pin_hash, updated_at)
  values(
    v_student_id,
    extensions.crypt(p_new_pin, extensions.gen_salt('bf')),
    now()
  )
  on conflict(student_id) do update
  set pin_hash = excluded.pin_hash,
      updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.set_student_pin(text, text, text, text)
  from public;
grant execute on function public.set_student_pin(text, text, text, text)
  to anon, authenticated;

create or replace function public.admin_reset_pin(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_actor_name text;
  v_actor_role text;
begin
  if not public.is_mayor() then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;

  select full_name into v_name
  from public.students
  where id = p_student_id;

  if v_name is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  delete from public.student_pins
  where student_id = p_student_id;

  select p.full_name, p.role::text
  into v_actor_name, v_actor_role
  from public.profiles p
  where p.id = auth.uid();

  insert into public.audit_logs(
    actor_id, actor_name, actor_role, student_id, student_name,
    category, action_summary, old_value, new_value
  )
  values(
    auth.uid(), v_actor_name, v_actor_role, p_student_id, v_name,
    'Student', 'Reset PIN for ''' || v_name || '''', null, null
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.admin_reset_pin(uuid) from public, anon;
grant execute on function public.admin_reset_pin(uuid) to authenticated;

drop function if exists public.get_public_class_summary();
drop function if exists public.get_student_breakdown(uuid);

revoke all on function public.get_class_progress() from public, anon, authenticated;
grant execute on function public.get_class_progress() to anon, authenticated;

insert into public.organizations(name)
values ('CSS'), ('CCISC')
on conflict(name) do nothing;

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
  v_last_name text;
  v_first_name text;
  v_student_type text;
  v_full_name text;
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
    if v_row_number is null then v_row_number := 0; end if;
    v_number := nullif(trim(coalesce(v_row->>'student_number', '')), '');
    v_last_name := nullif(trim(coalesce(v_row->>'last_name', '')), '');
    v_first_name := nullif(trim(coalesce(v_row->>'first_name', '')), '');
    v_student_type := lower(trim(coalesce(v_row->>'student_type', 'regular')));
    if v_student_type = '' then v_student_type := 'regular'; end if;

    if v_number is null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Student number is required');
    elsif char_length(v_number) > 40 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Student number must be 40 characters or fewer');
    end if;
    if v_last_name is null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Last name is required');
    elsif char_length(v_last_name) > 80 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Last name must be 80 characters or fewer');
    end if;
    if v_first_name is null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'First name is required');
    elsif char_length(v_first_name) > 80 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'First name must be 80 characters or fewer');
    end if;
    if v_student_type not in ('regular', 'irregular') then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Student type must be regular or irregular');
    end if;
    if v_number is not null and lower(v_number) = any(v_seen_numbers) then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Duplicate student number in this file');
    elsif v_number is not null then
      v_seen_numbers := array_append(v_seen_numbers, lower(v_number));
    end if;

    if jsonb_array_length(v_errors) >= 200 then
      v_errors_truncated := true;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 200 then
    v_errors := (select jsonb_agg(value) from jsonb_array_elements(v_errors) with ordinality e(value, ord) where ord <= 200);
  end if;

  if jsonb_array_length(v_errors) = 0 then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_number := trim(coalesce(v_row->>'student_number', ''));
      v_last_name := trim(coalesce(v_row->>'last_name', ''));
      v_first_name := trim(coalesce(v_row->>'first_name', ''));
      v_student_type := lower(trim(coalesce(v_row->>'student_type', 'regular')));
      if v_student_type = '' then v_student_type := 'regular'; end if;
      v_full_name := v_last_name || ', ' || v_first_name;

      select * into v_existing
      from public.students
      where lower(student_number) = lower(v_number)
      limit 1;

      if v_existing.id is not null then
        if p_update_existing then
          v_updated := v_updated + 1;
          if not p_dry_run then
            update public.students
            set last_name = v_last_name,
                first_name = v_first_name,
                full_name = v_full_name,
                student_type = v_student_type,
                is_active = true
            where id = v_existing.id;
          end if;
        else
          v_skipped := v_skipped + 1;
        end if;
      else
        v_inserted := v_inserted + 1;
        if not p_dry_run then
          insert into public.students(
            student_number, full_name, last_name, first_name, student_type, is_active
          )
          values(v_number, v_full_name, v_last_name, v_first_name, v_student_type, true);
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
end;
$$;

revoke execute on function public.import_students(jsonb, boolean, boolean)
  from public, anon;
grant execute on function public.import_students(jsonb, boolean, boolean)
  to authenticated;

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

    if jsonb_array_length(v_errors) >= 200 then
      v_errors_truncated := true;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 200 then
    v_errors := (select jsonb_agg(value) from jsonb_array_elements(v_errors) with ordinality e(value, ord) where ord <= 200);
  end if;

  if jsonb_array_length(v_errors) = 0 then
    for v_row in select * from jsonb_array_elements(p_rows)
    loop
      v_number := trim(coalesce(v_row->>'student_number', ''));
      v_category := lower(trim(coalesce(v_row->>'category', '')));
      v_org_name := nullif(trim(coalesce(v_row->>'organization', '')), '');
      v_item_type := lower(trim(coalesce(v_row->>'item_type', '')));
      v_title := trim(coalesce(v_row->>'title', ''));
      v_amount := trim(coalesce(v_row->>'amount', '0'))::numeric;
      v_settled := lower(trim(coalesce(v_row->>'is_settled', 'false')))::boolean;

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
          student_id, category, org_id, item_type, title,
          description, amount, is_settled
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

revoke execute on function public.import_clearance_items(jsonb, boolean, boolean)
  from public, anon;
grant execute on function public.import_clearance_items(jsonb, boolean, boolean)
  to authenticated;

commit;
