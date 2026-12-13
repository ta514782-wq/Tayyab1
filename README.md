# SALES STORE — Interactive DBMS Learning & Retail Management Platform

**Course:** COMP 351 — Database Management Systems  
**Degree:** BS Mathematics (Post-ADP), 4th Semester  
**University:** Bahauddin Zakariya University (BZU), Multan — CASPAM  
**Project Owner:** Tayyab Ali  
**Instructor:** Dr. Imran Javaid  

---

## Architecture Overview

```text
Browser UI (React 19 + TypeScript + Tailwind CSS v4 + Chart.js)
  ↓  /api/* (Authorization: Bearer JWT held in JS memory)
Node.js / Express API (src/server/app.ts, server.ts, api/index.ts)
  ↓  Parameterized SQL ($1, $2) & Transaction Pool (pg)
Neon Serverless PostgreSQL
  ↓  PK/FK Constraints · CHECK Constraints · Triggers · Views · fn_place_sale()
```

## Implemented Modules

- `/dashboard` — Live analytics dashboard (12 KPIs, 8 Chart.js visualizations, store/category/date filters, CSV export).
- `/database-explorer` — Dynamic `information_schema` & `pg_catalog` introspection with interactive zoom/pan/draggable ER diagram, constraints, sample rows, views, triggers, and stored functions.
- `/inventory` — Multi-store product CRUD, category & supplier management, transactional restocking, and `stock_movements` history.
- `/sales` — Retail POS checkout with barcode lookup, store-scoped permissions, transactional processing (`fn_place_sale` / `BEGIN ... FOR UPDATE ... COMMIT`), and printable receipts.
- `/sql-playground` — Controlled PostgreSQL query workbench (`BEGIN READ ONLY` + 5,000ms timeout + sandboxed `BEGIN ... ROLLBACK` CRUD demonstrations).
- `/dbms-lab` — Interactive Normalization Simulator (`UNF → 1NF → 2NF → 3NF`), ER Modeling Lab, Constraint Violation Simulator, and DBMS Concept Deck.
- `/transaction-lab` — Live PostgreSQL `BEGIN`, `COMMIT`, and `ROLLBACK` timeline demonstrating ACID guarantees and insufficient-stock rollback.
- `/security` — JWT login, backend RBAC role matrix, dynamic RLS inspection, parameterized SQL defense, and `audit_log` explorer.
- `/reports` — 10 Business Intelligence reports with filters, Chart.js graphs, CSV export, and print-to-PDF.
- `/documentation` — 21-section academic & technical specification.
- `/competition-demo` — 17-step fullscreen presentation mode with Viva Q&A preparation.
- `/competition-rubric` — 13-criteria (100 marks) rubric alignment checklist.
- `/testing` — Live executable QA runner verifying DB connectivity, SQL guardrails, auth boundaries, and rollback integrity.

---

## Environment Variables Setup

Configure these secrets in your **AI Studio Secrets panel**, local `.env`, or **Vercel Environment Variables** (never commit `.env` or hardcode secrets):

```env
DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<database>?sslmode=require
JWT_SECRET=<at-least-32-character-random-secret>
```

---

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite server listens on port `3000`.

## Deploying to Vercel

1. Push this repository to GitHub (confirm `.env` is ignored by `.gitignore`).
2. Import the repository into Vercel.
3. Add `DATABASE_URL` and `JWT_SECRET` under **Project Settings → Environment Variables**.
4. `vercel.json` automatically builds the Vite frontend (`dist/`) and routes `/api/*` requests to `api/index.ts`.
