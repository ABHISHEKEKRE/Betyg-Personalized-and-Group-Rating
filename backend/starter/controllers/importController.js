const mongoose = require('mongoose');
const Import = require('./../../models/importModel');
const User = require('./../../models/userModel');
const readLetterboxd = require('./../utils/letterboxdFile');
const { runImports } = require('./../utils/importRunner');

const LIST = 500; // the most films to name in one list

async function describe(userId) {
  const inState = (...states) => ({ $filter: { input: '$rows', cond: { $in: ['$$this.state', states] } } });
  const count = (...states) => ({ $size: inState(...states) });
  const [found] = await Import.aggregate([
    { $match: { user_id: new mongoose.Types.ObjectId(String(userId)) } },
    { $sort: { createdAt: -1 } },
    { $limit: 1 },
    {
      $project: {
        _id: 0,
        status: 1,
        waiting_for: 1,
        unrated: 1,
        started: '$createdAt',
        total: { $size: '$rows' },
        left: count('new', 'lookup'),
        added: count('added'),
        updated: count('updated'),
        same: count('same'),
        missing: count('missing'),
        updated_films: { $slice: [inState('updated'), LIST] },
        missing_films: { $slice: [inState('missing'), LIST] }
      }
    }
  ]);
  if (!found) return null;
  const short = ({ name, year, rating, was }) => ({ name, year, rating, was });
  return { ...found, updated_films: found.updated_films.map(short), missing_films: found.missing_films.map(short) };
}

const failed = (res, error) => {
  if (error.status) return res.status(error.status).json({ success: false, message: error.message });
  console.error('Import error:', error);
  return res.status(500).json({ success: false, message: 'Something went wrong on our side. Try again in a minute.' });
};

// The body is the file itself
exports.upload = async (req, res) => {
  try {
    const { films, unrated } = readLetterboxd(req.body);
    if (!(await User.exists({ _id: req.user.id }))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    await Import.deleteMany({ user_id: req.user.id });
    await Import.create({ user_id: req.user.id, unrated, rows: films });
    runImports(); // in the background
    res.status(202).json({ import: await describe(req.user.id) });
  } catch (error) {
    failed(res, error);
  }
};

exports.status = async (req, res) => {
  try {
    res.json({ import: await describe(req.user.id) });
  } catch (error) {
    failed(res, error);
  }
};

// "Try again now", for a file that is waiting
exports.retry = async (req, res) => {
  try {
    await Import.updateOne(
      { user_id: req.user.id, status: 'waiting' }, { $set: { status: 'running', next_run: new Date() } });
    runImports();
    res.json({ import: await describe(req.user.id) });
  } catch (error) {
    failed(res, error);
  }
};

exports.tooBig = (error, req, res, next) => {
  if (error.type !== 'entity.too.large') return next(error);
  res.status(413).json({ success: false, message: 'This file is too big. Drop only the ratings.csv from the zip.' });
};
