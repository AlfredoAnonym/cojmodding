# Self-hosting

The frontend is static and can be served from any HTTPS-capable web server. Set the repository root as the document root; the application expects root-relative asset and route paths.

For local development, a basic static server is sufficient:

```bash
python -m http.server 8000
```

Configure `js/config.js` with your own Supabase URL and browser-safe publishable key. Deploy Edge Functions separately and place privileged secrets only in the server-side function environment. Configure Supabase Auth Site URL and Redirect URLs for the domain.

The frontend and Supabase backend are separate deployables. A static site host does not deploy SQL migrations or Edge Functions for you.
