begin;

create or replace function public.get_student_penalty_detail(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_record public.penalty_records;
  v_settings public.penalty_settings;
  v_css_org_id uuid;
  v_has_record boolean := false;
  v_absences integer := 0;
  v_offsets_done integer := 0;
  v_total_penalties integer := 0;
  v_events jsonb := '[]'::jsonb;
  v_attendance jsonb := '[]'::jsonb;
  v_offsets jsonb := '[]'::jsonb;
begin
  select id into v_css_org_id
  from public.organizations
  where lower(trim(name)) = 'css'
  order by id
  limit 1;

  if not public.is_mayor() and not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role::text = 'officer'
      and p.permissions->'categories' ? 'minor_org'
      and v_css_org_id is not null
      and p.permissions->'orgs' ? v_css_org_id::text
  ) then
    return jsonb_build_object('ok',false,'reason','not_authorized');
  end if;

  select * into v_student
  from public.students
  where id = p_student_id;
  if not found then
    return jsonb_build_object('ok',false,'reason','not_found');
  end if;

  select * into v_record
  from public.penalty_records
  where student_id = p_student_id;
  v_has_record := found;
  if v_has_record then
    v_absences := coalesce(v_record.absences,0);
    v_total_penalties := coalesce(v_record.total_penalties,0);
  end if;

  select * into v_settings
  from public.penalty_settings
  where id = 1;
  if not found then
    raise exception 'Penalty settings are missing.';
  end if;

  select count(*) into v_offsets_done
  from public.penalty_columns pc
  where pc.is_active
    and pc.kind = 'offset'
    and coalesce((v_record.cells->>pc.key)::boolean,false);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', event->>'key',
      'label', event->>'label',
      'absences', coalesce((v_record.event_counts->>(event->>'key'))::integer,0)
    ) order by event_order
  ),'[]'::jsonb)
  into v_events
  from jsonb_array_elements(v_settings.events) with ordinality configured(event,event_order);

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', pc.key,
      'label', pc.label,
      'event_key', pc.event_key,
      'value', coalesce((v_record.cells->>pc.key)::integer,0)
    ) order by pc.sort, pc.key
  ),'[]'::jsonb)
  into v_attendance
  from public.penalty_columns pc
  where pc.is_active and pc.kind = 'attendance';

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', pc.key,
      'label', pc.label,
      'done', coalesce((v_record.cells->>pc.key)::boolean,false)
    ) order by pc.sort, pc.key
  ),'[]'::jsonb)
  into v_offsets
  from public.penalty_columns pc
  where pc.is_active and pc.kind = 'offset';

  return jsonb_build_object(
    'ok',true,
    'student',jsonb_build_object(
      'id',v_student.id,
      'full_name',v_student.full_name,
      'student_number',v_student.student_number
    ),
    'has_record',v_has_record,
    'absences',v_absences,
    'offsets_done',v_offsets_done,
    'total_penalties',v_total_penalties,
    'estimated_cost',public.penalty_individual_cost(v_total_penalties),
    'events',v_events,
    'attendance',v_attendance,
    'offsets',v_offsets,
    'imported_at',case when v_has_record then v_record.imported_at else null end,
    'source_filename',case when v_has_record then v_record.source_filename else null end,
    'sheet_url',v_settings.sheet_url
  );
end;
$$;

revoke execute on function public.get_student_penalty_detail(uuid) from public, anon;
grant execute on function public.get_student_penalty_detail(uuid) to authenticated;

do $verification$
begin
  if to_regprocedure('public.get_student_penalty_detail(uuid)') is null then
    raise exception 'The student penalty detail function is missing.';
  end if;
  if has_function_privilege('anon','public.get_student_penalty_detail(uuid)','EXECUTE') then
    raise exception 'Anon can execute get_student_penalty_detail.';
  end if;
end;
$verification$;

commit;
