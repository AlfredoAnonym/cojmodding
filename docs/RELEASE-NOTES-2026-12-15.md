# Website update — 15 December 2026

This release note records the fixes and changes reported by the site owner for the latest source archive. It is not a substitute for live end-to-end testing against Supabase.

## Fixes and additions reported

- Homepage star ratings corrected; other pages and Top Rated Maps were already displaying the correct ratings.
- Homepage announcements now display clickable links rather than raw `[link]` markup.
- Admin panel updated.
- Map upload flow fixed.
- Profile badges added.
- Category appearance improved.
- Single-player upload selection now hides the multiplayer category control.
- Unintended refreshes removed.
- Tools and add-ons now support their own ratings and comments.
- Users can delete their own accounts.
- Admins can add users without requiring self-registration and email confirmation.
- Private messaging and reporting for players/maps added.
- Tutorial and featured-video embeds corrected.
- Recent forum threads restored on the homepage.
- Frontend Supabase queries updated; the owner also reports a fix to the map-upload Edge Function problem.

## Known issues still open

- Custom Gamemodes category count alignment.
- YouTube playlist embeds.
- Multilingual support is a future idea only.

## Backend files not supplied

This archive does not include SQL migration files or Supabase Edge Function source. The frontend is updated, but this repository alone cannot reproduce or redeploy those backend changes.
