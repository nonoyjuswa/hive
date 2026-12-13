-- Run in Supabase SQL Editor after deployment. PASS means the security rule held.

with table_names as (
  select table_name
  from information_schema.tables
  where table_schema = 'public'
    and table_type = 'BASE TABLE'
)
select 'anon_table_privilege:' || table_name as check_name,
       not (
         has_table_privilege('anon', 'public.' || table_name, 'SELECT')
         or has_table_privilege('anon', 'public.' || table_name, 'INSERT')
         or has_table_privilege('anon', 'public.' || table_name, 'UPDATE')
         or has_table_privilege('anon', 'public.' || table_name, 'DELETE')
       ) as pass
from table_names
order by table_name;

select 'rls:' || c.relname as check_name, c.relrowsecurity as pass
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
order by c.relname;

select 'authenticated_' || table_name || '_privileges' as check_name,
       has_table_privilege('authenticated', 'public.' || table_name, 'SELECT') as pass
from information_schema.tables
where table_schema = 'public'
  and table_type = 'BASE TABLE';

select 'authenticated_clearance_write' as check_name,
       has_table_privilege('authenticated', 'public.clearance_items', 'INSERT')
       and has_table_privilege('authenticated', 'public.clearance_items', 'UPDATE')
       and has_table_privilege('authenticated', 'public.clearance_items', 'DELETE') as pass;

select 'authenticated_student_write' as check_name,
       has_table_privilege('authenticated', 'public.students', 'INSERT')
       and has_table_privilege('authenticated', 'public.students', 'UPDATE')
       and has_table_privilege('authenticated', 'public.students', 'DELETE') as pass;

select 'authenticated_organization_write' as check_name,
       has_table_privilege('authenticated', 'public.organizations', 'INSERT')
       and has_table_privilege('authenticated', 'public.organizations', 'UPDATE')
       and has_table_privilege('authenticated', 'public.organizations', 'DELETE') as pass;

select 'authenticated_profile_write' as check_name,
       has_table_privilege('authenticated', 'public.profiles', 'INSERT')
       and has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
       and has_table_privilege('authenticated', 'public.profiles', 'DELETE') as pass;

select 'audit_logs_select_only' as check_name,
       has_table_privilege('authenticated', 'public.audit_logs', 'SELECT')
       and not has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')
       and not has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE')
       and not has_table_privilege('authenticated', 'public.audit_logs', 'DELETE') as pass;

select 'anon_execute_' || p.proname as check_name,
       case p.proname
         when 'get_class_progress' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'lookup_student' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'set_student_pin' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'submit_mistake_report' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'submit_review' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'get_penalty_tiers' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'get_source_links' then has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'import_penalties' then not has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'penalty_individual_cost' then not has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'get_student_penalty_detail' then not has_function_privilege('anon', p.oid, 'EXECUTE')
         when 'list_penalty_overview' then not has_function_privilege('anon', p.oid, 'EXECUTE')
         else not has_function_privilege('anon', p.oid, 'EXECUTE')
       end as pass
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
order by p.proname;

select 'anon_view_privilege:student_status' as check_name,
       not has_table_privilege('anon', 'public.student_status', 'SELECT') as pass;
