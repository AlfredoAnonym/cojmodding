# Deploying to Neocities

1. Extract the repository archive locally.
2. Configure a deployment copy of `js/config.js` with your Supabase project URL and browser-safe publishable key.
3. In the Neocities site editor, upload the **contents** of the project root, preserving folder names.
4. Keep `index.html`, `assets/`, `css/`, `js/`, `maps/`, `forum/`, `profile/`, `settings/`, `messages/`, `shoutbox/`, and other route folders in the root.
5. Add the owner-supplied `top.jpg`, `dc-community.png`, and `yt.png` only if you have the originals and rights to publish them. They were not present in the supplied archive.
6. In Supabase Auth, set Site URL and Redirect URLs to the deployed Neocities domain.
7. Refresh the browser cache after replacing files.

Database migrations are separate from static file upload. Apply them only when setting up a new database, following `docs/SUPABASE-SETUP.md`.
