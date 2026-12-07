-- Manual RLS and privacy checks.
-- Run these in the Supabase SQL Editor, using SQL roles/sessions as appropriate.

-- 1. Direct anon access must fail or return no rows.
-- Run as anon:
select * from public.students;
select * from public.clearance_items;
select * from public.audit_logs;

-- 2. Public summary RPCs must work for anon and must not expose pesos/details.
select * from public.get_public_class_summary();
select * from public.get_class_progress();

-- 3. An officer with only student_council scope:
-- First, give the officer's profile this permissions JSON:
-- {"categories":["student_council"],"orgs":[],"can_edit_financial":true,"can_edit_requirements":true}
--
-- As that officer, updating this class item must fail:
-- update public.clearance_items
-- set is_settled = true
-- where category = 'class'
-- limit 1;
--
-- As that officer, updating an SC item must succeed:
-- update public.clearance_items
-- set is_settled = true
-- where category = 'student_council'
-- limit 1;
--
-- Then, as mayor, confirm the update created an audit log:
-- select * from public.audit_logs order by created_at desc limit 5;

-- 4. Officers cannot change their own role or permissions.
-- As an officer:
-- update public.profiles
-- set role = 'mayor'
-- where id = auth.uid();

-- 5. Officers cannot delete students.
-- As an officer:
-- delete from public.students
-- limit 1;

-- 6. Audit logs cannot be changed by anon, authenticated, officers, or mayors.
-- These statements must fail under RLS or privileges:
-- update public.audit_logs set action_summary = 'tampered';
-- delete from public.audit_logs;
