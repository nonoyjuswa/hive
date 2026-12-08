# Class Clearance Tracker Architecture

## How the app works

Vite builds this React project into ordinary HTML, CSS, and JavaScript files inside `dist/`. Because it is a static site, no application server is needed. A browser opens the files and calls Supabase directly.

The browser uses the Supabase **anon key**. This key identifies the app to Supabase, but it is not an administrator secret. Never put the `service_role` key in a Vite environment variable or any browser file.

Row Level Security (RLS) is the real security layer. React route checks are convenient for users, but a person can call Supabase APIs outside the UI. RLS and the public RPC functions decide what each request is allowed to read or change.

`HashRouter` adds routes after `#`, for example `/#/admin`. GitHub Pages serves the same `index.html` file for the page, so refreshing route URLs does not ask GitHub Pages for a missing server route.

## Public lookup and privacy

The public site does not provide a student list or student search endpoint. Aggregate class progress is returned by `get_class_progress`; individual records are returned only by `lookup_student` after matching an active student's number and normalized last name, with an optional PIN check.

PINs are stored as bcrypt hashes in `student_pins`. Failed lookups are counted by normalized student-number key; five failures within 15 minutes lock further attempts temporarily. Student credentials remain in React memory and are not written to browser storage. The database functions return only the matched student's record.

Mistake reports use the same identity verification before recording a report and may optionally reference one of that student's own clearance items. System reviews are anonymous. Direct anonymous access to the report and review tables is denied; public submissions use narrowly scoped RPC functions.

## Clearance statuses and CSS penalties

Clearance items use four states: `complete`, `lacking`, `pending`, and `exempt`. Only `lacking` and `pending` block clearance; the database trigger synchronizes the compatibility `is_settled` field for existing status calculations. Exempt items require a note. Completing financial items is still controlled by the existing Mayor/financial-officer RLS scope.

CSS penalty records keep absence counts by event and three offset-task flags. `total_penalties` is calculated as the greater of zero and absences minus completed offsets. Public penalty tiers expose only the configured purchasing breakdowns and estimates; the private imported penalty records remain protected by RLS. Group estimates compare up to five members and require at least three combined penalties.

## No public student list

The public list and student-breakdown functions were removed in Phase 4A. Anon access is limited to aggregate progress and the scoped RPC functions for lookup, PIN management, reports, reviews, and penalty tiers. Public components must not query student or clearance-item tables directly.

## Important folders

- `src/lib/` - creates the shared browser Supabase client.
- `src/types/` - describes database data for TypeScript.
- `src/contexts/` - supplies login session and profile permissions.
- `src/components/ui/`, `src/components/public/`, `src/components/admin/` - reusable UI components.
- `src/pages/` - public and administrator screens.
- `src/hooks/` - future reusable React hooks.
- `src/utils/` - small helpers such as Philippine Peso formatting.
- `supabase/` - database schema, sample data, and manual SQL tests.
- `docs/` - setup and architecture instructions.
