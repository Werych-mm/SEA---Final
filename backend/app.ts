import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import {
  hashPassword,
  isSafeMediaUrl,
  randomCode,
  sanitizeUser,
  signSessionToken,
  validatePasswordPolicy,
  verifyPassword,
  verifySessionToken,
} from './auth';
import { getAllowedCorsOrigins } from './config';
import { dbStorage } from './db';
import { getMailerStatus, sendVerificationEmail } from './mailer';
import {
  computeAutomaticEventStatus,
  isWithinAttendanceCodeWindow,
  parseCampusDateTimeMs,
  POSTER_TECH,
  validateAndComputeEventWorkload,
} from './seed';
import {
  DatabaseSchema,
  EventItem,
  EventStatus,
  EventType,
  NotificationItem,
  Registration,
  StoredUser,
  UserRole,
} from './types';

function getBearerUser(req: Request, db: DatabaseSchema): StoredUser | undefined {
  const authHeader = req.header('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return undefined;
  }
  const token = authHeader.slice(7).trim();
  const uid = verifySessionToken(token);
  if (!uid) return undefined;
  return db.users.find((u) => u.id === uid && !u.blocked);
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.header('origin');
  if (origin) {
    const cleanOrigin = origin.replace(/\/+$/, '');
    const allowed = getAllowedCorsOrigins();
    if (allowed.includes(cleanOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function syncEventStatuses(db: DatabaseSchema): boolean {
  let changed = false;
  const nowMs = Date.now();
  for (const evt of db.events) {
    const nextStatus = computeAutomaticEventStatus(evt, nowMs);
    if (evt.status !== nextStatus) {
      evt.status = nextStatus;
      changed = true;
    }
  }
  return changed;
}

function syncOrganizerMetadata(db: DatabaseSchema): boolean {
  let changed = false;
  const userById = new Map(db.users.map((u) => [u.id, u]));
  for (const evt of db.events) {
    const org = userById.get(evt.organizerId);
    if (!org) continue;
    if (evt.organizerName !== org.name) {
      evt.organizerName = org.name;
      changed = true;
    }
    if (evt.organizerRoleTitle !== org.roleTitle) {
      evt.organizerRoleTitle = org.roleTitle;
      changed = true;
    }
  }
  return changed;
}

function pruneNonCreatorEvents(db: DatabaseSchema): number {
  const userById = new Map(db.users.map((u) => [u.id, u]));
  const removedEventIds = new Set<string>();
  for (const evt of db.events) {
    const org = userById.get(evt.organizerId);
    if (org && org.role !== UserRole.Docente && org.role !== UserRole.Admin) {
      removedEventIds.add(evt.id);
    }
  }
  if (removedEventIds.size === 0) return 0;
  db.events = db.events.filter((evt) => !removedEventIds.has(evt.id));
  db.registrations = db.registrations.filter((reg) => !removedEventIds.has(reg.eventId));
  return removedEventIds.size;
}

export function createBackendApp(): express.Express {
  const app = express();
  app.use(corsMiddleware);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    const mailer = getMailerStatus();
    res.json({
      status: 'ok',
      database: dbStorage.mode,
      emailProvider: mailer.provider,
    });
  });

  // Bootstrap application data
  app.get('/api/bootstrap', async (req, res) => {
    try {
      let db = await dbStorage.read();
      const statusesDirty = syncEventStatuses(db);
      const organizersDirty = syncOrganizerMetadata(db);
      const prunedCount = pruneNonCreatorEvents(db);
      if (statusesDirty || organizersDirty || prunedCount > 0) {
        const synced = await dbStorage.transact((fresh) => {
          syncEventStatuses(fresh);
          syncOrganizerMetadata(fresh);
          pruneNonCreatorEvents(fresh);
          return fresh;
        });
        db = synced.result;
      }
      const currentUser = getBearerUser(req, db);
      if (!currentUser) {
        res.json({
          user: null,
          users: [],
          events: [],
          registrations: [],
          notifications: [],
        });
        return;
      }

      const canSeeAllUsers =
        currentUser.role === UserRole.Admin || currentUser.role === UserRole.Docente;
      const sanitizeWithPrivacy = (u: StoredUser) => {
        const clean = sanitizeUser(u);
        if (u.id !== currentUser.id) {
          return { ...clean, followers: [] };
        }
        return clean;
      };

      const visibleUsers = canSeeAllUsers
        ? db.users.map(sanitizeWithPrivacy)
        : db.users
            .filter(
              (u) =>
                u.id === currentUser.id ||
                u.role === UserRole.Docente ||
                u.role === UserRole.Admin
            )
            .map(sanitizeWithPrivacy);

      res.json({
        user: sanitizeUser(currentUser),
        users: visibleUsers,
        events: db.events,
        registrations: db.registrations,
        notifications: db.notifications,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro interno do servidor.';
      res.status(500).json({ error: msg });
    }
  });

  // Login (Admin enters via Docente selector with admin@gmail.com / 1989)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const db = await dbStorage.read();
      const { identifier, password, expectedRole } = req.body as {
        identifier: string;
        password: string;
        expectedRole?: UserRole;
      };
      const normalized = (identifier || '').trim().toLowerCase();
      const user = normalized
        ? db.users.find(
            (u) =>
              u.email.toLowerCase() === normalized ||
              (Boolean(u.matriculaOrCpf) && u.matriculaOrCpf!.toLowerCase() === normalized)
          )
        : undefined;

      if (!user || !verifyPassword(password || '', user.password)) {
        res.status(401).json({
          error: 'Credenciais inválidas. Verifique seus dados de acesso e senha.',
        });
        return;
      }

      if (user.blocked) {
        res.status(403).json({
          error: 'Esta conta está suspensa pela administração do SEA.',
        });
        return;
      }

      const roleMatches =
        !expectedRole ||
        user.role === expectedRole ||
        (user.role === UserRole.Admin && expectedRole === UserRole.Docente);

      if (!roleMatches) {
        const roleDisplay =
          user.role === UserRole.Docente
            ? 'Servidor'
            : user.role === UserRole.Estudante
              ? 'Estudante'
              : user.role === UserRole.Admin
                ? 'Admin'
                : 'Participante externo';
        res.status(403).json({
          error: `Esta conta pertence ao perfil "${roleDisplay}". Selecione o perfil correspondente ou entre com outro e-mail.`,
        });
        return;
      }

      const token = signSessionToken(user.id);
      res.json({ user: sanitizeUser(user), token });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao autenticar.';
      res.status(500).json({ error: msg });
    }
  });

  // Multi-step registration: sends verification code to user's email
  app.post('/api/auth/register', async (req, res) => {
    try {
      const {
        name,
        email,
        password,
        matriculaOrCpf,
        role,
        roleTitle,
        bio,
        avatarUrl,
      } = req.body as Partial<StoredUser>;

      if (!name || !email || !password || !role) {
        res.status(400).json({ error: 'Preencha todos os campos obrigatórios.' });
        return;
      }

      if (role === UserRole.Admin) {
        res.status(403).json({ error: 'Não é permitido cadastrar conta administrativa por esta rota.' });
        return;
      }

      if (/\d/.test(name)) {
        res.status(400).json({ error: 'O nome de usuário não pode conter números.' });
        return;
      }

      const cleanDoc = (matriculaOrCpf || '').trim();
      if (role === UserRole.Docente || role === UserRole.Estudante) {
        if (!cleanDoc || !/^\d+$/.test(cleanDoc)) {
          res.status(400).json({
            error:
              role === UserRole.Docente
                ? 'O SIAPE deve conter apenas números.'
                : 'A matrícula deve conter apenas números.',
          });
          return;
        }
      }

      const emailLower = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
        res.status(400).json({ error: 'Informe um endereço de e-mail válido.' });
        return;
      }

      if (avatarUrl && !isSafeMediaUrl(avatarUrl)) {
        res.status(400).json({ error: 'Formato de imagem inválido.' });
        return;
      }

      const code = String(crypto.randomInt(10000, 100000));
      const newUser: StoredUser = {
        id: `usr-${Date.now()}`,
        name: name.trim(),
        email: email.trim(),
        password: hashPassword(password),
        matriculaOrCpf: cleanDoc,
        role,
        roleTitle:
          (roleTitle || '').trim() ||
          (role === UserRole.Docente
            ? 'Servidor — IFCE Campus Cedro'
            : role === UserRole.Estudante
              ? 'Estudante — IFCE Campus Cedro'
              : 'Participante externo'),
        bio: (bio || '').trim() || 'Membro da comunidade acadêmica do SEA IFCE.',
        avatarUrl,
        blocked: false,
        followers: [],
        following: [],
        showCreatedEventsOnProfile: true,
        notificationPrefs: {
          receiveNotifications: true,
          eventCreated: true,
          eventReminder: true,
        },
      };

      await dbStorage.transact((db) => {
        if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
          throw new HttpError(409, 'Já existe uma conta cadastrada com este e-mail.');
        }
        db.pendingVerifications[emailLower] = {
          code,
          user: newUser,
          expiresAt: Date.now() + 15 * 60 * 1000,
          attempts: 0,
        };
      });

      const delivery = await sendVerificationEmail({
        to: newUser.email,
        userName: newUser.name,
        code,
        purpose: 'register',
      });

      res.json({
        verificationRequired: true,
        email: newUser.email,
        emailSent: delivery.emailSent,
        ...(delivery.emailSent ? {} : { demoCode: code }),
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao registrar conta.';
      res.status(500).json({ error: msg });
    }
  });

  // Resend registration verification code
  app.post('/api/auth/resend-verification', async (req, res) => {
    try {
      const { email } = req.body as { email?: string };
      const emailLower = (email || '').trim().toLowerCase();
      const code = String(crypto.randomInt(10000, 100000));

      const { result: pendingUser } = await dbStorage.transact((db) => {
        const pending = db.pendingVerifications[emailLower];
        if (!pending) {
          throw new HttpError(404, 'Solicitação de verificação não encontrada.');
        }
        pending.code = code;
        pending.expiresAt = Date.now() + 15 * 60 * 1000;
        pending.attempts = 0;
        return pending.user;
      });

      const delivery = await sendVerificationEmail({
        to: pendingUser.email,
        userName: pendingUser.name,
        code,
        purpose: 'register',
      });

      res.json({
        email: pendingUser.email,
        emailSent: delivery.emailSent,
        ...(delivery.emailSent ? {} : { demoCode: code }),
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao reenviar verificação.';
      res.status(500).json({ error: msg });
    }
  });

  // Verify 5-digit code and finalize registration
  app.post('/api/auth/verify', async (req, res) => {
    try {
      const { email, code } = req.body as { email: string; code: string };
      const emailLower = (email || '').trim().toLowerCase();

      const { result } = await dbStorage.transact((db) => {
        const pending = db.pendingVerifications[emailLower];
        if (!pending) {
          throw new HttpError(404, 'Solicitação de verificação não encontrada.');
        }
        if (pending.expiresAt && Date.now() > pending.expiresAt) {
          throw new HttpError(400, 'O código expirou. Clique em "Reenviar" para obter um novo.');
        }
        if ((pending.attempts || 0) >= 5) {
          throw new HttpError(429, 'Muitas tentativas inválidas. Solicite um novo código.');
        }
        if (pending.code !== (code || '').trim()) {
          pending.attempts = (pending.attempts || 0) + 1;
          return { ok: false as const };
        }

        db.users.push(pending.user);
        delete db.pendingVerifications[emailLower];
        const token = signSessionToken(pending.user.id);
        return { ok: true as const, user: sanitizeUser(pending.user), token };
      });

      if (!result.ok) {
        res.status(400).json({ error: 'Código de verificação inválido. Tente novamente.' });
        return;
      }

      res.json({ user: result.user, token: result.token });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao verificar código.';
      res.status(500).json({ error: msg });
    }
  });

  // Step 1 of secure email change
  app.post('/api/auth/request-email-change', async (req, res) => {
    try {
      const { currentPassword, newEmail } = req.body as {
        currentPassword?: string;
        newEmail?: string;
      };
      const trimmedEmail = (newEmail || '').trim();
      const lowerNew = trimmedEmail.toLowerCase();
      const code = String(crypto.randomInt(10000, 100000));

      const { result: userInfo } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        if (!currentPassword || !verifyPassword(currentPassword, authUser.password)) {
          throw new HttpError(401, 'Senha atual incorreta. Verifique para continuar.');
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lowerNew)) {
          throw new HttpError(400, 'Informe um novo endereço de e-mail válido.');
        }
        if (lowerNew === authUser.email.toLowerCase()) {
          throw new HttpError(400, 'O novo e-mail deve ser diferente do e-mail atual.');
        }
        if (db.users.some((u) => u.id !== authUser.id && u.email.toLowerCase() === lowerNew)) {
          throw new HttpError(409, 'Este e-mail já está em uso por outra conta.');
        }

        db.pendingEmailChanges = db.pendingEmailChanges || {};
        db.pendingEmailChanges[authUser.id] = {
          code,
          newEmail: trimmedEmail,
          expiresAt: Date.now() + 15 * 60 * 1000,
          attempts: 0,
        };
        return { name: authUser.name };
      });

      const delivery = await sendVerificationEmail({
        to: trimmedEmail,
        userName: userInfo.name,
        code,
        purpose: 'email-change',
      });

      res.json({
        verificationRequired: true,
        newEmail: trimmedEmail,
        emailSent: delivery.emailSent,
        ...(delivery.emailSent ? {} : { demoCode: code }),
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao solicitar alteração de e-mail.';
      res.status(500).json({ error: msg });
    }
  });

  // Step 2 of secure email change
  app.post('/api/auth/confirm-email-change', async (req, res) => {
    try {
      const { code } = req.body as { code?: string };

      const { result } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const pending = db.pendingEmailChanges?.[authUser.id];
        if (!pending) {
          throw new HttpError(404, 'Nenhuma solicitação de alteração de e-mail pendente.');
        }
        if (Date.now() > pending.expiresAt) {
          delete db.pendingEmailChanges[authUser.id];
          return {
            status: 400 as const,
            error: 'Código expirado. Solicite uma nova alteração de e-mail.',
          };
        }
        if (pending.attempts >= 5) {
          delete db.pendingEmailChanges[authUser.id];
          return {
            status: 429 as const,
            error: 'Limite de tentativas excedido. Inicie a alteração novamente.',
          };
        }
        if (pending.code !== (code || '').trim()) {
          pending.attempts += 1;
          return { status: 400 as const, error: 'Código de confirmação inválido.' };
        }

        const lowerNew = pending.newEmail.toLowerCase();
        if (db.users.some((u) => u.id !== authUser.id && u.email.toLowerCase() === lowerNew)) {
          throw new HttpError(409, 'Este e-mail já foi cadastrado em outra conta.');
        }

        authUser.email = pending.newEmail;
        delete db.pendingEmailChanges[authUser.id];
        return { status: 200 as const, user: sanitizeUser(authUser) };
      });

      if (result.status !== 200) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ user: result.user });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao confirmar e-mail.';
      res.status(500).json({ error: msg });
    }
  });

  // Secure password change
  app.post('/api/auth/change-password', async (req, res) => {
    try {
      const { currentPassword, newPassword, confirmPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
        confirmPassword?: string;
      };

      const { result } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        if (!currentPassword || !verifyPassword(currentPassword, authUser.password)) {
          throw new HttpError(401, 'A senha atual informada está incorreta.');
        }
        if (!newPassword || newPassword !== confirmPassword) {
          throw new HttpError(400, 'A nova senha e a confirmação não coincidem.');
        }
        if (currentPassword === newPassword) {
          throw new HttpError(400, 'A nova senha deve ser diferente da senha atual.');
        }
        const policyErr = validatePasswordPolicy(newPassword);
        if (policyErr) {
          throw new HttpError(400, policyErr);
        }

        authUser.password = hashPassword(newPassword);
        const token = signSessionToken(authUser.id);
        return { user: sanitizeUser(authUser), token };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao alterar senha.';
      res.status(500).json({ error: msg });
    }
  });

  // Update profile / account / notification settings / admin moderation
  app.put('/api/users/:id', async (req, res) => {
    try {
      const updates = req.body as Partial<StoredUser>;
      const targetId = req.params.id;

      const { result } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const isAdmin = authUser.role === UserRole.Admin;
        const isManagingOtherAsAdmin = isAdmin && authUser.id !== targetId;
        if (authUser.id !== targetId && !isAdmin) {
          throw new HttpError(403, 'Sem permissão para editar este usuário.');
        }

        const user = db.users.find((u) => u.id === targetId);
        if (!user) {
          throw new HttpError(404, 'Usuário não encontrado.');
        }

        const {
          name,
          roleTitle,
          bio,
          email,
          password,
          role,
          matriculaOrCpf,
          blocked,
          avatarUrl,
          showCreatedEventsOnProfile,
          notificationPrefs,
        } = updates;

        if (name !== undefined) {
          if (!name.trim() || /\d/.test(name)) {
            throw new HttpError(400, 'O nome de usuário não pode conter números.');
          }
          user.name = name.trim();
        }
        if (role !== undefined && role !== user.role) {
          if (!isAdmin) {
            throw new HttpError(
              403,
              'Apenas administradores podem alterar o tipo de perfil de um usuário.'
            );
          }
          user.role = role;
        }
        if (email !== undefined && email.trim().toLowerCase() !== user.email.toLowerCase()) {
          if (!isManagingOtherAsAdmin) {
            throw new HttpError(
              400,
              'Para alterar seu e-mail, utilize o fluxo com confirmação de senha e código.'
            );
          }
          const nextEmail = email.trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
            throw new HttpError(400, 'Informe um e-mail válido.');
          }
          if (
            db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === nextEmail.toLowerCase())
          ) {
            throw new HttpError(409, 'Já existe uma conta utilizando este e-mail.');
          }
          user.email = nextEmail;
        }
        if (password && password.trim().length > 0) {
          if (!isManagingOtherAsAdmin) {
            throw new HttpError(
              400,
              'Para alterar sua senha, confirme a senha atual no procedimento de segurança.'
            );
          }
          const policyErr = validatePasswordPolicy(password.trim());
          if (policyErr) {
            throw new HttpError(400, policyErr);
          }
          user.password = hashPassword(password.trim());
        }
        if (roleTitle !== undefined) user.roleTitle = roleTitle.trim();
        if (bio !== undefined) user.bio = bio;
        if (matriculaOrCpf !== undefined) {
          const targetRole = user.role;
          const cleanDocUpdate = matriculaOrCpf.trim();
          if (
            (targetRole === UserRole.Docente || targetRole === UserRole.Estudante) &&
            cleanDocUpdate &&
            !/^\d+$/.test(cleanDocUpdate)
          ) {
            throw new HttpError(400, 'SIAPE e Matrícula devem conter apenas números.');
          }
          user.matriculaOrCpf = cleanDocUpdate;
        }
        if (blocked !== undefined && isAdmin) {
          if (user.id === authUser.id && blocked) {
            throw new HttpError(400, 'Não é possível bloquear sua própria conta.');
          }
          user.blocked = Boolean(blocked);
        }
        if (avatarUrl !== undefined) {
          if (avatarUrl && !isSafeMediaUrl(avatarUrl)) {
            throw new HttpError(400, 'Formato de imagem inválido.');
          }
          user.avatarUrl = avatarUrl;
        }
        if (showCreatedEventsOnProfile !== undefined) {
          user.showCreatedEventsOnProfile = showCreatedEventsOnProfile;
        }
        if (notificationPrefs !== undefined) {
          user.notificationPrefs = { ...user.notificationPrefs, ...notificationPrefs };
        }

        const removedEventsCount = pruneNonCreatorEvents(db);
        syncOrganizerMetadata(db);

        return { user: sanitizeUser(user), removedEventsCount };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar usuário.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/users/:id', async (req, res) => {
    try {
      const targetId = req.params.id;
      const adminAction = req.query.adminAction === 'true';

      await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const isAdmin = authUser.role === UserRole.Admin;
        if (authUser.id !== targetId && !isAdmin) {
          throw new HttpError(403, 'Sem permissão para excluir este usuário.');
        }
        if (isAdmin && authUser.id === targetId && adminAction) {
          throw new HttpError(400, 'Não é possível excluir a conta administrativa ativa por aqui.');
        }
        const idx = db.users.findIndex((u) => u.id === targetId);
        if (idx === -1) {
          throw new HttpError(404, 'Usuário não encontrado.');
        }
        db.users.splice(idx, 1);
        db.registrations = db.registrations.filter((r) => r.userId !== targetId);
      });

      res.json({ deleted: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao excluir usuário.';
      res.status(500).json({ error: msg });
    }
  });

  // Follow / unfollow organizer
  app.post('/api/users/:id/follow', async (req, res) => {
    try {
      const targetId = req.params.id;
      const { result } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const target = db.users.find((u) => u.id === targetId);
        if (!target) {
          throw new HttpError(404, 'Usuário não encontrado.');
        }
        if (target.id === authUser.id) {
          throw new HttpError(400, 'Não é possível seguir o próprio perfil.');
        }
        if (target.role !== UserRole.Docente && target.role !== UserRole.Admin) {
          throw new HttpError(
            403,
            'Apenas servidores e administradores podem ser seguidos.'
          );
        }

        const followerId = authUser.id;
        const isFollowing = target.followers.includes(followerId);
        if (isFollowing) {
          target.followers = target.followers.filter((id) => id !== followerId);
          authUser.following = authUser.following.filter((id) => id !== target.id);
        } else {
          target.followers.push(followerId);
          authUser.following.push(target.id);
        }

        return {
          following: !isFollowing,
          target: sanitizeUser(target),
          follower: sanitizeUser(authUser),
        };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar seguidor.';
      res.status(500).json({ error: msg });
    }
  });

  // Create event
  app.post('/api/events', async (req, res) => {
    try {
      const body = req.body as Partial<EventItem>;
      const { result: newEvent } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        if (authUser.role !== UserRole.Docente && authUser.role !== UserRole.Admin) {
          throw new HttpError(403, 'Apenas servidores e administradores podem criar eventos.');
        }

        const startDate = body.startDate || '2026-12-01';
        const endDate = body.endDate || startDate;
        const startTime = body.startTime || '08:00';
        const endTime = body.endTime || '12:00';

        const mainValidation = validateAndComputeEventWorkload({
          startDate,
          endDate,
          startTime,
          endTime,
          requireFutureStart: true,
        });
        if (mainValidation.error) {
          throw new HttpError(400, mainValidation.error);
        }

        const subeventsList = Array.isArray(body.subevents) ? body.subevents : [];
        const normalizedSubevents = [];
        for (const sub of subeventsList) {
          const subValidation = validateAndComputeEventWorkload({
            startDate: sub.startDate || startDate,
            endDate: sub.endDate || sub.startDate || endDate,
            startTime: sub.startTime || '14:00',
            endTime: sub.endTime || '17:00',
            requireFutureStart: true,
          });
          if (subValidation.error) {
            throw new HttpError(400, `Subevento "${sub.title}": ${subValidation.error}`);
          }
          normalizedSubevents.push({
            ...sub,
            workloadHours:
              Number(sub.workloadHours) > 0
                ? Number(sub.workloadHours)
                : subValidation.computedHours,
          });
        }

        const computedStatus = computeAutomaticEventStatus({
          startDate,
          endDate,
          startTime,
          endTime,
          status: EventStatus.EmBreve,
        });

        const created: EventItem = {
          id: `evt-${Date.now()}`,
          organizerId: authUser.id,
          organizerName: authUser.name,
          organizerRoleTitle: authUser.roleTitle,
          title: body.title?.trim() || 'Novo Evento Acadêmico',
          description: body.description?.trim() || 'Evento acadêmico do IFCE Campus Cedro.',
          bannerUrl: body.bannerUrl || POSTER_TECH,
          location: body.location?.trim() || 'Auditório Principal',
          startDate,
          endDate,
          startTime,
          endTime,
          maxSlots: Number(body.maxSlots) || 50,
          registeredCount: 0,
          eventType: body.eventType || EventType.Palestra,
          status: computedStatus,
          institutionalOnly: Boolean(body.institutionalOnly),
          generateCertificate: body.generateCertificate !== false,
          workloadHours:
            Number(body.workloadHours) > 0
              ? Number(body.workloadHours)
              : mainValidation.computedHours,
          eventCode: null,
          subevents: normalizedSubevents,
          createdAt: new Date().toISOString(),
        };

        db.events.unshift(created);
        db.notifications.unshift({
          id: `not-${Date.now()}`,
          category: 'Eventos',
          senderName: authUser.name,
          senderRole: authUser.roleTitle,
          title: 'Novo evento publicado',
          message: `O evento "${created.title}" já está aberto para inscrições.`,
          timestamp: 'Agora mesmo',
          read: false,
          type: 'info',
        });

        return created;
      });

      res.status(201).json({ event: newEvent });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao criar evento.';
      res.status(500).json({ error: msg });
    }
  });

  // Update event
  app.put('/api/events/:id', async (req, res) => {
    try {
      const eventId = req.params.id;
      const { id: _ignoreId, organizerId: _ignoreOrg, ...allowedUpdates } =
        req.body as Partial<EventItem>;

      const { result: evt } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const found = db.events.find((e) => e.id === eventId);
        if (!found) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        if (authUser.role !== UserRole.Admin && found.organizerId !== authUser.id) {
          throw new HttpError(403, 'Sem permissão para editar este evento.');
        }

        const nextStartDate = allowedUpdates.startDate ?? found.startDate;
        const nextEndDate = allowedUpdates.endDate ?? found.endDate;
        const nextStartTime = allowedUpdates.startTime ?? found.startTime;
        const nextEndTime = allowedUpdates.endTime ?? found.endTime;
        const startScheduleChanged =
          nextStartDate !== found.startDate || nextStartTime !== found.startTime;

        const validation = validateAndComputeEventWorkload({
          startDate: nextStartDate,
          endDate: nextEndDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          requireFutureStart: startScheduleChanged,
        });
        if (validation.error) {
          throw new HttpError(400, validation.error);
        }

        if (Array.isArray(allowedUpdates.subevents)) {
          const existingById = new Map(found.subevents.map((s) => [s.id, s]));
          const normalizedSubs = [];
          for (const sub of allowedUpdates.subevents) {
            const prevSub = existingById.get(sub.id);
            const subStartDate = sub.startDate || nextStartDate;
            const subEndDate = sub.endDate || sub.startDate || nextEndDate;
            const subStartTime = sub.startTime || '14:00';
            const subEndTime = sub.endTime || '17:00';
            const subChangedStart =
              !prevSub ||
              subStartDate !== prevSub.startDate ||
              subStartTime !== prevSub.startTime;

            const subVal = validateAndComputeEventWorkload({
              startDate: subStartDate,
              endDate: subEndDate,
              startTime: subStartTime,
              endTime: subEndTime,
              requireFutureStart: subChangedStart,
            });
            if (subVal.error) {
              throw new HttpError(400, `Subevento "${sub.title}": ${subVal.error}`);
            }
            normalizedSubs.push({
              ...sub,
              startDate: subStartDate,
              endDate: subEndDate,
              startTime: subStartTime,
              endTime: subEndTime,
              registeredCount: prevSub ? prevSub.registeredCount : Number(sub.registeredCount) || 0,
              eventCode: prevSub ? prevSub.eventCode ?? null : sub.eventCode ?? null,
              workloadHours:
                Number(sub.workloadHours) > 0 ? Number(sub.workloadHours) : subVal.computedHours,
            });
          }
          allowedUpdates.subevents = normalizedSubs;
        }

        Object.assign(found, allowedUpdates);
        found.status = computeAutomaticEventStatus(found);
        return found;
      });

      res.json({ event: evt });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar evento.';
      res.status(500).json({ error: msg });
    }
  });

  // Send announcement for event
  app.post('/api/events/:id/announce', async (req, res) => {
    try {
      const eventId = req.params.id;
      const { message } = req.body as { message?: string };

      const { result: notification } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const evt = db.events.find((e) => e.id === eventId);
        if (!evt) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        if (authUser.role !== UserRole.Admin && evt.organizerId !== authUser.id) {
          throw new HttpError(403, 'Sem permissão para enviar avisos deste evento.');
        }
        if (!message || !message.trim()) {
          throw new HttpError(400, 'Escreva a mensagem do aviso.');
        }

        const item: NotificationItem = {
          id: `not-${Date.now()}`,
          category: 'Docentes',
          senderName: authUser.name,
          senderRole: authUser.role === UserRole.Admin ? 'Admin' : 'Servidor',
          title: evt.title,
          message: message.trim(),
          timestamp: 'Agora mesmo',
          read: false,
          type: 'info',
        };
        db.notifications.unshift(item);
        return item;
      });

      res.status(201).json({ notification });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao enviar aviso.';
      res.status(500).json({ error: msg });
    }
  });

  // Delete or Cancel event
  app.delete('/api/events/:id', async (req, res) => {
    try {
      const eventId = req.params.id;
      const isHard = req.query.hard === 'true';

      const { result } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const idx = db.events.findIndex((e) => e.id === eventId);
        if (idx === -1) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        const evt = db.events[idx];
        if (authUser.role !== UserRole.Admin && evt.organizerId !== authUser.id) {
          throw new HttpError(403, 'Sem permissão para remover este evento.');
        }

        if (isHard) {
          db.events.splice(idx, 1);
          db.registrations = db.registrations.filter((r) => r.eventId !== evt.id);
          return { deleted: true as const };
        }

        evt.status = EventStatus.Cancelado;
        db.notifications.unshift({
          id: `not-${Date.now()}`,
          category: 'Eventos',
          senderName: authUser.name,
          title: 'Evento cancelado',
          message: `O evento "${evt.title}" foi cancelado.`,
          timestamp: 'Agora mesmo',
          read: false,
          type: 'alert',
        });
        return { event: evt };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao remover evento.';
      res.status(500).json({ error: msg });
    }
  });

  // Generate check-in attendance code (event or subevent, allowed once started and up to 24h after end)
  app.post('/api/events/:id/generate-code', async (req, res) => {
    try {
      const eventId = req.params.id;
      const { subeventId } = (req.body || {}) as { subeventId?: string };
      const { result } = await dbStorage.transact((db) => {
        syncEventStatuses(db);
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const found = db.events.find((e) => e.id === eventId);
        if (!found) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        if (authUser.role !== UserRole.Admin && found.organizerId !== authUser.id) {
          throw new HttpError(403, 'Sem permissão para gerar código deste evento.');
        }

        if (subeventId) {
          const sub = found.subevents.find((s) => s.id === subeventId);
          if (!sub) {
            throw new HttpError(404, 'Subevento não encontrado.');
          }
          const subCheck = isWithinAttendanceCodeWindow({
            startDate: sub.startDate,
            endDate: sub.endDate,
            startTime: sub.startTime,
            endTime: sub.endTime,
            status: found.status === EventStatus.Cancelado ? EventStatus.Cancelado : undefined,
          });
          if (!subCheck.allowed) {
            if (subCheck.reason === 'cancelled') {
              throw new HttpError(400, 'Não é possível gerar código para um evento cancelado.');
            }
            if (subCheck.reason === 'not_started') {
              throw new HttpError(
                400,
                'O código de presença só pode ser gerado após o início do subevento.'
              );
            }
            throw new HttpError(
              400,
              'O prazo de 24 horas após o término do subevento para gerar o código já encerrou.'
            );
          }
          if (!sub.eventCode) {
            sub.eventCode = randomCode(5);
          }
          return { event: found, generatedCode: sub.eventCode };
        }

        const windowCheck = isWithinAttendanceCodeWindow(found);
        if (!windowCheck.allowed) {
          if (windowCheck.reason === 'cancelled') {
            throw new HttpError(400, 'Não é possível gerar código para um evento cancelado.');
          }
          if (windowCheck.reason === 'not_started') {
            throw new HttpError(400, 'O código de presença só pode ser gerado após o início do evento.');
          }
          throw new HttpError(
            400,
            'O prazo de 24 horas após o término do evento para gerar o código já encerrou.'
          );
        }
        if (!found.eventCode) {
          found.eventCode = randomCode(5);
        }
        return { event: found, generatedCode: found.eventCode };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao gerar código.';
      res.status(500).json({ error: msg });
    }
  });

  // Register in event (or subevent)
  app.post('/api/events/:id/register', async (req, res) => {
    try {
      const eventId = req.params.id;
      const { subeventId } = req.body as { subeventId?: string };

      const { result } = await dbStorage.transact((db) => {
        syncEventStatuses(db);
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const evt = db.events.find((e) => e.id === eventId);
        if (!evt) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        if (evt.status === EventStatus.Cancelado || evt.status === EventStatus.Finalizado) {
          throw new HttpError(400, 'As inscrições para este evento já foram encerradas.');
        }

        if (evt.institutionalOnly && authUser.role === UserRole.Externo) {
          throw new HttpError(
            403,
            'Este evento é exclusivo para estudantes e servidores cadastrados no IFCE.'
          );
        }

        const existing = db.registrations.find(
          (r) =>
            r.eventId === evt.id &&
            r.userId === authUser.id &&
            (r.subeventId || undefined) === (subeventId || undefined)
        );
        if (existing) {
          if (existing.status === 'cancelado') {
            throw new HttpError(
              403,
              subeventId
                ? 'Você já removeu seu cadastro deste subevento e não é permitido se inscrever novamente.'
                : 'Você já removeu seu cadastro deste evento e não é permitido se inscrever novamente.'
            );
          }
          throw new HttpError(409, 'Você já possui inscrição ativa neste evento.');
        }

        if (subeventId) {
          const sub = evt.subevents.find((s) => s.id === subeventId);
          if (!sub) {
            throw new HttpError(404, 'Subevento não encontrado.');
          }
          if (sub.institutionalOnly && authUser.role === UserRole.Externo) {
            throw new HttpError(
              403,
              'Este subevento é exclusivo para estudantes e servidores cadastrados no IFCE.'
            );
          }
          if (sub.registeredCount >= sub.maxSlots) {
            throw new HttpError(400, 'Não há mais vagas disponíveis para este subevento.');
          }
          sub.registeredCount += 1;
        } else {
          if (evt.registeredCount >= evt.maxSlots) {
            throw new HttpError(400, 'Não há mais vagas disponíveis para este evento.');
          }
          evt.registeredCount += 1;
        }

        const reg: Registration = {
          id: `reg-${Date.now()}`,
          eventId: evt.id,
          subeventId,
          userId: authUser.id,
          status: 'cadastrado',
          registeredAt: new Date().toISOString(),
        };
        db.registrations.unshift(reg);
        return { registration: reg, event: evt };
      });

      res.status(201).json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao concluir inscrição.';
      res.status(500).json({ error: msg });
    }
  });

  // Unregister from event
  app.delete('/api/events/:id/register', async (req, res) => {
    try {
      const eventId = req.params.id;
      const subeventId = req.query.subeventId as string | undefined;

      const { result } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const evt = db.events.find((e) => e.id === eventId);
        if (!evt) {
          throw new HttpError(404, 'Inscrição não encontrada.');
        }
        const idx = db.registrations.findIndex(
          (r) =>
            r.eventId === evt.id &&
            r.userId === authUser.id &&
            (r.subeventId || undefined) === (subeventId || undefined) &&
            r.status !== 'cancelado'
        );
        if (idx === -1) {
          throw new HttpError(404, 'Inscrição ativa não encontrada.');
        }
        const foundReg = db.registrations[idx];
        foundReg.status = 'cancelado';
        foundReg.checkedInCode = undefined;
        foundReg.checkedInAt = undefined;
        foundReg.certificateCode = undefined;
        if (subeventId) {
          const sub = evt.subevents.find((s) => s.id === subeventId);
          if (sub && sub.registeredCount > 0) sub.registeredCount -= 1;
        } else if (evt.registeredCount > 0) {
          evt.registeredCount -= 1;
        }
        return { removed: true, registration: foundReg, event: evt };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao remover inscrição.';
      res.status(500).json({ error: msg });
    }
  });

  // Participant validates attendance using event code
  app.post('/api/registrations/:id/checkin', async (req, res) => {
    try {
      const registrationId = req.params.id;
      const { code } = req.body as { code: string };

      const { result: reg } = await dbStorage.transact((db) => {
        syncEventStatuses(db);
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const foundReg = db.registrations.find((r) => r.id === registrationId);
        if (!foundReg) {
          throw new HttpError(404, 'Inscrição não encontrada.');
        }
        if (foundReg.status === 'cancelado') {
          throw new HttpError(400, 'Esta inscrição foi removida e não pode ser validada.');
        }
        if (foundReg.userId !== authUser.id && authUser.role !== UserRole.Admin) {
          throw new HttpError(403, 'Sem permissão para validar esta inscrição.');
        }
        const evt = db.events.find((e) => e.id === foundReg.eventId);
        if (!evt) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        const sub = foundReg.subeventId
          ? evt.subevents.find((s) => s.id === foundReg.subeventId)
          : undefined;
        const scheduleTarget = sub
          ? {
              startDate: sub.startDate,
              endDate: sub.endDate,
              startTime: sub.startTime,
              endTime: sub.endTime,
              status: evt.status === EventStatus.Cancelado ? EventStatus.Cancelado : undefined,
            }
          : evt;
        const windowCheck = isWithinAttendanceCodeWindow(scheduleTarget);
        if (!windowCheck.allowed) {
          if (windowCheck.reason === 'cancelled') {
            throw new HttpError(400, 'Este evento foi cancelado.');
          }
          if (windowCheck.reason === 'not_started') {
            throw new HttpError(400, 'O evento ainda não foi iniciado para validação de presença.');
          }
          throw new HttpError(
            400,
            'O prazo de 24 horas após o término do evento para validar presença já encerrou.'
          );
        }

        const expectedCode = (sub?.eventCode || evt.eventCode || '').trim();
        const cleanCode = (code || '').trim().toUpperCase();
        if (!expectedCode) {
          throw new HttpError(
            400,
            'O organizador ainda não liberou o código de presença para este evento.'
          );
        }
        if (cleanCode !== expectedCode.toUpperCase()) {
          throw new HttpError(400, 'Código de presença incorreto. Confira com o organizador.');
        }

        foundReg.status = 'presente';
        foundReg.checkedInCode = expectedCode;
        foundReg.checkedInAt = new Date().toISOString();
        foundReg.certificateCode = `SEA-IFCE-2026-${expectedCode}-${crypto.randomInt(1000, 10000)}`;
        return foundReg;
      });

      res.json({ registration: reg });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao validar presença.';
      res.status(500).json({ error: msg });
    }
  });

  // Organizer or Admin toggles attendee presence directly (main event or subevent)
  app.post('/api/registrations/:id/toggle-presence', async (req, res) => {
    try {
      const registrationId = req.params.id;

      const { result } = await dbStorage.transact((db) => {
        syncEventStatuses(db);
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        const reg = db.registrations.find((r) => r.id === registrationId);
        if (!reg) {
          throw new HttpError(404, 'Inscrição não encontrada.');
        }
        if (reg.status === 'cancelado') {
          throw new HttpError(400, 'Esta inscrição foi removida pelo participante.');
        }
        const evt = db.events.find((e) => e.id === reg.eventId);
        if (!evt) {
          throw new HttpError(404, 'Evento não encontrado.');
        }
        if (authUser.role !== UserRole.Admin && evt.organizerId !== authUser.id) {
          throw new HttpError(403, 'Sem permissão para alterar presença neste evento.');
        }
        if (evt.status === EventStatus.Cancelado) {
          throw new HttpError(400, 'Não é possível alterar presença de um evento cancelado.');
        }

        const sub = reg.subeventId
          ? evt.subevents.find((s) => s.id === reg.subeventId)
          : undefined;
        const subStartMs = sub ? parseCampusDateTimeMs(sub.startDate, sub.startTime) : null;
        const subHasStarted = subStartMs !== null && Date.now() >= subStartMs;

        if (sub) {
          if (subStartMs !== null && !subHasStarted && evt.status === EventStatus.EmBreve) {
            throw new HttpError(400, 'A presença só pode ser marcada após o início do subevento.');
          }
        } else if (evt.status === EventStatus.EmBreve) {
          throw new HttpError(400, 'A presença só pode ser marcada após o início do evento.');
        }

        if (reg.status === 'presente') {
          reg.status = 'cadastrado';
          reg.checkedInCode = undefined;
          reg.checkedInAt = undefined;
          reg.certificateCode = undefined;
        } else if (sub) {
          const withinSubWindow = isWithinAttendanceCodeWindow({
            startDate: sub.startDate,
            endDate: sub.endDate,
            startTime: sub.startTime,
            endTime: sub.endTime,
          }).allowed;
          const code =
            sub.eventCode ||
            evt.eventCode ||
            (withinSubWindow ? randomCode(5) : 'MANUAL');
          if (withinSubWindow && !sub.eventCode) {
            sub.eventCode = code;
          }
          reg.status = 'presente';
          reg.checkedInCode = code;
          reg.checkedInAt = new Date().toISOString();
          reg.certificateCode = `SEA-IFCE-2026-${code}-${crypto.randomInt(1000, 10000)}`;
        } else {
          const withinWindow = isWithinAttendanceCodeWindow(evt).allowed;
          const code =
            evt.eventCode ||
            (withinWindow ? randomCode(5) : 'MANUAL');
          if (withinWindow && !evt.eventCode) {
            evt.eventCode = code;
          }
          reg.status = 'presente';
          reg.checkedInCode = code;
          reg.checkedInAt = new Date().toISOString();
          reg.certificateCode = `SEA-IFCE-2026-${code}-${crypto.randomInt(1000, 10000)}`;
        }
        return { registration: reg, event: evt };
      });

      res.json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar presença.';
      res.status(500).json({ error: msg });
    }
  });

  // Mark notifications read
  app.post('/api/notifications/read', async (req, res) => {
    try {
      const { result: notifications } = await dbStorage.transact((db) => {
        const authUser = getBearerUser(req, db);
        if (!authUser) {
          throw new HttpError(401, 'Autenticação necessária.');
        }
        db.notifications.forEach((n) => {
          n.read = true;
        });
        return db.notifications;
      });

      res.json({ notifications });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao marcar notificações.';
      res.status(500).json({ error: msg });
    }
  });

  return app;
}
