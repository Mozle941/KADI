CREATE TABLE IF NOT EXISTS wallets (
  user_id TEXT PRIMARY KEY,
  balance BIGINT NOT NULL CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS games (
  game_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ESCROWED', 'SETTLED', 'REFUNDED')),
  buy_in BIGINT NOT NULL CHECK (buy_in > 0),
  pot BIGINT NOT NULL CHECK (pot > 0),
  winner_user_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS game_players (
  game_id TEXT NOT NULL REFERENCES games(game_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  PRIMARY KEY (game_id, user_id)
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL,
  game_id TEXT NULL REFERENCES games(game_id),
  type TEXT NOT NULL CHECK (type IN ('GRANT', 'BUY_IN', 'PAYOUT', 'REFUND')),
  amount BIGINT NOT NULL,
  balance_after BIGINT NOT NULL CHECK (balance_after >= 0),
  idempotency_key TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ledger_game_user_type_unique ON ledger_entries (game_id, user_id, type) WHERE game_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ledger_idempotency_key_unique ON ledger_entries (idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS room_points (
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points >= 0),
  PRIMARY KEY (room_id, user_id)
);
