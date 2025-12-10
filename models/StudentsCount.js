const mongoose = require('mongoose');

const BatchSchema = new mongoose.Schema({
  name:  { type: String, required: true },
  count: { type: Number, required: true },
});

const StudentsCountSchema = new mongoose.Schema({
  semester: {
    type:     String,
    required: true,
    unique:   true,      // one entry per semester
  },
  department: {
    type:     String,
    required: true,
  },
  count: {
    type:     Number,
    required: true,      // total students (sum of batches)
  },
  batches: {
    type:     [BatchSchema],
    required: true,      // at least one batch
    validate: v => Array.isArray(v) && v.length > 0,
  },
});

module.exports = mongoose.model('StudentsCount', StudentsCountSchema);
