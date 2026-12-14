# CoJ Modding — Call of Juarez: Bound in Blood

A static fan/community website recreation for **Call of Juarez: Bound in Blood**, built around a retro community-site presentation and a Supabase-backed application.

This repository is intended to hold the website source, database schema/migrations, Supabase Edge Functions, visual assets, and deployment documentation. It is not a backup of the live database or uploaded community content.

## Project at a glance

- Retro black, olive, and gold visual design with compact page layouts.
- Community map catalogue, categories, ratings, comments, and download mirrors.
- Member profiles, account registration and login, forum topics/replies, and moderation controls.
- Private messages, contact form, announcements, tutorials, tools, add-ons, and shoutbox.
- Supabase Auth/Postgres/Storage integration, Row Level Security policies, triggers, and Edge Functions.

## Source locations

| Path | Purpose |
| --- | --- |
| `index.html` | Static application entry point |
| `css/` | Global visual styling |
| `js/app.js` | Browser-side routing, rendering, and application behaviour |
| `js/config.js` | Deployment-specific Supabase URL and publishable-key placeholders |
| `assets/` | Navigation and interface images |
| `maps/`, `profile/`, `forum/`, etc. | Static route entry points |
| `sql/schema.sql` | Initial database schema |
| `sql/patches/` | Ordered schema and feature migrations |
| `supabase/functions/` | Server-side Edge Functions |
| `docs/` | Architecture, setup, deployment, testing, and recovery guides |

## First-time setup

1. Create a Supabase project.
2. Follow [`docs/SUPABASE-SETUP.md`](docs/SUPABASE-SETUP.md) and apply schema/migrations in order **only to a new database**.
3. Configure your deployment copy of `js/config.js` with your own project URL and browser-safe publishable key.
4. Deploy the Edge Functions and configure server-side secrets.
5. Serve the repository root as the static document root. See [`docs/NEOCITIES-DEPLOY.md`](docs/NEOCITIES-DEPLOY.md) or [`docs/SELF-HOSTING.md`](docs/SELF-HOSTING.md).
6. Set Supabase Auth Site URL and Redirect URLs to match the deployed domain.

Do not replay setup migrations against a live database that already contains these changes. Verify its migration state first.

## Security

Never commit Supabase service-role/secret keys, SMTP credentials, passwords, private exports, or `.env` files. Browser configuration must use only a publishable/anon key. Row Level Security and server-side Edge Functions must enforce privileged operations.

## Backup boundaries and missing owner assets

The source archive does not contain live users, maps, posts, messages, uploaded screenshots/avatars, or Supabase Storage objects. Those must be exported separately for a complete recovery. See [`docs/RESTORE-BACKUP.md`](docs/RESTORE-BACKUP.md).

The archive notes three owner-supplied root images absent from the ZIP: `top.jpg`, `dc-community.png`, and `yt.png`. See [MISSING-OWNER-ASSETS.txt](MISSING-OWNER-ASSETS.txt). Do not substitute or redistribute third-party artwork without the relevant rights.

## Affiliation

This is an independently operated fan/community project and is not affiliated with or endorsed by Techland or Ubisoft. Game names and related assets remain the property of their respective owners. Publish only assets you have permission to use.
