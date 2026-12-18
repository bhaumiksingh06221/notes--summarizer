<div align="center">

<img src="./docs/assets/banner.jpg" alt="CogniStudy AI — Smart AI Study Assistant" width="100%" />

<br />

# CogniStudy AI — Smart AI Study Assistant

**Transform lengthy lecture notes into structured summaries, active-recall flashcards, self-testing quizzes, and visual mind maps powered by Google Gemini.**

[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js_20%2F22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)

[Features](#-key-features) • [Architecture](#-architecture) • [Quick Start](#-quick-start) • [API Reference](#-api-reference) • [Scripts & Verification](#-scripts--verification)

</div>

---

## ✨ Key Features

| Feature | What It Does |
| :--- | :--- |
| 📝 **AI Notes Summarizer** | Converts raw lecture text (20–25,000 chars) into clean, structured study notes via `@google/genai`. |
| 🃏 **Active-Recall Flashcards** | Generates interactive question-and-answer flashcard decks tailored to your study material. |
| 🧠 **AI Quiz Generator** | Builds self-testing quizzes to check comprehension and reinforce weak areas. |
| 🕸️ **Visual and Interactive Mind Maps** | Maps key concepts and relationships into structured mind-map nodes. |
| 🤖 **CogniStudy AI Tutor** | Context-aware AI chat assistant (`Explain Simply`, `Summarize Notes`, `Practice Questions`). |
| 📚 **Study Vault & Dashboard** | Save, favorite, filter, and track study items, recent activity, and notifications across sessions. |

---

## 🏗 Architecture

CogniStudy AI pairs a multi-page **Vite** frontend with a typed **Express + TypeScript** backend, server-side **Gemini AI** integration, and a pluggable **Repository** layer with automatic fallback.

```mermaid
flowchart LR
    UI["Multi-Page Frontend<br/>(Dashboard · Notes · Flashcards · Quiz · Mind Map)"] --> API["Express + TypeScript API<br/>(Security Headers · Rate Limiter)"]
    API --> AI["GeminiStudyAi<br/>(@google/genai SDK)"]
    API --> REPO{"Repository Layer"}
    REPO -->|Primary| SUPA[("Supabase<br/>PostgreSQL")]
    REPO -->|Fallback| SQLITE[("SQLite<br/>Local Persistent")]
    REPO -->|Dev / Test| MEM[("In-Memory<br/>Store")]
```

### Security & Storage Highlights
- **Server-Side AI Key**: `GEMINI_API_KEY` stays strictly on the server and is never bundled or exposed to the browser.
- **Auth & Rate Limiting**: Passwords use salted `scrypt` hashing with timing-safe comparison, protected by `authLimiter` and `aiLimiter` middleware plus 1 MB JSON payload limits.
- **Zero-Config Fallback**: Automatically uses Supabase when configured, falls back to local SQLite persistence, or runs in-memory (`STORAGE_TYPE=in-memory`).

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** 20 or 22 LTS (Node 22 recommended)
- **npm** v10+

### 1. Clone & Install
```bash
git clone https://github.com/bhaumiksingh06221/notes--summarizer.git
cd notes--summarizer
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Add your `GEMINI_API_KEY` inside `.env` for live AI generation (without a key, the UI and study vault still work, while AI endpoints return `503 GEMINI_NOT_CONFIGURED`).

<details>
<summary>⚙️ Environment Variables Reference</summary>

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Server port |
| `HOST` | `0.0.0.0` | Bind host |
| `GEMINI_API_KEY` | — | Google Gemini API key (server-side only) |
| `GEMINI_MODEL` | — | Optional Gemini model override |
| `STORAGE_TYPE` | `supabase` | `supabase`, `sqlite`, or `in-memory` |
| `DATABASE_PATH` | — | Custom SQLite database file path |
| `SUPABASE_URL` | — | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | — | Supabase service role key |

</details>

### 3. Run Locally
```bash
npm run dev
```
Open **`http://localhost:3000`** — Express serves both the Vite multi-page frontend and `/api/*` endpoints on the same origin.

<details>
<summary>🛠️ Separate Terminal & Production Run Modes</summary>

- **API only** (`http://127.0.0.1:5000`):
  ```bash
  npm run dev:api
  ```
- **Web only** (`http://localhost:3000` with `/api` proxy):
  ```bash
  npm run dev:web
  ```
- **Production Build & Start**:
  ```bash
  npm run build
  npm start
  ```

</details>

---

## 📡 API Reference

All responses return JSON (`204 No Content` on successful deletions). Errors follow `{ "error": "string", "code": "ERROR_CODE" }`.

<details>
<summary>🔐 Auth & Health Endpoints</summary>

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | No | Server health, active storage adapter, and Gemini status |
| `POST` | `/api/signup` | No | Register student account and start session |
| `POST` | `/api/login` | No | Authenticate credentials and issue session token |
| `POST` | `/api/auth/google` | No | Google authentication |
| `POST` | `/api/logout` | Yes | Invalidate active session token |

</details>

<details>
<summary>✨ AI Generation Endpoints</summary>

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/summarize` · `/api/ai/summarize` | Generate structured summary from notes |
| `POST` | `/api/flashcards/generate` · `/api/ai/flashcards` | Synthesize active-recall flashcard deck |
| `POST` | `/api/quiz/generate` · `/api/ai/quiz` | Generate self-testing quiz questions |
| `POST` | `/api/mindmap` · `/api/mindmap/generate` · `/api/ai/mindmap` | Generate structured concept mind map |
| `POST` | `/api/ai/chat` | Interactive AI Tutor chat |
| `POST` | `/api/ai/transform` | Transform or rewrite study content |

</details>

<details>
<summary>📚 Study Vault, Profile & Activity Endpoints</summary>

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/bootstrap` | Yes | Load profile, study items, activities, and notifications |
| `GET` | `/api/items` | Yes | List/filter study items (`all`, `note`, `flashcards`, `quiz`, `favorites`) |
| `POST` | `/api/items` | Yes | Save a note, flashcard deck, or quiz |
| `GET` / `PUT` / `DELETE` | `/api/items/:id` | Yes | Read, update, or delete a study item |
| `PATCH` | `/api/items/:id/favorite` | Yes | Toggle favorite status |
| `GET` / `PUT` | `/api/profile` | Yes | Read or update student profile |
| `GET` / `POST` | `/api/activities` | Yes | List or log study activity |
| `DELETE` | `/api/activities/:id` | Yes | Dismiss an activity record |
| `GET` | `/api/notifications` | Yes | Fetch student notifications |
| `PATCH` | `/api/notifications/read` | Yes | Mark all notifications as read |

</details>

---

## 📁 Project Structure

<details>
<summary>View key directories & files</summary>

```text
├── backend/
│   ├── src/
│   │   ├── middleware/     # Security headers & rate limiters
│   │   ├── repository/     # Repository interface, Supabase, SQLite & In-Memory adapters
│   │   ├── routes/         # AI, Auth, Items, and Profile route handlers
│   │   ├── services/       # Gemini AI & scrypt auth services
│   │   └── app.ts          # Express app assembly
│   └── test/               # Auth, items, AI, profile, database & security tests
├── frontend/               # Multi-page UI (dashboard, notes, flashcards, quiz, mindmap, library)
├── docs/assets/            # README visual assets
├── server.ts               # Unified dev/prod server entrypoint
├── supabase_setup.sql      # PostgreSQL schema for Supabase
└── vercel.json             # Vercel deployment configuration
```

</details>

---

## ✅ Scripts & Verification

```bash
npm run lint    # TypeScript typecheck (tsc --noEmit)
npm test        # Run backend test suite (auth, items, ai, profile, database, security)
npm run build   # Build production Vite bundle and copy static assets
```
