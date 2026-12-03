import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool, PoolClient } from 'pg';
import { hashPassword } from './auth';
import { getDatabaseSslConfig, getDatabaseUrl, hydrateSessionSecret } from './config';
import { createInitialDb } from './seed';
import {
  DatabaseSchema,
  EventItem,
  EventStatus,
  EventType,
  NotificationItem,
  PendingEmailChange,
  PendingVerification,
  Registration,
  StoredUser,
  UserRole,
} from './types';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'sea-ifce-db.json');
const SESSION_KEY_FILE = path.join(DATA_DIR, 'sea-session.key');

const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  matricula_or_cpf TEXT NOT NULL DEFAULT '',
  birth_date TEXT,
  role TEXT NOT NULL,
  role_title TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  blocked BOOLEAN NOT NULL DEFAULT FALSE,
  followers JSONB NOT NULL DEFAULT '[]'::jsonb,
  following JSONB NOT NULL DEFAULT '[]'::jsonb,
  show_created_events_on_profile BOOLEAN NOT NULL DEFAULT TRUE,
  notification_prefs JSONB NOT NULL DEFAULT '{"receiveNotifications":true,"eventCreated":true,"eventReminder":true}'::jsonb
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL,
  organizer_name TEXT NOT NULL,
  organizer_role_title TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  banner_url TEXT NOT NULL,
  location TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  max_slots INTEGER NOT NULL,
  registered_count INTEGER NOT NULL DEFAULT 0,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  institutional_only BOOLEAN NOT NULL DEFAULT FALSE,
  generate_certificate BOOLEAN NOT NULL DEFAULT TRUE,
  workload_hours DOUBLE PRECISION NOT NULL,
  event_code TEXT,
  subevents JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registrations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  subevent_id TEXT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  checked_in_code TEXT,
  certificate_code TEXT,
  registered_at TEXT NOT NULL,
  checked_in_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  type TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pending_verifications (
  email_lower TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  user_data JSONB NOT NULL,
  expires_at BIGINT,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pending_email_changes (
  user_id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  new_email TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_organizer ON events(organizer_id);
CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_user ON registrations(user_id);
`;

declare global {
  var _seaPostgresPool: Pool | undefined;
}

function getPgPool(): Pool {
  if (!global._seaPostgresPool) {
    const connectionString = getDatabaseUrl();
    if (!connectionString) {
      throw new Error('DATABASE_URL não configurada.');
    }
    global._seaPostgresPool = new Pool({
      connectionString,
      ssl: getDatabaseSslConfig(),
      max: 10,
      connectionTimeoutMillis: 15000,
    });
    global._seaPostgresPool.on('error', (err) => {
      console.error('Erro inesperado no pool PostgreSQL:', err);
    });
  }
  return global._seaPostgresPool;
}

function ensureLocalSessionSecret(): void {
  if (process.env.SESSION_SECRET?.trim()) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SESSION_KEY_FILE)) {
      const existing = fs.readFileSync(SESSION_KEY_FILE, 'utf-8').trim();
      if (existing) {
        hydrateSessionSecret(existing);
        return;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_KEY_FILE, generated, 'utf-8');
    hydrateSessionSecret(generated);
  } catch {
    // fallback to runtime secret
  }
}

function loadJsonDb(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  ensureLocalSessionSecret();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    let changed = false;

    parsed.events = (parsed.events || []).map((e) => {
      if ((e.eventType as string) === 'Simpósio') {
        changed = true;
        return { ...e, eventType: EventType.Palestra };
      }
      return e;
    });

    parsed.users = (parsed.users || []).map((u) => {
      const next = { ...u };
      if (next.email.endsWith('@ifce.edu.br')) {
        next.email = next.email.replace(/@ifce\.edu\.br$/i, '@gmail.com');
        changed = true;
      } else if (next.email.endsWith('@aluno.ifce.edu.br')) {
        next.email = next.email.replace(/@aluno\.ifce\.edu\.br$/i, '@gmail.com');
        changed = true;
      }
      if (next.password && !next.password.startsWith('scrypt:')) {
        next.password = hashPassword(next.password);
        changed = true;
      }
      if (next.blocked === undefined) {
        next.blocked = false;
        changed = true;
      }
      if (next.matriculaOrCpf === '048.392.113-90' || next.matriculaOrCpf === 'Não informado') {
        next.matriculaOrCpf = '';
        changed = true;
      }
      if (next.matriculaOrCpf && /^SIAPE\s+\d+$/i.test(next.matriculaOrCpf)) {
        next.matriculaOrCpf = next.matriculaOrCpf.replace(/^SIAPE\s+/i, '');
        changed = true;
      }
      return next;
    });

    if (!parsed.users.some((u) => u.email.toLowerCase() === 'admin@gmail.com')) {
      const initialAdmin = createInitialDb().users.find((u) => u.id === 'usr-admin-1');
      if (initialAdmin) {
        parsed.users.unshift(initialAdmin);
        changed = true;
      }
    }

    if (!parsed.pendingVerifications) {
      parsed.pendingVerifications = {};
      changed = true;
    }
    if (!parsed.pendingEmailChanges) {
      parsed.pendingEmailChanges = {};
      changed = true;
    }

    if (changed) {
      fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
    }
    return parsed;
  } catch {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

function saveJsonDb(db: DatabaseSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

async function writePostgresSnapshot(client: PoolClient, db: DatabaseSchema): Promise<void> {
  const regIds = db.registrations.map((r) => r.id);
  if (regIds.length === 0) {
    await client.query('DELETE FROM registrations');
  } else {
    await client.query('DELETE FROM registrations WHERE NOT (id = ANY($1::text[]))', [regIds]);
  }

  const eventIds = db.events.map((e) => e.id);
  if (eventIds.length === 0) {
    await client.query('DELETE FROM events');
  } else {
    await client.query('DELETE FROM events WHERE NOT (id = ANY($1::text[]))', [eventIds]);
  }

  const userIds = db.users.map((u) => u.id);
  if (userIds.length === 0) {
    await client.query('DELETE FROM users');
  } else {
    await client.query('DELETE FROM users WHERE NOT (id = ANY($1::text[]))', [userIds]);
  }

  for (const u of db.users) {
    await client.query(
      `INSERT INTO users (
        id, name, email, password, matricula_or_cpf, birth_date, role, role_title,
        bio, avatar_url, blocked, followers, following, show_created_events_on_profile, notification_prefs
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15::jsonb)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        email = EXCLUDED.email,
        password = EXCLUDED.password,
        matricula_or_cpf = EXCLUDED.matricula_or_cpf,
        birth_date = EXCLUDED.birth_date,
        role = EXCLUDED.role,
        role_title = EXCLUDED.role_title,
        bio = EXCLUDED.bio,
        avatar_url = EXCLUDED.avatar_url,
        blocked = EXCLUDED.blocked,
        followers = EXCLUDED.followers,
        following = EXCLUDED.following,
        show_created_events_on_profile = EXCLUDED.show_created_events_on_profile,
        notification_prefs = EXCLUDED.notification_prefs`,
      [
        u.id,
        u.name,
        u.email,
        u.password,
        u.matriculaOrCpf || '',
        u.birthDate || null,
        u.role,
        u.roleTitle,
        u.bio || '',
        u.avatarUrl || null,
        Boolean(u.blocked),
        JSON.stringify(u.followers || []),
        JSON.stringify(u.following || []),
        u.showCreatedEventsOnProfile !== false,
        JSON.stringify(
          u.notificationPrefs || {
            receiveNotifications: true,
            eventCreated: true,
            eventReminder: true,
          }
        ),
      ]
    );
  }

  for (const evt of db.events) {
    await client.query(
      `INSERT INTO events (
        id, organizer_id, organizer_name, organizer_role_title, title, description,
        banner_url, location, start_date, end_date, start_time, end_time, max_slots,
        registered_count, event_type, status, institutional_only, generate_certificate,
        workload_hours, event_code, subevents, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22)
      ON CONFLICT (id) DO UPDATE SET
        organizer_id = EXCLUDED.organizer_id,
        organizer_name = EXCLUDED.organizer_name,
        organizer_role_title = EXCLUDED.organizer_role_title,
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        banner_url = EXCLUDED.banner_url,
        location = EXCLUDED.location,
        start_date = EXCLUDED.start_date,
        end_date = EXCLUDED.end_date,
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        max_slots = EXCLUDED.max_slots,
        registered_count = EXCLUDED.registered_count,
        event_type = EXCLUDED.event_type,
        status = EXCLUDED.status,
        institutional_only = EXCLUDED.institutional_only,
        generate_certificate = EXCLUDED.generate_certificate,
        workload_hours = EXCLUDED.workload_hours,
        event_code = EXCLUDED.event_code,
        subevents = EXCLUDED.subevents,
        created_at = EXCLUDED.created_at`,
      [
        evt.id,
        evt.organizerId,
        evt.organizerName,
        evt.organizerRoleTitle,
        evt.title,
        evt.description || '',
        evt.bannerUrl,
        evt.location,
        evt.startDate,
        evt.endDate,
        evt.startTime,
        evt.endTime,
        evt.maxSlots,
        evt.registeredCount,
        evt.eventType,
        evt.status,
        Boolean(evt.institutionalOnly),
        evt.generateCertificate !== false,
        evt.workloadHours,
        evt.eventCode || null,
        JSON.stringify(evt.subevents || []),
        evt.createdAt,
      ]
    );
  }

  for (const reg of db.registrations) {
    await client.query(
      `INSERT INTO registrations (
        id, event_id, subevent_id, user_id, status, checked_in_code,
        certificate_code, registered_at, checked_in_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (id) DO UPDATE SET
        event_id = EXCLUDED.event_id,
        subevent_id = EXCLUDED.subevent_id,
        user_id = EXCLUDED.user_id,
        status = EXCLUDED.status,
        checked_in_code = EXCLUDED.checked_in_code,
        certificate_code = EXCLUDED.certificate_code,
        registered_at = EXCLUDED.registered_at,
        checked_in_at = EXCLUDED.checked_in_at`,
      [
        reg.id,
        reg.eventId,
        reg.subeventId || null,
        reg.userId,
        reg.status,
        reg.checkedInCode || null,
        reg.certificateCode || null,
        reg.registeredAt,
        reg.checkedInAt || null,
      ]
    );
  }

  const notifIds = db.notifications.map((n) => n.id);
  if (notifIds.length === 0) {
    await client.query('DELETE FROM notifications');
  } else {
    await client.query('DELETE FROM notifications WHERE NOT (id = ANY($1::text[]))', [notifIds]);
  }
  for (let idx = 0; idx < db.notifications.length; idx++) {
    const n = db.notifications[idx];
    await client.query(
      `INSERT INTO notifications (
        id, category, sender_name, sender_role, title, message, timestamp, read, type, sort_order
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (id) DO UPDATE SET
        category = EXCLUDED.category,
        sender_name = EXCLUDED.sender_name,
        sender_role = EXCLUDED.sender_role,
        title = EXCLUDED.title,
        message = EXCLUDED.message,
        timestamp = EXCLUDED.timestamp,
        read = EXCLUDED.read,
        type = EXCLUDED.type,
        sort_order = EXCLUDED.sort_order`,
      [
        n.id,
        n.category,
        n.senderName,
        n.senderRole || null,
        n.title,
        n.message,
        n.timestamp,
        Boolean(n.read),
        n.type,
        idx,
      ]
    );
  }

  const pvKeys = Object.keys(db.pendingVerifications || {});
  if (pvKeys.length === 0) {
    await client.query('DELETE FROM pending_verifications');
  } else {
    await client.query('DELETE FROM pending_verifications WHERE NOT (email_lower = ANY($1::text[]))', [
      pvKeys,
    ]);
  }
  for (const emailLower of pvKeys) {
    const pv = db.pendingVerifications[emailLower];
    await client.query(
      `INSERT INTO pending_verifications (email_lower, code, user_data, expires_at, attempts)
      VALUES ($1,$2,$3::jsonb,$4,$5)
      ON CONFLICT (email_lower) DO UPDATE SET
        code = EXCLUDED.code,
        user_data = EXCLUDED.user_data,
        expires_at = EXCLUDED.expires_at,
        attempts = EXCLUDED.attempts`,
      [emailLower, pv.code, JSON.stringify(pv.user), pv.expiresAt || null, pv.attempts || 0]
    );
  }

  const pecKeys = Object.keys(db.pendingEmailChanges || {});
  if (pecKeys.length === 0) {
    await client.query('DELETE FROM pending_email_changes');
  } else {
    await client.query('DELETE FROM pending_email_changes WHERE NOT (user_id = ANY($1::text[]))', [
      pecKeys,
    ]);
  }
  for (const userId of pecKeys) {
    const pec = db.pendingEmailChanges[userId];
    await client.query(
      `INSERT INTO pending_email_changes (user_id, code, new_email, expires_at, attempts)
      VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (user_id) DO UPDATE SET
        code = EXCLUDED.code,
        new_email = EXCLUDED.new_email,
        expires_at = EXCLUDED.expires_at,
        attempts = EXCLUDED.attempts`,
      [userId, pec.code, pec.newEmail, pec.expiresAt, pec.attempts || 0]
    );
  }
}

async function readPostgresSnapshot(client: PoolClient): Promise<DatabaseSchema> {
  const [usersRes, eventsRes, regsRes, notifRes, pvRes, pecRes] = await Promise.all([
    client.query('SELECT * FROM users'),
    client.query('SELECT * FROM events ORDER BY created_at DESC'),
    client.query('SELECT * FROM registrations ORDER BY registered_at DESC'),
    client.query('SELECT * FROM notifications ORDER BY sort_order ASC'),
    client.query('SELECT * FROM pending_verifications'),
    client.query('SELECT * FROM pending_email_changes'),
  ]);

  const users: StoredUser[] = usersRes.rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    password: r.password,
    matriculaOrCpf: r.matricula_or_cpf || '',
    birthDate: r.birth_date || undefined,
    role: r.role as UserRole,
    roleTitle: r.role_title,
    bio: r.bio || '',
    avatarUrl: r.avatar_url || undefined,
    blocked: Boolean(r.blocked),
    followers: Array.isArray(r.followers) ? r.followers : [],
    following: Array.isArray(r.following) ? r.following : [],
    showCreatedEventsOnProfile: r.show_created_events_on_profile !== false,
    notificationPrefs: r.notification_prefs || {
      receiveNotifications: true,
      eventCreated: true,
      eventReminder: true,
    },
  }));

  const events: EventItem[] = eventsRes.rows.map((r) => ({
    id: r.id,
    organizerId: r.organizer_id,
    organizerName: r.organizer_name,
    organizerRoleTitle: r.organizer_role_title,
    title: r.title,
    description: r.description || '',
    bannerUrl: r.banner_url,
    location: r.location,
    startDate: r.start_date,
    endDate: r.end_date,
    startTime: r.start_time,
    endTime: r.end_time,
    maxSlots: Number(r.max_slots),
    registeredCount: Number(r.registered_count),
    eventType: r.event_type as EventType,
    status: r.status as EventStatus,
    institutionalOnly: Boolean(r.institutional_only),
    generateCertificate: r.generate_certificate !== false,
    workloadHours: Number(r.workload_hours),
    eventCode: r.event_code || null,
    subevents: Array.isArray(r.subevents) ? r.subevents : [],
    createdAt: r.created_at,
  }));

  const registrations: Registration[] = regsRes.rows.map((r) => ({
    id: r.id,
    eventId: r.event_id,
    subeventId: r.subevent_id || undefined,
    userId: r.user_id,
    status: r.status,
    checkedInCode: r.checked_in_code || undefined,
    certificateCode: r.certificate_code || undefined,
    registeredAt: r.registered_at,
    checkedInAt: r.checked_in_at || undefined,
  }));

  const notifications: NotificationItem[] = notifRes.rows.map((r) => ({
    id: r.id,
    category: r.category,
    senderName: r.sender_name,
    senderRole: r.sender_role || undefined,
    title: r.title,
    message: r.message,
    timestamp: r.timestamp,
    read: Boolean(r.read),
    type: r.type,
  }));

  const pendingVerifications: Record<string, PendingVerification> = {};
  for (const r of pvRes.rows) {
    pendingVerifications[r.email_lower] = {
      code: r.code,
      user: r.user_data,
      expiresAt: r.expires_at !== null && r.expires_at !== undefined ? Number(r.expires_at) : undefined,
      attempts: Number(r.attempts || 0),
    };
  }

  const pendingEmailChanges: Record<string, PendingEmailChange> = {};
  for (const r of pecRes.rows) {
    pendingEmailChanges[r.user_id] = {
      code: r.code,
      newEmail: r.new_email,
      expiresAt: Number(r.expires_at),
      attempts: Number(r.attempts || 0),
    };
  }

  return {
    users,
    events,
    registrations,
    notifications,
    pendingVerifications,
    pendingEmailChanges,
  };
}

export class DbStorage {
  private queue: Promise<unknown> = Promise.resolve();
  private pgInitPromise: Promise<void> | null = null;

  public get mode(): 'postgres' | 'local-json' {
    return getDatabaseUrl() ? 'postgres' : 'local-json';
  }

  private async ensurePostgresReady(): Promise<void> {
    if (this.pgInitPromise) {
      return this.pgInitPromise;
    }
    this.pgInitPromise = (async () => {
      const pool = getPgPool();
      const client = await pool.connect();
      try {
        await client.query(POSTGRES_SCHEMA_SQL);
        if (!process.env.SESSION_SECRET?.trim()) {
          const generated = crypto.randomBytes(32).toString('hex');
          await client.query(
            `INSERT INTO app_meta (key, value) VALUES ('session_secret', $1) ON CONFLICT (key) DO NOTHING`,
            [generated]
          );
          const metaRes = await client.query<{ value: string }>(
            `SELECT value FROM app_meta WHERE key = 'session_secret'`
          );
          if (metaRes.rows[0]?.value) {
            hydrateSessionSecret(metaRes.rows[0].value);
          }
        }
        const countRes = await client.query<{ total: number }>(
          'SELECT COUNT(*)::int AS total FROM users'
        );
        if ((countRes.rows[0]?.total ?? 0) === 0) {
          const initial = createInitialDb();
          await client.query('BEGIN');
          try {
            await writePostgresSnapshot(client, initial);
            await client.query('COMMIT');
          } catch (seedErr) {
            await client.query('ROLLBACK');
            throw seedErr;
          }
        }
      } finally {
        client.release();
      }
    })().catch((err) => {
      this.pgInitPromise = null;
      throw err;
    });
    return this.pgInitPromise;
  }

  public async read(): Promise<DatabaseSchema> {
    if (!getDatabaseUrl()) {
      return loadJsonDb();
    }
    try {
      await this.ensurePostgresReady();
      const pool = getPgPool();
      const client = await pool.connect();
      try {
        return await readPostgresSnapshot(client);
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Erro ao ler banco PostgreSQL:', error);
      throw new Error('Falha ao consultar o banco de dados.', { cause: error });
    }
  }

  public async transact<T>(fn: (db: DatabaseSchema) => T | Promise<T>): Promise<{
    result: T;
    changed: boolean;
  }> {
    const run = this.queue.then(async () => {
      if (!getDatabaseUrl()) {
        const db = loadJsonDb();
        const before = JSON.stringify(db);
        const result = await fn(db);
        const after = JSON.stringify(db);
        const changed = before !== after;
        if (changed) {
          saveJsonDb(db);
        }
        return { result, changed };
      }

      try {
        await this.ensurePostgresReady();
        const pool = getPgPool();
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const db = await readPostgresSnapshot(client);
          const before = JSON.stringify(db);
          const result = await fn(db);
          const after = JSON.stringify(db);
          const changed = before !== after;
          if (changed) {
            await writePostgresSnapshot(client, db);
          }
          await client.query('COMMIT');
          return { result, changed };
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      } catch (error) {
        console.error('Erro em transação PostgreSQL:', error);
        throw new Error('Falha ao persistir dados no banco de dados.', { cause: error });
      }
    });

    this.queue = run.catch(() => {});
    return run;
  }
}

export const dbStorage = new DbStorage();
