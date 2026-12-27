import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import { q, init } from './db.js';
import { abusive, ask } from './ai.js';
import * as m from './match.js';
import { fileURLToPath } from 'node:url';

const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET is required');
const app = express();
app.use(express.json({ limit: '10kb' }));
const fail = (res, code, error) => res.status(code).json({ error });
const session = u => ({ token: jwt.sign({ id: u.id, name: u.name, role: u.role }, SECRET, { expiresIn: '7d' }),
  user: { id: u.id, email: u.email, name: u.name, role: u.role } });
const auth = role => (req, res, next) => {
  try { req.user = jwt.verify(req.headers.authorization?.split(' ')[1], SECRET); }
  catch { return fail(res, 401, 'Log in first'); }
  if (role && req.user.role !== role) return fail(res, 403, 'Admins only');
  next();
};
const match = (req, res, next) => req.params.id === m.ID ? next() : fail(res, 404, 'Match not found');

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (!/^\S+@\S+\.\S+$/.test(email) || String(password ?? '').length < 6 || !name?.trim())
    return fail(res, 400, 'Enter a name, a valid email and a password of 6+ characters');
  const [u] = await q('INSERT INTO users(email,hash,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *',
    [email.toLowerCase(), await bcrypt.hash(String(password), 10), name.trim().slice(0, 40)]);
  u ? res.status(201).json(session(u)) : fail(res, 409, 'Email already registered');
});
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const [u] = await q('SELECT * FROM users WHERE email=$1', [String(email).toLowerCase()]);
  u && await bcrypt.compare(String(password), u.hash) ? res.json(session(u)) : fail(res, 401, 'Wrong email or password');
});
app.get('/api/matches', (req, res) => {
  const f = m.facts();
  res.json({ matches: [{ id: m.ID, title: f.teams.join(' vs '), status: 'live', score: m.score(), open: m.openOver() }] });
});
app.get('/api/matches/:id/balls', match, async (req, res) => {
  const rows = await q('SELECT data FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq', [m.ID, parseInt(req.query.since) || 0]);
  res.json({ balls: rows.map(r => r.data) });
});
app.post('/api/matches/:id/predictions', auth(), match, async (req, res) => {
  const { innings, over, bucket } = req.body ?? {};
  if (!['0-5', '6-10', '11+'].includes(bucket)) return fail(res, 400, 'Bucket must be 0-5, 6-10 or 11+');
  const open = m.openOver();
  if (innings !== open.innings || over !== open.over || over > 20) return fail(res, 409, 'That over is locked or not open yet');
  const rows = await q('INSERT INTO predictions(match_id,user_id,game,innings,over,bucket) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING *',
    [m.ID, req.user.id, open.game, innings, over, bucket]);
  rows.length ? res.status(201).json({ prediction: rows[0] }) : fail(res, 409, 'You already predicted this over');
});
app.get('/api/matches/:id/leaderboard', match, async (req, res) => res.json({ leaderboard: await q(
  `SELECT u.name, coalesce(sum(p.points),0)::int points FROM predictions p JOIN users u ON u.id=p.user_id
   WHERE p.match_id=$1 GROUP BY u.id ORDER BY points DESC LIMIT 20`, [m.ID]) }));

const hits = new Map();
app.post('/api/matches/:id/chat', auth(), match, async (req, res) => {
  const now = Date.now(), recent = (hits.get(req.user.id) ?? []).filter(t => now - t < 10000);
  if (recent.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  hits.set(req.user.id, [...recent, now]);
  const text = String(req.body?.text ?? '').trim();
  if (!text || text.length > 300) return fail(res, 400, 'Message must be 1 to 300 characters');
  if (await abusive(text)) return fail(res, 422, 'Message blocked by moderation');
  const [c] = await q('INSERT INTO chat(match_id,user_id,name,text) VALUES($1,$2,$3,$4) RETURNING id,name,text', [m.ID, req.user.id, req.user.name, text]);
  m.send({ type: 'chat', ...c });
  res.status(201).json(c);
});
app.post('/api/matches/:id/ask', auth(), match, async (req, res) => {
  const question = String(req.body?.question ?? '').trim().slice(0, 300);
  question ? res.json({ answer: await ask(question, m.facts()) }) : fail(res, 400, 'Type a question');
});
app.post('/api/matches/:id/simulate', auth('admin'), match, async (req, res) => res.json({ ball: await m.nextBall() }));

app.use(express.static(fileURLToPath(new URL('../../client/dist', import.meta.url))));
app.use((err, req, res, next) => { console.error(err); fail(res, err.status ?? 500, 'Something went wrong'); });

const server = http.createServer(app);
new WebSocketServer({ server, path: '/ws' }).on('connection', (ws, req) => {
  const p = new URL(req.url, 'http://x').searchParams;
  if (p.get('matchId') !== m.ID) return ws.close(1008, 'Unknown match');
  ws.on('error', console.error).on('close', () => m.sockets.delete(ws));
    (async () => {
    const since = parseInt(p.get('since')) || 0;
    const inMemory = m.log.length && since >= m.log[0].seq - 1;
    const missed = inMemory ? [] : (await q('SELECT data FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq', [m.ID, since])).map(r => r.data);
    const chat = await q('SELECT id,name,text FROM chat WHERE match_id=$1 ORDER BY id DESC LIMIT 30', [m.ID]);
    const [last] = await q('SELECT innings,text FROM summaries WHERE match_id=$1 ORDER BY game DESC, innings DESC LIMIT 1', [m.ID]);
    if (ws.readyState !== 1) return;
    // No await from here on, so no ball can slip in between catch-up and live.
    const from = missed.at(-1)?.seq ?? since;
    [...missed, ...m.log.filter(b => b.seq > from)].forEach(b => ws.send(JSON.stringify(b)));
    chat.reverse().forEach(c => ws.send(JSON.stringify({ type: 'chat', ...c })));
    if (last) ws.send(JSON.stringify({ type: 'summary', ...last }));
    m.sockets.add(ws);
  })().catch(e => { console.error(e); ws.close(1011); });
});

await init();
await m.load();
server.listen(process.env.PORT || 4000, () => console.log('Krikbuzz Live is up'));
const tick = () => m.nextBall().catch(console.error).finally(() => setTimeout(tick, +process.env.BALL_MS || 2500));
tick();
