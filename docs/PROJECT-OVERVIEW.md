# Project overview

This repository stores the CoJ Modding website frontend and owner-supplied static assets. The latest archive import is dated 15 December 2026.

## Frontend layout

- `index.html` and route entry pages provide the website entry points.
- `js/app.js` contains the client application, page rendering, event handlers, and Supabase queries.
- `js/config.js` contains the Supabase project URL and browser publishable key.
- `css/style.css` and `style.css` contain styling.
- `assets/` plus root image files contain site graphics.
- `docs/` contains project and feature notes.

## Backend boundary

The frontend expects a live Supabase project. The December 2026 archive does not include database schema/migrations or Edge Function implementation files. It therefore is not a complete backend backup. Do not infer that a referenced table, RPC, Storage policy, or function can be recreated solely from this repository.

The browser publishable key is not a substitute for server credentials. Never commit service-role keys, database passwords, or private environment files.

## Known frontend limitations

- Count alignment in the Custom Gamemodes category is still incorrect.
- YouTube playlist embeds remain incorrect.
- Multilingual support has not been implemented.
- `top.jpg` is the description graphic.
