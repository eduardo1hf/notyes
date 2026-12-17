-- Notyes: esquema inicial
CREATE TABLE IF NOT EXISTS players (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_bot        BOOLEAN NOT NULL DEFAULT FALSE,
  is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  wealth        DOUBLE PRECISION NOT NULL,
  seed_locked   BOOLEAN NOT NULL DEFAULT TRUE,
  frozen        BOOLEAN NOT NULL DEFAULT FALSE,
  stats         JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Monetização futura: SOMENTE atributos visuais. O motor econômico nunca lê este campo.
  cosmetics     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS players_username_lower ON players (lower(username));

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_player ON sessions (player_id);

CREATE TABLE IF NOT EXISTS strategies (
  player_id  TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  strategy   JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Memória individual (reputação relativa ao observador)
CREATE TABLE IF NOT EXISTS relations (
  observer_id TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  memory      JSONB NOT NULL,
  PRIMARY KEY (observer_id, target_id)
);

CREATE TABLE IF NOT EXISTS alliances (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  color      INTEGER NOT NULL,
  founder_id TEXT NOT NULL,
  open       BOOLEAN NOT NULL,
  members    JSONB NOT NULL,
  requests   JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at DOUBLE PRECISION NOT NULL
);

-- Log append-only de todas as negociações (auditoria completa de saldos)
CREATE TABLE IF NOT EXISTS negotiations (
  id          BIGSERIAL PRIMARY KEY,
  t           DOUBLE PRECISION NOT NULL,
  a_id        TEXT NOT NULL,
  b_id        TEXT NOT NULL,
  move_a      CHAR(1) NOT NULL,
  move_b      CHAR(1) NOT NULL,
  delta_a     DOUBLE PRECISION NOT NULL,
  delta_b     DOUBLE PRECISION NOT NULL,
  wealth_a    DOUBLE PRECISION NOT NULL,
  wealth_b    DOUBLE PRECISION NOT NULL,
  minted      DOUBLE PRECISION NOT NULL,
  transferred DOUBLE PRECISION NOT NULL,
  burned      DOUBLE PRECISION NOT NULL
);
CREATE INDEX IF NOT EXISTS negotiations_a ON negotiations (a_id, t DESC);
CREATE INDEX IF NOT EXISTS negotiations_b ON negotiations (b_id, t DESC);

CREATE TABLE IF NOT EXISTS wealth_history (
  player_id TEXT NOT NULL,
  t         DOUBLE PRECISION NOT NULL,
  wealth    DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (player_id, t)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id        BIGSERIAL PRIMARY KEY,
  at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind      TEXT NOT NULL,
  player_id TEXT,
  data      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS audit_kind ON audit_log (kind, at DESC);

CREATE TABLE IF NOT EXISTS economy_config (
  id         BIGSERIAL PRIMARY KEY,
  config     JSONB NOT NULL,
  changed_by TEXT,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Monetização futura (cosméticos). Nada aqui altera a economia.
CREATE TABLE IF NOT EXISTS entitlements (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  item      TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, item)
);
