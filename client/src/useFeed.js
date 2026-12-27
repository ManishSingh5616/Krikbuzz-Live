import { useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useFeed() {
  const [balls, setBalls] = useState([]), [chat, setChat] = useState([]);
  const [status, setStatus] = useState('Connecting'), [overs, setOvers] = useState(0);
  const last = useRef(null);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    let ws, timer, stopped = false;
    const retry = () => { if (!stopped) { setStatus('Reconnecting'); timer = setTimeout(connect, 1500); } };
    async function connect() {
      try {
        if (last.current === null) {
          const { balls } = await api('/matches/demo/balls?since=0');
          last.current = Math.max(0, (balls.at(-1)?.seq ?? 0) - 60);
        }
      } catch { return retry(); }
      if (stopped) return;
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${last.current}`);
      ws.onopen = () => setStatus('Live');
      ws.onclose = retry;
      ws.onmessage = e => {
        const d = JSON.parse(e.data);
        if (d.type === 'ball' && d.seq > last.current) { last.current = d.seq; setBalls(b => [d, ...b].slice(0, 60)); }
        if (d.type === 'commentary') setBalls(b => b.map(x => x.seq === d.seq ? { ...x, commentary: d.text } : x));
        if (d.type === 'chat') setChat(c => c.some(x => x.id === d.id) ? c : [...c, d].slice(-50));
        if (d.type === 'leaderboard') setOvers(n => n + 1);
        if (d.type === 'summary') setSummary(d);
      };
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); ws?.close(); };
  }, []);
  return { balls, chat, status, overs, summary};
}
