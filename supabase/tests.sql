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

-- Anon is allowed only on the three public summary/breakdown RPCs.
select 'anon public summary' as check_name,
       has_function_privilege('anon', 'public.get_public_class_summary()', 'EXECUTE') as allowed;
select 'anon class progress' as check_name,
       has_function_privilege('anon', 'public.get_class_progress()', 'EXECUTE') as allowed;
select 'anon student breakdown' as check_name,
       has_function_privilege('anon', 'public.get_student_breakdown(uuid)', 'EXECUTE') as allowed;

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
