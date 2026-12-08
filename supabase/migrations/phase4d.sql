begin;

create table if not exists public.mistake_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  item_id uuid null references public.clearance_items(id) on delete set null,
  message text not null check (char_length(message) between 5 and 500),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz null,
  resolved_by uuid null references public.profiles(id) on delete set null
);

create table if not exists public.system_reviews (
  id uuid primary key default gen_random_uuid(),
  rating integer not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now()
);

alter table public.mistake_reports enable row level security;
alter table public.system_reviews enable row level security;

revoke all on table public.mistake_reports, public.system_reviews
  from anon, authenticated;

grant select, update on table public.mistake_reports to authenticated;
grant select on table public.system_reviews to authenticated;

drop policy if exists "mistake_reports_mayor_select" on public.mistake_reports;
create policy "mistake_reports_mayor_select"
on public.mistake_reports for select to authenticated
using (public.is_mayor());

drop policy if exists "mistake_reports_mayor_update" on public.mistake_reports;
create policy "mistake_reports_mayor_update"
on public.mistake_reports for update to authenticated
using (public.is_mayor()) with check (public.is_mayor());

drop policy if exists "system_reviews_mayor_select" on public.system_reviews;
create policy "system_reviews_mayor_select"
on public.system_reviews for select to authenticated
using (public.is_mayor());

create or replace function public.submit_mistake_report(
  p_student_number text,
  p_last_name text,
  p_pin text,
  p_item_id uuid,
  p_message text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_verification jsonb;
  v_student_id uuid;
  v_open_count integer;
begin
  v_verification := public._verify_student(
    p_student_number,
    p_last_name,
    p_pin
  );
  if coalesce((v_verification->>'ok')::boolean, false) = false then
    return v_verification;
  end if;

  v_student_id := (v_verification->>'student_id')::uuid;

  if p_message is null or char_length(trim(p_message)) not between 5 and 500 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_message');
  end if;

  select count(*) into v_open_count
  from public.mistake_reports
  where student_id = v_student_id
    and status = 'open';

  if v_open_count >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'too_many_open');
  end if;

  if p_item_id is not null then
    if not exists (
      select 1
      from public.clearance_items ci
      where ci.id = p_item_id
        and ci.student_id = v_student_id
    ) then
      return jsonb_build_object('ok', false, 'reason', 'invalid_item');
    end if;
  end if;

  insert into public.mistake_reports(student_id, item_id, message)
  values(v_student_id, p_item_id, trim(p_message));

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.submit_mistake_report(
  text, text, text, uuid, text
) from public;
grant execute on function public.submit_mistake_report(
  text, text, text, uuid, text
) to anon, authenticated;

create or replace function public.submit_review(
  p_rating integer,
  p_comment text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_rating is null or p_rating not between 1 and 5 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_rating');
  end if;
  if p_comment is not null and char_length(p_comment) > 500 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_comment');
  end if;

  insert into public.system_reviews(rating, comment)
  values(p_rating, nullif(trim(coalesce(p_comment, '')), ''));

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.submit_review(integer, text) from public;
grant execute on function public.submit_review(integer, text) to anon, authenticated;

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
      'id', ci.id,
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
    'student',
      jsonb_build_object(
        'student_number', v_student.student_number,
        'full_name', v_student.full_name,
        'status', v_status,
        'has_pin', v_has_pin
      ),
    'total_balance_due', v_total,
    'items', v_items,
    'last_updated', v_last_updated,
    'penalty', v_penalty
  );
end;
$$;

revoke execute on function public.lookup_student(text, text, text) from public;
grant execute on function public.lookup_student(text, text, text) to anon, authenticated;

commit;
