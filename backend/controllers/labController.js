import Lab from "../models/Lab.js";
import LabProgress from "../models/LabProgress.js";

// =============================
// GET ALL LABS (for dashboard)
// =============================


export const getLabs = async (req, res) => {
  try {
    const userId = req.user._id;

    const labs = await Lab.find()
      .sort({ order: 1 })
      .select("-tasks.answer")
      .lean();

    const progressRecords = await LabProgress.find({ userId })
      .select("labId status completedTasks score attempts")
      .lean();

    const progressMap = new Map(
      progressRecords.map(record => [record.labId, record])
    );

    const studentLabs = labs.map(lab => {
      const progress = progressMap.get(lab.labId);

      return {
        ...lab,
        status: progress?.status || "locked",
        completedTasks: progress?.completedTasks || 0,
        score: progress?.score || 0,
        attempts: progress?.attempts || 0
      };
    });

    res.json(studentLabs);

  } catch (error) {
    console.error("Get labs failed:", error);
    res.status(500).json({
      message: "Unable to load labs."
    });
  }
};


// =============================
// GET SINGLE LAB (FOR TERMINAL ENGINE)
// =============================


export const getLabById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    const lab = await Lab.findOne({ labId: id }).lean();

    if (!lab) {
      return res.status(404).json({
        message: "Lab not found."
      });
    }

    const progress = await LabProgress.findOne({
    userId,
    labId: id
  }).select(
    "status completedTasks completedTaskIds attemptedTaskIds score attempts wrongAnswers hintsUsed"
  ).lean();

    const allowedStatuses = [
      "unlocked",
      "in-progress",
      "completed"
    ];

    if (!progress || !allowedStatuses.includes(progress.status)) {
      return res.status(403).json({
        message: "This lab is locked."
      });
    }

    const safeLab = {
    ...lab,
    status: progress.status,
    completedTasks: progress.completedTasks,
    completedTaskIds: progress.completedTaskIds || [],
    attemptedTaskIds: progress.attemptedTaskIds || [],
    score: progress.score,
    attempts: progress.attempts,
    wrongAnswers: progress.wrongAnswers || 0,
    hintsUsed: progress.hintsUsed || 0,
    tasks: (lab.tasks || []).map(({ answer, ...task }) => task)
  };

    res.json(safeLab);

  } catch (error) {
    console.error("Get lab failed:", error);
    next(error);
  }
};



// =============================
// CREATE LAB (ADMIN)
// =============================
export const createLab = async (req, res, next) => {
  try {
    const {
      labId,
      title,
      clearance,
      briefing,
      objective,
      tasks,
      scenarios,
      filesystem,
      hints,
      order,
      level,
      isUnlocked,
      category,
      experienceType,
      environment,
      network,
      scoring,
      mentor,
      completion

    } = req.body;

    const lab = await Lab.create({
      labId,
      title,
      clearance,
      briefing,
      objective,
      tasks,
      scenarios,
      filesystem,
      hints,
      order,
      level,
      isUnlocked,
      category,
      experienceType,
      environment,
      network,
      scoring,
      mentor,
      completion
    });

    res.status(201).json(lab);

  } catch (error) {
    next(error);
  }
};

// =============================
// UPDATE LAB (ADMIN)
// =============================
export const updateLab = async (req, res, next) => {
  try {
    const { id } = req.params;

    const lab = await Lab.findByIdAndUpdate(
      id,
      req.body,
      { new: true }
    );

    if (!lab) {
      return res.status(404).json({ message: "Lab not found" });
    }

    res.json(lab);

  } catch (error) {
    next(error);
  }
};

// =============================
// DELETE LAB (ADMIN)
// =============================
export const deleteLab = async (req, res, next) => {
  try {
    const { id } = req.params;

    const lab = await Lab.findByIdAndDelete(id);

    if (!lab) {
      return res.status(404).json({ message: "Lab not found" });
    }

    res.json({ message: "Lab deleted" });

  } catch (error) {
    next(error);
  }
};