-- Test people and data. Local database only; never run against a real project.
insert into auth.users (id, email, test_password) values ('00000000-0000-0000-0000-000000000001', 'super@example.test', 'local-test-only');
select private.bootstrap_superuser('super@example.test', 'Test Org');
insert into public.invitations (organization_id, email, full_name, role)
select o.id, v.e, v.n, v.r::public.org_role from public.organizations o,
  (values ('asha@example.test', 'Asha Member', 'member'), ('ben@example.test', 'Ben Member', 'member'),
          ('pia@example.test', 'Pia Manager', 'project_manager')) v(e, n, r);
insert into auth.users (id, email, test_password) values
  ('00000000-0000-0000-0000-000000000002', 'asha@example.test', 'local-test-only'),
  ('00000000-0000-0000-0000-000000000003', 'ben@example.test', 'local-test-only'),
  ('00000000-0000-0000-0000-000000000004', 'pia@example.test', 'local-test-only');
update public.profiles set full_name = 'Sam Super' where email = 'super@example.test';
