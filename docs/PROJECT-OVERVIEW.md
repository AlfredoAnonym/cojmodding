# Project overview

## Purpose and scope

This repository contains source for a static community website recreation for **Call of Juarez: Bound in Blood**. Its visual direction follows the supplied archive: dark background, olive/gold panels, compact layouts, and image-led navigation. It is a fan/community website, not a game client or game modification installer.

The repository is a source-code backup. It does not contain the live Supabase database, accounts, uploaded community content, or remotely stored media.

## Application architecture

The project is delivered as static files. The root `index.html` mounts the shared application and loads the stylesheet, deployment configuration, and JavaScript application.

- `css/style.css` provides the site-wide layout and presentation.
- `js/app.js` implements browser-side routing, rendering, Supabase integration, authentication state, and community interactions.
- `js/config.js` holds per-deployment Supabase URL and browser publishable-key placeholders.
- `assets/` contains navigation and user-interface artwork.
- Route folders contain static entry points for their respective pages.
- `sql/` contains the initial schema and ordered database migrations.
- `supabase/functions/` contains privileged server-side operations.
- `docs/` contains setup, deployment, testing, and recovery instructions.

There is no compiled frontend bundle in the source archive. Serve the repository root as the static document root and retain route folders and their entry files.

## Route inventory

The application includes route entry points and page behaviour for home, maps catalogue and detail, profiles, registration/login, settings, forum, private messages, shoutbox, announcements, contact, reports/moderation, tools, tutorials, and add-ons.

## Backend model

The backend is Supabase-compatible and uses PostgreSQL, Auth, PostgREST, Storage, and Edge Functions. Principal tables represented in the schema and migrations include `profiles`, `maps`, `map_mirrors`, `map_categories`, `map_mode_categories`, `ratings`, `comments`, `comment_stars`, `resources`, `announcements`, `featured_videos`, `forum_categories`, `forum_topics`, `forum_posts`, `private_messages`, `contact_messages`, `reports`, `moderation_actions`, and `shoutbox_messages`.

Database functions, triggers, and Row Level Security policies protect roles, member/profile data, map moderation, staff-only topic fields, reporting, and related workflows.

## Migration order for a fresh database

1. `sql/schema.sql`
2. `sql/patches/2026-username-login-and-developers-choice.sql`
3. `sql/patches/2026-map-mode-categories.sql`
4. `sql/patches/2026-private-messages-contact-videos.sql`
5. `sql/patches/2026-final-community-expansion.sql`
6. `sql/patches/2026-profile-reports-shoutbox-fix.sql`
7. `sql/patches/2026-stability-forum-and-shoutbox-preference.sql`

This order is for a **new Supabase project only**. Do not replay migrations against a production database that already has the changes. Verify database state before applying SQL.

## Edge Functions

- `username-login`: performs the privileged username-to-email lookup on the server side before handing password verification to Supabase Auth.
- `admin-user-management`: supports privileged administrator account-management operations.

Deploy with the Supabase CLI and keep service-role credentials in server-side environment secrets. Never expose them in browser JavaScript or commit them to Git.

## Deployment and configuration

Configure `js/config.js` with the target Supabase project URL and a browser-safe publishable/anon key. Configure Supabase Auth Site URL and Redirect URLs to match the deployed domain. Deploy the Edge Functions with required server-side secrets.

The same static source can be served from Neocities or a conventional HTTPS web server. The site expects root-relative paths, so the repository root should be the web document root.

## Backup boundaries

GitHub stores committed source files only. A complete recovery additionally requires a database export, Supabase Storage objects, Edge Function source/secrets, Auth configuration, and any owner-supplied site images. See `docs/RESTORE-BACKUP.md` and `MISSING-OWNER-ASSETS.txt`.

## Licensing and affiliation

This is an independently operated fan/community project, not affiliated with or endorsed by Techland or Ubisoft. Game names and related assets remain the property of their respective owners. Use only material you have permission to publish.
