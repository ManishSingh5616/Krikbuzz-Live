import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const q = async (sql, args) => (await pool.query(sql, args)).rows;

export async function init() {
  await q(`
  CREATE TABLE IF NOT EXISTS summaries(match_id TEXT, game INT, innings INT, text TEXT, PRIMARY KEY(match_id,game,innings));
  CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL,
    name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan' CHECK(role IN ('fan','admin')));
  CREATE TABLE IF NOT EXISTS balls(match_id TEXT, seq INT, game INT, data JSONB, PRIMARY KEY(match_id,seq));
  CREATE TABLE IF NOT EXISTS predictions(match_id TEXT, user_id INT REFERENCES users, game INT, innings INT,
    over INT, bucket TEXT, points INT, UNIQUE(match_id,user_id,game,innings,over));
  CREATE TABLE IF NOT EXISTS chat(id SERIAL PRIMARY KEY, match_id TEXT, user_id INT REFERENCES users,
    name TEXT, text TEXT, at TIMESTAMPTZ DEFAULT now());`);
  const { ADMIN_EMAIL: e, ADMIN_PASSWORD: p } = process.env;
  if (e && p) await q(`INSERT INTO users(email,hash,name,role) VALUES($1,$2,'Admin','admin')
    ON CONFLICT(email) DO NOTHING`, [e.toLowerCase(), await bcrypt.hash(p, 10)]);
}
