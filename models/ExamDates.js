const mongoose = require("mongoose");

const ExamDatesSchema = new mongoose.Schema({
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
});

module.exports = mongoose.model("ExamDates", ExamDatesSchema);
