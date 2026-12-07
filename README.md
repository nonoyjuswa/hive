# Class Clearance Tracker

Class Clearance Tracker helps a class monitor student clearance balances and remaining requirements. The public dashboard does not require a login. Mayors and scoped officers sign in to manage records.

## Features by role

- **Students and visitors:** search students, view status summaries, open student details, and refresh public results.
- **Officers:** update only the categories, organizations, and item types assigned to them.
- **Mayors:** manage students, organizations, officer access, imports and exports, and activity logs.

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
