import { q } from './db.js';
import { commentary, summary } from './ai.js';

export const ID = 'demo';
const TEAMS = [
  { name: 'Ranchi Royals', players: ['Arjun','Kabir','Ishan','Rohan','Dev','Aman','Vivek','Sameer','Nikhil','Yash','Farhan'] },
  { name: 'Patna Panthers', players: ['Rahul','Aditya','Zaid','Harsh','Manav','Kunal','Pranav','Irfan','Sahil','Tarun','Om'] }
];
export const sockets = new Set();
export const log = [];
export const send = msg => { const s = JSON.stringify(msg); sockets.forEach(ws => ws.readyState === 1 && ws.send(s)); };

// One queue for publishing and joining, so catch-up never misses or reorders a ball.
let chain = Promise.resolve();
export const lock = fn => { const p = chain.then(fn); chain = p.catch(console.error); return p; };

let seq = 0, game = 0, innings, balls;
const reset = () => { game++; innings = 1; balls = []; };

export async function load() {
  const [r] = await q('SELECT max(seq) s, max(game) g FROM balls WHERE match_id=$1', [ID]);
  seq = r.s ?? 0; game = r.g ?? 0; reset();
}

const current = () => balls.filter(b => b.innings === innings);
export function score(list = current()) {
  const runs = list.reduce((n, b) => n + b.runs, 0), wickets = list.filter(b => b.wicket).length;
  const legal = list.filter(b => !b.extra).length;
  return { runs, wickets, overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal ? +(runs * 6 / legal).toFixed(2) : 0 };
}

// First over that has not started yet: the only one open for predictions.
export function openOver() {
  const last = current().at(-1);
  return { game, innings, over: last ? last.over + 1 : 1 };
}

export const nextBall = () => lock(async () => {
  const list = current(), legal = list.filter(b => !b.extra).length, wk = list.filter(b => b.wicket).length;
  const over = Math.floor(legal / 6) + 1;
  const bat = TEAMS[innings - 1], bowl = TEAMS[2 - innings];
  // Replay strike: swap on odd runs and at the end of each over.
  let pair = [0, 1], strike = 0, n = 2, count = 0;
  for (const b of list) {
    if (b.wicket) pair[strike] = n++;
    else if ((b.extra ? b.runs - 1 : b.runs) % 2) strike ^= 1;
    if (!b.extra && ++count % 6 === 0) strike ^= 1;
  }
  const r = Math.random(), extra = r < 0.04 ? 'wide' : r < 0.06 ? 'noball' : null;
  const wicket = !extra && Math.random() < 0.05;
  const runs = extra ? 1 : wicket ? 0 : [0,0,0,1,1,1,1,2,2,3,4,4,6][Math.floor(Math.random() * 13)];
  const b = { type: 'ball', seq: seq + 1, game, innings, over, ball: legal % 6 + 1, team: bat.name,
    batter: bat.players[pair[strike]], bowler: bowl.players[10 - (over % 5)], runs, extra, wicket };
  b.score = score([...list, b]);
  await q('INSERT INTO balls VALUES($1,$2,$3,$4)', [ID, b.seq, game, b]);
  seq++; balls.push(b); send(b);  log.push(b); if (log.length > 2000) log.shift();

  // AI runs outside the queue so it never delays the feed.
  (sockets.size ? commentary(b) : Promise.resolve(null)).then(async text => {
    if (!text) return;
    await q(`UPDATE balls SET data = data || jsonb_build_object('commentary',$1::text) WHERE match_id=$2 AND seq=$3`, [text, ID, b.seq]);
    b.commentary = text; send({ type: 'commentary', seq: b.seq, text });
  }).catch(console.error);

  const nowLegal = legal + (extra ? 0 : 1);
  const ended = nowLegal === 120 || wk + (wicket ? 1 : 0) === 10 || (innings === 2 && b.score.runs > score(balls.filter(x => x.innings === 1)).runs);
  if (ended || (!extra && nowLegal % 6 === 0)) {
    const total = current().filter(x => x.over === over).reduce((s, x) => s + x.runs, 0);
    const actual = total <= 5 ? 0 : total <= 10 ? 1 : 2;
    await q(`UPDATE predictions SET points = CASE abs(array_position(ARRAY['0-5','6-10','11+'],bucket)-1-$1::int)
      WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END WHERE match_id=$2 AND game=$3 AND innings=$4 AND over=$5`,
      [actual, ID, game, innings, over]);
    send({ type: 'leaderboard' });
  }
  if (ended) summarise(current(), game, innings).catch(console.error);
  if (ended) innings === 1 ? innings++ : reset();
  return b;
});

export function facts() {
  const bat = {}, bowl = {};
  for (const b of balls) {
    const s = bat[b.batter] ??= { name: b.batter, team: b.team, runs: 0, balls: 0, fours: 0, sixes: 0 };
    if (!b.extra) { s.runs += b.runs; s.balls++; s.fours += b.runs === 4; s.sixes += b.runs === 6; }
    else if (b.extra === 'noball') s.balls++;
    const w = bowl[b.bowler] ??= { name: b.bowler, wickets: 0, runsConceded: 0 };
    w.wickets += b.wicket; w.runsConceded += b.runs;
  }
  return { currentInnings: innings, teams: TEAMS.map(t => t.name),
    innings: [1, 2].filter(i => i <= innings).map(i => ({ innings: i, team: TEAMS[i - 1].name, ...score(balls.filter(b => b.innings === i)) })),
    batters: Object.values(bat).sort((a, b) => b.runs - a.runs),
    bowlers: Object.values(bowl).sort((a, b) => b.wickets - a.wickets) };
}


async function summarise(list, g, i) {
  const bat = {}, wk = {}, ov = {};
  for (const b of list) {
    bat[b.batter] = (bat[b.batter] ?? 0) + (b.extra ? 0 : b.runs);
    wk[b.bowler] = (wk[b.bowler] ?? 0) + Number(b.wicket);
    ov[b.over] = (ov[b.over] ?? 0) + b.runs;
  }
  const best = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
  const [batter, runs] = best(bat), [bowler, wickets] = best(wk), [over, overRuns] = best(ov);
  const s = list.at(-1).score;
  const facts = { team: list[0].team, score: `${s.runs}/${s.wickets} in ${s.overs} overs`, highlights: [
    `${batter} top-scored with ${runs} runs`,
    wickets ? `${bowler} took the most wickets: ${wickets}` : 'No wickets fell to the bowlers',
    `Over ${over} was the biggest, with ${overRuns} runs`] };
  const text = (sockets.size ? await summary(facts) : null)
    ?? [`${facts.team} scored ${facts.score}.`, ...facts.highlights.map(h => `- ${h}`)].join('\n');
  await q('INSERT INTO summaries VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [ID, g, i, text]);
  send({ type: 'summary', innings: i, text });
}