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

## Tasks, assignments, and statuses

Tasks define reusable clearance work and each student's clearance item is an assignment linked to one task. Tasks are grouped by Student Council, organization, and class level. Administrators manage tasks from the Tasks page; assignment status changes and partial payments (`amount_paid`, constrained between `0` and `amount`) are made on a task board, from a student's assignment list, or via per-task CSV updates (`import_task_updates`). Database triggers auto-complete `lacking` items when `amount_paid` reaches `amount` and subtract `amount_paid` from each student's remaining balance due.

Statuses are database records with a display name, color, definition, and clearance/follow-up behavior. Core statuses are shared, optional statuses are enabled per task, and task-only statuses are scoped to one task. Database triggers validate that an assignment can use its status, require notes when configured, and synchronize the compatibility `is_settled` field from `blocks_clearance`. Assignment status changes are audited. Public lookup returns status metadata and task reference links without granting direct public access to student or clearance-item tables.

## CSS penalties

Penalty records store attendance and offset values in a `cells` JSONB object, keyed by rows in `penalty_columns`; active attendance columns contribute absences, while active offset columns reduce the total. Triggers derive event counts and `total_penalties`, and the CSS penalty assignment amount is synchronized to the matching individual tier estimate, which contributes to Total Balance Due. The Mayor's import RPC validates a full file before replacing prior records and can add newly detected columns. RLS keeps records and filenames private; public lookup exposes only the matched student's breakdown, while CSS-scoped officers use read-only RPCs for an individual breakdown and the all-students overview. When a student has two or more penalties, the breakdown automatically displays a group savings guide estimating per-person costs and savings for groups of 2 to 5 classmates with similar penalty counts.

## No public student list

The public list and student-breakdown functions were removed in Phase 4A. Anon access is limited to aggregate progress and the scoped RPC functions for lookup, PIN management, source links, reports, reviews, and penalty tiers. Public components must not query student or clearance-item tables directly.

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
