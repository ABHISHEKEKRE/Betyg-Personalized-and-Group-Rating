const User = require('./../../models/userModel');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const express = require('express');
require('dotenv').config();

const app = express();
app.use(express.json());

const isText = (value) => typeof value === 'string' && value.trim() !== '';

// What the browser sends along to show who is logged in
const tokenFor = (user) =>
  jwt.sign({ id: user._id, username: user.username }, process.env.JWTSECRET, { expiresIn: '30d' });
exports.tokenFor = tokenFor;

exports.me = async (req, res) => {
  try {
    const me = await User.findById(req.user.id).select('name username password googleId').lean();
    if (!me) return res.status(404).json({ success: false, message: 'User not found' });
    res.status(200).json({
      status: 'success',
      data: {
        me: { _id: me._id, name: me.name, username: me.username, google: Boolean(me.googleId), password: Boolean(me.password) }
      }
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
}

exports.login = async (req, res) => {
  if (!req.body) {
    return res.status(400).json({ success: false, message: 'No data provided' });
  }
  const { username, password } = req.body;
  if (!isText(username) || !isText(password)) {
    return res.status(400).json({ success: false, message: 'Fill in your username and password' });
  }
  try {
    const user = await User.findOne({ username });
    console.log(user ? user.username : 'user not found');
    if (!user) {
      console.log('user not found');
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    if (!user.password) {
      return res.status(401).json({ success: false, message: 'This account uses Google. Choose Continue with Google.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Incorrect password' });
    }

    const token = tokenFor(user);
    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: { id: user._id, username: user.username }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.signup = async (req, res) => {
  if (!req.body) {
    return res.status(400).json({ success: false, message: 'No data provided' });
  }
  const { name, username, password } = req.body;
  if (!isText(username) || !isText(password)) {
    return res.status(400).json({ success: false, message: 'Choose a username and a password' });
  }
  try {
    // Check if user already exists
    const existingUser = await User.findOne({ username });
    console.log(`${name} ${existingUser ? existingUser.username : 'no existing user'}`);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User already registered' });
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create new user
    const user = new User({
      name,
      username,
      password: hashedPassword
    });
    await user.save();

    // Generate JWT token
    const token = tokenFor(user);
    res.status(201).json({
      success: true,
      message: 'Signup successful',
      token,
      user: { id: user._id, username: user.username, name: user.name }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};


exports.protect = (req, res, next) => {
  // Extract token from Authorization header
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'No valid token provided' });
  }

  const token = authHeader.split(' ')[1];

  try {
    // Verify token
    const decoded = jwt.verify(token, process.env.JWTSECRET); // Match secret with login/signup
    req.user = decoded; // Attach decoded user data to request object
    next(); // Proceed to the next middleware or route handler
  } catch (error) {
    console.error('Token verification error:', error.message);
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};


exports.logout = (req, res, next) => {
  res.cookie('jwt', 'loggedout', {
    expires: new Date(Date.now() + 10 * 1000),
    httpOnly: true
});
res.json({ success: true, message: 'Logged out successfully' });
}