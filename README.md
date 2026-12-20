# Smart Support & Lead Triage Hub

A small full-stack app for the Winnoviz internship assignment. You submit a customer message, an LLM tags it with a category and urgency, writes a one-line summary and drafts a reply, and everything is saved in a database. The inbox lets you filter and mark items as New, Reviewed or Resolved.

Live app: `<your-render-url>`
Walkthrough video: `<your-video-link>`

## Tech stack

- Frontend: plain HTML, CSS and JavaScript (one page, served by the backend)
- Backend: Node.js 22 with Express
- Database: PostgreSQL on Neon in production, SQLite locally
- LLM: Groq API, `llama-3.1-8b-instant` (free tier)
- Hosting: Render

## How it works

1. The form sends `POST /api/inquiries` with name, contact and message.
2. The server validates the input, then asks Groq for JSON with `category`, `urgency`, `summary` and `suggested_reply`.
3. The JSON is checked (valid category and urgency, no empty fields). If the call times out, gets rate limited, returns bad JSON or the key is missing, the inquiry is saved anyway as `Needs Manual Review` / `Medium` and the error is logged.
4. The row is saved to the database and shown in the inbox. Status changes go through `PATCH /api/inquiries/:id`.

```
server/
  index.js         starts the server
  app.js           routes and validation
  triage.js        Groq call, JSON check, fallback
  db.js            Postgres / SQLite
  triage.test.js   tests
public/index.html  the UI
```

### API

- `POST /api/inquiries` body `{name, contact, message}`
- `GET /api/inquiries?status=New` (status is optional)
- `PATCH /api/inquiries/:id` body `{status: "New" | "Reviewed" | "Resolved"}`
- `GET /api/health`

## Run locally

```bash
npm install
cp .env.example .env     # put your GROQ_API_KEY in it
npm start                # http://localhost:3000
npm test
```

If `DATABASE_URL` is empty, a SQLite file is created in `data/`. If there is no `GROQ_API_KEY`, the app still runs and every inquiry goes through the fallback.

## Deploy

1. Create a free database on Neon and copy the connection string.
2. Push this repo to GitHub.
3. On Render, create a Web Service from the repo (`render.yaml` is included) and set `GROQ_API_KEY` and `DATABASE_URL`.
4. Tables are created automatically on first start.

Render's free plan sleeps when idle, so the first load can take around 30 seconds. Data is not lost because it is stored in Neon.

## Not done yet

- No login or rate limiting on the submit endpoint.
- Failed triage is not retried automatically. A "re-run triage" button would be a good next step.
