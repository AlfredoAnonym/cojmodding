# Supabase setup

This guide is for a fresh Supabase project. If the site is already deployed, do not replay schema or migrations just because they are in the repository.

## SQL setup order

Run in Supabase SQL Editor in this order:

1. `sql/schema.sql`
2. `sql/patches/2026-username-login-and-developers-choice.sql`
3. `sql/patches/2026-map-mode-categories.sql`
4. `sql/patches/2026-private-messages-contact-videos.sql`
5. `sql/patches/2026-final-community-expansion.sql`
6. `sql/patches/2026-profile-reports-shoutbox-fix.sql`
7. `sql/patches/2026-stability-forum-and-shoutbox-preference.sql`

Do not run this sequence against a live database that already has these changes. Check migration state and take a backup first.

## Browser configuration

Set the project URL and browser-safe publishable/anon key in a deployment copy of `js/config.js`. Do not put a service-role key or other secret in browser code.

## Auth and administrator

Set the Supabase Auth Site URL to the deployed domain and add required callback paths to Redirect URLs. Register the first user through the site, verify the profile was created, then promote the intended administrator using the privileged SQL/admin workflow in your own project. Never expose service-role credentials in the browser.

## Edge Functions

Deploy `username-login` and `admin-user-management` from `supabase/functions/` using the Supabase CLI. Configure their required secrets in the project’s server-side function environment.
