import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    // Strictly increasing integer sequence per match across all cycles
    seq: { type: Number, required: true },
    cycle: { type: Number, required: true, default: 1, index: true },
    innings: { type: Number, required: true, enum: [1, 2] },
    // 1-indexed over number (Over 1 = 0.1..0.6, Over 2 = 1.1..1.6)
    over: { type: Number, required: true, min: 1 },
    // 1-indexed legal ball count within the over (or current legal ball number for extras)
    ballInOver: { type: Number, required: true, min: 1 },
    displayBall: { type: String, required: true }, // e.g. "0.1", "0.2", "1.0"
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    batter: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    // Runs off the bat (0,1,2,3,4,6)
    runsOffBat: { type: Number, required: true, default: 0, min: 0, max: 7 },
    // Total runs added to team score on this delivery (runsOffBat + extrasRuns)
    totalRuns: { type: Number, required: true, default: 0, min: 0 },
    extrasType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none',
    },
    extrasRuns: { type: Number, required: true, default: 0, min: 0 },
    isLegal: { type: Boolean, required: true, default: true },
    isWicket: { type: Boolean, required: true, default: false },
    wicketType: {
      type: String,
      enum: ['none', 'bowled', 'caught', 'lbw', 'run out', 'stumped'],
      default: 'none',
    },
    dismissedBatter: { type: String, default: null },
    label: { type: String, required: true }, // "0", "1", "4", "6", "W", "1WD", "5NB", etc.
    // Flags marking structural transitions
    overCompleted: { type: Boolean, default: false },
    inningsCompleted: { type: Boolean, default: false },
    matchCompleted: { type: Boolean, default: false },
    cycleReset: { type: Boolean, default: false },
    // Grounded AI commentary (populated asynchronously so it never blocks live feed)
    commentary: { type: String, default: '' },
    commentarySource: {
      type: String,
      enum: ['pending', 'llm', 'deterministic'],
      default: 'pending',
    },
    timestamp: { type: Date, default: Date.now },
  },
  {
    timestamps: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, seq: 1 });

export const Ball = mongoose.model('Ball', ballSchema);
