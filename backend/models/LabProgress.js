
import mongoose from "mongoose";

const labProgressSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },

    labId: {
      type: String,
      required: true,
      index: true
    },

    status: {
      type: String,
      enum: ["locked", "unlocked", "in-progress", "completed"],
      default: "locked",
      required: true
    },

    completedTasks: {
    type: Number,
    default: 0,
    min: 0
    },

    completedTaskIds: {
    type: [String],
    default: []
    },

    attemptedTaskIds: {
    type: [String],
    default: []
    },

    score: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },

    attempts: {
      type: Number,
      default: 0,
      min: 0
    },

    hintsUsed: {
    type: Number,
    default: 0,
    min: 0
    },

    wrongAnswers: {
        type: Number,
        default: 0,
        min: 0
    },


    evidence: {
        type: [
            {
                type: {
                    type: String,
                    enum: [
                        "IP Address",
                        "Domain",
                        "Port",
                        "Protocol",
                        "File",
                        "Log Entry",
                        "Other"
                    ],
                    required: true
                },

                value: {
                    type: String,
                    required: true,
                    trim: true,
                    maxlength: 500
                },

                notes: {
                    type: String,
                    required: true,
                    trim: true,
                    maxlength: 2000
                },

                collectedAt: {
                    type: Date,
                    default: Date.now
                }
            }
        ],
        default: []
    },

    evidence: {
    // Your existing evidence schema
},

    reports: {
        type: [
            {
                title: {
                    type: String,
                    required: true,
                    maxlength: 200
                },

                content: {
                    type: String,
                    required: true,
                    maxlength: 50000
                },

                generatedAt: {
                    type: Date,
                    default: Date.now
                }
            }
        ],
        default: []
    },

    startedAt: {
        type: Date,
        default: null
    },


    startedAt: {
      type: Date,
      default: null
    },

    completedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

// One progression record per user per lab.
labProgressSchema.index(
  { userId: 1, labId: 1 },
  { unique: true }
);

const LabProgress = mongoose.model(
  "LabProgress",
  labProgressSchema
);

export default LabProgress;
