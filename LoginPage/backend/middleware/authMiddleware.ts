import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthUserPayload {
  id: number;
  email: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUserPayload | undefined;
}

export const authenticateToken = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ erro: 'Token de autenticação não fornecido.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ erro: 'Token de autenticação inválido.' });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    console.error('JWT_SECRET não definido nas variáveis de ambiente.');
    return res.status(500).json({ erro: 'Configuração de autenticação inválida no servidor.' });
  }

  try {
    const decoded = jwt.verify(token, jwtSecret);
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof (decoded as { id?: unknown }).id !== 'number' ||
      typeof (decoded as { email?: unknown }).email !== 'string'
    ) {
      return res.status(401).json({ erro: 'Token de autenticação inválido.' });
    }

    req.user = {
      id: (decoded as { id: number }).id,
      email: (decoded as { email: string }).email,
    };
    return next();
  } catch {
    return res.status(401).json({ erro: 'Sessão expirada ou token inválido.' });
  }
};
