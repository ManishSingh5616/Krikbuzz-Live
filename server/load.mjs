import WebSocket from 'ws';
const host = 'krikbuzz-live-92o5.onrender.com';
const { matches } = await (await fetch(`https://${host}/api/matches`)).json();
const { balls } = await (await fetch(`https://${host}/api/matches/${matches[0].id}/balls?since=0`)).json();
const since = balls.at(-1)?.seq ?? 0, seen = {};
for (let i = 0; i < 50; i++)
  new WebSocket(`wss://${host}/ws?matchId=demo&since=${since}`).on('message', d => {
    const m = JSON.parse(d);
    if (m.type === 'ball') (seen[m.seq] ??= []).push(Date.now());
  });
setTimeout(() => {
  for (const [seq, t] of Object.entries(seen)) console.log(seq, `${t.length}/50`, `${Math.max(...t) - Math.min(...t)} ms`);
  process.exit();
}, 30000);