import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { validate } from '../middlewares/validateInput';
import { loginSchema } from '../schemas/userSchemas';
import { getCaptcha, login, logout, refresh } from '../controllers/authController';

export const authRoutes = Router();

authRoutes.get('/captcha', getCaptcha);
authRoutes.post('/login', validate(loginSchema), login);
authRoutes.post('/logout', authMiddleware, logout);
authRoutes.post('/refresh', authMiddleware, refresh);
