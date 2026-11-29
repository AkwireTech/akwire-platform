
import Lab from "../models/Lab.js";
import LabProgress from "../models/LabProgress.js";

/**
 * Initializes per-user lab progression.
 *
 * Rules:
 * - First lab by order is unlocked.
 * - Remaining labs start locked.
 * - Existing records are never reset.
 * - Global Lab.isUnlocked is not modified.
 */
export const initializeLabProgress = async (userId) => {
  if (!userId) {
    throw new Error("User ID is required to initialize lab progress.");
  }

  const labs = await Lab.find()
    .select("labId order")
    .sort({ order: 1 })
    .lean();

  if (!labs.length) {
    return [];
  }

  const operations = labs.map((lab, index) => ({
    updateOne: {
      filter: {
        userId,
        labId: lab.labId
      },
      update: {
        $setOnInsert: {
          userId,
          labId: lab.labId,
          status: index === 0 ? "unlocked" : "locked",
          completedTasks: 0,
          completedTaskIds: [],
          score: 0,
          attempts: 0,
          startedAt: null,
          completedAt: null
        }
      },
      upsert: true
    }
  }));

  await LabProgress.bulkWrite(operations);

  return LabProgress.find({ userId })
    .sort({ labId: 1 })
    .lean();
};

export default initializeLabProgress;
