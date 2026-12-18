# Mural Lab Hours Log

A small website where lab student workers log daily hours (date, start, end, where, work done, output). Hours are calculated from the times. Each student sees only their own entries. The supervisor sees everyone, approves or returns entries, adds entries, and downloads CSV backups. Approved entries are locked.

Hosting: GitHub Pages (free). Login and data: Firebase Authentication and Firestore (free Spark plan, no card needed at this size).

## One-time setup (about 15 minutes)

1. Go to https://console.firebase.google.com, click **Add project**, name it `lab-hours`, and turn Google Analytics off.
2. **Build > Authentication > Get started > Sign-in method > Email/Password > Enable > Save.**
3. **Build > Firestore Database > Create database.** Choose a region near you and **Production mode**.
4. Firestore **Rules** tab: delete everything, paste the full contents of `firestore.rules` from this repo, and click **Publish**.
5. **Project settings (gear) > Your apps > Web (</>)**, register an app, and copy the `firebaseConfig` values into `config.js` (apiKey, authDomain, projectId, appId). These values are not secret. The rules protect the data.
6. **Authentication > Settings > Authorized domains > Add domain:** `murallabsdsu.github.io`.
7. GitHub repo **Settings > Pages**: Source = **Deploy from a branch**, Branch = `main`, folder `/ (root)`, Save. The site appears at `https://murallabsdsu.github.io/labhours/`.

## Make yourself the owner

1. Open the site, choose **Create an account**, and sign up with the supervisor email.
2. Firebase console > **Authentication > Users**: copy your **User UID**.
3. Firestore > **Start collection** `admins` > Document ID = your UID > add any field (for example `ok` = true) > Save.
4. Reload the site. You now see **Dashboard, Accounts, Settings**. Only documents you add in `admins` become owners. Nobody can add themselves.

## Students

Students open the site, create an account with their email, and wait. In **Accounts** you check the email, confirm the name, and click **Approve**. After that they can log hours.

## Daily use

- Dashboard: filter by Status = Waiting for approval, then Approve or Return with a note.
- Dashboard > Download CSV gives the month. Settings > Download everything gives a full backup. Do this monthly.
- Remove a student's access in Accounts. Their old entries stay.

## What is protected

- Students can only read and write their own entries. Enforced by `firestore.rules`, not by the page.
- Students cannot approve, change approved entries, or set their own hours or timestamps.
- Created-at time is set by the server, so late entries are flagged reliably.
- Only owners listed in `admins` can see all data.

## Keep it public or private?

GitHub Pages on a free plan needs a public repo. That is safe: the repo holds code only. Names, emails and hours live in Firebase behind login. Never commit exports or CSV files to this repo.

## Settings (supervisor)

- **Places:** add or remove the Where choices.
- **Extra fields on every entry:** add text, number or pick-from-list fields; mark them required; edit names and choices; remove them. Removed fields are hidden, and old entries keep their values.
- **Student profile fields:** Student ID, phone, program, start date, weekly limit are the defaults. Add, rename or remove fields. They are editable per student under **Accounts > Edit profile**, together with private notes only the supervisor sees.
- **Dashboard:** each student's tile has one button, **Approve all waiting**, which approves everything that student has logged, across all dates.

## Monthly emails (free, runs on GitHub Actions)

- The **16th** and the **19th**: each approved student gets a reminder to update hours (the 19th is 3 days before the 22nd).
- The **19th** and the **22nd**: each supervisor in `admins` gets one summary with a student-by-student table and a button to the Dashboard.
- Sent at 15:00 UTC (9 AM Central standard time). The hours cycle is the 23rd to the 22nd.

One-time setup:

1. Firebase console > Project settings (gear) > **Service accounts** > **Generate new private key**. A JSON file downloads. Never commit it.
2. Go to https://script.google.com signed in as the Google account the emails should come from (not a shared lab login). **New project**, paste the contents of `apps-script/Code.gs`, save. **Project Settings > Script properties > Add**: name `SECRET`, value any long random text you make up. **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone**, Deploy, approve the permission prompt (Advanced > Go to project), then copy the **Web app URL**. No phone number, card or app password is needed.
3. GitHub repo > **Settings > Secrets and variables > Actions > New repository secret**. Add:
   - `FIREBASE_SERVICE_ACCOUNT`: paste the whole JSON file contents.
   - `MAIL_WEBHOOK_URL`: the Web app URL.
   - `MAIL_WEBHOOK_SECRET`: the same text as `SECRET` in step 2.
4. Test: GitHub repo > **Actions > Monthly emails > Run workflow**, pick `admin`, leave **dry run** ticked, run, and read the log. Run again with dry run unticked to send a real email.

Notes: GitHub pauses scheduled workflows after 60 days with no repo activity, so re-enable it in the Actions tab if emails stop. Scheduled runs can start a few minutes late.

## A student never gets the verification email
Some school mail systems block or quarantine the sign-in system's email. Fix: GitHub repo > **Actions > Verify a student's email > Run workflow**, type the student's email, run. The student then clicks **I verified my email** on the page. Only do this when you know the address belongs to that student.

## Extra hours and paid days off
- A student's weekly limit is set under Accounts > Edit profile. Hours above it in a Monday to Sunday week are "extra hours". The student ticks a box to log them.
- Like the old Excel sheet, the student moves extra hours from a day they worked to a later paid day off (for example "7 h from Fri Jul 24 to Thu Aug 20"). They also say whether they talked to the supervisor.
- The week table on "My hours" shows worked, extra, moved out, moved in and **Paid** (worked, minus moved out, plus moved in), which is what payroll sees.
- The supervisor approves or declines each move on the Dashboard. Once approved, the moved hours count in the month of the paid day and are taken off the month of the day worked: this shows in the tiles, the yearly table and the CSV (which also lists every move).
- Needs the `timeoff` rules in `firestore.rules` published in Firebase.

## Email when someone asks for an account
- Every ~10 minutes a scheduled run checks for new account requests (people who verified their email and are waiting for approval). If there is one, each supervisor gets one email with the name and address, and the request is marked so it is never emailed twice.
- GitHub can delay scheduled runs, so allow up to about 30 minutes. To check right now: Actions > Monthly emails > Run workflow > mode `requests` (untick dry run to send).

## Week grid (like the old Excel sheet)

Students see one week at a time with a row per day. They type start and end in the row; hours are worked out, and it saves by itself and goes to the supervisor as "Waiting for approval". Approved rows are read-only. "+ Another time on <day>" adds a second shift. Days that are in the future or older than 31 days are greyed out. Paid days off (moved hours) show as note rows, and the footer shows Worked, Weekly limit, extra hours and "Paid this week". Going over the weekly limit asks for "Save as extra hours". The older form is still available under "Add an entry with a form instead", and it is used automatically if the supervisor made any extra field required.

The week grid has a Day / Week / Month switch. Day shows one day (the default on phones), Week is the full grid (the default on laptops), and Month is a calendar with hours per day coloured by status (approved, waiting, returned) plus paid days off. Tapping a day in Month opens it for editing. The choice is remembered on that device.

The admin Dashboard has a Calendar card with the same Day / Week / Month switch for all students together. Month shows one coloured chip per student per day (dashed = waiting, red = returned). Week is a student-by-day table with weekly totals against each limit. Day lists every entry with an Approve button and the paid days off. The Student filter above narrows the calendar to one student.

## Erasing an account and signing up again

Erase on the Accounts tab removes the profile and leaves a note in the `deletions` collection. The "requests" job (every ~10 minutes, or run it from the Actions tab) deletes that person's Firebase login too, so the same email can sign up fresh. If someone tries to sign up before that has run, or after a login was left behind, the sign-up form signs them in with the password they typed and they just send the request again. With a different password it sends them to Sign in and Forgot password. Re-paste `firestore.rules` after this change (a new `deletions` block).

## Saving entries

Nothing is saved until the student presses Save in the row. A saved entry shows as "Waiting for approval" and is read-only, with Edit and Delete buttons. Edit opens the row with Save and Cancel; saving sends it back to "Waiting for approval". Once the supervisor approves, the row is locked: no Edit and no Delete (the Firestore rules enforce this too). Unsaved typing is kept if the page refreshes in the background.

## Statistics

Students have a "My stats" tab and the supervisor has a "Stats" tab. Both switch between Week and Month (with ‹ › and Today) and between "By work done" and "By place". Hours not counted: returned entries. Approved and waiting hours are shown separately.

Students see totals, hours by work, hours by day (week) or by week (month), and a last-8-weeks or last-6-months trend with the weekly limit marked. The supervisor sees overall totals and hours by work for all students, one card per student with what their hours went into and their weekly limit, a work-by-student table, and hours per week (last 8) or per month (last 6) for every student.

"Work" is the free text students type in "Work done". It is grouped ignoring capital letters and punctuation, so "Threshing" and "threshing." count together, but "thresh" and "threshing" do not.

Stats extras: Year view, a "Previous / Next" pair plus a jump list of earlier weeks, months and years, change versus the previous period, a donut of hours by work, a weekly-limit ring for students, a day-by-day heat calendar in month view, and for the supervisor a "Worth a look" list (over the limit, waiting for approval, no hours logged), a team chart stacked by work over time, and a CSV download of the work-by-student table.

### More than one time slot in a day
Each day in the week grid has a dashed **+ Add another time slot on <day>** button. The form (student) and **Add entry for a student** (owner) have **Save and add another time**, which saves the entry and keeps the date, place and work so only the new times need typing. Every slot is its own entry, checked for overlaps and approved separately.
