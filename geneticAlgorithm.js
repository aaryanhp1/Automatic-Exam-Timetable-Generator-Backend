// geneticalgorithm.js

const examTimeSlots = ["09:00 - 11:00", "13:00 - 15:00"];

// --------------------- Helpers ---------------------
function isWeekend(d) {
    const w = d.getDay();
    return w === 0 || w === 6;
}

function generateExamDays(startDate, endDate) {
    const days = [];
    for (let d = new Date(startDate); d <= new Date(endDate); d.setDate(d.getDate() + 1)) {
        const cur = new Date(d);
        if (!isWeekend(cur)) days.push(new Date(cur));
    }
    return days;
}

function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function calculateStaffAllocation(count) {
    let supervisors = 1, invigilators = 1, hallAttendants = 1;
    if (count > 15) invigilators += Math.ceil((count - 15) / 30);
    if (count > 25) hallAttendants += Math.ceil((count - 25) / 75);
    if (count > 60) supervisors += Math.ceil((count - 60) / 180);
    return { supervisors, invigilators, hallAttendants };
}

function buildSlotPool(examDays) {
    const pool = [];
    examDays.forEach(d => {
        const dayKey = d.toISOString().slice(0, 10);
        examTimeSlots.forEach(t => {
            pool.push({ date: new Date(d), dayKey, time: t });
        });
    });
    return pool;
}

function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

// --------------------- Data Structures ---------------------
class ExamAssignment {
    constructor(semester, module, slot, centre, candidates, batches) {
        this.semester = semester;
        this.moduleName = typeof module === 'string' ? module : module.name;
        this.module = module;
        this.examDate = new Date(slot.date);
        this.time = slot.time;
        this._dayKey = slot.dayKey;
        this.centre = centre;
        this.candidates = candidates;
        this.batches = Array.isArray(batches) ? batches.slice() : [];
        this.staff = calculateStaffAllocation(candidates);
    }
    clone() {
        return new ExamAssignment(
            this.semester,
            deepClone(this.module),
            { date: new Date(this.examDate), dayKey: this._dayKey, time: this.time },
            deepClone(this.centre),
            this.candidates,
            deepClone(this.batches)
        );
    }
}

class Timetable {
    constructor(assignments = []) {
        this.assignments = assignments;
        this.fitness = Infinity;
    }
    clone() {
        const copy = this.assignments.map(a => a.clone());
        const tt = new Timetable(copy);
        tt.fitness = this.fitness;
        return tt;
    }
}

// --------------------- Initial Random Timetable ---------------------
function createRandomTimetable(data, semesterSlotPools) {
    const cntMap = {}, batchMap = {};
    data.studentsCounts.forEach(s => {
        cntMap[s.semester] = s.count || 0;
        batchMap[s.semester] = (s.batches && s.batches.slice()) || [];
    });

    const assignments = [];

    data.semesters.forEach(sem => {
        const usedDayKeys = new Set();
        const slotPool = semesterSlotPools[sem.name] || [];
        const avail = shuffle(slotPool.slice());

        sem.modules.forEach(mod => {
            const idx = avail.findIndex(s => !usedDayKeys.has(s.dayKey));
            if (idx === -1) {
                throw new Error(`Not enough distinct days for semester ${sem.name}. Expand date range or reduce modules.`);
            }
            const slot = avail.splice(idx, 1)[0];

            // strict separation
            let centrePool;
            if (mod && mod.type === 'practical') {
                centrePool = data.labs;
            } else {
                centrePool = data.examHalls;
            }
            if (!centrePool || centrePool.length === 0) {
                throw new Error(`No available ${mod && mod.type === 'practical' ? 'labs' : 'exam halls'} for module "${mod.name}"`);
            }
            const centre = centrePool[Math.floor(Math.random() * centrePool.length)];

            assignments.push(new ExamAssignment(
                sem.name,
                mod,
                slot,
                centre,
                cntMap[sem.name] || 0,
                batchMap[sem.name] || []
            ));
            usedDayKeys.add(slot.dayKey);
        });
    });

    const tt = new Timetable(assignments);
    evaluateTimetable(tt, data);
    return tt;
}

// --------------------- Fitness Function ---------------------
function evaluateTimetable(tt, data) {
    let penalty = 0;

    // A) batch conflicts
    const slotMap = {};
    tt.assignments.forEach(a => {
        const key = `${a._dayKey}|${a.time}`;
        (slotMap[key] = slotMap[key] || []).push(a);
    });
    Object.values(slotMap).forEach(exs => {
        for (let i = 0; i < exs.length; i++) {
            for (let j = i + 1; j < exs.length; j++) {
                const common = exs[i].batches.filter(b => exs[j].batches.includes(b));
                if (common.length > 0) {
                    penalty += 200 * common.length;
                }
            }
        }
    });

    // B) centre capacity overflow
    const allCentres = data.examHalls.concat(data.labs);
    tt.assignments.forEach(a => {
        const c = allCentres.find(x => x.name === a.centre.name);
        const cap = c?.capacity || Infinity;
        if (a.candidates > cap) {
            penalty += (a.candidates - cap) * 5;
        }
    });

    // C) fairness (gap between 1 and 5 days preferred)
    data.semesters.forEach(sem => {
        const dates = tt.assignments
            .filter(a => a.semester === sem.name)
            .map(a => a.examDate.getTime())
            .sort((x, y) => x - y);
        for (let i = 1; i < dates.length; i++) {
            const gap = (dates[i] - dates[i - 1]) / (1000 * 3600 * 24);
            if (gap < 2) {
                penalty += (2 - gap) * 200; // Penalize gaps less than 2 days
            } else if (gap > 5) {
                penalty += (gap - 5) * 100; // Penalize gaps larger than 5 days
            }
        }
    });

    // D) strict separation
    tt.assignments.forEach(a => {
        if (a.module && a.module.type === 'practical') {
            const isLab = data.labs.some(l => l.name === a.centre.name);
            if (!isLab) penalty += 1000;
        }
        if (a.module && a.module.type === 'theory') {
            const isHall = data.examHalls.some(h => h.name === a.centre.name);
            if (!isHall) penalty += 1000;
        }
    });

    tt.fitness = penalty;
    return penalty;
}

// --------------------- GA Operators ---------------------
function selectPopulation(pop, tourSize = 3) {
    return pop.map(() => {
        const tour = Array.from({ length: tourSize }, () => pop[Math.floor(Math.random() * pop.length)]);
        tour.sort((a, b) => a.fitness - b.fitness);
        return tour[0].clone();
    });
}

function crossover(p1, p2) {
    const childAsg = p1.assignments.map((a, i) =>
        Math.random() < 0.5 ? p1.assignments[i].clone() : p2.assignments[i].clone()
    );
    return new Timetable(childAsg);
}

function repairSemesterConstraints(tt, semesterSlotPools, data) {
    const semGroups = {};
    tt.assignments.forEach(a => {
        semGroups[a.semester] = semGroups[a.semester] || [];
        semGroups[a.semester].push(a);
    });

    for (const sem in semGroups) {
        const slotPool = semesterSlotPools[sem] || [];
        const usedDays = new Set();
        semGroups[sem].forEach(a => {
            if (usedDays.has(a._dayKey)) {
                const moduleType = a.module && a.module.type;
                const availableSlots = slotPool.filter(s => !usedDays.has(s.dayKey));
                if (availableSlots.length === 0) return;
                const slot = availableSlots[Math.floor(Math.random() * availableSlots.length)];
                const centrePool = (moduleType === 'practical') ? data.labs : data.examHalls;
                if (!centrePool || centrePool.length === 0) return;
                a.examDate = new Date(slot.date);
                a._dayKey = slot.dayKey;
                a.time = slot.time;
                a.centre = centrePool[Math.floor(Math.random() * centrePool.length)];
            }
            usedDays.add(a._dayKey);
        });
    }
}

function mutate(tt, semesterSlotPools, data, rate = 0.15) { // Changed MUT_RATE from 0.12 to 0.15
    for (let i = 0; i < tt.assignments.length; i++) {
        if (Math.random() < rate) {
            const mutationType = Math.random();
            const modType = tt.assignments[i].module && tt.assignments[i].module.type;
            const sem = tt.assignments[i].semester;
            const slotPool = semesterSlotPools[sem] || [];

            if (mutationType < 0.33) {
                // change centre only
                const centrePool = (modType === 'practical') ? data.labs : data.examHalls;
                if (centrePool.length > 0) {
                    tt.assignments[i].centre = centrePool[Math.floor(Math.random() * centrePool.length)];
                }
            } else if (mutationType < 0.66) {
                // change time slot on same day
                const dayKey = tt.assignments[i]._dayKey;
                const sameDaySlots = slotPool.filter(s => s.dayKey === dayKey);
                if (sameDaySlots.length > 0) {
                    const slot = sameDaySlots[Math.floor(Math.random() * sameDaySlots.length)];
                    tt.assignments[i].time = slot.time;
                    tt.assignments[i].examDate = new Date(slot.date);
                    tt.assignments[i]._dayKey = slot.dayKey;
                }
            } else {
                // full resample
                const otherUsed = new Set(tt.assignments.filter((a, idx) => idx !== i && a.semester === sem).map(a => a._dayKey));
                const choices = slotPool.filter(s => !otherUsed.has(s.dayKey));
                if (choices.length > 0) {
                    const slot = choices[Math.floor(Math.random() * choices.length)];
                    tt.assignments[i].examDate = new Date(slot.date);
                    tt.assignments[i]._dayKey = slot.dayKey;
                    tt.assignments[i].time = slot.time;
                    const centrePool = (modType === 'practical') ? data.labs : data.examHalls;
                    if (centrePool.length > 0) {
                        tt.assignments[i].centre = centrePool[Math.floor(Math.random() * centrePool.length)];
                    }
                }
            }
        }
    }
    repairSemesterConstraints(tt, semesterSlotPools, data);
}

// --------------------- GA Main ---------------------
function generateTimetable(data) {
    if (!data || !data.semesters || !Array.isArray(data.semesters)) {
        throw new Error('Missing data.semesters');
    }
    if (!data.studentsCounts) {
        throw new Error('Missing data.studentsCounts');
    }

    const semesterSlotPools = {};
    data.semesters.forEach(sem => {
        if (!sem.startDate || !sem.endDate) {
            throw new Error(`Semester ${sem.name} is missing startDate or endDate`);
        }
        const examDays = generateExamDays(new Date(sem.startDate), new Date(sem.endDate));
        if (examDays.length === 0) {
            throw new Error(`No exam days available for semester ${sem.name}`);
        }
        semesterSlotPools[sem.name] = buildSlotPool(examDays);
    });

    const POP_SIZE = 60;
    const GENS = 200;
    const MUT_RATE = 0.15; // Changed from 0.12 to 0.15

    let population = [];
    for (let i = 0; i < POP_SIZE; i++) {
        population.push(createRandomTimetable(data, semesterSlotPools));
    }

    const fitnessHistory = [];
    let bestFitness = Infinity;
    let noImprove = 0;

    console.log("🚀 Starting Genetic Algorithm...");

    for (let g = 0; g < GENS; g++) {
        const selected = selectPopulation(population);
        const children = [];

        for (let i = 0; i < selected.length; i += 2) {
            const c = crossover(selected[i], selected[(i + 1) % selected.length]);
            mutate(c, semesterSlotPools, data, MUT_RATE);
            evaluateTimetable(c, data);
            children.push(c);
        }

        population.sort((a, b) => a.fitness - b.fitness);
        const elites = population.slice(0, 4).map(t => t.clone());
        population = children.concat(elites).slice(0, POP_SIZE);

        population.sort((a, b) => a.fitness - b.fitness);
        const best = population[0];
        fitnessHistory.push(best.fitness);

        console.log(`Generation ${g + 1}: Best fitness = ${best.fitness}`);

        if (best.fitness < bestFitness) {
            bestFitness = best.fitness;
            noImprove = 0;
        } else {
            noImprove++;
        }
        if (noImprove > 40) {
            console.log("⚠️ Early stopping due to no improvement for 40 generations");
            break;
        }
    }

    population.sort((a, b) => a.fitness - b.fitness);
    const winner = population[0];

    console.log("✅ Timetable generation complete!");
    console.log(`🏆 Final penalty score (fitness): ${winner.fitness}`);

    const result = winner.assignments.map(a => ({
        semester: a.semester,
        module: { name: a.moduleName, type: a.module?.type || 'theory' },
        date: a.examDate.toISOString().slice(0, 10),
        time: a.time,
        venue: a.centre.name,
        staff: `${a.staff.supervisors} | ${a.staff.invigilators} | ${a.staff.hallAttendants}`,
        batches: a.batches.slice(),
        candidates: a.candidates
    }));

    console.table(result);

    return {
        timetable: result,
        fitnessHistory,
        finalFitness: winner.fitness
    };
}

module.exports = { generateTimetable };