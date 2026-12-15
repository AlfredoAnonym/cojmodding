# Changelog

## 2026-12-15 — Updated website source imported

Imported the newest owner-supplied website archive into the repository, including the updated frontend application, styles, configuration, route pages, documentation, and supplied assets.

Owner-reported fixes and additions:
- Corrected homepage map star ratings; ratings were already correct on other pages and in Top Rated Maps.
- Homepage announcements now render clickable links instead of displaying raw `[link]` markup.
- Updated the admin panel and repaired the map-upload flow.
- Added profile badges and refreshed category presentation.
- Single-player map uploads now hide the multiplayer category choice.
- Removed unintended page refreshes.
- Enabled separate ratings and comments for tools and add-ons.
- Added account deletion, admin-created user accounts, private messaging, and reporting for players/maps.
- Corrected tutorial/featured-video embeds and restored recent forum threads on the homepage.
- Updated frontend Supabase queries associated with the latest changes.

Known remaining issues:
- Custom Gamemodes category count alignment.
- YouTube playlist embeds.
- Multilingual support remains a future consideration, not an implemented feature.

**Backend limitation:** the supplied archive does not include SQL migrations or Supabase Edge Function source. Their live changes cannot be independently backed up or deployed from this repository alone.
