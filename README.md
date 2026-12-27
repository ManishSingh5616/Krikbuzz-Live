# Krikbuzz Live

## Setup
    cp .env.example .env          # fill JWT_SECRET, ADMIN_PASSWORD, LLM_*
    docker compose up -d
    npm run build
    npm start                     # http://localhost:4000
Development: `npm start`, then `npm run dev --prefix client`.
Deploy: one Node web service plus Postgres; build `npm run build`, start `npm start`.

## Test logins
Admin: ADMIN_EMAIL / ADMIN_PASSWORD from your environment. Fan: sign up in the app.
Add the deployed test credentials here before submitting.

## Feature status
| Item | Status |
|---|---|
| M1–M7 | Implemented, not yet tested |
| G1 Redis scaling, G2 innings summary, bonus | Not built |

## Assumptions
- Overs in the API are 1-based. Only the next unstarted over accepts predictions.
- "3 for the next one" means the neighbouring bucket.
- AI commentary runs only while someone is watching (saves quota). A template line is used if the LLM fails.
- Without an LLM key, moderation uses a word list and Ask answers only top scorer.

## AI usage log
- Claude generated the initial server, client and docs. Record your own changes and checks here.
