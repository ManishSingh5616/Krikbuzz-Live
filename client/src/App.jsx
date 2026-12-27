import { useEffect, useState } from 'react';
import { api } from './api';
import { useFeed } from './useFeed';

const TABS = {
  Feed: 'M3 11 12 3l9 8M5 10v10h14V10',
  Predict: 'M4 19h16M5 15l5-5 4 3 5-7',
  Chat: 'M4 5h16v11H9l-5 4z',
  Ask: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v1'
};
const label = b => b.wicket ? 'W' : b.extra ? (b.extra === 'wide' ? 'Wd' : 'Nb') : b.runs;
const kind = b => b.wicket ? 'chip w' : b.runs >= 4 ? 'chip big' : 'chip';

const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

function Entry({ hint, button, onSend, voice }) {
  const [v, setV] = useState(''), [busy, setBusy] = useState(false);
  const listen = () => { const r = new Speech(); r.lang = 'en-IN'; r.onresult = e => setV(e.results[0][0].transcript); r.start(); };
  return <form className="composer" onSubmit={async e => { e.preventDefault(); setBusy(true); if (await onSend(v)) setV(''); setBusy(false); }}>
    <input aria-label={hint} placeholder={hint} value={v} onChange={e => setV(e.target.value)} required />
    {voice && Speech && <button type="button" onClick={listen} aria-label="Speak your question">🎤</button>}
    <button disabled={busy}>{button}</button></form>;
}

function Auth({ onUser }) {
  const [signup, setSignup] = useState(false), [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      const r = await api(`/auth/${signup ? 'signup' : 'login'}`, Object.fromEntries(new FormData(e.target)));
      localStorage.setItem('token', r.token); localStorage.setItem('user', JSON.stringify(r.user)); onUser(r.user);
    } catch (x) { setError(x.message); }
  }
  return <section className="card"><h2>Join to predict, chat and ask</h2><form onSubmit={submit}>
    {signup && <label>Name<input name="name" required /></label>}
    <label>Email<input name="email" type="email" required /></label>
    <label>Password<input name="password" type="password" minLength="6" required /></label>
    <button className="primary">{signup ? 'Sign up' : 'Log in'}</button></form>
    <p role="alert">{error}</p>
    <button className="link" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'Create an account'}</button></section>;
}

export default function App() {
  const { balls, chat, status, overs, summary } = useFeed();
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [tab, setTab] = useState('Feed'), [note, setNote] = useState(''), [answer, setAnswer] = useState('');
  const [board, setBoard] = useState(null), [open, setOpen] = useState(null);
  const top = balls[0];
  useEffect(() => { api('/matches/demo/leaderboard').then(r => setBoard(r.leaderboard)).catch(e => setNote(e.message)); }, [overs]);
  useEffect(() => { api('/matches').then(r => setOpen(r.matches[0].open)).catch(() => {}); }, [top?.seq]);
  const run = async fn => { try { await fn(); return true; } catch (e) { setNote(e.message); return false; } };

  return <main>
    <header><h1>Krikbuzz Live</h1><span className="status">{status}</span></header>

    <section className="card score" aria-live="polite">
      {!top ? <p>Waiting for the first ball…</p> : <>
        <h2>{top.team}</h2>
        <div className="panel">
          <p className="total">{top.score.runs}/{top.score.wickets}</p>
          <p>{top.score.overs} overs, run rate {top.score.runRate}</p>
          <div className="recent" aria-label="Last six deliveries">
            {balls.slice(0, 6).reverse().map(b => <span key={b.seq} className={kind(b)}>{label(b)}</span>)}</div>
        </div></>}
    </section>

    <p role="status">{note}</p>

    {tab === 'Feed' && summary && <section className="card"><h2>Innings {summary.innings} summary</h2>
      <p style={{ whiteSpace: 'pre-line' }}>{summary.text}</p></section>}
    {tab === 'Feed' && <section className="card"><h2>Ball by ball</h2><ol className="list">{balls.map(b => <li key={b.seq}>
      <span className={kind(b)}>{label(b)}</span>
      <div><strong>{b.bowler} to {b.batter}</strong> <small>{b.over - 1}.{b.ball}</small><p>{b.commentary}</p></div></li>)}</ol></section>}

    {tab === 'Predict' && <>
      {!user ? <Auth onUser={setUser} /> : open && <section className="card"><h2>Runs in over {open.over}, innings {open.innings}</h2>
        <div className="panel buckets">{['0-5', '6-10', '11+'].map(bucket => <button key={bucket} onClick={() => run(async () => {
          await api('/matches/demo/predictions', { innings: open.innings, over: open.over, bucket }); setNote(`Locked in ${bucket}`);
        })}>{bucket}</button>)}</div></section>}
      <section className="card"><h2>Leaderboard</h2>{!board ? <p>Loading…</p> : !board.length ? <p>No predictions yet. Make the first one.</p> :
        <ol className="list">{board.map((r, i) => <li key={i}><span className="chip">{i + 1}</span><strong>{r.name}</strong><span className="end">{r.points} points</span></li>)}</ol>}</section></>}

    {tab === 'Chat' && <section className="card"><h2>Fan chat</h2>
      {!chat.length && <p>No messages yet. Say something about the match.</p>}
      <ul className="list" aria-live="polite">{chat.map(c => <li key={c.id}><span className="chip avatar" aria-hidden="true">{c.name[0].toUpperCase()}</span>
        <div><strong>{c.name}</strong><p>{c.text}</p></div></li>)}</ul>
      {user && <Entry hint="Type a message" button="Send" onSend={text => run(async () => { await api('/matches/demo/chat', { text }); setNote(''); })} />}</section>}

    {tab === 'Ask' && user && <section className="card"><h2>Ask the match</h2>
      {answer && <p className="panel" aria-live="polite">{answer}</p>}
      <Entry voice hint="Who is the top scorer?" button="Ask" onSend={question => run(async () => setAnswer((await api('/matches/demo/ask', { question })).answer))} /></section>}

    {(tab === 'Chat' || tab === 'Ask') && !user && <Auth onUser={setUser} />}

    <nav aria-label="Sections">{Object.entries(TABS).map(([t, d]) => <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); setNote(''); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{t}</button>)}</nav>
  </main>;
}
