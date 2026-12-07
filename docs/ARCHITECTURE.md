# Class Clearance Tracker Architecture

## How the app works

Vite builds this React project into ordinary HTML, CSS, and JavaScript files inside `dist/`. Because it is a static site, no application server is needed. A browser opens the files and calls Supabase directly.

The browser uses the Supabase **anon key**. This key identifies the app to Supabase, but it is not an administrator secret. Never put the `service_role` key in a Vite environment variable or any browser file.

Row Level Security (RLS) is the real security layer. React route checks are convenient for users, but a person can call Supabase APIs outside the UI. RLS and the public RPC functions decide what each request is allowed to read or change.

`HashRouter` adds routes after `#`, for example `/#/admin`. GitHub Pages serves the same `index.html` file for the page, so refreshing route URLs does not ask GitHub Pages for a missing server route.

## Important folders

- `src/lib/` - creates the shared browser Supabase client.
- `src/types/` - describes database data for TypeScript.
- `src/contexts/` - supplies login session and profile permissions.
- `src/components/ui/`, `src/components/public/`, `src/components/admin/` - future reusable UI components.
- `src/pages/` - top-level public and administrator placeholder pages.
- `src/hooks/` - future reusable React hooks.
- `src/utils/` - small helpers such as Philippine Peso formatting.
- `supabase/` - database schema, sample data, and manual SQL tests.
- `docs/` - setup and architecture instructions.
