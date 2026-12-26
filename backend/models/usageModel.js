const mongoose = require('mongoose');

// How many OMDb lookups were made on a day. _id is the date, such as "2026-12-26" (UTC).
const usageSchema = new mongoose.Schema({
  _id: { type: String },
  omdb: { type: Number, default: 0 }
});

module.exports = mongoose.model('Usage', usageSchema);
