const User = require('./../../models/userModel');
const { CLIENT_ID, readGoogleToken } = require('./../utils/googleToken');
const { tokenFor } = require('./authController');

const failed = (res, error) => {
  if (error.status) return res.status(error.status).json({ success: false, message: error.message });
  console.error('Google login error:', error);
  return res.status(500).json({ success: false, message: 'Something went wrong on our side. Try again in a minute.' });
};

const loggedIn = (user) => ({ success: true, token: tokenFor(user), user: { id: user._id, username: user.username } });

// A free username to start from, such as "maya" or "maya2"
async function suggest({ email, name }) {
  const base = String(email || name || '').split('@')[0].toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24) || 'film.fan';
  for (let n = 1; n < 20; n++) {
    const username = n === 1 ? base : `${base}${n}`;
    if (!(await User.exists({ username }))) return username;
  }
  return '';
}

// The browser needs the client ID to show Google's button
exports.settings = (req, res) => res.json({ client_id: CLIENT_ID });

// Logs in someone who has used Google here before. Anyone else first chooses a username, see signup.
exports.login = async (req, res) => {
  try {
    const person = await readGoogleToken(req.body?.credential);
    const user = await User.findOne({ googleId: person.googleId });
    if (user) return res.json(loggedIn(user));
    res.json({ success: true, needs_username: true, suggestion: await suggest(person) });
  } catch (error) {
    failed(res, error);
  }
};

exports.signup = async (req, res) => {
  try {
    const person = await readGoogleToken(req.body?.credential);
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const known = await User.findOne({ googleId: person.googleId });
    if (known) return res.json(loggedIn(known)); // pressed twice
    if (!username) return res.status(400).json({ success: false, message: 'Choose a username' });
    if (await User.exists({ username })) {
      return res.status(409).json({ success: false, message: 'That username is taken. Try another one.' });
    }
    const user = await User.create({ name: person.name || username, username, googleId: person.googleId, email: person.email });
    res.status(201).json({ ...loggedIn(user), new_account: true });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'This Google account is already used here. Try again.' });
    failed(res, error);
  }
};

// Adds Google to the account that is logged in, so that both ways of logging in open the same ratings
exports.link = async (req, res) => {
  try {
    const person = await readGoogleToken(req.body?.credential);
    const user = await User.findById(req.user.id).select('googleId');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.googleId && user.googleId !== person.googleId) {
      return res.status(409).json({ success: false, message: 'Your account is already connected to another Google account.' });
    }
    await User.updateOne({ _id: user._id }, { $set: { googleId: person.googleId, email: person.email } });
    res.json({ success: true });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Another Betyg account already uses this Google account.' });
    }
    failed(res, error);
  }
};
