import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

const signupSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

// POST /api/auth/signup
router.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const existing = await User.findOne({ email });
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    // Role is ALWAYS forced to 'fan' on public signup (never trust client role!)
    const user = await User.create({
      email,
      passwordHash,
      name: parsed.name,
      role: 'fan',
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: user.toJSON(),
    });
  })
);

// POST /api/auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const ok = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!ok) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const token = signToken(user);
    return res.json({
      token,
      user: user.toJSON(),
    });
  })
);

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user.toJSON() });
});

export default router;
