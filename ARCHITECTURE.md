# Architecture
```mermaid
flowchart LR
  C[React client] -- REST --> A[Express API]
  C <-- WebSocket --> H[WS hub]
  S[Simulator] --> D[(Postgres)]
  S --> H
  A --> D
  S -. async commentary .-> L[LLM]
  A -. moderation and ask .-> L
```
## Data model
- users(id, email, hash, name, role)
- balls(match_id, seq, game, data JSONB); data holds the delivery, score snapshot and commentary
- predictions(match_id, user_id, game, innings, over, bucket, points); unique per user and over
- chat(id, match_id, user_id, name, text, at)
- summaries(match_id, game, innings, text); one per finished innings

`game` increases on every demo loop, while `seq` never resets.

## Trade-offs
- Publish and join share one in-process queue: gap-free ordering, single instance only.
  Scaling needs Redis pub/sub and one elected simulator.
- A restart begins a new game; open predictions from the old one stay unscored.
- Ask rejects answers containing numbers absent from the data. This cannot catch a real number attached to the wrong player.
- Chat rate limits are held in memory.
