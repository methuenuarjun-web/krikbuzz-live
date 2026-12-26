import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { connectDB, disconnectDB } from '../db.js';
import { User } from '../models/User.js';
import { Match } from '../models/Match.js';

export async function ensureSeedData() {
  // 1. Ensure default admin account exists
  const adminEmail = config.adminEmail;
  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    const passwordHash = await bcrypt.hash(config.adminPassword, 10);
    admin = await User.create({
      email: adminEmail,
      passwordHash,
      name: config.adminName,
      role: 'admin',
    });
    console.log(`[Seed] Created admin user: ${adminEmail}`);
  }

  // 2. Ensure always-live demo match with id "demo" exists
  const demoId = config.demoMatchId;
  let demo = await Match.findOne({ matchId: demoId });
  if (!demo) {
    demo = await Match.create({
      matchId: demoId,
      title: 'India Blue vs Mumbai Strikers',
      series: 'Krikbuzz Live Super-6 Championship',
      venue: 'Wankhede Stadium, Mumbai',
      format: `T20 Super-${config.demoOversPerInnings}`,
      status: 'live',
      oversPerInnings: config.demoOversPerInnings,
      toss: 'India Blue won the toss and elected to bat first.',
      nextSeq: 0,
      currentCycle: 1,
      teams: {
        teamA: {
          name: 'India Blue',
          shortName: 'IND',
          color: '#10B981',
          players: [
            'Rohit Sharma',
            'Virat Kohli',
            'Suryakumar Yadav',
            'Rishabh Pant',
            'Hardik Pandya',
            'Ravindra Jadeja',
            'Axar Patel',
            'Kuldeep Yadav',
            'Jasprit Bumrah',
            'Mohammed Shami',
            'Arshdeep Singh',
          ],
          bowlers: [
            'Jasprit Bumrah',
            'Arshdeep Singh',
            'Hardik Pandya',
            'Kuldeep Yadav',
            'Mohammed Shami',
          ],
        },
        teamB: {
          name: 'Mumbai Strikers',
          shortName: 'MUM',
          color: '#3B82F6',
          players: [
            'Yashasvi Jaiswal',
            'Ishan Kishan',
            'Shreyas Iyer',
            'Tilak Varma',
            'Shivam Dube',
            'Rinku Singh',
            'Washington Sundar',
            'Shardul Thakur',
            'Trent Boult',
            'Mohammed Siraj',
            'Yuzvendra Chahal',
          ],
          bowlers: [
            'Trent Boult',
            'Mohammed Siraj',
            'Yuzvendra Chahal',
            'Shardul Thakur',
            'Washington Sundar',
          ],
        },
      },
    });
    console.log(`[Seed] Created always-live demo match: "${demoId}"`);
  }

  return { admin, demo };
}

// Allow running directly via `npm run seed`
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  (async () => {
    try {
      await connectDB(config.mongodbUri);
      await ensureSeedData();
      console.log('[Seed] Done.');
    } catch (err) {
      console.error('[Seed] Failed:', err);
      process.exitCode = 1;
    } finally {
      await disconnectDB();
    }
  })();
}
