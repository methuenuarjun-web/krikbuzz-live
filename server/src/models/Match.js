import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    color: { type: String, default: '#10B981' },
    players: [{ type: String, required: true }],
    bowlers: [{ type: String, required: true }],
  },
  { _id: false }
);

const inningsSummarySchema = new mongoose.Schema(
  {
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    battingTeam: { type: String, required: true },
    runs: { type: Number, required: true },
    wickets: { type: Number, required: true },
    overs: { type: String, required: true },
    summary: { type: String, required: true },
    highlights: [{ type: String }],
    generatedBy: { type: String, enum: ['llm', 'deterministic'], default: 'deterministic' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    title: { type: String, required: true },
    series: { type: String, default: 'Krikbuzz Live Series' },
    venue: { type: String, default: 'Wankhede Stadium, Mumbai' },
    format: { type: String, default: 'T20 Super-6' },
    status: {
      type: String,
      enum: ['live', 'paused', 'completed'],
      default: 'live',
    },
    oversPerInnings: { type: Number, default: 6, min: 1, max: 20 },
    teams: {
      teamA: { type: teamSchema, required: true },
      teamB: { type: teamSchema, required: true },
    },
    toss: { type: String, default: '' },
    // Monotonically increasing sequence counter across match cycles (never resets!)
    nextSeq: { type: Number, default: 0 },
    // Increments each time the always-live demo match loops into a fresh match
    currentCycle: { type: Number, default: 1 },
    inningsSummaries: [inningsSummarySchema],
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret.matchId;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Match = mongoose.model('Match', matchSchema);
