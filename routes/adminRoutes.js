// routes/admin.js
const express = require('express');
const router = express.Router();
const StudentsCount = require('../models/StudentsCount');
const Lecturer = require('../models/Lecturer');
const ExamDates = require('../models/ExamDates');
const Labs = require('../models/Labs');
const ExamHall = require('../models/ExamHall');
const Semester = require('../models/Semester');
const geneticAlgorithm = require('../geneticAlgorithm');

// =============================
//  POST: Students Count
// =============================
router.post('/students-count', async (req, res) => {
  try {
    const { semester, department, count, batches } = req.body;
    if (!semester || !department || !count || !batches) {
      return res.status(400).json({ error: 'semester, department, count and batches are required' });
    }
    const studentsCount = new StudentsCount({ semester, department, count, batches });
    await studentsCount.save();
    res.status(201).json(studentsCount);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// =============================
//  POST: Lecturer
// =============================
router.post('/lecturer', async (req, res) => {
  try {
    const lecturer = new Lecturer(req.body);
    await lecturer.save();
    res.status(201).json(lecturer);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// =============================
//  POST: Exam Dates
// =============================
router.post('/exam-dates', async (req, res) => {
  try {
    const { startDate, endDate } = req.body;
    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'startDate and endDate are required' });
    }
    const examDates = new ExamDates(req.body);
    await examDates.save();
    res.status(201).json(examDates);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// =============================
//  POST: Labs
// =============================
router.post('/labs', async (req, res) => {
  try {
    const { name, location } = req.body;
    if (!name || !location) {
      return res.status(400).json({ error: 'Name and location are required for labs' });
    }
    const labs = new Labs(req.body);
    await labs.save();
    res.status(201).json(labs);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// =============================
//  POST: Exam Halls
// =============================
router.post('/exam-hall', async (req, res) => {
  try {
    const { name, location } = req.body;
    if (!name || !location) {
      return res.status(400).json({ error: 'Name and location are required for exam halls' });
    }
    const examHall = new ExamHall(req.body);
    await examHall.save();
    res.status(201).json(examHall);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// =============================
//  POST: Semester
// =============================
router.post('/semester', async (req, res) => {
  try {
    console.log("📥 Incoming Semester Request:", req.body); // 👈 log request body

    const { name, department, modules, startDate, endDate } = req.body;

    if (!name || !department || !modules || modules.length === 0 || !startDate || !endDate) {
      return res.status(400).json({
        error: 'name, department, startDate, endDate and at least one module are required for the semester'
      });
    }

    const semester = new Semester({
      name,
      department,
      startDate,
      endDate,
      modules
    });

    await semester.save();
    res.status(201).json(semester);
  } catch (error) {
    console.error("❌ Error saving semester:", error.message); // 👈 log error clearly
    res.status(400).json({ error: error.message });
  }
});


// =============================
//  GET: Generate Timetable
// =============================
router.get('/generate-timetable', async (req, res) => {
  try {
    console.log("🚀 Generating timetable...");

    // Fetch all required collections
    const studentsCounts = await StudentsCount.find();
    const lecturers = await Lecturer.find();
    const examDates = await ExamDates.findOne();
    const labs = await Labs.find();
    const examHalls = await ExamHall.find();
    const semesters = await Semester.find();

    // Debugging logs
    console.log("📌 StudentsCounts:", studentsCounts.length);
    console.log("📌 Lecturers:", lecturers.length);
    console.log("📌 ExamDates:", examDates);
    console.log("📌 Labs:", labs.length);
    console.log("📌 ExamHalls:", examHalls.length);
    console.log("📌 Semesters:", semesters.length);

    if (!examDates) {
      return res.status(400).json({ error: '❌ Exam dates not defined. Please add exam startDate and endDate.' });
    }

    // Prepare data for GA
    const data = {
      studentsCounts,
      lecturers,
      examDates,
      labs,
      examHalls,
      semesters,
    };

    // Run Genetic Algorithm safely
    let result;
    try {
      result = geneticAlgorithm.generateTimetable(data);
    } catch (err) {
      console.error("🔥 Genetic Algorithm Error:", err);
      return res.status(500).json({ error: "Genetic Algorithm failed: " + err.message });
    }

    if (!result || !result.timetable) {
      return res.status(500).json({ error: "❌ Timetable generation returned empty result." });
    }

    // Create a map from semester name to department for quick lookup
    const semesterToDepartment = {};
    semesters.forEach(s => {
      semesterToDepartment[s.name] = s.department;
    });

    // Map timetable safely
    const mappedTimetable = result.timetable.map(item => ({
      semester: item.semester || "Unknown",
      department: semesterToDepartment[item.semester] || "Unknown",
      module: item.module || "Unknown",
      date: item.date || "Not Assigned",
      time: item.time || "Not Assigned",
      venue: item.venue || "Not Assigned",
      staff: item.staff || "Not Assigned",
    }));

    console.log("✅ Timetable generated successfully!");
    res.json({ timetable: mappedTimetable, fitnessHistory: result.fitnessHistory });

  } catch (error) {
    console.error("🔥 Server Error:", error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
