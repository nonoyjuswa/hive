# Class Clearance Tracker

Class Clearance Tracker provides a private per-student clearance lookup, CSS penalty breakdowns, and tools for Mayors and scoped officers to manage requirements and records.

## Features by role

- **Students:** look up only their own record using student number and last name, with an optional PIN.
- **Students:** view item status, notes, receipts, and CSS penalty estimates; submit mistake reports and anonymous system reviews.
- **Visitors:** view aggregate class progress without access to a public student list.
- **Officers:** update only the categories, organizations, and item types assigned to them.
- **Mayors:** manage students, organizations, officer access, requirement boards, reports, imports and exports, and activity logs.

## Screenshots

Placeholder: add screenshots of the public private-lookup page, CSS penalty breakdown, Requirement Board, and Mayor reports page after launch.

## Launch checklist

1. Run Supabase migrations `phase4a.sql`, `phase4b.sql`, `phase4c.sql`, and `phase4d.sql` in order.
2. Delete sample students and clearance items from `supabase/seed.sql` before importing real records.
3. Import the master student list, set student types, import clearance items, then import CSS penalties.
4. Link the Treasurer as an officer with financial scope from the Officers page.
5. Add the official URLs in `src/config/links.ts` and redeploy.
6. On a phone, test lookup, PIN set/remove, mistake report, and refresh.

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
