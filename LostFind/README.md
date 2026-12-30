# LostFind

A dependency-free lost-and-found web app prototype.

## Run locally

Open `index.html` directly in a browser, or use the VS Code **Live Server** extension.

No installation or build step is required. Reports are saved in browser `localStorage`.

## Included

- Responsive landing page
- Search, category filters, and sorting
- Found-item report form with validation
- Real photo upload with automatic browser-side resizing
- Blurred photos and hidden identifying details before verification
- Finder-defined ownership questions and answer matching
- Required private exact-location verification question
- Required approximate loss date/time or "days ago" verification question
- Verified reveal and safe-handover confirmation
- Private connection page with finder and verified-owner email/contact details
- Optional private ownership-proof uploads (photos, receipts/bills, and PDFs)
- Persistent demo/local data
- Privacy and safe-handover guidance

## Full-stack backend

The repository now includes `supabase-schema.sql`, `supabase-config.js`, and `supabase-client.js`.

1. Create a Supabase project.
2. Run `supabase-schema.sql` in the Supabase SQL Editor.
3. Copy your project URL and public anon key into `supabase-config.js`.
4. Enable an authentication provider in Supabase Auth.
5. Keep service-role keys only on a server or Edge Function.

The SQL schema separates public item data from private verification details, claims, proof files, messages, and moderation reports. Row-level security policies restrict who can read or modify each resource. The browser adapter automatically uses the backend when configured and keeps local demo data as a development fallback.

For production, move answer checking into a Supabase Edge Function so verification answers are never returned to the browser. Deploy the frontend with Vercel, Netlify, or another static host, then configure the Supabase URL/key as deployment environment variables rather than committing secrets.

## GitHub safety

The repository includes a `.gitignore`. Never commit:

- `.env` files containing secrets
- Supabase `service_role` keys
- Vercel tokens
- SMS, SMTP, or AI provider API keys
- `node_modules`, build output, logs, or local Supabase data

The Supabase browser URL and public `anon` key may be visible in a frontend deployment, but Row Level Security must be enabled before production use. Use `supabase-config.example.js` as the safe template for local configuration.
