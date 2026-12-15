# Supabase setup and recovery boundary

The website frontend connects to Supabase using the URL and publishable key in `js/config.js`. A publishable key is designed for browser use; it does not grant the privileges of a service-role key.

## What this repository contains

The latest source archive includes frontend Supabase queries and client configuration. The owner reports that Supabase queries were updated and that a map-upload Edge Function issue was fixed in the live project.

## What is not included

The archive does not contain SQL migration files or Supabase Edge Function source. In particular, do not assume that the repository contains the definitions of every table, RPC, RLS policy, Storage bucket, or deployed function referenced by the frontend. The live Auth user list, database contents, Storage objects, and secrets are also outside this source backup.

To make a reproducible backend backup, export the schema and required migrations from the Supabase project, separately back up Storage and Auth as appropriate, and download the deployed Edge Function source/configuration. Keep service-role keys and database credentials in a secure secrets manager, never in this repository.

Do not run destructive migrations or reset the live database based only on this repository.
