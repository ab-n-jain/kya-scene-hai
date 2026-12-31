// Creates any missing tables. Safe to run on every deploy.
import pg from "pg";
if (!process.env.DATABASE_URL)
  throw Error("DATABASE_URL is missing. See Run locally in README.md.");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("BEGIN");
  await db.query("SELECT pg_advisory_xact_lock(7236301)");
  await db.query(`
CREATE TABLE IF NOT EXISTS accounts(
  phone TEXT PRIMARY KEY, name TEXT NOT NULL, extra INTEGER NOT NULL DEFAULT 0,
  salt TEXT NOT NULL, hash BYTEA NOT NULL, token TEXT UNIQUE NOT NULL, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS recovery(
  phone TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS parties(
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, status TEXT NOT NULL, details JSONB NOT NULL,
  created TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
CREATE INDEX IF NOT EXISTS parties_owner ON parties(owner);
CREATE TABLE IF NOT EXISTS responses(
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, party TEXT NOT NULL, token TEXT NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, answer TEXT NOT NULL, extra INTEGER NOT NULL,
  "invitedBy" TEXT NOT NULL DEFAULT '', UNIQUE(party,token), UNIQUE(party,phone));
ALTER TABLE responses ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '{}';
ALTER TABLE responses ADD COLUMN IF NOT EXISTS suit TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS suit TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS responses_token ON responses(token);
CREATE TABLE IF NOT EXISTS posters(id TEXT PRIMARY KEY, party TEXT NOT NULL, data BYTEA NOT NULL);
CREATE INDEX IF NOT EXISTS posters_party ON posters(party);
CREATE TABLE IF NOT EXISTS attempts(phone TEXT NOT NULL, at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS attempts_phone ON attempts(phone,at);
CREATE TABLE IF NOT EXISTS songs(
  party TEXT NOT NULL, video TEXT NOT NULL, title TEXT NOT NULL, channel TEXT NOT NULL,
  guest INTEGER, added TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(party,video));
CREATE TABLE IF NOT EXISTS searches(query TEXT PRIMARY KEY, results JSONB NOT NULL, at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS undercover_games(
  id TEXT PRIMARY KEY, party TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'LOBBY',
  missions JSONB, started DOUBLE PRECISION, opening_ends DOUBLE PRECISION, selection_ends DOUBLE PRECISION,
  ends DOUBLE PRECISION, closed DOUBLE PRECISION, finalised DOUBLE PRECISION, completed DOUBLE PRECISION,
  step INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0, results JSONB,
  created TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
CREATE UNIQUE INDEX IF NOT EXISTS undercover_games_current ON undercover_games(party) WHERE status<>'ARCHIVED';
CREATE TABLE IF NOT EXISTS undercover_players(
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, game TEXT NOT NULL, guest INTEGER NOT NULL,
  excluded BOOLEAN NOT NULL DEFAULT false, joined DOUBLE PRECISION NOT NULL, seen DOUBLE PRECISION NOT NULL DEFAULT 0,
  suit TEXT, rank TEXT, mission INTEGER, changes INTEGER NOT NULL DEFAULT 0, accepted DOUBLE PRECISION, late DOUBLE PRECISION,
  claimed DOUBLE PRECISION, outcome TEXT NOT NULL DEFAULT '',
  UNIQUE(game,guest), UNIQUE(game,mission), UNIQUE(game,suit,rank));
ALTER TABLE undercover_players ADD COLUMN IF NOT EXISTS offer INTEGER;
CREATE TABLE IF NOT EXISTS undercover_guesses(
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, game TEXT NOT NULL, accuser INTEGER NOT NULL,
  target INTEGER NOT NULL, mission INTEGER NOT NULL, at DOUBLE PRECISION NOT NULL, UNIQUE(game,accuser,target));
CREATE TABLE IF NOT EXISTS undercover_activity(
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, game TEXT NOT NULL, kind TEXT NOT NULL, suit TEXT,
  message TEXT NOT NULL, publish DOUBLE PRECISION NOT NULL);
CREATE INDEX IF NOT EXISTS undercover_activity_game ON undercover_activity(game,publish);
CREATE TABLE IF NOT EXISTS undercover_audit(
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, game TEXT NOT NULL, player INTEGER NOT NULL,
  before TEXT NOT NULL, after TEXT NOT NULL, host TEXT NOT NULL, at DOUBLE PRECISION NOT NULL);`);
  await db.query("COMMIT");
  console.log("Database is ready.");
} finally {
  await db.end();
}
