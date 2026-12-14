# Full website backup and recovery

This repository preserves committed source files. It does not contain the live community database, Supabase Storage media, uploaded screenshots/avatars, or user accounts.

## Offsite backup checklist

- Keep a Git clone or exported copy of this repository.
- Export the full PostgreSQL database and retain the export separately.
- Back up Supabase Storage buckets, including map screenshots, downloaded map files, avatars, and community images.
- Back up Edge Function source and securely record server-side secret configuration. Store secret values in a password manager, never in this repository.
- Record Auth Site URL/Redirect URLs and the Supabase project reference.
- Keep the owner-supplied root images `top.jpg`, `dc-community.png`, and `yt.png` separately if you have rights to use them.
- Test restoration in a separate Supabase project before relying on the backup.

## Restore outline

1. Create a new Supabase project.
2. Apply the schema and migrations in `docs/SUPABASE-SETUP.md`.
3. Deploy the Edge Functions and configure their secrets.
4. Restore the database export and Storage objects using the appropriate Supabase restore procedure.
5. Reconfigure Auth URLs and the frontend project URL/key.
6. Test sign-in, map downloads, messages, forum, contact, shoutbox, and moderation workflows.

Do not replay migrations against a database that already has them. Confirm database state before running SQL.
