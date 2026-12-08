begin;

create table if not exists public.penalty_records (
  student_id uuid primary key references public.students(id) on delete cascade,
  absences integer not null default 0 check (absences >= 0),
  u_week integer not null default 0 check (u_week >= 0),
  general_assembly integer not null default 0 check (general_assembly >= 0),
  alt_tab integer not null default 0 check (alt_tab >= 0),
  voting_done boolean not null default false,
  designs_prep_done boolean not null default false,
  designs_setup_done boolean not null default false,
  total_penalties integer not null default 0 check (total_penalties >= 0),
  imported_at timestamptz not null default now(),
  imported_by uuid references public.profiles(id),
  constraint penalty_absences_events_check
    check (absences = u_week + general_assembly + alt_tab)
);

create table if not exists public.penalty_tiers (
  id uuid primary key default gen_random_uuid(),
  option text not null check (option in ('individual','group')),
  min_penalties integer not null check (min_penalties >= 0),
  max_penalties integer null check (max_penalties is null or max_penalties >= min_penalties),
  unique(option, min_penalties)
);

create table if not exists public.penalty_tier_items (
  tier_id uuid not null references public.penalty_tiers(id) on delete cascade,
  sort integer not null,
  item_name text not null,
  qty integer not null check (qty > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  detail text
);

create index if not exists penalty_tier_items_tier_sort_idx
  on public.penalty_tier_items(tier_id, sort);

alter table public.penalty_records enable row level security;
alter table public.penalty_tiers enable row level security;
alter table public.penalty_tier_items enable row level security;

revoke all on table public.penalty_records,
  public.penalty_tiers, public.penalty_tier_items
  from anon, authenticated;

grant select on table public.penalty_records to authenticated;
grant select, insert, update, delete
  on table public.penalty_tiers, public.penalty_tier_items
  to authenticated;

drop policy if exists "penalty_records_mayor_select" on public.penalty_records;
create policy "penalty_records_mayor_select"
on public.penalty_records for select to authenticated
using (public.is_mayor());

drop policy if exists "penalty_tiers_mayor_select" on public.penalty_tiers;
create policy "penalty_tiers_mayor_select"
on public.penalty_tiers for select to authenticated
using (public.is_mayor());

drop policy if exists "penalty_tiers_mayor_insert" on public.penalty_tiers;
create policy "penalty_tiers_mayor_insert"
on public.penalty_tiers for insert to authenticated
with check (public.is_mayor());

drop policy if exists "penalty_tiers_mayor_update" on public.penalty_tiers;
create policy "penalty_tiers_mayor_update"
on public.penalty_tiers for update to authenticated
using (public.is_mayor()) with check (public.is_mayor());

drop policy if exists "penalty_tiers_mayor_delete" on public.penalty_tiers;
create policy "penalty_tiers_mayor_delete"
on public.penalty_tiers for delete to authenticated
using (public.is_mayor());

drop policy if exists "penalty_tier_items_mayor_select" on public.penalty_tier_items;
create policy "penalty_tier_items_mayor_select"
on public.penalty_tier_items for select to authenticated
using (public.is_mayor());

drop policy if exists "penalty_tier_items_mayor_insert" on public.penalty_tier_items;
create policy "penalty_tier_items_mayor_insert"
on public.penalty_tier_items for insert to authenticated
with check (public.is_mayor());

drop policy if exists "penalty_tier_items_mayor_update" on public.penalty_tier_items;
create policy "penalty_tier_items_mayor_update"
on public.penalty_tier_items for update to authenticated
using (public.is_mayor()) with check (public.is_mayor());

drop policy if exists "penalty_tier_items_mayor_delete" on public.penalty_tier_items;
create policy "penalty_tier_items_mayor_delete"
on public.penalty_tier_items for delete to authenticated
using (public.is_mayor());

create or replace function public.get_penalty_tiers()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'option', t.option,
      'min_penalties', t.min_penalties,
      'max_penalties', t.max_penalties,
      'items', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'sort', ti.sort,
            'item_name', ti.item_name,
            'qty', ti.qty,
            'unit_price', ti.unit_price,
            'detail', ti.detail
          )
          order by ti.sort
        )
        from public.penalty_tier_items ti
        where ti.tier_id = t.id
      ), '[]'::jsonb)
    )
    order by t.option, t.min_penalties
  ), '[]'::jsonb)
  from public.penalty_tiers t;
$$;

revoke execute on function public.get_penalty_tiers() from public;
grant execute on function public.get_penalty_tiers() to anon, authenticated;

insert into public.penalty_tiers(option, min_penalties, max_penalties)
values
  ('individual', 1, 1),
  ('individual', 2, 2),
  ('individual', 3, 3),
  ('individual', 4, 6),
  ('individual', 7, 9),
  ('individual', 10, 12),
  ('individual', 13, null),
  ('group', 3, 3),
  ('group', 4, 6),
  ('group', 7, 9),
  ('group', 10, 12),
  ('group', 13, null)
on conflict(option, min_penalties) do nothing;

delete from public.penalty_tier_items
where tier_id in (
  select id from public.penalty_tiers
  where option in ('individual','group')
);

with tier(tier_option, minimum, maximum, sort, name, qty, price, detail) as (
  values
    ('individual',1,1,1,'School Supplies Set',1,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',2,2,1,'School Supplies Set',1,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',2,2,2,'Sharpener',1,5::numeric,null),
    ('individual',2,2,3,'Notebook',1,15::numeric,null),
    ('individual',2,2,4,'Coloring book',1,30::numeric,null),
    ('individual',3,3,1,'School Supplies Set',1,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',3,3,2,'Paper',1,15::numeric,null),
    ('individual',3,3,3,'Notebook',1,15::numeric,null),
    ('individual',3,3,4,'Coloring book',1,30::numeric,null),
    ('individual',3,3,5,'Crayola 8pcs',1,40::numeric,null),
    ('individual',4,6,1,'School Supplies Set',2,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',4,6,2,'Pencil',1,12::numeric,null),
    ('individual',4,6,3,'Eraser',1,8::numeric,null),
    ('individual',4,6,4,'Sharpener',1,5::numeric,null),
    ('individual',7,9,1,'School Supplies Set',2,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',7,9,2,'Sharpener',1,5::numeric,null),
    ('individual',7,9,3,'Coloring book',1,30::numeric,null),
    ('individual',7,9,4,'Crayola 8pcs',1,40::numeric,null),
    ('individual',10,12,1,'School Supplies Set',3,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',13,null,1,'School Supplies Set',3,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('individual',13,null,2,'Sharpener',1,5::numeric,null),
    ('individual',13,null,3,'Notebook',1,15::numeric,null),
    ('individual',13,null,4,'Coloring book',1,30::numeric,null),
    ('group',3,3,1,'School Supplies Set',1,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('group',3,3,2,'Sharpener',1,5::numeric,null),
    ('group',3,3,3,'Notebook',1,15::numeric,null),
    ('group',3,3,4,'Coloring book',1,30::numeric,null),
    ('group',4,6,1,'School Supplies Set',1,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('group',4,6,2,'Paper',1,15::numeric,null),
    ('group',4,6,3,'Notebook',1,15::numeric,null),
    ('group',4,6,4,'Coloring book',1,30::numeric,null),
    ('group',4,6,5,'Crayola 8pcs',1,40::numeric,null),
    ('group',7,9,1,'School Supplies Set',2,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('group',7,9,2,'Pencil',1,12::numeric,null),
    ('group',7,9,3,'Eraser',1,8::numeric,null),
    ('group',7,9,4,'Sharpener',1,5::numeric,null),
    ('group',10,12,1,'School Supplies Set',2,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40'),
    ('group',10,12,2,'Sharpener',1,5::numeric,null),
    ('group',10,12,3,'Coloring book',1,30::numeric,null),
    ('group',10,12,4,'Crayola 8pcs',1,40::numeric,null),
    ('group',13,null,1,'School Supplies Set',3,125::numeric,
     'Pencil 12, Paper 15, Eraser 8, Sharpener 5, Notebook 15, Coloring book 30, Crayola 8pcs 40')
)
insert into public.penalty_tier_items(tier_id, sort, item_name, qty, unit_price, detail)
select t.id, x.sort, x.name, x.qty, x.price, x.detail
from tier x
join public.penalty_tiers t
  on t.option = x.tier_option
 and t.min_penalties = x.minimum
 and t.max_penalties is not distinct from x.maximum;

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
  v_last_name text;
  v_first_name text;
  v_absences integer;
  v_u_week integer;
  v_general_assembly integer;
  v_alt_tab integer;
  v_voting boolean;
  v_prep boolean;
  v_setup boolean;
  v_total integer;
  v_student public.students;
  v_match_count integer;
  v_errors jsonb := '[]'::jsonb;
  v_errors_truncated boolean := false;
  v_seen_names text[] := '{}'::text[];
  v_name_key text;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_org public.organizations;
  v_item public.clearance_items;
begin
  if not public.is_mayor() then
    raise exception 'Only a mayor can import penalties.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array.';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_row_number := nullif(trim(coalesce(v_row->>'row', '')), '')::integer;
    if v_row_number is null then v_row_number := 0; end if;
    v_last_name := nullif(trim(coalesce(v_row->>'last_name', '')), '');
    v_first_name := nullif(trim(coalesce(v_row->>'first_name', '')), '');

    begin
      v_absences := coalesce(nullif(trim(coalesce(v_row->>'absences', '')), '')::integer, 0);
    exception when others then
      v_absences := -1;
    end;
    begin
      v_u_week := coalesce(nullif(trim(coalesce(v_row->>'u_week', '')), '')::integer, 0);
    exception when others then
      v_u_week := -1;
    end;
    begin
      v_general_assembly := coalesce(nullif(trim(coalesce(v_row->>'general_assembly', '')), '')::integer, 0);
    exception when others then
      v_general_assembly := -1;
    end;
    begin
      v_alt_tab := coalesce(nullif(trim(coalesce(v_row->>'alt_tab', '')), '')::integer, 0);
    exception when others then
      v_alt_tab := -1;
    end;

    v_voting := lower(trim(coalesce(v_row->>'voting_done', 'false'))) in ('true','yes','1');
    v_prep := lower(trim(coalesce(v_row->>'designs_prep_done', 'false'))) in ('true','yes','1');
    v_setup := lower(trim(coalesce(v_row->>'designs_setup_done', 'false'))) in ('true','yes','1');

    if v_last_name is null or v_first_name is null then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Last name and first name are required');
    else
      v_name_key := public.norm_name(v_last_name) || '|' || public.norm_name(v_first_name);
      if v_name_key = any(v_seen_names) then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Duplicate row in this file');
      else
        v_seen_names := array_append(v_seen_names, v_name_key);
      end if;

      select count(*) into v_match_count
      from public.students s
      where s.is_active = true
        and public.norm_name(s.last_name) = public.norm_name(v_last_name)
        and public.norm_name(s.first_name) = public.norm_name(v_first_name);

      if v_match_count = 0 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'No matching active student');
      elsif v_match_count > 1 then
        v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'More than one matching active student');
      end if;
    end if;

    if v_absences < 0 or v_u_week < 0 or v_general_assembly < 0 or v_alt_tab < 0 then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Negative numbers are not allowed');
    elsif v_absences <> v_u_week + v_general_assembly + v_alt_tab then
      v_errors := v_errors || jsonb_build_object('row', v_row_number, 'message', 'Absences must equal U-Week plus General Assembly plus Alt+Tab');
    end if;

    if jsonb_array_length(v_errors) >= 200 then v_errors_truncated := true; end if;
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
      v_last_name := trim(coalesce(v_row->>'last_name', ''));
      v_first_name := trim(coalesce(v_row->>'first_name', ''));
      v_absences := coalesce(nullif(trim(coalesce(v_row->>'absences', '')), '')::integer, 0);
      v_u_week := coalesce(nullif(trim(coalesce(v_row->>'u_week', '')), '')::integer, 0);
      v_general_assembly := coalesce(nullif(trim(coalesce(v_row->>'general_assembly', '')), '')::integer, 0);
      v_alt_tab := coalesce(nullif(trim(coalesce(v_row->>'alt_tab', '')), '')::integer, 0);
      v_voting := lower(trim(coalesce(v_row->>'voting_done', 'false'))) in ('true','yes','1');
      v_prep := lower(trim(coalesce(v_row->>'designs_prep_done', 'false'))) in ('true','yes','1');
      v_setup := lower(trim(coalesce(v_row->>'designs_setup_done', 'false'))) in ('true','yes','1');

      select * into v_student
      from public.students s
      where s.is_active = true
        and public.norm_name(s.last_name) = public.norm_name(v_last_name)
        and public.norm_name(s.first_name) = public.norm_name(v_first_name)
      limit 1;

      v_total := greatest(0, v_absences - (
        case when v_voting then 1 else 0 end +
        case when v_prep then 1 else 0 end +
        case when v_setup then 1 else 0 end
      ));

      if exists (select 1 from public.penalty_records pr where pr.student_id = v_student.id) then
        v_updated := v_updated + 1;
      else
        v_inserted := v_inserted + 1;
      end if;

      if not p_dry_run then
        insert into public.penalty_records(
          student_id, absences, u_week, general_assembly, alt_tab,
          voting_done, designs_prep_done, designs_setup_done,
          total_penalties, imported_at, imported_by
        )
        values(
          v_student.id, v_absences, v_u_week, v_general_assembly, v_alt_tab,
          v_voting, v_prep, v_setup, v_total, now(), auth.uid()
        )
        on conflict(student_id) do update
        set absences = excluded.absences,
            u_week = excluded.u_week,
            general_assembly = excluded.general_assembly,
            alt_tab = excluded.alt_tab,
            voting_done = excluded.voting_done,
            designs_prep_done = excluded.designs_prep_done,
            designs_setup_done = excluded.designs_setup_done,
            total_penalties = excluded.total_penalties,
            imported_at = excluded.imported_at,
            imported_by = excluded.imported_by;

        select * into v_org
        from public.organizations
        where name = 'CSS'
        limit 1;

        if v_org.id is null then
          insert into public.organizations(name) values('CSS')
          on conflict(name) do update set name = excluded.name
          returning * into v_org;
        end if;

        if v_total > 0 then
          select * into v_item
          from public.clearance_items ci
          where ci.student_id = v_student.id
            and ci.category = 'minor_org'
            and ci.org_id = v_org.id
            and ci.item_type = 'requirement'
            and ci.title = 'CSS Penalty Items'
          limit 1;

          if v_item.id is null then
            insert into public.clearance_items(
              student_id, category, org_id, item_type, title, description,
              amount, is_settled, status, source
            )
            values(
              v_student.id, 'minor_org', v_org.id, 'requirement',
              'CSS Penalty Items',
              'Bring the items listed in your penalty breakdown',
              0, false, 'lacking', 'new'
            );
          elsif v_item.status not in ('complete','pending') then
            update public.clearance_items
            set status = 'lacking', is_settled = false,
                description = 'Bring the items listed in your penalty breakdown'
            where id = v_item.id;
          end if;
        else
          update public.clearance_items ci
          set status = 'exempt',
              is_settled = true,
              note = 'No penalties after offsets'
          where ci.student_id = v_student.id
            and ci.category = 'minor_org'
            and ci.org_id = v_org.id
            and ci.item_type = 'requirement'
            and ci.title = 'CSS Penalty Items'
            and ci.status in ('lacking','pending');
        end if;
      end if;
    end loop;
  end if;

  if not p_dry_run and jsonb_array_length(v_errors) = 0 then
    insert into public.audit_logs(
      actor_id, actor_name, actor_role, student_id, student_name,
      category, action_summary, old_value, new_value
    )
    select auth.uid(), p.full_name, p.role::text, null, null,
           'Penalties',
           'Imported CSS penalties: ' || v_inserted || ' added, ' || v_updated || ' updated',
           null, null
    from public.profiles p
    where p.id = auth.uid();
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'dry_run', coalesce(p_dry_run, false),
    'inserted', v_inserted,
    'updated', v_updated,
    'skipped', 0,
    'errors', v_errors,
    'errors_truncated', v_errors_truncated
  );
end;
$$;

revoke execute on function public.import_penalties(jsonb, boolean) from public, anon;
grant execute on function public.import_penalties(jsonb, boolean) to authenticated;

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

-- Tier verification query: these are the exact seeded totals.
with expected(option, minimum, maximum, cost) as (
  values
    ('individual',1,1,125::numeric),
    ('individual',2,2,175::numeric),
    ('individual',3,3,225::numeric),
    ('individual',4,6,275::numeric),
    ('individual',7,9,325::numeric),
    ('individual',10,12,375::numeric),
    ('individual',13,null,425::numeric),
    ('group',3,3,175::numeric),
    ('group',4,6,225::numeric),
    ('group',7,9,275::numeric),
    ('group',10,12,325::numeric),
    ('group',13,null,375::numeric)
),
actual as (
  select t.option, t.min_penalties, t.max_penalties,
         coalesce(sum(ti.qty * ti.unit_price),0)::numeric(10,2) as cost
  from public.penalty_tiers t
  left join public.penalty_tier_items ti on ti.tier_id=t.id
  group by t.id,t.option,t.min_penalties,t.max_penalties
)
select e.option,e.minimum,e.maximum,e.cost as expected_cost,a.cost as actual_cost
from expected e
join actual a
  on a.option=e.option
 and a.min_penalties=e.minimum
 and a.max_penalties is not distinct from e.maximum
where a.cost <> e.cost;

commit;
