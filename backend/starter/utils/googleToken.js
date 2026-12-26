// Checks the signed ID token that Google gives the browser after someone chooses their Google account.
// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');

// Not a secret: every visitor's browser gets it too
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID
  || '824449043014-o6pmq8m2ob7rn454jio8v3vt1h2hff4s.apps.googleusercontent.com';
const KEYS_URL = process.env.GOOGLE_KEYS_URL || 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const CLOCK_SLACK = 5 * 60; // seconds, for a computer whose clock is a little off
const REFRESH_AFTER = 60 * 1000; // an unknown key loads the keys again, but at most once a minute

let keys = { byId: new Map(), loaded: 0, goodUntil: 0 };

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

async function loadKeys() {
  const { data, headers } = await axios.get(KEYS_URL, { timeout: 10000 });
  const seconds = Number(/max-age=(\d+)/.exec(headers['cache-control'] || '')?.[1]) || 3600;
  const byId = new Map(data.keys.map((key) => [key.kid, crypto.createPublicKey({ key, format: 'jwk' })]));
  keys = { byId, loaded: Date.now(), goodUntil: Date.now() + seconds * 1000 };
}

async function keyFor(id) {
  const old = Date.now() > keys.goodUntil;
  const unknown = !keys.byId.has(id) && Date.now() > keys.loaded + REFRESH_AFTER; // Google changes its keys now and then
  if (old || unknown) {
    try {
      await loadKeys();
    } catch (error) {
      console.error('Could not load the keys from Google:', error.message);
      throw problem(502, 'Google could not be reached to check your login. Try again in a minute.');
    }
  }
  return keys.byId.get(id);
}

// Returns { googleId, email, name } or throws an error with a status and a message for the visitor
async function readGoogleToken(token) {
  const refused = problem(400, 'Google login failed or took too long. Try again.');
  if (typeof token !== 'string') throw refused;
  const key = await keyFor(jwt.decode(token, { complete: true })?.header?.kid);
  if (!key) throw refused;
  let person;
  try {
    person = jwt.verify(token, key, {
      algorithms: ['RS256'], audience: CLIENT_ID, issuer: ISSUERS, clockTolerance: CLOCK_SLACK
    });
  } catch (error) {
    console.error('Google token refused:', error.message);
    throw refused;
  }
  if (!person.sub || !person.exp) throw refused;
  return { googleId: person.sub, email: person.email, name: person.name };
}

module.exports = { CLIENT_ID, readGoogleToken };
