# Security Model

## Plain-language summary

The publishable Supabase key is safe to include in the browser build. It identifies the project but does not provide administrator access. Database grants and Row Level Security (RLS) decide what each signed-in user can read or change.

Never use or commit a Supabase secret/service-role key. It bypasses normal browser security boundaries and must stay off the repository and GitHub Pages build.

Audit records are written by database triggers. Normal users do not receive insert, update, or delete privileges for `audit_logs`, and only Mayors can select audit records.

## Pre-launch checklist

- [ ] Supabase publishable/anon key only is stored in GitHub Actions secrets.
- [ ] `.env` and `.env.*` are ignored except `.env.example`.
- [ ] GitHub Pages uses the GitHub Actions source.
- [ ] Supabase Auth Site URL and redirect URL point to the live GitHub Pages URL.
- [ ] Public table access is denied for `anon`.
- [ ] Public RPC access is limited to the three public summary RPCs.
- [ ] Import and officer-list RPCs require authentication and Mayor authorization.
- [ ] Audit log update and delete attempts fail.
- [ ] RLS is enabled on every table.
- [ ] Test and preview the app at mobile widths.
- [ ] Remove or confirm sample data cleanup.

## Search engine indexing note

`public/robots.txt` asks compliant search engines not to index the site. This is a request, not a guarantee. The app should not be considered private merely because search engines are disallowed.

## Known limitations

- `get_public_class_summary()` returns student IDs, and `get_student_breakdown(id)` can be called by anyone who has an ID. Someone with the public link could retrieve many student records by looping through IDs. This follows the original specification but is a real privacy trade-off.

  Future hardening options:
  1. Require a student number plus a PIN. This improves protection but requires enrollment and PIN-reset workflows.
  2. Require a student number to open a breakdown. This removes predictable UUID enumeration but is still weak if student numbers are public or easily guessed.

- Student names and clearance statuses are public. Tell classmates what is visible and obtain their okay before production use.
- GitHub Pages cannot set HTTP security headers. An optional conservative Content-Security-Policy meta tag could allow only the app itself and the configured Supabase URL. Test every route before enabling it and keep it only if no app behavior breaks.
- Free-tier Supabase may not provide point-in-time recovery. Use manual CSV exports monthly and before large imports.
