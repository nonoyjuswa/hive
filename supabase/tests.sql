-- Manual RLS and privilege checks.
-- Run these in the Supabase SQL Editor with the appropriate SQL role/session.

-- Anon must have no privileges on every table.
select 'anon.profiles' as check_name,
       has_table_privilege('anon', 'public.profiles', 'SELECT') as select_priv,
       has_table_privilege('anon', 'public.profiles', 'INSERT') as insert_priv,
       has_table_privilege('anon', 'public.profiles', 'UPDATE') as update_priv,
       has_table_privilege('anon', 'public.profiles', 'DELETE') as delete_priv;
select 'anon.organizations' as check_name,
       has_table_privilege('anon', 'public.organizations', 'SELECT') as select_priv,
       has_table_privilege('anon', 'public.organizations', 'INSERT') as insert_priv,
       has_table_privilege('anon', 'public.organizations', 'UPDATE') as update_priv,
       has_table_privilege('anon', 'public.organizations', 'DELETE') as delete_priv;
select 'anon.students' as check_name,
       has_table_privilege('anon', 'public.students', 'SELECT') as select_priv,
       has_table_privilege('anon', 'public.students', 'INSERT') as insert_priv,
       has_table_privilege('anon', 'public.students', 'UPDATE') as update_priv,
       has_table_privilege('anon', 'public.students', 'DELETE') as delete_priv;
select 'anon.clearance_items' as check_name,
       has_table_privilege('anon', 'public.clearance_items', 'SELECT') as select_priv,
       has_table_privilege('anon', 'public.clearance_items', 'INSERT') as insert_priv,
       has_table_privilege('anon', 'public.clearance_items', 'UPDATE') as update_priv,
       has_table_privilege('anon', 'public.clearance_items', 'DELETE') as delete_priv;
select 'anon.audit_logs' as check_name,
       has_table_privilege('anon', 'public.audit_logs', 'SELECT') as select_priv,
       has_table_privilege('anon', 'public.audit_logs', 'INSERT') as insert_priv,
       has_table_privilege('anon', 'public.audit_logs', 'UPDATE') as update_priv,
       has_table_privilege('anon', 'public.audit_logs', 'DELETE') as delete_priv;

-- Anon is allowed on the public progress summary RPC (public summary/breakdown RPCs were removed in Phase 4A).
select 'anon class progress' as check_name,
       has_function_privilege('anon', 'public.get_class_progress()', 'EXECUTE') as allowed;

-- Administrative/import functions must deny anon.
select 'anon import_students denied' as check_name,
       has_function_privilege('anon', 'public.import_students(jsonb,boolean,boolean)', 'EXECUTE') as allowed;
select 'anon import_clearance_items denied' as check_name,
       has_function_privilege('anon', 'public.import_clearance_items(jsonb,boolean,boolean)', 'EXECUTE') as allowed;
select 'anon list_officers denied' as check_name,
       has_function_privilege('anon', 'public.list_officers()', 'EXECUTE') as allowed;

-- As an officer with only student_council scope:
-- Set permissions to {"categories":["student_council"],"orgs":[],"can_edit_financial":true,"can_edit_requirements":true}.
-- update public.clearance_items set is_settled = true where category = 'class'; -- must fail
-- update public.clearance_items set is_settled = true where category = 'student_council'; -- must succeed

-- An officer cannot change another officer's role or permissions outside the app? Test profile update:
-- update public.profiles set role = 'mayor' where id = auth.uid(); -- must fail
-- delete from public.students; -- must fail

-- Audit logs are immutable: all update and delete attempts must fail or affect zero rows.
-- update public.audit_logs set action_summary = 'tampered';
-- delete from public.audit_logs;
-- insert into public.audit_logs(action_summary) values ('tampered');

-- Phase 4A lookup security checks.
select 'anon students select denied' as check_name,
       has_table_privilege('anon', 'public.students', 'SELECT') as allowed;

select 'get_public_class_summary removed' as check_name,
       to_regprocedure('public.get_public_class_summary()') is null as passed;

select 'get_student_breakdown removed' as check_name,
       to_regprocedure('public.get_student_breakdown(uuid)') is null as passed;

-- Replace values below with a real active student's details.
-- Wrong last name must return not_found and must not reveal whether the number exists.
-- select public.lookup_student('<student-number>', '<wrong-last-name>', null);

-- For a student with a PIN, no PIN must return pin_required.
-- select public.lookup_student('<student-number>', '<real-last-name>', null);

-- Five failures lock the key. The sixth lookup must return locked.
-- select public.lookup_student('<student-number>', '<wrong-last-name>', null);

-- Phase 5A verification: task and source-link exposure.
select 'anon get_source_links allowed' as check_name,
       has_function_privilege('anon', 'public.get_source_links()', 'EXECUTE') as allowed;

select 'anon create_task denied' as check_name,
       has_function_privilege('anon', 'public.create_task(public.clearance_category,uuid,public.item_type,text,text,numeric,date,jsonb,text,uuid[])', 'EXECUTE') as allowed;

select 'anon update_task denied' as check_name,
       has_function_privilege('anon', 'public.update_task(uuid,text,text,numeric,date,jsonb)', 'EXECUTE') as allowed;

select 'CCISC has no organization' as check_name,
       not exists(select 1 from public.organizations where lower(trim(name)) = 'ccisc') as passed;

select 'Every clearance item has a task' as check_name,
       not exists(select 1 from public.clearance_items where task_id is null) as passed;

-- Phase 5B status access and assignment mapping.
select 'anon import_clearance_items denied' as check_name,
       not has_function_privilege('anon', 'public.import_clearance_items(jsonb,boolean,boolean)', 'EXECUTE') as passed;

select 'anon enable_task_status denied' as check_name,
       not has_function_privilege('anon', 'public.enable_task_status(uuid,uuid)', 'EXECUTE') as passed;

select 'anon lookup_student allowed' as check_name,
       has_function_privilege('anon', 'public.lookup_student(text,text,text)', 'EXECUTE') as allowed;

select 'Core and optional statuses seeded' as check_name,
       (
         select count(*) = 6
         from public.statuses
         where (scope = 'core' and key in ('complete','lacking','pending','exempt'))
            or (scope = 'optional' and key in ('paid_not_received','paid_not_on_list'))
       ) as passed;

select 'Every clearance item has a status id' as check_name,
       not exists(select 1 from public.clearance_items where status_id is null) as passed;

-- Phase 5C penalty cells and access.
select 'Penalty settings singleton exists' as check_name,
       (select count(*) = 1 from public.penalty_settings where id = 1) as passed;

select 'Penalty cells and totals synchronized' as check_name,
       not exists(
         select 1
         from public.penalty_records pr
         where pr.absences is distinct from (
                 select count(*)::integer
                 from public.penalty_columns pc
                 where pc.is_active and pc.kind = 'attendance'
                   and pr.cells->pc.key = '1'::jsonb
               )
            or pr.total_penalties is distinct from greatest(
              0,
              (select count(*)::integer
               from public.penalty_columns pc
               where pc.is_active and pc.kind = 'attendance'
                 and pr.cells->pc.key = '1'::jsonb)
                - (select count(*)::integer
                   from public.penalty_columns pc
                   where pc.is_active and pc.kind = 'offset'
                     and coalesce((pr.cells->>pc.key)::boolean,false))
            )
       ) as passed;

select 'penalty_columns RLS enabled and anon denied' as check_name,
       coalesce((
         select relrowsecurity
         from pg_class
         where oid = 'public.penalty_columns'::regclass
       ),false)
       and not has_table_privilege('anon','public.penalty_columns','SELECT') as passed;

select 'CSS penalty system task is unique' as check_name,
       (select count(*) <= 1 from public.tasks where system_key = 'css_penalty') as passed;

select 'anon penalty records select denied' as check_name,
       not has_table_privilege('anon', 'public.penalty_records', 'SELECT') as passed;

select 'anon penalty settings select denied' as check_name,
       not has_table_privilege('anon', 'public.penalty_settings', 'SELECT') as passed;

select 'anon import_penalties denied' as check_name,
       not has_function_privilege('anon', 'public.import_penalties(jsonb,boolean,text,jsonb)', 'EXECUTE') as passed;

select 'anon penalty_tier_counts denied' as check_name,
       not has_function_privilege('anon', 'public.penalty_tier_counts()', 'EXECUTE') as passed;

select 'anon penalty cost and read-only RPCs denied' as check_name,
       not has_function_privilege('anon', 'public.penalty_individual_cost(integer)', 'EXECUTE')
       and not has_function_privilege('anon', 'public.get_student_penalty_detail(uuid)', 'EXECUTE')
       and not has_function_privilege('anon', 'public.list_penalty_overview()', 'EXECUTE') as passed;

select 'CSS penalty assignment amounts match tier estimates' as check_name,
       not exists(
         select 1
         from public.penalty_records pr
         where pr.total_penalties > 0
           and (
             not exists(
               select 1
               from public.clearance_items ci
               join public.tasks task on task.id = ci.task_id
               where ci.student_id = pr.student_id
                 and task.system_key = 'css_penalty'
             )
             or exists(
               select 1
               from public.clearance_items ci
               join public.tasks task on task.id = ci.task_id
               where ci.student_id = pr.student_id
                 and task.system_key = 'css_penalty'
                 and ci.amount is distinct from public.penalty_individual_cost(pr.total_penalties)
             )
           )
       ) as passed;

select 'anon lookup_student allowed' as check_name,
       has_function_privilege('anon', 'public.lookup_student(text,text,text)', 'EXECUTE') as allowed;

-- Phase 6A partial payments and task import checks.
select 'anon import_task_updates denied' as check_name,
       not has_function_privilege('anon', 'public.import_task_updates(uuid,jsonb,boolean)', 'EXECUTE') as passed;

select 'No clearance item has amount_paid exceeding amount' as check_name,
       not exists(
         select 1 from public.clearance_items
         where amount_paid < 0 or amount_paid > amount
       ) as passed;

select 'clearance_items_amount_paid_check exists' as check_name,
       exists(
         select 1 from pg_constraint
         where conname = 'clearance_items_amount_paid_check'
           and conrelid = 'public.clearance_items'::regclass
       ) as passed;
