-- SAMPLE DATA: Testing records only. Run seed.sql only in a disposable or
-- test project. Delete these records before real use with cleanup-sample-data.sql.
begin;

insert into public.organizations(id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Science Society'),
  ('10000000-0000-0000-0000-000000000002', 'Debate Guild')
on conflict (id) do update set name = excluded.name;

insert into public.students(id, student_number, full_name, is_active) values
  ('20000000-0000-0000-0000-000000000001', '2026-0001', 'Juan Dela Cruz', true),
  ('20000000-0000-0000-0000-000000000002', '2026-0002', 'Maria Santos', true),
  ('20000000-0000-0000-0000-000000000003', '2026-0003', 'Carlos Reyes', true),
  ('20000000-0000-0000-0000-000000000004', '2026-0004', 'Ana Lopez', true),
  ('20000000-0000-0000-0000-000000000005', '2026-0005', 'Miguel Garcia', true)
on conflict (id) do update set
  student_number = excluded.student_number,
  full_name = excluded.full_name,
  is_active = excluded.is_active;

insert into public.clearance_items(
  student_id, category, org_id, item_type, title, description, amount, is_settled
) values
  ('20000000-0000-0000-0000-000000000001', 'student_council', null, 'fee', 'SC Acquaintance Fee', 'Annual acquaintance event fee', 150.00, false),
  ('20000000-0000-0000-0000-000000000001', 'class', null, 'penalty', 'Missed General Assembly', 'Missed the required general assembly', 100.00, false),
  ('20000000-0000-0000-0000-000000000001', 'student_council', null, 'requirement', 'Peer Evaluation', 'Submit the peer evaluation form', 0, false),
  ('20000000-0000-0000-0000-000000000002', 'student_council', null, 'fee', 'SC Acquaintance Fee', 'Annual acquaintance event fee', 150.00, true),
  ('20000000-0000-0000-0000-000000000002', 'minor_org', '10000000-0000-0000-0000-000000000001', 'requirement', 'Science Society Clearance', 'Return laboratory materials', 0, true),
  ('20000000-0000-0000-0000-000000000003', 'minor_org', '10000000-0000-0000-0000-000000000002', 'fee', 'Debate Tournament Fee', 'Participation contribution', 250.00, false),
  ('20000000-0000-0000-0000-000000000003', 'class', null, 'requirement', 'Submit Project Binder', 'Submit the completed project binder', 0, false),
  ('20000000-0000-0000-0000-000000000004', 'class', null, 'penalty', 'Late Portfolio', 'Portfolio submitted after the deadline', 75.00, true),
  ('20000000-0000-0000-0000-000000000005', 'minor_org', '10000000-0000-0000-0000-000000000001', 'requirement', 'Equipment Return', 'Return borrowed equipment', 0, false),
  ('20000000-0000-0000-0000-000000000005', 'student_council', null, 'fee', 'Council Activity Fee', 'Contribution for the council activity', 120.00, true);

commit;
