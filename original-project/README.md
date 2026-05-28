# EffiChain

EffiChain is a Web2 MVP for a deposit-based goal commitment community.

Users create small deposit challenges, check in every day, and receive anonymous review from other users. The current MVP uses a local Node.js backend and a JSON file database to simulate deposit custody, check-ins, voting, rewards, points, trust, and badges.

## Features

- Create deposit challenges with `1 yuan / day`
- Submit daily check-ins
- Simulate anonymous review with `7 reviewers, 5 approvals required`
- Vote on review tasks: pass, reject, or request more proof
- Simulate successful settlement:
  - `80%` refunded to the challenger
  - `15%` allocated to the reviewer reward pool
  - `5%` allocated to platform maintenance
- Simulate a 48-hour appeal period
- Track balance, points, trust score, completion count, logs, and badges
- Persist MVP state in `data/db.json`
- Serve the frontend from the same Node.js backend

## Requirements

- Node.js 20 or newer

No npm dependencies are required for the current MVP.

## Start

```powershell
cd D:\desktop\remake\blockchain
npm start
```

Then open:

```text
http://localhost:3000
```

You can also open `index.html` directly, but that uses local demo mode. To use backend persistence, open the `localhost` URL.

## Scripts

```powershell
npm start
```

Starts the local backend and static frontend server.

```powershell
npm run check
```

Runs JavaScript syntax checks for the server, frontend, and browser smoke test.

```powershell
npm run smoke:browser
```

Runs the Edge-based browser smoke test. Start the server first, or set `EFFICHAIN_URL` to a running app URL.

## Project Structure

```text
.
├── app.js                              # Frontend logic
├── index.html                          # Static UI
├── styles.css                          # UI styles
├── server.js                           # Node.js API and static server
├── package.json                        # Project scripts
├── data/
│   └── db.json                         # Local JSON database
├── scripts/
│   └── edge-smoke-test.js              # Browser smoke test
├── goal-commitment-community-mvp.md    # Early product framework
└── PROJECT_INTRO_ZH.md                 # Chinese project introduction
```

## API

### Health

```http
GET /api/health
```

Returns API status.

### State

```http
GET /api/state
```

Returns the full MVP state.

### Create Challenge

```http
POST /api/challenges
Content-Type: application/json

{
  "title": "连续早起 7 天",
  "days": 7,
  "task": "每天 7:30 前上传起床照片和今日计划。",
  "proofType": "文字 + 图片"
}
```

### Submit Check-In

```http
POST /api/challenges/:id/checkins
Content-Type: application/json

{
  "proof": "7:12 起床照片 + 今日计划"
}
```

### Simulate Approval

```http
POST /api/challenges/:id/approve
```

Simulates a 5-of-7 approval result for the current pending check-in.

### Vote On Review

```http
POST /api/reviews/:id/vote
Content-Type: application/json

{
  "type": "pass",
  "comment": "证明清楚，符合目标要求。"
}
```

`type` can be `pass`, `reject`, or `need`.

### Seed Review Task

```http
POST /api/reviews/seed
```

Adds a simulated review task.

### Top Up Demo Balance

```http
POST /api/wallet/top-up
Content-Type: application/json

{
  "amount": 20
}
```

### Reset Demo Data

```http
POST /api/reset
```

Resets `data/db.json` to the seed state.

## Current Limitations

- No real user authentication yet
- No real payment integration yet
- No real file upload yet
- No database server yet; data is stored in `data/db.json`
- No blockchain integration yet
- Review assignment and appeal logic are still simulated

## Suggested Next Steps

- Add user registration and login
- Replace JSON persistence with PostgreSQL
- Add image upload for check-in proof
- Implement real review assignment rules
- Add appeal workflow
- Add payment or wallet abstraction
- Later, move deposit custody, settlement, key hashes, and badges to Web3 smart contracts
