# Final testing checklist

Use an administrator account and a separate ordinary member account.

## Accounts and preferences

- Register a test member and check the homepage shoutbox preference.
- Open/hide the shoutbox and verify the preference persists after navigation and refresh.
- Edit the profile preference and verify the homepage default.
- Confirm passwords and file inputs are never restored from form drafts or stored in draft storage.

## Forum

- As staff, create a pinned and locked topic.
- Confirm it remains visible on the homepage even with zero replies.
- Confirm an ordinary member cannot set pinned/locked flags or reply to a locked topic.
- Enter a topic or reply, refresh the same tab, and confirm the unsent draft restores.

## Maps and community

- Submit a test map with description, game modes, screenshots, and download mirrors.
- Approve it as staff and confirm it appears in the public directory.
- Test mirrors, ratings, and comments.
- Test private messages, contact messages, reports, shoutbox posting, and featured videos.

## Operational checks

- Confirm sidebar category counts remain aligned across routes.
- Verify zero counts display as zero.
- Test authentication redirects on the deployed domain.
- Confirm no service-role key, SMTP secret, or other server secret is exposed in browser code.
