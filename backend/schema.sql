-- Schema SQL do SEA IFCE para PostgreSQL externo (Supabase, Neon, Render, Railway, RDS)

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

CREATE INDEX IF NOT EXISTS idx_events_organizer ON events(organizer_id);
CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_user ON registrations(user_id);
