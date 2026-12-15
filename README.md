# CoJ Modding website source

This repository is the source-code backup for the CoJ Modding website. The latest owner-supplied website archive was imported on **15 December 2026**.

## Main source files

- `index.html`, static route entry pages, and `not_found.html`
- `js/app.js` — application logic and Supabase client queries
- `js/config.js` — browser-side Supabase project URL and publishable key
- `css/style.css` and root `style.css` — site styles
- `assets/` and root-level images — site artwork and interface graphics
- `docs/` — project notes supplied with the website source and repository maintenance notes

The Supabase key in `js/config.js` is a browser publishable key. Never put a Supabase service-role key, database password, or other server secret in frontend files or this public repository.

## Latest update

The December 2026 source update includes the homepage star-rating correction, announcement link rendering, admin-panel changes, map-upload and single-player upload-flow fixes, profile badges, category styling, removal of unintended refreshes, ratings and comments for tools/add-ons, account deletion, admin-managed user creation, private messages, user/map reporting, video embeds, and homepage forum-thread loading.

## Known remaining issues

- The item count is still misaligned in the **Custom Gamemodes** category.
- YouTube playlist embeds still do not display correctly.
- Multilingual support is a future idea only; it is not implemented in this update.

The image `top.jpg` is the **description graphic**, not a graphic intended for the bottom of the page.

## Supabase and deployment notes

The website uses Supabase for authentication, database queries, and media storage. This archive contains the frontend configuration and client code, but **does not contain SQL migration files or Supabase Edge Function source**. The live database, Auth users, Storage objects, secrets, and Edge Functions are not backed up by committing this website source.

See [Supabase setup](docs/SUPABASE-SETUP.md), [project overview](docs/PROJECT-OVERVIEW.md), and [restore notes](docs/RESTORE-BACKUP.md) before attempting to reproduce or deploy the service. Do not reset or modify the live database based only on this repository.
