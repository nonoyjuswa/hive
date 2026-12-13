begin;

create or replace function public.list_penalty_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_css_org_id uuid;
  v_result jsonb;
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

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'student_id',s.id,
      'student_number',s.student_number,
      'full_name',s.full_name,
      'absences',coalesce(pr.absences,0),
      'offsets_done',coalesce(offset_counts.done,0),
      'total_penalties',coalesce(pr.total_penalties,0),
      'estimated_cost',public.penalty_individual_cost(coalesce(pr.total_penalties,0))
    )
    order by lower(s.last_name), lower(s.first_name), s.student_number
  ),'[]'::jsonb)
  into v_result
  from public.students s
  left join public.penalty_records pr on pr.student_id = s.id
  left join lateral (
    select count(*)::integer as done
    from public.penalty_columns pc
    where pc.is_active
      and pc.kind = 'offset'
      and coalesce((pr.cells->>pc.key)::boolean,false)
  ) offset_counts on true
  where s.is_active;

  return v_result;
end;
$$;

revoke execute on function public.list_penalty_overview() from public, anon;
grant execute on function public.list_penalty_overview() to authenticated;

commit;
