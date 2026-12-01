import type { Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { sendRecoveryCodeEmail } from '../service/mailService.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';

const SALT_ROUNDS = 10;
const RECOVERY_CODE_TTL_MS = 15 * 60 * 1000;

export const registerUser = async (req: Request, res: Response) => {
  const { nameUser, emailUser, passwordUser } = req.body;

  if (!nameUser || !emailUser || !passwordUser) {
    return res.status(400).json({ erro: 'Nome, e-mail e senha são obrigatórios.' });
  }

  if (typeof passwordUser !== 'string' || passwordUser.length < 6) {
    return res.status(400).json({ erro: 'A senha deve ter no mínimo 6 caracteres.' });
  }

  const normalizedEmail = String(emailUser).trim().toLowerCase();
  const trimmedName = String(nameUser).trim();

  if (!trimmedName || !normalizedEmail) {
    return res.status(400).json({ erro: 'Nome e e-mail válidos são obrigatórios.' });
  }

  try {
    const hashedPasswordUser = await bcrypt.hash(passwordUser, SALT_ROUNDS);

    const query = `
      INSERT INTO TaskFlowUsers("nameUser", "emailUser", "passwordUser")
      VALUES($1, $2, $3)
      RETURNING id, "nameUser", "emailUser";
    `;

    const result = await pool.query(query, [trimmedName, normalizedEmail, hashedPasswordUser]);

    return res.status(201).json({
      mensagem: 'Usuário cadastrado com sucesso!',
      Usuario: result.rows[0],
    });
  } catch (error: unknown) {
    console.error('Erro ao cadastrar um usuário: ', error);
    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({
        erro: 'E-mail já cadastrado',
      });
    }
    return res.status(500).json({
      erro: 'Erro interno ao salvar no banco de dados',
    });
  }
};

export const listUsers = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, "nameUser", "emailUser" FROM TaskFlowUsers ORDER BY id ASC;'
    );
    return res.json(result.rows);
  } catch (error) {
    console.error('Erro ao listar usuários', error);
    return res.status(500).json({
      erro: 'Erro interno ao consultar o banco de dados',
    });
  }
};

export const getCurrentUser = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ erro: 'Não autenticado.' });
  }

  try {
    const result = await pool.query(
      'SELECT id, "nameUser", "emailUser" FROM TaskFlowUsers WHERE id = $1;',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json({ usuario: result.rows[0] });
  } catch (error) {
    console.error('Erro ao buscar usuário autenticado:', error);
    return res.status(500).json({ erro: 'Erro interno ao consultar o banco de dados' });
  }
};

export const loginUser = async (req: Request, res: Response) => {
  const { emailUser, passwordUser } = req.body;

  if (!emailUser || !passwordUser) {
    return res.status(400).json({
      erro: 'E-mail e senha são obrigatórios!',
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    console.error('JWT_SECRET não definido nas variáveis de ambiente.');
    return res.status(500).json({
      erro: 'Configuração de autenticação inválida no servidor.',
    });
  }

  const normalizedEmail = String(emailUser).trim().toLowerCase();

  try {
    const result = await pool.query(
      'SELECT id, "nameUser", "emailUser", "passwordUser" FROM TaskFlowUsers WHERE "emailUser" = $1;',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        erro: 'Usuário ou senha incorretos',
      });
    }

    const usuario = result.rows[0];
    const senhaValida = await bcrypt.compare(passwordUser, usuario.passwordUser);

    if (!senhaValida) {
      return res.status(401).json({
        erro: 'Usuário ou Senha inválida!',
      });
    }

    const token = jwt.sign(
      { id: usuario.id, email: usuario.emailUser },
      jwtSecret,
      { expiresIn: '8h' }
    );

    return res.json({
      mensagem: 'Login realizado com sucesso!',
      token,
      usuarios: {
        id: usuario.id,
        nameUser: usuario.nameUser,
        emailUser: usuario.emailUser,
      },
    });
  } catch (error) {
    console.error('Erro no login: ', error);
    return res.status(500).json({
      erro: 'Erro interno do servidor',
    });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  const { emailUser } = req.body;

  if (!emailUser) {
    return res.status(400).json({
      mensagem: 'O campo de e-mail deve ser preenchido',
    });
  }

  try {
    const normalizedEmail = String(emailUser).trim().toLowerCase();
    const result = await pool.query(
      'SELECT id, "nameUser", "emailUser" FROM TaskFlowUsers WHERE "emailUser" = $1;',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        mensagem: 'E-mail não foi encontrado no sistema.',
      });
    }

    const usuario = result.rows[0];
    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = Date.now() + RECOVERY_CODE_TTL_MS;

    try {
      await sendRecoveryCodeEmail(usuario.emailUser, usuario.nameUser, code);
    } catch (mailError) {
      console.error('Falha ao enviar e-mail de recuperação', mailError);
      return res.status(500).json({
        erro: 'Não foi possível enviar o e-mail com o código. Tente novamente.',
      });
    }

    await pool.query(
      `INSERT INTO password_recovery_codes (email_user, code, expires_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (email_user)
       DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at, created_at = NOW();`,
      [normalizedEmail, code, expiresAt]
    );

    return res.status(200).json({
      mensagem: 'Código de verificação enviado com sucesso!',
      usuario: {
        id: usuario.id,
        emailUser: usuario.emailUser,
      },
    });
  } catch (error) {
    console.error('Erro ao verificar e-mail para recuperação!', error);
    return res.status(500).json({
      erro: 'Erro interno ao consultar banco de dados',
    });
  }
};

export const verifyCode = async (req: Request, res: Response) => {
  const { emailUser, code } = req.body;

  if (!emailUser || !code) {
    return res.status(400).json({
      erro: 'E-mail e código de verificação são obrigatórios.',
    });
  }

  const normalizedEmail = String(emailUser).trim().toLowerCase();

  try {
    const result = await pool.query(
      'SELECT code, expires_at FROM password_recovery_codes WHERE email_user = $1;',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        erro: 'Nenhum código ativo foi encontrado para este e-mail. Solicite um novo código.',
      });
    }

    const entry = result.rows[0];

    if (Date.now() > Number(entry.expires_at)) {
      await pool.query('DELETE FROM password_recovery_codes WHERE email_user = $1;', [
        normalizedEmail,
      ]);
      return res.status(400).json({
        erro: 'O código de verificação expirou. Solicite um novo código.',
      });
    }

    if (entry.code !== String(code).trim()) {
      return res.status(400).json({
        erro: 'Código de verificação incorreto. Tente novamente.',
      });
    }

    return res.status(200).json({
      mensagem: 'Código validado com sucesso!',
    });
  } catch (error) {
    console.error('Erro ao validar código de recuperação:', error);
    return res.status(500).json({
      erro: 'Erro interno ao validar código.',
    });
  }
};

export const resetPassword = async (req: Request, res: Response) => {
  const { emailUser, code, newPassword } = req.body;

  if (!emailUser || !code || !newPassword) {
    return res.status(400).json({
      erro: 'E-mail, código e nova senha são obrigatórios.',
    });
  }

  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return res.status(400).json({
      erro: 'A nova senha deve ter no mínimo 6 caracteres.',
    });
  }

  const normalizedEmail = String(emailUser).trim().toLowerCase();

  try {
    const codeResult = await pool.query(
      'SELECT code, expires_at FROM password_recovery_codes WHERE email_user = $1;',
      [normalizedEmail]
    );

    const entry = codeResult.rows[0];

    if (
      !entry ||
      entry.code !== String(code).trim() ||
      Date.now() > Number(entry.expires_at)
    ) {
      return res.status(400).json({
        erro: 'Código inválido ou expirado. Reinicie o processo de recuperação.',
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE TaskFlowUsers SET "passwordUser" = $1 WHERE "emailUser" = $2;',
        [hashedPassword, normalizedEmail]
      );
      await client.query('DELETE FROM password_recovery_codes WHERE email_user = $1;', [
        normalizedEmail,
      ]);
      await client.query('COMMIT');
    } catch (txError) {
      await client.query('ROLLBACK');
      throw txError;
    } finally {
      client.release();
    }

    return res.status(200).json({
      mensagem: 'Senha redefinida com sucesso! Você já pode entrar com sua nova senha.',
    });
  } catch (error) {
    console.error('Erro ao redefinir a senha do usuário:', error);
    return res.status(500).json({
      erro: 'Erro interno ao atualizar a senha no banco de dados.',
    });
  }
};
