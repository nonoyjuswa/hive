# Mayor's Operations Handbook

This guide explains the everyday work of running the Class Clearance Tracker.

## Add a student

1. Sign in as a Mayor.
2. Open **Manage students**.
3. Select **Add student**.
4. Enter the full name and student number.
5. Save and confirm the student appears in the list.

Use unique, consistent student numbers. They are used for CSV imports.

## Add an officer

1. In Supabase, open **Authentication > Users** and create the user's login.
2. Return to the app and open **Officers**.
3. Select **Link officer**, enter the login email and name, then choose scopes.
4. Save the officer. The app will report if the login or profile cannot be linked.

## Change officer scopes

Open **Officers**, choose **Edit scopes**, and select the categories, organizations, and item-type permissions the officer needs. Save only after reviewing the list. Mayors keep full access.

## Archive at semester end

At the end of a semester:

1. Archive inactive or graduating students from **Manage students**.
2. Export all items and the student list for the archive.
3. Keep the exported files in a restricted storage location.
4. Start the next semester with the appropriate active student list. Do not delete records unless they are confirmed test records.

## Import and export

Use **Import / Export** for CSV work. Import students before importing clearance items. For clearance item imports, add organizations first or allow the import to create missing organizations. Review the preview and import summary before confirming.

Export **All items** and the **Students** list for reporting or backup. Open exported files only through approved spreadsheet tools.

## Monthly backups

Do this monthly and before large imports:

1. Export **All items** from **Import / Export**.
2. Export the **Students** list.
3. Store both exports with the date and semester name in a restricted location.
4. Supabase free-tier service may not include point-in-time recovery, so these manual exports are the available backup.

## Handing the Mayor role to a successor

1. Create the successor's login in Supabase **Authentication > Users**.
2. Link that login as an officer in the app.
3. In Supabase SQL Editor, promote the successor profile to `mayor`.
4. Confirm the successor can sign in and access Mayor screens.
5. Demote or remove yourself last. The database intentionally blocks removal of the final Mayor.

## If the app or Supabase is paused or down

1. Confirm whether GitHub Pages or Supabase is unavailable.
2. For a paused Supabase free-tier project, open Supabase and restore or resume the project according to the Supabase dashboard.
3. Wait for the project status to become active, then refresh the app.
4. Do not enter data repeatedly while status is unclear; recheck the dashboard after recovery.

## Reset a forgotten password

1. Open Supabase.
2. Go to **Authentication > Users**.
3. Find the officer or Mayor account.
4. Use Supabase's password reset or send-password-reset action according to the dashboard controls.
