# Cliftonville U13 Team Hub — GitHub Pages + Supabase

A free, live, interactive team hub that Shawsy can log into and update himself.

## Architecture

- **GitHub Pages** hosts the static front end in this folder: `index.html`, `styles.css`, `app.js`, `config.js`.
- **Supabase** provides the database, login and row-level security. The browser talks directly to Supabase.
- No server to run. No build step.

GitHub Pages on a free account publishes from a **public** repository. That means the code is public. It does **not** mean the team data is public, provided you:

1. Never commit real player data, dates of birth, notes or passwords to the repo.
2. Keep Supabase row-level security on, as in `supabase/schema.sql`.
3. Only put the Supabase **anon/public** key in `config.js`. Never put the `service_role` key anywhere in this repo.

The anon key is designed to be public. Security comes from the RLS policies, not from hiding that key.

## What it does

- Login by email and password.
- Roles: `admin`, `editor`, `viewer`.
- Squad list: add/edit players, shirt number, position, active/inactive.
- Fixtures and results: league, cup, trophy, friendly; date, kick-off, venue, score, round, notes.
- Team sheets: for each match, add player entries with role, position played, minutes, goals, assists, saves, clean sheet, player of the match, notes.
- Player stats totals calculated automatically from team-sheet entries.
- League table: manual table rows that an editor can update, or that you update from NIYFA.
- Records summary: played, won, drawn, lost, goals for/against, top scorers, most appearances, clean sheets.

## Setup, step by step

### 1. Create the Supabase project

1. Go to supabase.com and create a free account.
2. Create a new project. Choose a strong database password and store it in your password manager. You will not need it in the app.
3. In the project, open **SQL Editor**.
4. Paste in all of `supabase/schema.sql` and run it.
5. Open **Authentication → Providers → Email** and make sure email/password sign-in is enabled.
6. Open **Authentication → Users** and add users for yourself and Shawsy, or let each person sign up in the app and then set their role, below.
7. Open **Project Settings → API**. Copy:
   - Project URL
   - anon public key

### 2. Configure the app

Copy `config.example.js` to `config.js` and fill in your Supabase URL and anon key.

```js
window.TEAM_HUB_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT.supabase.co",
  supabaseAnonKey: "YOUR-ANON-PUBLIC-KEY",
  teamName: "Cliftonville U13 NL"
};
```

### 3. Publish on GitHub Pages

1. Create a new GitHub repository, for example `cliftonville-u13-team-hub`.
2. Upload the files in this folder to the repository root. Do not upload any private seed data.
3. In the repo, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.
5. Save. GitHub gives you a URL like `https://YOUR-USERNAME.github.io/cliftonville-u13-team-hub/`.
6. In Supabase, open **Authentication → URL Configuration** and add that GitHub Pages URL as the Site URL and as a redirect URL.

### 4. Make yourself admin and Shawsy an editor

After you and Shawsy have each signed up once in the app, open Supabase **SQL Editor** and run, with real email addresses:

```sql
update public.profiles set role = 'admin' where email = 'adam@example.com';
update public.profiles set role = 'editor' where email = 'shawsy@example.com';
```

New sign-ups default to `viewer`. Viewers can read but cannot change anything. Editors and admins can add and edit players, matches, team sheets and table rows. Only admins can change roles.

For safeguarding, consider turning off public sign-ups in Supabase Authentication settings after you and Shawsy have accounts, and invite any extra coaches or parents manually.

## Entering the current squad and fixtures

Do not commit the real squad list to a public GitHub repo. Sign in as admin and add players in the app, or insert them in the Supabase table editor. The same applies to team-sheet notes.

Fixtures, results and the league table are already public on NIYFA, so those are lower risk, but the clean habit is: code in GitHub, team data in Supabase.

## Backups

Supabase free projects have no automatic backups and can pause after inactivity. Export regularly:

- Supabase dashboard → Table Editor → each table → export CSV, or
- Database → Backups / SQL dump options available on your plan.

Keep a monthly CSV export of `players`, `matches`, `match_entries` and `league_table` in Google Drive.

## Costs and limits

- GitHub Pages: free for public repositories.
- Supabase free tier: enough database and login capacity for one youth team for years.
- Main free-tier risks: project pausing after inactivity, no automatic backups, and free-tier terms changing. Weekly in-season use plus monthly exports covers most of that.

## Optional later upgrades

- Automatic NIYFA fixture/table refresh using a scheduled GitHub Action that writes to Supabase with a secret key stored in GitHub Secrets, never in code.
- A public view-only page showing fixtures, results and table only, with no player notes.
- Matchday poster generation from the selected team sheet.
- Availability replies for parents.
