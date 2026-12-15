# Restore and backup notes

This repository is a website source backup, not a complete backup of the live CoJ Modding service.

## Restoring the frontend

1. Restore the repository files.
2. Confirm `js/config.js` points to the intended Supabase project and contains only the browser publishable key.
3. Deploy the site files to the chosen static host.
4. Test navigation, uploads, login, ratings, comments, messaging, reporting, and admin workflows against a non-production environment first.

## Backend data that needs a separate backup

The supplied source archive does not include SQL migrations or Supabase Edge Function source. Database schema/data, Auth users, Storage objects, RLS policies, secrets, and deployed functions must be backed up separately from the Supabase project. Preserve those securely and never commit server secrets.

## Artwork note

`top.jpg` is the description graphic, not a bottom-of-page graphic.
