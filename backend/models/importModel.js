const mongoose = require('mongoose');

// One Letterboxd file that a user uploaded, and how far we are with it. A new upload replaces the old one.
const importSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['running', 'waiting', 'done'], default: 'running' },
  waiting_for: { type: String, enum: ['limit', 'key', 'offline'] },
  unrated: { type: Number, default: 0 }, // lines in the file without a rating
  vector_old: { type: Boolean, default: false }, // ratings were saved, but the user's vector isn't rebuilt yet
  next_run: { type: Date, default: Date.now },
  locked_until: { type: Date, default: () => new Date(0) }, // so that two servers never work on the same file
  rows: [{
    _id: false,
    key: { type: String },
    name: { type: String },
    year: { type: Number },
    rating: { type: Number }, // already on our scale of 1 to 10
    // new: not looked at yet. lookup: not in our database, so OMDb has to be asked.
    state: { type: String, enum: ['new', 'lookup', 'added', 'updated', 'same', 'missing'], default: 'new' },
    was: { type: Number } // the old rating, for "updated"
  }]
}, { timestamps: true });

module.exports = mongoose.model('Import', importSchema);
