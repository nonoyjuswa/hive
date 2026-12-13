# Class Clearance Tracker

Class Clearance Tracker provides a private per-student clearance lookup, CSS penalty breakdowns, and tools for Mayors and scoped officers to manage requirements and records.

## Features by role

- **Students:** look up only their own record using student number and last name, with an optional PIN.
- **Students:** view item status, partial-payment progress and remaining balances, notes, receipts, and CSS penalty breakdowns with an automatic group savings guide; submit mistake reports and anonymous system reviews.
- **Visitors:** view aggregate class progress without access to a public student list.
- **Officers:** update only the categories, organizations, and item types assigned to them; record partial payments, export per-task CSVs, and mark follow-up assignments complete.
- **Mayors:** manage students, organizations, officers, tasks, statuses, reports, bulk imports/exports, per-task treasurer CSV updates, and activity logs.

## Clearance hierarchy and tasks

Clearance is organized into **Student Council (CCISC)**, **Organization (CSS)**, and **Class (BSCS 4B)**. A task defines shared requirements or financial items, and each student has a linked assignment with its own status, note, and reference link. Task boards show assignments by status; optional statuses are enabled per task, while task-only statuses stay scoped to one task. Statuses carry their own color, definition, clearance-blocking behavior, and follow-up flag.

## Screenshots

Placeholder: add screenshots of the public private-lookup page, CSS penalty breakdown, task board, and Mayor reports page after launch.

## Launch checklist

1. Back up Supabase and export the Students list and All items before migrations. Run Phase 5A's `phase5a_enum.sql` alone, then `phase5a.sql`, `phase5b.sql`, `phase5c.sql`, and `phase6a.sql` in order. After Phase 6A is verified, run `phase7a.sql`, `phase7b.sql`, and `phase7c.sql` in order. Stop after each migration until its verification succeeds.
2. Delete sample students and clearance items from `supabase/seed.sql` before importing real records.
3. Import the master student list, set student types, import clearance items, then create tasks and student assignments.
4. Link the Treasurer as an officer with financial scope from the Officers page.
5. Import penalties from the Mayor's **CSS penalties** page. Review the dry-run, confirm the filename, then compare five random students with the official sheet. Penalty imports replace previous penalty records.
6. Set official organization URLs in Supabase's `source_links` table and the penalty sheet URL in **CSS penalties** settings.
7. Before deployment, run the task acceptance checks: create an all-student task for 49 students, edit its amount, add a student and confirm assignment, drag a card, bulk-move five cards on a phone, and export Follow-up for “Paid - Not on SC list”.
8. On a phone, test lookup, PIN set/remove, mistake report, and refresh.
9. After manual checks and penalty-sheet comparisons pass, deploy using the project workflow or `npm run deploy`.

## Tech stack

- React 19, TypeScript, Vite 8, Tailwind CSS 4
- React Router `HashRouter` for GitHub Pages
- Supabase Auth, Postgres, Row Level Security, and database functions
- Vitest and Oxlint

## Local setup

Requirements: Node.js 22 or newer.

```bash
git clone <your-repository-url>
cd class-clearance
npm ci
cp .env.example .env
npm run dev
```

Fill `.env` with your Supabase project URL and publishable/anon key only. Do not add a secret or service-role key.

For Supabase setup, follow [the setup guide](docs/SETUP.md).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run lint` | Check TypeScript and React code |
| `npm run test` | Run unit tests |
| `npm run build` | Create a production build |
| `npm run preview` | Preview the production build locally |
| `npm run deploy` | Optional manual fallback deployment to GitHub Pages |

GitHub Actions is the primary deployment path. The `deploy` script is only a manual fallback.

## Folder map

- `src/pages/` - public and admin screens
- `src/components/` - reusable interface components
- `src/hooks/` - Supabase data and mutation hooks
- `src/contexts/` - authentication state
- `src/utils/` - filtering and CSV helpers
- `supabase/` - schema, migrations, sample data, tests, and verification SQL
- `docs/` - setup and operations documentation

## Documentation

- [Setup and deployment](docs/SETUP.md)
- [Mayor operations handbook](docs/OPERATIONS.md)
- [Security model](docs/SECURITY.md)
- [Fake penalty template sample](docs/samples/penalties-template-sample.csv)
