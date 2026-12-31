# Hosted web app

The web app on Vercel, with sign-in and storage in a Supabase-compatible backend (Supabase itself,
or a product built on it). For a few known people, without a server to run. The
[self-hosted](SELF_HOSTING.md) api container stays the full product.

## How it works

- `frontend/api/index.js` is one Vercel function that answers `/api/*`. `frontend/cloud/app.js`
  speaks the same protocol as `api/server.js`, so the app syncs as it always does, and the merge
  stamps come from the same module (`api/sync-stamps.js`).
- Every person has one document in `opengym.state`. A save only goes through over the revision it
  read; otherwise the app gets the current document, merges and tries again.
- The food diary has documents of its own in `opengym.food`, saved over a revision the same way.
- Goals have a row each in `opengym.goals`, and each monthly review one in `opengym.goal_reviews`. A
  row belongs to one person or to a household, never both. The database hands out only the asking
  person's own rows and those of their household; another person's private goal answers exactly like
  one that does not exist. Whoever can open the database itself can read everything in it.
- A product scanned in the diary is looked up in Open Food Facts by the function: only the barcode is sent.
- The function holds the publishable key only, and acts as the person signed in. The database
  decides who sees what (`frontend/cloud/schema.sql`): no table can be reached from outside, and an
  account that is not in `opengym.members` can neither read nor save.
- The session is in an `HttpOnly` cookie. Page code never sees a token.
- The last 30 days on which someone saved are kept as daily copies in `opengym.state_day`, and the
  last 7 of each food document in `opengym.food_day`. Goals and reviews keep their last 30 days in
  `opengym.goal_day` and `opengym.goal_review_day`. A deleted goal can be restored in the app for 30
  days, then its text is gone for good, from those copies too.

## What is missing

Passkeys, creating a profile in the app, push notifications, the coach, trainers, community,
integrations, API tokens, pairing the phone app, and deleting the account in the app. Photos and
videos stay on the device they were added on; back them up from Settings.

## Setting it up

1. Run `frontend/cloud/schema.sql` in the backend's SQL editor. It can be run again, and has to be
   after an update that changes it.
2. In the backend's authentication settings, switch e-mail and password sign-in on and new
   sign-ups off, then add each person there.
3. Make them members:

   ```sql
   insert into opengym.members (user_id, name)
   select id, 'Name' from auth.users where email = 'person@example.com';
   ```
4. Two people who share goals form a household. Without one, a person has private goals only:

   ```sql
   with home as (insert into opengym.households default values returning id)
   insert into opengym.household_members (user_id, household_id)
   select u.id, home.id from auth.users u, home
   where u.email in ('ann@example.com', 'bo@example.com');
   ```
5. Set these on the Vercel project, whose root directory is `frontend/`:

   | Variable | Value |
   |---|---|
   | `CLOUD_URL` | The backend's address |
   | `CLOUD_KEY` | Its publishable key. Never the service key |
   | `VITE_CLOUD` | `1` |
   | `VITE_DEMO` | Not `1` |

## Getting a day back

Have the person sign out in the app on every device first: a device that still holds its own copy
merges it back in. The new revision has to be higher than the one it replaces.

```sql
update opengym.state s
set doc = d.doc, rev = s.rev + 1, wid = md5(random()::text), updated_at = now()
from opengym.state_day d
where d.user_id = s.user_id and d.day = '2026-01-31'
  and s.user_id = (select id from auth.users where email = 'person@example.com');
```

A goal keeps no copy on a device that could be merged back in, so nobody has to sign out:

```sql
update opengym.goals g
set doc = d.doc, rev = g.rev + 1, updated_at = now()
from opengym.goal_day d
where d.goal_id = g.id and d.day = '2027-01-31' and g.doc ->> 'name' = 'Car loan';
```

## Tests

`npm test` in `frontend/` covers the function. The database rules have their own check, against an
empty throwaway Postgres:

```bash
psql -d empty_database -f frontend/cloud/schema.test.sql
```
