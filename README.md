# Neema Backend — Waitlist API

A small Express API that stores waitlist signups in SQLite. Built using
Node's built-in `node:sqlite` module, so there's no native compilation step
to worry about during deployment.

## What it does

- `POST /api/waitlist` — add a signup (email required; name, country, interest optional)
- `GET /api/waitlist/count` — public total signup count (used for stats on the site)
- `GET /api/waitlist/export?key=YOUR_ADMIN_KEY` — download all signups as CSV
- `GET /health` — uptime check
- Duplicate emails are rejected at the database level (case-insensitive)
- Rate limited to 10 signups per IP per 15 minutes, to blunt naive bot spam

## Local development

```bash
npm install
cp .env.example .env
# edit .env: set ADMIN_KEY to something random, leave ALLOWED_ORIGINS blank for local dev
npm run dev
```

Server runs on `http://localhost:3000` by default. Test it:

```bash
curl -X POST http://localhost:3000/api/waitlist \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","fullName":"Your Name"}'
```

## Deploying (recommended: Railway)

SQLite needs a persistent disk, which is why Vercel/Netlify (serverless,
no persistent filesystem) won't work well here. Railway and Render both
support persistent volumes and are simple to deploy to.

### Railway

1. Push this `neema-backend` folder to its own GitHub repo (or a subfolder of your main repo).
2. On [railway.app](https://railway.app), create a new project → **Deploy from GitHub repo**.
3. Add a **Volume**, mount it at `/data`.
4. In your service's **Variables** tab, set:
   - `ADMIN_KEY` — generate with `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
   - `DB_DIR` — `/data`
   - `ALLOWED_ORIGINS` — your live site's URL(s), e.g. `https://neema.africa`
5. Railway auto-detects Node and runs `npm start`. Deploy.
6. Once live, copy the public URL Railway gives you (e.g. `https://neema-backend.up.railway.app`).

### Render (alternative)

Same idea: New → Web Service → connect repo → add a **Disk** mounted at `/data`
→ set the same environment variables → deploy. Render's free tier disks are
small but more than enough for a waitlist.

## Connecting the frontend

In `neema-website/js/config.js`, update the URL:

```js
window.NEEMA_CONFIG = {
  API_BASE_URL: 'https://neema-backend.up.railway.app', // your real backend URL
};
```

That's the only change needed — the waitlist form on the homepage and the
dedicated waitlist page both already call this URL.

## Exporting signups

Once deployed:

```
https://your-backend-url/api/waitlist/export?key=YOUR_ADMIN_KEY
```

Opens/downloads a CSV with every signup. Keep this key private — anyone with
it can download your full waitlist.

## Migrating off SQLite later

If you outgrow SQLite (thousands of concurrent writes, need replication,
etc.), the `db.js` file is the only place that talks to the database — swap
it for a Postgres client (e.g. via Railway's built-in Postgres add-on) and
nothing else in the app needs to change.
