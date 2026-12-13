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

## Add and manage tasks

1. Open **Tasks** and select **Add Task**.
2. Choose a clearance level, type tag, title, and optional amount, due date, instructions, and reference links.
3. Choose all students, regular students, irregular students, or a searched list of selected students.
4. Open the task board to review assignments by status. Editing shared task details updates its assignments; the audience is fixed after creation.
5. To change one assignment, open its card. Notes are required for statuses configured to require a note. Officers can only edit assignments within their assigned scopes.

Tasks are grouped under Student Council (CCISC), Organization (CSS), and Class (BSCS 4B). A task appears in the default Tasks list without exposing student names.

## Statuses and follow-up

On a task board, the Mayor can enable shared optional statuses or create a task-only status. Status definitions explain whether a status blocks clearance or needs follow-up. A status used by an assignment cannot be disabled or deleted.

Open **Follow-up** to filter by follow-up status, task, or student. The list can copy names or export the filtered assignments as CSV, and authorized officers can mark rows **Complete** directly from the table. Use the dashboard's per-status counters to open a pre-filtered follow-up list.

### What Follow-up means

**Follow-up** lists students who paid (or otherwise moved to a status marked *Needs follow-up*) but still need something done—for example, handing over a shirt or pin, confirming an order, or reconciling a payment not yet on the official Student Council list. Once that step is finished, click **Mark complete** on the row (or update the assignment from its panel) and it leaves the follow-up list.

## Record a partial payment

1. Open an assignment from a **Task board**, **Student editor**, or **Follow-up** list.
2. For items with an amount greater than ₱0, enter **Amount paid so far (₱)** (from ₱0 up to the full amount due) and optionally fill in **Receipt no.** and **Date paid**.
3. The panel displays the live remaining balance. If the status is **Lacking** and you enter the full amount due, saving automatically marks the assignment **Complete**.
4. Switching a **Complete** item back to **Lacking** resets **Amount paid so far** to ₱0 so the balance due reflects the unpaid item again.

## Update a task from the treasurer's record

1. Open the task board for the task you want to update.
2. Optionally select **All students**, **Settled only**, or **Unsettled only** and click **Export CSV**—this file also works as the import template. You can also upload the treasurer's CSV file directly.
3. Click **Import updates** (Mayor only) and choose the CSV file.
4. Map the columns (student number, full name, or last + first name, plus at least one update column such as `amount_paid`, `status`, `receipt_ref`, `paid_on`, or `note`), confirm **First data row**, and enable **This file lists each payment separately - add them up per student** if the file has multiple payment rows for the same student.
5. Click **Preview** to inspect the dry-run summary, per-student before/after changes, and any row errors (download the error report CSV if needed, fix the file, and re-upload). Nothing is saved if any row has an error.
6. Click **Import now** and confirm. Remember that **amount paid is a running total to date**, not just the latest installment—re-importing the same file with the same totals is safe and leaves unchanged rows untouched.

## Archive at semester end

At the end of a semester:

1. Archive inactive or graduating students from **Manage students**.
2. Export all items and the student list for the archive.
3. Keep the exported files in a restricted storage location.
4. Start the next semester with the appropriate active student list. Do not delete records unless they are confirmed test records.

## Import and export

Use **Import / Export** for CSV work. Import students before importing clearance items. For clearance item imports, add organizations first or allow the import to create missing organizations. Review the preview and import summary before confirming.

Export **All items** and the **Students** list for reporting or backup. Open exported files only through approved spreadsheet tools.

## Import CSS penalties

1. Back up Supabase and export **All items** and **Students** before a replacement import.
2. Keep the private roster export at `data/penalties-4b-template.csv`; `data/` is Git-ignored. Never commit the class file.
3. Open **CSS penalties** as Mayor. Download the current template or upload the raw sheet export and map its name and penalty columns.
4. On upload, unknown CSS columns are detected. Include each new column as **attendance** or **offset**, give it a label, and select an event for attendance columns; ignore headers that are not penalty data.
5. Add columns in the **Penalty columns** section, rename them by editing their label, or deactivate them with the Active toggle. A deactivated column stops counting toward absences or offsets; its stored cells are retained.
6. Review the dry-run, especially unmatched or ambiguous names, the computed totals, new columns, and the number of records that will be removed. Confirm only when the file is the complete, current list.
7. A real import replaces prior penalty records and synchronizes CSS penalty assignments. The CSS penalty item's amount is the estimated cost for the individual tier and counts toward **Total Balance Due**.
8. Compare at least five random student breakdowns with the official sheet. Officers scoped to CSS can view each student's penalty breakdown read-only; costs are estimates from current tier settings.

Blank attendance cells count as present; `0` means present and `1` means absent. Offset text counts as done unless it begins with `not`, `no`, `n/a`, `false`, `0`, `-`, or `undone`.

The sample at [`samples/penalties-template-sample.csv`](./samples/penalties-template-sample.csv) contains fake data only.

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
