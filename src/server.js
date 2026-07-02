// server.js — Neema backend API
//
// Endpoints:
//   POST /api/waitlist          add an email to the waitlist
//   GET  /api/waitlist/count    public count, for the stats section
//   GET  /api/waitlist/export   CSV export, protected by ADMIN_KEY
//   GET  /health                uptime check for the hosting platform

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const { addToWaitlist, getWaitlistCount, getAllWaitlistEntries } = require('./db');
const { isValidEmail } = require('./validate');
const { appendToSheet } = require('./sheets');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY;

// ---------- Core middleware ----------
app.use(express.json());

// Restrict CORS to your site's origin(s) in production. Comma-separated list
// in ALLOWED_ORIGINS, e.g. "https://neema.africa,https://www.neema.africa"
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // No origin header (e.g. curl, server-to-server) or "null" (e.g. a
      // page opened directly as a file:// path) — allow both, since this
      // is either a non-browser client or local testing.
      if (!origin || origin === 'null') return callback(null, true);

      // No allowlist configured yet — stay open during early development.
      if (allowedOrigins.length === 0) return callback(null, true);

      if (allowedOrigins.includes(origin)) return callback(null, true);

      return callback(new Error('Not allowed by CORS'));
    },
  })
);

// Basic abuse protection: 10 signups per IP per 15 minutes is generous for
// a real person, restrictive enough to blunt naive bot spam.
const waitlistLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests. Please try again later.' },
});

// ---------- Routes ----------

app.get('/health', (req, res) => {
  res.json({ ok: true, status: 'healthy' });
});

app.post('/api/waitlist', waitlistLimiter, (req, res) => {
  const { email, fullName, country, interest } = req.body || {};

  if (!isValidEmail(email)) {
    return res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
  }

  // Basic length guards against junk/abuse payloads.
  if (fullName && fullName.length > 200) {
    return res.status(400).json({ ok: false, error: 'Name is too long.' });
  }
  if (country && country.length > 100) {
    return res.status(400).json({ ok: false, error: 'Country is too long.' });
  }

  try {
    const result = addToWaitlist({ email, fullName, country, interest });

    if (!result.ok && result.reason === 'duplicate') {
      return res.status(200).json({ ok: true, alreadyJoined: true });
    }

    // Mirror to Google Sheets in the background — don't await so the
    // response is instant. SQLite is already saved at this point.
    appendToSheet({
      id: result.id,
      email,
      fullName,
      country,
      interest,
      createdAt: new Date().toISOString(),
    }).catch((err) => console.error('Sheets sync error:', err));

    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Waitlist insert failed:', err);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
  }
});

app.get('/api/waitlist/count', (req, res) => {
  try {
    const count = getWaitlistCount();
    res.json({ ok: true, count });
  } catch (err) {
    console.error('Count query failed:', err);
    res.status(500).json({ ok: false, error: 'Something went wrong.' });
  }
});

// Protected export — pass ?key=YOUR_ADMIN_KEY, matched against ADMIN_KEY env var.
app.get('/api/waitlist/export', (req, res) => {
  if (!ADMIN_KEY || req.query.key !== ADMIN_KEY) {
    return res.status(401).json({ ok: false, error: 'Unauthorized.' });
  }

  try {
    const rows = getAllWaitlistEntries();

    const header = 'id,email,full_name,country,interest,created_at';
    const csvRows = rows.map((r) =>
      [r.id, r.email, r.full_name, r.country, r.interest, r.created_at]
        .map((field) => {
          const val = field === null || field === undefined ? '' : String(field);
          // Escape quotes/commas per basic CSV rules.
          return /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
        })
        .join(',')
    );

    const csv = [header, ...csvRows].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="neema-waitlist.csv"');
    res.send(csv);
  } catch (err) {
    console.error('Export failed:', err);
    res.status(500).json({ ok: false, error: 'Something went wrong.' });
  }
});

app.listen(PORT, () => {
  console.log(`Neema backend listening on port ${PORT}`);
  if (!ADMIN_KEY) {
    console.warn('WARNING: ADMIN_KEY is not set — the export endpoint is disabled until it is.');
  }
});
