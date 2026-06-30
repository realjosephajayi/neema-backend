// validate.js — small validation helpers, no external dependency needed.

// Intentionally simple and permissive: catches the obvious junk (no @, no
// domain, etc.) without trying to fully implement RFC 5322. Real delivery
// validity is something only sending an email can confirm.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(email) {
  return typeof email === 'string' && email.trim().length <= 254 && EMAIL_RE.test(email.trim());
}

module.exports = { isValidEmail };
