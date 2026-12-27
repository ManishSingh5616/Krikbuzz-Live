# Krikbuzz Live
Live: https://krikbuzz-live-92o5.onrender.com/

## Setup
1. Copy `.env.example` to `.env` and fill in the values.
2. `docker compose up -d`
3. `npm run build`
4. `npm start`, then open http://localhost:4000

## Test logins
- Fan: fan@krikbuzz.test / hello12345
- Admin: admin@krikbuzz.test / shared privately

## Feature status
| Item | Status |
|---|---|
| M1 Auth and roles | Done; fan blocked from admin route |
| M2 Live score | Done |
| M3 Realtime and catch-up | Done; reconnect test pending |
| M4 Predictions | Done; tested locally |
| M5 Chat | Done; rate limit and word-list blocking tested |
| M6 AI | Done; commentary is batched and delayed, with template lines when the AI quota runs out |
| M7 UI quality | Built; accessibility check pending |
| G1, G2, bonus | Not built |

## Assumptions
- Over numbers in the API start at 1; only the next unstarted over is open.
- "3 for the next one" means the neighbouring bucket.

## AI usage log
- Claude generated the server, client, UI redesign, fixes and docs.
- I ran it locally, tested the API with PowerShell and deployed it.
