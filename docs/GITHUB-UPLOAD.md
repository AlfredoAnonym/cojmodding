# GitHub repository workflow

A private repository is recommended while reviewing source and deciding what should be public.

## Local Git workflow

From the extracted project directory:

```bash
git init
git branch -M main
git add .
git commit -m "Initial CoJ Modding source and recovery bundle"
git remote add origin https://github.com/AlfredoAnonym/cojmodding.git
git push -u origin main
```

For later updates, replace/add changed files, review `git status`, commit with a meaningful message, and push.

## Before publishing

- Keep secrets, passwords, private exports, and `.env` files out of Git.
- Use only browser-safe Supabase publishable keys in client configuration.
- Keep a separate database and Storage backup; GitHub preserves source files, not user-generated content.
- Add missing owner-supplied images only if you have the originals and permission to redistribute them.
