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


/* ============================
   SECURE LAB ANSWER VALIDATION
============================ */

router.post("/:labId/validate-answer", protect, async (req, res) => {
  try {
    const { labId } = req.params;
    const { taskId, answer } = req.body;
    const userId = req.user._id;

    // Validate submitted data.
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

    // Confirm the lab exists.
    const lab = await Lab.findOne({ labId })
      .select("tasks")
      .lean();

    if (!lab) {
      return res.status(404).json({
        message: "Lab not found."
      });
    }

    // Confirm student access.
    const progress = await LabProgress.findOne({
      userId,
      labId
    });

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

    // Find the requested task.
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

    // Normalize answers before comparison.
    const normalize = value =>
      String(value).trim().toLowerCase().replace(/\s+/g, " ");

    const correct =
      normalize(answer) === normalize(task.answer);

    // Record incorrect answers on the server.
    if (!correct) {

      if (progress.status !== "completed") {
        await LabProgress.updateOne(
          {
            userId,
            labId,
            status: { $in: ["unlocked", "in-progress"] }
          },
          {
            $inc: { wrongAnswers: 1 }
          }
        );
      }

      return res.json({
        correct: false,
        message: "Incorrect. Review the evidence and try again."
      });
    }

    // Record a correct task only once.
    if (progress.status !== "completed") {
      await LabProgress.updateOne(
        {
          userId,
          labId,
          status: { $in: ["unlocked", "in-progress"] },
          completedTaskIds: { $ne: taskId }
        },
        {
          $addToSet: { completedTaskIds: taskId },
          $inc: { completedTasks: 1 },
          $set: { status: "in-progress" }
        }
      );

      // Set the start time once.
      await LabProgress.updateOne(
        {
          userId,
          labId,
          startedAt: null
        },
        {
          $set: { startedAt: new Date() }
        }
      );
    }

    // Retrieve the latest progress values.
    const updatedProgress = await LabProgress.findOne({
      userId,
      labId
    }).select("completedTasks");

    return res.json({
      correct: true,
      completedTasks: updatedProgress.completedTasks,
      message: "Correct. Analysis confirmed."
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

    // Validate lab ID.
    if (
      typeof labId !== "string" ||
      !labId.trim() ||
      labId.length > 100
    ) {
      return res.status(400).json({
        message: "A valid lab ID is required."
      });
    }

    // Find the lab.
    const lab = await Lab.findOne({ labId }).lean();

    if (!lab) {
      return res.status(404).json({
        message: "Lab not found."
      });
    }

    // Find this student's progress.
    const progress = await LabProgress.findOne({
      userId,
      labId
    });

    if (!progress) {
      return res.status(403).json({
        message: "Lab progress record not found."
      });
    }

    // Prevent completing a lab more than once.
    if (progress.status === "completed") {
      return res.json({
        success: true,
        message: "This lab has already been completed.",
        score: progress.score
      });
    }

    if (!["unlocked", "in-progress"].includes(progress.status)) {
      return res.status(403).json({
        message: "This lab is locked."
      });
    }

    // Determine the required tasks from the database.
    const requiredTaskIds = (lab.tasks || [])
      .map(task => task.id)
      .filter(id => typeof id === "string" && id.trim());

    if (requiredTaskIds.length === 0) {
      return res.status(400).json({
        message: "This lab has no valid tasks."
      });
    }

    // Verify that every required task was completed.
    const completedIds = new Set(progress.completedTaskIds || []);

    const allTasksCompleted = requiredTaskIds.every(
      taskId => completedIds.has(taskId)
    );

    if (!allTasksCompleted) {
      return res.status(400).json({
        message: "Complete all lab tasks before submitting.",
        completedTasks: requiredTaskIds.filter(
          taskId => completedIds.has(taskId)
        ).length,
        totalTasks: requiredTaskIds.length
      });
    }

    // Calculate the score using server-side records.
    const hintsUsed = progress.hintsUsed || 0;
    const wrongAnswers = progress.wrongAnswers || 0;

    const finalScore = Math.max(
      0,
      100 - (hintsUsed * 10) - (wrongAnswers * 5)
    );

    const passed = finalScore >= 60;

    // Mark this student's lab as completed.
    // Record the attempt and determine whether the lab is passed.
    const updatedProgress = await LabProgress.findOneAndUpdate(
      {
        _id: progress._id,
        status: { $in: ["unlocked", "in-progress"] }
      },
      {
        $set: {
          status: passed ? "completed" : "unlocked",
          completedTasks: passed ? requiredTaskIds.length : 0,
          completedTaskIds: passed ? progress.completedTaskIds : [],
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
      {
        new: true
      }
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
      completedTasks: requiredTaskIds.length,
      totalTasks: requiredTaskIds.length
    });

    // Unlock the next lab for this student only.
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
      completedTasks: requiredTaskIds.length,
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