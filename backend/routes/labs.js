import Lab from "../models/Lab.js";
import LabProgress from "../models/LabProgress.js";

import express from "express";
import {
  getLabs,
  getLabById,
  createLab,
  updateLab,
  deleteLab
} from "../controllers/labController.js";

import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/adminMiddleware.js";
import LabResult from "../models/LabResult.js";

const router = express.Router();

// Record when a student uses a lab hint
router.post("/:labId/hint-used", protect, async (req, res) => {
  try {
    const { labId } = req.params;

    const progress = await LabProgress.findOneAndUpdate(
      {
        userId: req.user._id,
        labId,
        status: { $in: ["unlocked", "in-progress"] }
      },
      {
        $inc: { hintsUsed: 1 }
      },
      {
        new: true
      }
    ).select("hintsUsed");

    if (!progress) {
      return res.status(403).json({
        message: "This lab is locked or unavailable."
      });
    }

    return res.json({
      success: true,
      hintsUsed: progress.hintsUsed
    });

  } catch (error) {
    console.error("Hint tracking failed:", error);

    return res.status(500).json({
      message: "Unable to record hint usage."
    });
  }
});



// Restart a lab for the authenticated student
router.post("/:labId/restart", protect, async (req, res) => {
  try {
    const { labId } = req.params;
    const userId = req.user._id;

    const lab = await Lab.findOne({ labId }).select("labId");

    if (!lab) {
      return res.status(404).json({
        message: "Lab not found."
      });
    }

    const progress = await LabProgress.findOne({
      userId,
      labId
    });

    if (!progress || progress.status === "locked") {
      return res.status(403).json({
        message: "This lab is locked or unavailable."
      });
    }
    

    const restartedProgress = await LabProgress.findOneAndUpdate(
      {
        _id: progress._id,
        status: { $in: ["unlocked", "in-progress", "completed"] }
      },
      {
        $set: {
          status: "unlocked",
          completedTasks: 0,
          completedTaskIds: [],
          attemptedTaskIds: [],
          score: 100,
          hintsUsed: 0,
          wrongAnswers: 0,
          startedAt: null,
          completedAt: null
        }
      },
      { new: true }
    );

    if (!restartedProgress) {
      return res.status(409).json({
        message: "Restart could not be completed. Please try again."
      });
    }

    return res.json({
      success: true,
      message: "Mission restarted successfully.",
      status: restartedProgress.status,
      score: restartedProgress.score,
      completedTasks: restartedProgress.completedTasks,
      attemptedTaskIds: restartedProgress.attemptedTaskIds
    });

  } catch (error) {
    console.error("Lab restart failed:", error);

    return res.status(500).json({
      message: "Unable to restart mission."
    });
  }
});



/* ============================
   SECURE LAB ANSWER VALIDATION
============================ */


router.post("/:labId/validate-answer", protect, async (req, res) => {
  try {
    const { labId } = req.params;
    const { taskId, answer } = req.body;
    const userId = req.user._id;

    if (
      typeof taskId !== "string" ||
      !taskId.trim() ||
      taskId.length > 100 ||
      typeof answer !== "string" ||
      !answer.trim() ||
      answer.length > 1000
    ) {
      return res.status(400).json({
        message: "A valid task ID and answer are required."
      });
    }

    const lab = await Lab.findOne({ labId })
      .select("tasks")
      .lean();

    if (!lab) {
      return res.status(404).json({
        message: "Lab not found."
      });
    }

    const task = (lab.tasks || []).find(
      item => item.id === taskId
    );

    if (
      !task ||
      typeof task.answer !== "string" ||
      !task.answer.trim()
    ) {
      return res.status(404).json({
        message: "Task not found or unavailable."
      });
    }

    const progress = await LabProgress.findOne({
      userId,
      labId
    });

    if (
      !progress ||
      !["unlocked", "in-progress"].includes(progress.status)
    ) {
      return res.status(403).json({
        message: "This lab is locked or unavailable."
      });
    }

    // Prevent submitting the same task more than once.
    const attemptedIds = progress.attemptedTaskIds || [];

    if (attemptedIds.includes(taskId)) {
      return res.status(409).json({
        message: "This question has already been answered."
      });
    }

    // Enforce task sequence on the backend.
    const taskIndex = (lab.tasks || []).findIndex(
      item => item.id === taskId
    );

    const previousTaskIds = (lab.tasks || [])
      .slice(0, taskIndex)
      .map(item => item.id);

    if (
      previousTaskIds.some(
        id => typeof id !== "string" || !id.trim()
      )
    ) {
      return res.status(500).json({
        message: "Lab task configuration is invalid."
      });
    }

    const expectedTask = (lab.tasks || []).find(
      item => !attemptedIds.includes(item.id)
    );

    if (!expectedTask || expectedTask.id !== taskId) {
      return res.status(409).json({
        message: "Complete the previous task before submitting this question."
      });
    }

    const normalize = value =>
      String(value).trim().toLowerCase().replace(/\s+/g, " ");

    const correct =
      normalize(answer) === normalize(task.answer);

    const update = {
      $addToSet: {
        attemptedTaskIds: taskId
      },
      $set: {
        status: "in-progress",
        startedAt: progress.startedAt || new Date()
      }
    };

    if (correct) {
      update.$addToSet.completedTaskIds = taskId;
      update.$inc = { completedTasks: 1 };
    } else {
      update.$inc = { wrongAnswers: 1 };
    }

    // Atomically record the answer only once.
    const updatedProgress = await LabProgress.findOneAndUpdate(
      {
        userId,
        labId,
        status: { $in: ["unlocked", "in-progress"] },
        attemptedTaskIds: {
          $ne: taskId,
          ...(previousTaskIds.length
            ? { $all: previousTaskIds }
            : {})
        }
      },
      update,
      { new: true }
    ).select(
      "completedTasks completedTaskIds attemptedTaskIds wrongAnswers"
    );

    if (!updatedProgress) {
      return res.status(409).json({
        message: "This question has already been submitted or the lab is unavailable."
      });
    }

    return res.json({
      success: true,
      correct,
      completedTasks: updatedProgress.completedTasks,
      attemptedTasks: updatedProgress.attemptedTaskIds.length,
      totalTasks: (lab.tasks || []).length,
      wrongAnswers: updatedProgress.wrongAnswers,
      message: correct
        ? "Correct. Analysis confirmed."
        : "Incorrect. Moving to the next question."
    });

  } catch (error) {
    console.error("Answer validation failed:", error);

    return res.status(500).json({
      message: "Unable to validate answer."
    });
  }
});


/* ============================
   🔥 SAVE LAB RESULT (NEW)
============================ */

router.post("/complete", protect, async (req, res) => {
  try {
    const { labId } = req.body;
    const userId = req.user._id;

    if (
      typeof labId !== "string" ||
      !labId.trim() ||
      labId.length > 100
    ) {
      return res.status(400).json({
        message: "A valid lab ID is required."
      });
    }

    const lab = await Lab.findOne({ labId }).lean();

    if (!lab) {
      return res.status(404).json({
        message: "Lab not found."
      });
    }

    const progress = await LabProgress.findOne({
      userId,
      labId
    });

    if (!progress) {
      return res.status(403).json({
        message: "Lab progress record not found."
      });
    }

    if (progress.status === "completed") {
      return res.json({
        success: true,
        message: "This lab has already been completed.",
        score: progress.score,
        passed: true
      });
    }

    if (!["unlocked", "in-progress"].includes(progress.status)) {
      return res.status(403).json({
        message: "This lab is locked."
      });
    }

    const requiredTaskIds = (lab.tasks || [])
      .map(task => task.id)
      .filter(id => typeof id === "string" && id.trim());

    if (requiredTaskIds.length === 0) {
      return res.status(400).json({
        message: "This lab has no valid tasks."
      });
    }

    // Every question must have been attempted.
    const attemptedIds = new Set(
      progress.attemptedTaskIds || []
    );

    const allTasksAttempted = requiredTaskIds.every(
      taskId => attemptedIds.has(taskId)
    );

    if (!allTasksAttempted) {
      return res.status(400).json({
        message: "Answer all lab questions before submitting.",
        attemptedTasks: requiredTaskIds.filter(
          taskId => attemptedIds.has(taskId)
        ).length,
        totalTasks: requiredTaskIds.length
      });
    }

    const hintsUsed = progress.hintsUsed || 0;
    const wrongAnswers = progress.wrongAnswers || 0;

    // Calculate score on the server.
    const finalScore = Math.max(
      0,
      100 - (hintsUsed * 10) - (wrongAnswers * 5)
    );

    const passed = finalScore >= 60;

    const correctTaskCount = (
      progress.completedTaskIds || []
    ).filter(id => requiredTaskIds.includes(id)).length;

    const updatedProgress = await LabProgress.findOneAndUpdate(
      {
        _id: progress._id,
        status: { $in: ["unlocked", "in-progress"] }
      },
      {
        $set: {
          status: passed ? "completed" : "unlocked",
          completedTasks: passed ? correctTaskCount : 0,
          completedTaskIds: passed
            ? progress.completedTaskIds
            : [],
          attemptedTaskIds: passed
            ? progress.attemptedTaskIds
            : [],
          score: finalScore,
          hintsUsed: passed ? hintsUsed : 0,
          wrongAnswers: passed ? wrongAnswers : 0,
          startedAt: passed ? progress.startedAt : null,
          completedAt: passed ? new Date() : null
        },
        $inc: {
          attempts: 1
        }
      },
      { new: true }
    );

    if (!updatedProgress) {
      return res.status(409).json({
        message: "Lab completion could not be processed. Refresh and try again."
      });
    }

    // Save the server-calculated result.
    await LabResult.create({
      userId: String(userId),
      labId,
      score: finalScore,
      completedTasks: correctTaskCount,
      totalTasks: requiredTaskIds.length
    });

    // Unlock the next lab only after passing.
    let nextLabUnlocked = false;

    if (passed) {
      const nextLab = await Lab.findOne({
        order: { $gt: lab.order }
      }).sort({ order: 1 });

      if (nextLab) {
        let nextProgress = await LabProgress.findOne({
          userId,
          labId: nextLab.labId
        });

        if (!nextProgress) {
          nextProgress = await LabProgress.create({
            userId,
            labId: nextLab.labId,
            status: "unlocked"
          });

          nextLabUnlocked = true;

        } else if (nextProgress.status === "locked") {
          nextProgress.status = "unlocked";
          await nextProgress.save();

          nextLabUnlocked = true;

        } else {
          nextLabUnlocked = true;
        }
      }
    }

    return res.json({
      success: true,
      message: passed
        ? "Lab completed successfully."
        : "Lab completed, but the passing score was not reached.",
      score: finalScore,
      passed,
      correctTasks: correctTaskCount,
      attemptedTasks: requiredTaskIds.length,
      totalTasks: requiredTaskIds.length,
      nextLabUnlocked
    });

  } catch (error) {
    console.error("Lab completion failed:", error);

    return res.status(500).json({
      message: "Unable to complete lab."
    });
  }
});



// ==========================================
// STUDENT EVIDENCE COLLECTION
// ==========================================

const allowedEvidenceTypes = [
    "IP Address",
    "Domain",
    "Port",
    "Protocol",
    "File",
    "Log Entry",
    "Other"
];


// Retrieve evidence for the authenticated student and lab.
router.get("/:labId/evidence", protect, async (req, res) => {
    try {
        const { labId } = req.params;

        const progress = await LabProgress.findOne({
            userId: req.user._id,
            labId
        }).select("evidence status");

        if (!progress || progress.status === "locked") {
            return res.status(403).json({
                message: "This lab is locked or unavailable."
            });
        }

        return res.json({
            success: true,
            evidence: progress.evidence || []
        });

    } catch (error) {
        console.error("Evidence retrieval failed:", error);

        return res.status(500).json({
            message: "Unable to retrieve investigation evidence."
        });
    }
});


// Save evidence for the authenticated student and lab.
router.post("/:labId/evidence", protect, async (req, res) => {
    try {
        const { labId } = req.params;
        const { type, value, notes } = req.body;

        if (
            typeof type !== "string" ||
            !allowedEvidenceTypes.includes(type) ||
            typeof value !== "string" ||
            !value.trim() ||
            value.trim().length > 500 ||
            typeof notes !== "string" ||
            !notes.trim() ||
            notes.trim().length > 2000
        ) {
            return res.status(400).json({
                message: "Valid evidence type, finding, and notes are required."
            });
        }

        const progress = await LabProgress.findOne({
            userId: req.user._id,
            labId
        });

        if (!progress || progress.status === "locked") {
            return res.status(403).json({
                message: "This lab is locked or unavailable."
            });
        }

        if ((progress.evidence || []).length >= 100) {
            return res.status(400).json({
                message: "Maximum evidence limit reached for this lab."
            });
        }

        progress.evidence.push({
            type,
            value: value.trim(),
            notes: notes.trim(),
            collectedAt: new Date()
        });

        await progress.save();

        return res.status(201).json({
            success: true,
            message: "Evidence saved successfully.",
            evidence: progress.evidence
        });

    } catch (error) {
        console.error("Evidence saving failed:", error);

        return res.status(500).json({
            message: "Unable to save investigation evidence."
        });
    }
});



// ==========================================
// EDIT AN EVIDENCE RECORD
// ==========================================

router.put("/:labId/evidence/:evidenceId", protect, async (req, res) => {
    try {
        const { labId, evidenceId } = req.params;
        const { type, value, notes } = req.body;

        if (
            typeof type !== "string" ||
            !allowedEvidenceTypes.includes(type) ||
            typeof value !== "string" ||
            !value.trim() ||
            value.trim().length > 500 ||
            typeof notes !== "string" ||
            !notes.trim() ||
            notes.trim().length > 2000
        ) {
            return res.status(400).json({
                message: "Valid evidence type, finding, and notes are required."
            });
        }

        const progress = await LabProgress.findOne({
            userId: req.user._id,
            labId
        });

        if (!progress || progress.status === "locked") {
            return res.status(403).json({
                message: "This lab is locked or unavailable."
            });
        }

        const evidenceItem = progress.evidence.id(evidenceId);

        if (!evidenceItem) {
            return res.status(404).json({
                message: "Evidence record not found."
            });
        }

        evidenceItem.type = type;
        evidenceItem.value = value.trim();
        evidenceItem.notes = notes.trim();

        await progress.save();

        return res.json({
            success: true,
            message: "Evidence updated successfully.",
            evidence: progress.evidence
        });

    } catch (error) {
        console.error("Evidence update failed:", error);

        return res.status(500).json({
            message: "Unable to update evidence."
        });
    }
});


// ==========================================
// DELETE AN EVIDENCE RECORD
// ==========================================

router.delete("/:labId/evidence/:evidenceId", protect, async (req, res) => {
    try {
        const { labId, evidenceId } = req.params;

        const progress = await LabProgress.findOne({
            userId: req.user._id,
            labId
        });

        if (!progress || progress.status === "locked") {
            return res.status(403).json({
                message: "This lab is locked or unavailable."
            });
        }

        const evidenceItem = progress.evidence.id(evidenceId);

        if (!evidenceItem) {
            return res.status(404).json({
                message: "Evidence record not found."
            });
        }

        evidenceItem.deleteOne();

        await progress.save();

        return res.json({
            success: true,
            message: "Evidence deleted successfully.",
            evidence: progress.evidence
        });

    } catch (error) {
        console.error("Evidence deletion failed:", error);

        return res.status(500).json({
            message: "Unable to delete evidence."
        });
    }
});



// ==========================================
// PERSISTENT INCIDENT REPORTS
// ==========================================

// Retrieve saved incident reports.
router.get("/:labId/reports", protect, async (req, res) => {
    try {
        const progress = await LabProgress.findOne({
            userId: req.user._id,
            labId: req.params.labId
        }).select("reports status");

        if (!progress || progress.status === "locked") {
            return res.status(403).json({
                message: "This lab is locked or unavailable."
            });
        }

        return res.json({
            success: true,
            reports: progress.reports || []
        });

    } catch (error) {
        console.error("Report retrieval failed:", error);

        return res.status(500).json({
            message: "Unable to retrieve incident reports."
        });
    }
});


// Save a generated incident report.
router.post("/:labId/reports", protect, async (req, res) => {
    try {
        const { title, content } = req.body;

        if (
            typeof title !== "string" ||
            !title.trim() ||
            title.trim().length > 200 ||
            typeof content !== "string" ||
            !content.trim() ||
            content.length > 50000
        ) {
            return res.status(400).json({
                message: "A valid report title and content are required."
            });
        }

        const progress = await LabProgress.findOne({
            userId: req.user._id,
            labId: req.params.labId
        });

        if (!progress || progress.status === "locked") {
            return res.status(403).json({
                message: "This lab is locked or unavailable."
            });
        }

        if ((progress.reports || []).length >= 100) {
            return res.status(400).json({
                message: "Maximum saved report limit reached."
            });
        }

        progress.reports.push({
            title: title.trim(),
            content: content.trim(),
            generatedAt: new Date()
        });

        await progress.save();

        return res.status(201).json({
            success: true,
            message: "Incident report saved successfully.",
            reports: progress.reports
        });

    } catch (error) {
        console.error("Report saving failed:", error);

        return res.status(500).json({
            message: "Unable to save incident report."
        });
    }
});


/* ============================
   EXISTING ROUTES (UNCHANGED)
============================ */

// Get all labs
router.get("/", protect, getLabs);

// ⚠️ MUST stay BELOW /complete
router.get("/:id", protect, getLabById);

// Admin routes
router.post("/", protect, admin, createLab);
router.put("/:id", protect, admin, updateLab);
router.delete("/:id", protect, admin, deleteLab);

export default router;