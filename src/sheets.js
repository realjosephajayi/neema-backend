// sheets.js — appends a new row to the Neema Waitlist Google Sheet.
// Uses the Google Sheets API v4 with a Service Account for auth.
// If this fails for any reason, the signup is still saved in SQLite.

const SHEET_ID = process.env.GOOGLE_SHEET_ID;
const SHEET_RANGE = 'Sheet1!A:F';

/**
 * Gets a fresh access token from Google using the service account credentials.
 */
async function getAccessToken(credentials) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: credentials.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };

  const encode = (obj) =>
    Buffer.from(JSON.stringify(obj))
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

  const signingInput = `${encode(header)}.${encode(payload)}`;

  // Sign using Node's built-in crypto — no external JWT library needed.
  const { createSign } = require('crypto');
  const sign = createSign('RSA-SHA256');
  sign.update(signingInput);
  const signature = sign
    .sign(credentials.private_key, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const jwt = `${signingInput}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  const data = await res.json();
  if (!data.access_token) throw new Error(`Token error: ${JSON.stringify(data)}`);
  return data.access_token;
}

/**
 * Appends a waitlist signup as a new row in the Google Sheet.
 * Silently logs and returns false on failure so the signup isn't lost.
 */
async function appendToSheet({ id, email, fullName, country, interest, createdAt }) {
  if (!SHEET_ID) {
    console.warn('GOOGLE_SHEET_ID not set — skipping Sheets sync.');
    return false;
  }

  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!rawJson) {
    console.warn('GOOGLE_SERVICE_ACCOUNT_JSON not set — skipping Sheets sync.');
    return false;
  }

  try {
    const credentials = JSON.parse(rawJson);
    const token = await getAccessToken(credentials);

    const row = [
      id ?? '',
      email ?? '',
      fullName ?? '',
      country ?? '',
      interest ?? '',
      createdAt ?? new Date().toISOString(),
    ];

    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(SHEET_RANGE)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: [row] }),
      }
    );

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Sheets API error: ${err}`);
    }

    return true;
  } catch (err) {
    console.error('Failed to append to Google Sheet:', err.message);
    return false;
  }
}

module.exports = { appendToSheet };
