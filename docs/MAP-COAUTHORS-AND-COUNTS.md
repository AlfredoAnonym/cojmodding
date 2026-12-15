# Registration, map collaborators and category totals

## Registration confirmation

When Supabase Auth requires email confirmation, registration now displays a clear
message explaining that the user must check their inbox (and spam folder), open the
Supabase confirmation link, and then sign in to CoJ Modding. This website uses
Supabase Auth for account activation.

If email confirmation is disabled in the Supabase Auth settings, Supabase may create
a session immediately; in that case the user is signed in without needing the link.

## Multiple map authors

The account submitting a map remains its owner/uploader (`maps.author_id`). The new
`maps.coauthor_names` text array stores optional collaborator display names. It is
not a user-account relationship, so collaborators do not need to register. Enter
one name per line (commas and semicolons are also accepted). Up to 20 names are
stored and shown on map cards and detail pages.

## Category counts

A dynamic parent category count is the number of distinct published maps assigned
to the parent itself or any direct child category. This avoids adding overlapping
parent and child counts together when one map is tagged with both.

## Install

Run `sql/patches/2026-map-coauthors.sql` in Supabase SQL Editor, then upload the
updated `js/app.js` to `/js/app.js` on Neocities. Keep the existing deployment's
`js/config.js` unchanged.
