-- Ids are never used again (AUTOINCREMENT): an old sign-in must not open somebody else's account.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('shop', 'accountant')),
  -- Empty: signs in with Google
  password_hash TEXT,
  google_sub    TEXT UNIQUE,
  -- Raised to end every sign-in made before
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Wrong passwords, to stop somebody who keeps guessing.
CREATE TABLE login_attempts (
  email    TEXT PRIMARY KEY,
  since    TEXT NOT NULL,
  failures INTEGER NOT NULL
);

CREATE TABLE shops (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  owner_id   INTEGER NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX shops_owner ON shops (owner_id);

CREATE TABLE shop_accountants (
  shop_id INTEGER NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (shop_id, user_id)
) WITHOUT ROWID;
CREATE INDEX shop_accountants_user ON shop_accountants (user_id);

CREATE TABLE invoices (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id          INTEGER NOT NULL REFERENCES shops (id),
  uploaded_by      INTEGER NOT NULL REFERENCES users (id),
  status           TEXT NOT NULL
                   CHECK (status IN ('reading', 'failed', 'needs_check', 'ready', 'approved')),
  failure          TEXT,
  -- After this moment nobody is reading it any more: something went wrong.
  reading_until    TEXT,
  photo_key        TEXT,
  photo_type       TEXT,

  -- Everything written on the invoice with its rows, as JSON. Amounts are exact text: "38.3".
  content          TEXT NOT NULL,
  date             TEXT GENERATED ALWAYS AS (json_extract(content, '$.date')) VIRTUAL,
  currency         TEXT GENERATED ALWAYS AS (json_extract(content, '$.currency')) VIRTUAL,
  total            TEXT GENERATED ALWAYS AS (json_extract(content, '$.total')) VIRTUAL,
  -- By the date on the invoice, or the day it arrived while that date is not known.
  month            TEXT GENERATED ALWAYS AS (
                     substr(coalesce(json_extract(content, '$.date'), created_at), 1, 7)
                   ) VIRTUAL,
  -- The number and the supplier without what may differ between two photos of one invoice.
  number_key       TEXT,
  name_key         TEXT,

  flags            TEXT NOT NULL DEFAULT '[]',
  confirmed        TEXT NOT NULL DEFAULT '[]',
  -- Invoices that look the same, but a person said they are not
  not_duplicate_of TEXT NOT NULL DEFAULT '[]',
  -- What the AI read before any person changed it, to measure how often it is really wrong.
  ai_reading       TEXT,
  ai_model         TEXT,

  approver_id      INTEGER REFERENCES users (id),
  approved_at      TEXT,
  -- Goes up with every change, so that two people never overwrite each other.
  version          INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX invoices_month ON invoices (shop_id, month);
CREATE INDEX invoices_total ON invoices (shop_id, total);
CREATE INDEX invoices_reading ON invoices (shop_id) WHERE status = 'reading';

-- How many reads guests took in one day. `who` is a keyed hash, never an IP address.
CREATE TABLE guest_usage (
  day   TEXT NOT NULL,
  who   TEXT NOT NULL,
  reads INTEGER NOT NULL,
  PRIMARY KEY (day, who)
) WITHOUT ROWID;

-- Problems already sent to Discord, so that one problem does not fill the channel.
CREATE TABLE alerts (
  problem     TEXT PRIMARY KEY,
  sent_at     TEXT NOT NULL,
  -- How often it came back since then, and in the time before that
  repeats     INTEGER NOT NULL DEFAULT 0,
  last_repeats INTEGER NOT NULL DEFAULT 0
);
