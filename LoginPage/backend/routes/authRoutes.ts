import { Router } from 'express';
import {
  registerUser,
  listUsers,
  getCurrentUser,
  loginUser,
  forgotPassword,
  verifyCode,
  resetPassword,
} from '../controllers/authController.js';
import { authenticateToken } from '../middleware/authMiddleware.js';

export const authRoutes = Router();

authRoutes.post('/usuarios', registerUser);
authRoutes.get('/usuarios', authenticateToken, listUsers);
authRoutes.get('/me', authenticateToken, getCurrentUser);
authRoutes.post('/login', loginUser);
authRoutes.post('/forgot-password', forgotPassword);
authRoutes.post('/verify-code', verifyCode);
authRoutes.post('/reset-password', resetPassword);
