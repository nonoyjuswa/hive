# Phase 1 Setup Guide

## 1. Create a Supabase project

1. Open <https://supabase.com> and create a free account if needed.
2. Choose **New project**.
3. Select an organization, enter a project name, and choose a region close to the users.
4. Create a database password and store it in a password manager. The database password is separate from the admin account password.

## 2. Add the database schema

1. In Supabase, open **SQL Editor**.
2. Paste the complete contents of `supabase/schema.sql`.
3. Select **Run**. If this is the first run, all tables, functions, policies, and triggers should be created.
4. Optionally paste and run `supabase/seed.sql`. Its fake records are labeled for testing and should be deleted before real use.
5. After `supabase/schema.sql`, run `supabase/migrations/phase4a.sql` in the Supabase SQL Editor. It replaces the import functions and removes the public list functions.
6. Run `phase4b.sql`, `phase4c.sql`, and `phase4d.sql` in that order. These migrations add item statuses, CSS penalty breakdowns, reports, and reviews.
7. Before Phase 5, back up Supabase and export **All items** and **Students**. Run `phase5a_enum.sql` by itself, then `phase5a.sql`, `phase5b.sql`, and `phase5c.sql` in order. Verify each migration before continuing; do not rerun the enum migration when retrying a corrected main migration.
8. After `phase5c.sql` is verified, back up Supabase and export **All items** and **Students** again, then run `phase6a.sql` in the SQL Editor.
9. After `phase6a.sql` is verified, run `phase7a.sql`, `phase7b.sql`, and `phase7c.sql` in order. Finally run `supabase/tests.sql` and `supabase/verify-live.sql` to verify penalty columns, tier pricing, officer access, and permissions.

## 3. Find the browser API values

1. Open **Project Settings**.
2. Open **API**.
3. Copy the **Project URL** and the key labeled **anon public**.
4. Never copy, share, or commit the **service_role** key. It has administrator-level database access.

## 4. Configure the Vite app

1. In the project folder, copy `.env.example` to `.env`.
2. Fill in:

```text
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

3. Restart the terminal server with `npm run dev`.

## 5. Create the first Mayor account

1. Open **Authentication > Users**.
2. Select **Add user** and create the Mayor with an email and password.
3. Copy the new user's UUID from the Users table.
4. In **SQL Editor**, replace the sample UUID and insert the matching profile:

```sql
insert into public.profiles (id, full_name, role, permissions)
values (
  'REPLACE-WITH-AUTH-USERS-UUID',
  'Mayor Name',
  'mayor',
  '{}'::jsonb
);
```

## 6. Disable public sign-ups

1. Open **Authentication > Providers**.
2. Find **Email**.
3. Turn off public sign-ups or email signup, depending on the available setting.
4. Administrators can still be created manually by the Mayor or through the dashboard later.

## Creating test officers

Create each test user first under **Authentication > Users > Add user**, then copy the new auth user's UUID. These snippets create or update only that user's profile. Run them in the **SQL Editor** as the project owner.

### Student Council officer

This account can edit Student Council fees and penalties, but not requirements:

```sql
insert into public.profiles (id, full_name, role, permissions)
values (
  'REPLACE-WITH-AUTH-USER-UUID',
  'Student Council Test Officer',
  'officer',
  '{
    "categories": ["student_council"],
    "orgs": [],
    "can_edit_financial": true,
    "can_edit_requirements": false
  }'::jsonb
)
on conflict (id) do update
set full_name = excluded.full_name,
    role = excluded.role,
    permissions = excluded.permissions;
```

### Minor organization officer

First find the organization UUID in the SQL Editor:

```sql
select id, name from public.organizations order by name;
```

Then insert the officer profile, replacing both UUID values. The `orgs` permission contains the chosen organization's UUID as a JSON string:

```sql
insert into public.profiles (id, full_name, role, permissions)
values (
  'REPLACE-WITH-AUTH-USER-UUID',
  'Organization Test Officer',
  'officer',
  jsonb_build_object(
    'categories', jsonb_build_array('minor_org'),
    'orgs', jsonb_build_array('REPLACE-WITH-ORGANIZATION-UUID'),
    'can_edit_financial', true,
    'can_edit_requirements', false
  )
)
on conflict (id) do update
set full_name = excluded.full_name,
    role = excluded.role,
    permissions = excluded.permissions;
```

## 7. Verify the security rules

1. Run the manual checks in `supabase/tests.sql`.
2. Confirm direct anon table reads fail or return no rows.
3. Confirm public RPC calls return summaries rather than pesos or item details.
4. Confirm an officer can change only items inside their category, organization, and item-type permissions.

## 8. Deploy to GitHub Pages

1. Ensure `vite.config.ts` contains `base: './'`.
2. Make sure `.env` exists locally when running the deploy command.
3. Run:

```bash
npm run deploy
```

4. In the GitHub repository, open **Settings > Pages**.
5. Choose the **gh-pages** branch as the Pages source.
6. Vite environment variables are baked into the browser build. For an Actions deployment, store the Supabase URL and anon key as build secrets and place them into `.env` before `npm run build`.

## Migrating from Google Sheets

Use the Mayor-only **Import / Export** page for CSV work. In Google Sheets choose **File > Download > Comma Separated Values (.csv)** and keep exactly one header row.

Recommended order:

1. Import **Students** first. This creates the names and student numbers used by later item imports.
2. Add organizations on the **Organizations** page, or enable **Create missing organizations** while importing clearance items.
3. Import **Clearance items** after the students and organizations exist.
4. Review the import and item activity on the **Activity** page.

## Going live

1. Create a repository on GitHub and push this project to its `main` branch.
2. Open **Settings > Secrets and variables > Actions** and add these repository secrets:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - Use the Supabase project URL and publishable/anon key; never add a secret or service-role key.
3. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
4. Push to `main` or start **Deploy to GitHub Pages** manually from the Actions tab.
5. The live URL normally has this format:

```text
https://<github-user>.github.io/<repository-name>/
```

6. In Supabase, open **Authentication > URL Configuration**.
7. Set **Site URL** to the live GitHub Pages URL, including the repository path.
8. Add the live URL to **Redirect URLs** as well.
9. Run `supabase/verify-live.sql` in the Supabase SQL Editor after deployment.

GitHub Pages deployment uses GitHub Actions. `npm run deploy` remains available only as a manual fallback.

### Removing sample data

If you ran `supabase/seed.sql`, open `supabase/cleanup-sample-data.sql` in the SQL Editor. The file intentionally prints the sample records first. Review the preview, then run the cleanup statements.

Delete the sample students and clearance items before importing real class data. Never add real rosters or private CSV files to the repository; `data/` and `*.private.csv` are ignored by Git.
