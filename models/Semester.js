const mongoose = require('mongoose');

const SemesterSchema = new mongoose.Schema({
  name: { type: String, required: true },
  department: { type: String, required: true },
  modules: [{
    name: { type: String, required: true },
    type: { type: String, enum: ['theory', 'practical'], required: true }
  }],
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
});

module.exports = mongoose.model('Semester', SemesterSchema);
