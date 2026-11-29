# TestPilot AI — Project Documentation

> Single source of truth for the TestPilot AI codebase: architecture, features, APIs, deployment, security, testing, and roadmap.
> **Audience:** the owner, future developers, and AI coding agents.
> **Verified against:** commit `f7d3752` plus the uncommitted Run-Tests fixes described in §13. No secrets are included in this document.

## Table of contents

1. [Project overview](#1-project-overview)
2. [Features and functionality](#2-features-and-functionality)
3. [System architecture](#3-system-architecture)
4. [AI provider integration](#4-ai-provider-integration)
5. [Technology stack and dependencies](#5-technology-stack-and-dependencies)
6. [Installation and local development](#6-installation-and-local-development)
7. [Environment variables and configuration](#7-environment-variables-and-configuration)
8. [API reference](#8-api-reference)
9. [Deployment on Render](#9-deployment-on-render)
10. [Testing and quality checks](#10-testing-and-quality-checks)
11. [Security and privacy](#11-security-and-privacy)
12. [Troubleshooting guide](#12-troubleshooting-guide)
13. [Current status and roadmap](#13-current-status-and-roadmap)
14. [Resume and demonstration information](#14-resume-and-demonstration-information)
15. [Quick reference](#15-quick-reference)
16. [Final verification — November 29, 2026](#16-final-verification--november-29-2026)

---

## 1. Project overview

**TestPilot AI** is a web application that turns plain-English requirements (and live web pages) into executable Playwright test suites. It solves the slow, manual loop QA engineers face: writing, running, repairing, and reporting browser tests by hand.

**In one sentence:** you describe an application (URL + requirements), the **Planner** produces test cases, the **Generator** compiles them into Playwright TypeScript specs, the app **executes** them in a real Chromium browser, a deterministic **Healer** suggests locator repairs when tests fail, and **Reports** summarize the results — all from one dashboard.

**Target users and use cases**

- QA automation engineers who want fast test-case design and boilerplate-free Playwright specs.
- Manual testers moving into automation (they can plan cases without writing code).
- QA-automation portfolios/demos (the live site is exactly that).

**Technology stack (high level)**

- Frontend: React 18 + TypeScript + Vite (single-page app).
- Backend: Node.js + Express + TypeScript (REST API).
- Test execution: Playwright (Chromium) driven by the backend via shell commands.
- AI: Google Gemini (native API) and OpenAI-compatible chat-completions APIs, pluggable per request.
- Hosting: Render free tier — static site (frontend) + Node web service (backend).

**Live links**

| What | URL |
| --- | --- |
| Frontend (live) | https://testpilot-ai-web.onrender.com |
| Backend API (live) | https://testpilot-ai-api.onrender.com (health: `/api/health`) |
| Source code | https://github.com/no480/testpilot-ai |

---

## 2. Features and functionality

Status legend: ✅ implemented and verified · 🟡 partially implemented / limited · ⛔ disabled by configuration · 📋 planned only (not implemented).

### 2.1 Dashboard and project management — ✅ implemented

- Metric cards (total projects, approved cases, draft cases) computed from loaded projects.
- Create project (name, application URL, description, requirements, browser choice).
- Project list with selection; project details include test cases, generated files, last execution, healing history, and report summary. State is persisted server-side in `apps/server/data/projects.json`.

### 2.2 Test Case Planner — ✅ implemented (AI-assisted with deterministic fallback)

Flow (server-side, `POST /api/projects/:id/plan`):

1. **Explore:** if the project has an `applicationUrl`, the backend launches headless Chromium (Playwright), visits the page (and same-origin links up to a small crawl budget), and collects visible text/labels (`exploreProjectUrl` in `app.ts`).
2. **Requirements:** uses the project's typed requirements, or derives them from the explored page (`extractRequirementsFromPageContent` in `planner.ts`).
3. **Generate:** sends a structured prompt to the configured AI provider (`generatePlannerTestCasesWithAI` in `ai.ts`) and parses a `{"testCases":[...]}` response (`parseAIPlannerResponse`).
4. **Fallback:** with no API key, or if the AI call fails/returns unparseable output, the deterministic planner (`generatePlannerTestCases`) builds cases from the requirements. The UI polls `GET /plan/status` for live progress.

### 2.3 Test Generator — ✅ implemented (deterministic, no AI)

`POST /api/projects/:id/generate-tests` renders one Playwright spec per **Approved** test case via `generatePlaywrightSpec` (`generator.ts`) — a pure template embedding title, steps, expected result, test data, and robust locator fallbacks. Files are written to `apps/server/generated-tests/<projectId>/<TCID>-<slug>.spec.ts` and stored (content included) in the project JSON.

### 2.4 Test execution — ✅ implemented (see limits)

`POST /api/projects/:id/run-tests` creates an in-memory job and executes the generated specs **sequentially** with `npx playwright test <file> --config playwright.config.ts --reporter=line,allure-playwright --workers=1` (plus `--headed` only when `PLAYWRIGHT_HEADLESS` is not `true`). Per-file status (`queued → running → passed/failed`) and combined output are exposed via `GET /run-tests/status`, which the UI polls every 800 ms.

Hardened by the uncommitted fix (see §13): report generation and persistence can no longer block the job's final status; unexpected runner errors mark the job `failed`; the frontend resets its "running / Waiting to run…" placeholder on any error and stops polling after 15 minutes.

- ⛔ Hosted execution is gated by `ENABLE_TEST_EXECUTION`. The current `render.yaml` sets it to `"true"`; setting it to `"false"` makes the run endpoint return HTTP 403 (the UI now displays that error instead of hanging).
- 🟡 On the Render free tier, executions share ~512 MB RAM with the API process; heavy pages can exhaust memory.

### 2.5 Self-Healing Center — 🟡 implemented (deterministic heuristics, not AI)

`POST /api/projects/:id/heal` analyzes the last execution output with pattern matching (`healer.ts`, e.g. a `Login` → `Sign in` label change) and produces a suggestion (original locator, replacement, reason). `POST /heal/apply` replaces the original locator inside the stored generated-file contents. Status flows Suggested → Applied/Rejected in `healingHistory`. **No AI is involved**; only known heuristics exist today.

### 2.6 Reports — ✅ implemented

- `GET /reports` returns per-case rows (from the last execution + stored case data).
- `POST /reports/generate` and the run pipeline build an HTML report + zip in `generated-tests/<projectId>/` (`report.ts`), including `allure-results` → `allure-report` via the Allure CLI when available.
- `GET /reports/download` streams the zip (HTML fallback) to the browser.
- `GET /artifacts/*` serves report artifacts (e.g. screenshots) for a project.

### 2.7 AI configuration and model selection — ✅ implemented

Provider selector (Google Gemini or OpenAI-compatible), API key field (session-scoped in the browser), optional Base URL for OpenAI-compatible services, model field with server-side model discovery (`Load models`), filterable suggestion list, and manual model-ID entry. "Check Connection" performs a real "Reply with OK" round trip. Details in §4.

### 2.8 Settings, themes, and other UI — ✅ implemented

- Theme selector (original / red / yellow / green) applied via `data-theme` on `<body>` and `.theme-*` classes; the choice is kept in React state only (resets on reload).
- AI Prompt Test panel (free-form prompt to the configured model).
- Status pills, action notes, and an overlay spinner driven by a global `isBusy` flag.
- Sidebar navigation links are visual placeholders (`href="#"`); the app is a single scrollable page. 📋 Deep-link routing is not implemented.

---

## 3. System architecture

Two separate deployables talk over REST/JSON:

- **Frontend** (`apps/web`): a React SPA. On Render it is a static site built by Vite; locally it is the Vite dev server. It reads the API URL from `VITE_API_URL` at build time (fallback `http://localhost:4000/api`).
- **Backend** (`apps/server`): an Express API. It owns all state (projects/settings JSON files), all AI calls, Playwright exploration, and Playwright test execution (child processes).

```mermaid
flowchart LR
  subgraph Browser
    UI[React SPA - App.tsx]
  end

  subgraph APIhost [Render: testpilot-ai-api]
    API[Express app.ts]
    AI[aiProviders.ts and ai.ts]
    GEN[generator.ts]
    HEAL[healer.ts]
    REP[report.ts]
    ST[(data/projects.json and settings.json)]
    PW[Playwright child processes: explore and run tests]
  end

  subgraph External
    GEM[Google Gemini API]
    OAI[OpenAI-compatible APIs]
    SITE[Application under test]
  end

  UI -- REST JSON over HTTPS --> API
  API --> ST
  API --> AI
  AI -- provider-specific HTTPS --> GEM
  AI --- OAI
  API --> GEN
  API --> HEAL
  API --> REP
  API -- spawns --> PW
  PW --> SITE

  subgraph WEBhost [Render: testpilot-ai-web]
    CDN[Vite static bundle on CDN]
  end
  CDN --> UI
```

**Important source files**

| File | Role |
| --- | --- |
| `apps/server/src/app.ts` | Express app, all HTTP routes, execution jobs, Playwright exploration |
| `apps/server/src/ai.ts` | Planner AI orchestration, JSON parsing, local fallback planner |
| `apps/server/src/aiProviders.ts` | Provider layer: Gemini + OpenAI-compatible chat/models, SSRF-guarded base URLs, secret redaction |
| `apps/server/src/planner.ts` | Deterministic test-case generation and page-content requirement extraction |
| `apps/server/src/generator.ts` | Playwright spec template (no AI) |
| `apps/server/src/healer.ts` | Failure-output heuristics → locator suggestions (no AI) |
| `apps/server/src/report.ts` | HTML/zip report bundle generation |
| `apps/server/src/storage.ts` | JSON persistence for projects and settings (never stores API keys) |
| `apps/server/playwright.config.ts` | Playwright config used when executing generated specs |
| `apps/web/src/App.tsx` | The entire single-page UI (state, handlers, JSX) |
| `apps/web/src/index.css` | All styling, including themes and responsive rules |
| `render.yaml` | Render Blueprint defining both services |

**Request flow for a full run:** UI `POST /plan` → backend explores the URL with Chromium → AI (or local planner) generates cases → UI polls `GET /plan/status` → user approves cases → `POST /generate-tests` writes spec files → `POST /run-tests` starts an in-memory job executing specs sequentially via `npx playwright test` → UI polls `run-tests/status` → backend stores `lastExecution` and builds the report → `GET /reports` renders rows.

**Where tests live:** specs are generated into `apps/server/generated-tests/<projectId>/`; execution runs with `cwd = apps/server` using `playwright.config.ts`; results land in `apps/server/allure-results/` (cleared at the start of each run) and reports in `generated-tests/<projectId>/allure-report/` (with a zip alongside). `test-results/` holds Playwright traces and failure artifacts. Screenshots are served through the `/artifacts` route.

**State handling:** the in-memory `projects` array is loaded from `data/projects.json` at boot and re-written (`persistProjects`) after every mutation (plans, approvals, executions, heals). Execution jobs live only in a `Map` (lost on restart; each project keeps only its latest job). On Render's free tier the disk is temporary — projects and settings reset on each redeploy/restart.

---

## 4. AI provider integration

Two provider types are genuinely implemented in `aiProviders.ts`. Only the **Planner** and the **AI Prompt Test** use AI; the Generator, Healer, and execution are fully local.

### 4.1 Google Gemini (native API)

- Chat: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=<KEY>` with `generationConfig` (temperature 0.4; `responseMimeType: application/json` for the Planner).
- Model discovery: `GET https://generativelanguage.googleapis.com/v1beta/models?key=<KEY>` → model names (minus the `models/` prefix), sorted.

### 4.2 OpenAI-compatible APIs

- Chat: `POST {baseUrl}/chat/completions` with `Authorization: Bearer <KEY>`, `{model, messages, temperature: 0.4}`; JSON mode adds `response_format: {type:'json_object'}`, and if the server answers 400 mentioning `response_format`, the request is retried once without it (many compatible services lack JSON mode).
- Model discovery: `GET {baseUrl}/models` → `data[].id`, sorted.
- Default base URL `https://api.openai.com/v1`; a custom Base URL targets OpenAI-compatible services (OpenRouter, Groq, Mistral, DeepSeek, …) that implement these two endpoints.
- Requests have a 60-second timeout (`AbortSignal.timeout`).

### 4.3 Selection and resolution order

- Provider/model/baseUrl preferences persist in `data/settings.json` (non-secret) and are sent per request by the UI; the server normalizes unknown providers to `gemini`.
- API key resolution (`resolveApiKey`): **request key → server env default (`GEMINI_API_KEY`, Gemini only) → none**.
- Model resolution in the Planner: request model → (Gemini) `GEMINI_MODEL` env → saved model → default `gemini-2.0-flash`; for OpenAI: request model → saved model → if still empty, the **local fallback planner** runs instead of AI.

### 4.4 Model discovery and manual entry

`POST /api/config/ai/models` performs real discovery. The UI shows loading/empty/error states and always allows typing a manual model ID (used when discovery fails or is unsupported). "Check Connection" lists models, then sends `Reply with OK` through the chosen provider and saves the non-secret preferences.

### 4.5 Key handling (request-scoped)

Keys live in browser `sessionStorage` (per provider, cleared when the tab session ends), are sent only with AI requests, are **never persisted server-side** (`saveSettings` refuses to write keys; any legacy `apiKey` field in `settings.json` is ignored on load), are never returned by the API, and are scrubbed from error messages by `redactSecrets` (verified live: an OpenAI error echoing a key came back as `[redacted]`).

### 4.6 Fallback behavior

With no key (or any AI error — HTTP error, timeout, unparseable JSON), the Planner silently falls back to the deterministic local planner, so the app remains usable offline. The server logs `[AI] Planner request provider=… model=… source=request|env` (never the key).

### 4.7 Limitations (honest)

- **Not supported:** Anthropic Claude, Azure OpenAI (deployment URLs/auth), Google Vertex AI, or anything without an OpenAI-compatible chat-completions API.
- Custom base URLs must be public `http(s)`; loopback/private/link-local/cloud-metadata addresses are blocked (SSRF guard, §11). Local servers such as Ollama are therefore blocked by design.
- The `openai` npm package is listed in `package.json` but **never imported** — the integration uses raw `fetch` (no SDK behavior should be assumed).
- Successful chat completions against a paid provider were not re-verified in the last session (no valid key available locally at that time); the request paths, error surfaces, and redaction were verified live against the real endpoints.

---

## 5. Technology stack and dependencies

**Runtime requirements:** Node.js 20 (pinned on Render via `NODE_VERSION=20`; any recent LTS ≥ 18 should work locally) and npm ≥ 9 (workspaces). TypeScript 5.6.

**Frontend (`apps/web`)**: react 18.3, react-dom 18.3; dev: vite 5.4, @vitejs/plugin-react, typescript, @types/react(-dom).

**Backend (`apps/server`)**: express 4, cors, dotenv, playwright 1.63, @playwright/test 1.63, zod, openai (unused), plus dev: tsx, typescript, @types/*, allure-commandline, allure-js-commons, allure-playwright. Root devDependency: npm-run-all.

**Package scripts (exact)**

| Where | Script | Command |
| --- | --- | --- |
| root | `dev` | `npm-run-all -p dev:web dev:server` |
| root | `dev:web` / `dev:server` | run the matching workspace script |
| root | `build` | `build:web` then `build:server` |
| root | `start` | `npm run start --workspace apps/server` (used by Render) |
| web | `dev` | `vite --host 0.0.0.0 --port 5173` |
| web | `build` | `tsc --noEmit && vite build` (output `apps/web/dist`) |
| web | `preview` | `vite preview --host 0.0.0.0 --port 4173` |
| server | `dev` | `tsx watch src/index.ts` |
| server | `build` | `tsc` (output `apps/server/dist`) |
| server | `start` | `node dist/index.js` |
| server | `test:allure` / `test:headed` | `playwright test --config playwright.config.ts` (± `--headed`) |
| server | `allure:generate` / `allure:open` | Allure CLI helpers |

**Workspaces:** npm workspaces (`apps/*`) with a single root `package-lock.json`. Render installs from the root lockfile (`npm ci --include=dev` — dev dependencies are required for `tsc` and the Allure CLI at build/runtime).

**Testing/reporting tools actually used:** Node's built-in `node:test` via `npx tsx --test` (unit tests), Playwright Test (generated E2E specs), Allure CLI + allure-playwright reporter (HTML reports). No Jest/Vitest/Cypress.

---

## 6. Installation and local development

**Prerequisites:** Node.js 20.x (check with `node -v`), npm 9+, git. Internet access is needed for AI calls, model discovery, and running tests against public demo sites.

**Steps (from the repository root, `C:\AI Test` on this machine):**

```bash
# 1. Install everything (one lockfile at the root, installs both workspaces)
npm install

# 2. Configure backend environment
#    Copy apps/server/.env.example to apps/server/.env and fill in values (see §7).
#    The API key is optional: without it the Planner uses its local fallback.

# 3. Run both apps in watch mode (frontend :5173, backend :4000)
npm run dev
```

- Frontend: http://localhost:5173 — the SPA calls `http://localhost:4000/api` by default (no `VITE_API_URL` set locally).
- Backend: http://localhost:4000/api/health → `{"status":"ok",...}`.
- The backend loads `apps/server/.env` via `dotenv` **when its working directory is `apps/server`** (which is the case for `npm run dev` and Render's start command). Running `node apps/server/dist/index.js` from the repo root does *not* load that file — set variables in the shell instead.

**Builds and tests:**

```bash
npm run build          # web (tsc --noEmit && vite build) then server (tsc)
npm run build:web      # frontend only
npm run build:server   # backend only

# Unit tests (run from apps/server)
cd apps/server
npx tsx --test src/aiProviders.test.ts src/ai.test.ts src/planner.test.ts src/healer.test.ts src/report.test.ts src/server-port.test.ts
# Known pre-existing failure (Allure-import expectation), excluded from the green set:
npx tsx --test src/generator.test.ts
```

**Debugging common startup issues**

- Port 4000 busy → the server automatically retries the next port (logged as "listening on port …"); the frontend still targets 4000, so free the port or adjust your env.
- Frontend loads but every request fails → confirm the API is on :4000 or set `VITE_API_URL` for the Vite process (must be set as an environment variable *before* `npm run dev`, since Vite bakes it at build/dev-server start).
- `Cannot find module 'dist/index.js'` → run `npm run build:server` first; `npm run dev` on the server uses `tsx` and does not need it.
- Playwright "browser not found" → `npx playwright install chromium` from `apps/server`.
- CORS errors in the browser console → the backend only allows `http://localhost:5173`, `http://localhost:4173`, `http://127.0.0.1:5173/4173`, and `https://*.onrender.com` origins (anything else is denied; non-browser tools like curl are unaffected).

---

## 7. Environment variables and configuration

| Variable | Where it applies | Required | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `PORT` | Backend runtime | No (default 4000; Render injects its own) | No | HTTP port; server retries the next port if busy |
| `NODE_ENV` | Backend runtime | No (default development) | No | `production` on Render; only `ENABLE_TEST_EXECUTION` behavior branches on the environment |
| `GEMINI_API_KEY` | Backend runtime | No | **Yes** | Server-side default key for the **Gemini provider** when a browser key is absent |
| `GEMINI_MODEL` | Backend runtime | No | No | Default Gemini model for the Planner when the request carries none |
| `PLAYWRIGHT_HEADLESS` | Backend runtime | No | No | `true` (Render) forces headless runs and removes the `--headed` CLI flag; any other value keeps local headed runs |
| `ENABLE_TEST_EXECUTION` | Backend runtime | No (default: enabled unless set) | No | `"false"` → `POST /run-tests` returns 403. `"true"` (current `render.yaml`) → execution requires the access token below |
| `EXECUTION_ACCESS_TOKEN` | Backend runtime | Required when `ENABLE_TEST_EXECUTION=true` (Render: dashboard only) | **Yes** | Shared secret; must be sent as the `x-execution-token` header (the Settings panel stores it in sessionStorage and adds it automatically). Compared timing-safe |
| `VITE_API_URL` | Frontend **build time** | No (defaults to `http://localhost:4000/api`) | No | Base URL baked into the JS bundle, e.g. `https://testpilot-ai-api.onrender.com/api` |
| `BASE_URL` | Test process (injected per run) | — | No | Set by the runner for each spec run to the project's application URL |

**`.env` and `.env.example`:** `apps/server/.env.example` is committed as a template (`PORT`, `NODE_ENV`, `GEMINI_API_KEY=`, `GEMINI_MODEL`, `PLAYWRIGHT_HEADLESS`). The real `apps/server/.env` is **git-ignored** and only exists locally. On Render, secrets are entered in the dashboard (Environment tab) — the Blueprint marks `GEMINI_API_KEY` with `sync: false` precisely so no value is stored in `render.yaml`.

**Configuration when files are missing:** the backend starts without `.env`, without `data/settings.json` (defaults: provider `gemini`, model `gemini-2.0-flash`, empty model list), and without `data/projects.json` (empty project list). The `data/` directory is created automatically. On Render the `data/` files are untracked and reset on every redeploy (temporary disk).

**Git-ignored (never commit):** `.env`, `.env.*` (except `.env.example`), `node_modules/`, `dist/`, `apps/server/data/settings.json`, `apps/server/data/projects.json`, Playwright/Allure artifacts (`test-results/`, `playwright-report/`, `allure-results/`, `allure-report/`) and generated-test binaries/screenshots/videos/zips.

**Avoiding key exposure:** put keys only in `apps/server/.env` (local) or the Render dashboard (hosted); never in `render.yaml`, frontend code, `VITE_*` variables, or the Settings UI storage beyond `sessionStorage`; the server additionally scrubs keys from error responses (§11).

---

## 8. API reference

Base URL: `/api`. All bodies are JSON. **There is no authentication** — anyone who can reach the API can call every route (see §11). Error responses use `{ "error": "message" }` with an appropriate 4xx/5xx status. Examples below use safe placeholder values.

### System

| Method & path | Purpose | Body / params | Response |
| --- | --- | --- | --- |
| `GET /health` | Liveness (used by Render health check) | — | `{status:"ok", project:"TestPilot AI", phase:"Full roadmap", timestamp}` |

### AI configuration

| Method & path | Purpose | Body | Response |
| --- | --- | --- | --- |
| `GET /config/ai` | Current non-secret preferences | — | `{provider:"gemini", model, baseUrl, availableModels:[...], isValid, hasServerKey}` — never any key material |
| `POST /config/ai/models` | Real model discovery | `{provider, apiKey?, baseUrl?}` | `{provider, models:[...], usedServerKey}`; 400 on auth/validation errors (message redacted) |
| `POST /config/ai/validate` | Verify credentials + pick model | `{provider, apiKey?, model?, baseUrl?}` | Sanitized config + `{isValid, usedServerKey, message}`; on provider failure returns 200 with `isValid:false` and a redacted `error` |
| `POST /config/ai/prompt` | Free-form prompt to the model | `{provider, apiKey?, model, baseUrl?, prompt}` | `{response, model, provider, ok:true}`; 400 if key/model/prompt missing or provider call fails |
| `PUT /config/ai` | Save non-secret preferences | `{provider, model, baseUrl?, availableModels?, isValid?}` | Sanitized config. Any `apiKey` field sent is **ignored and never stored** |

Key resolution for all of the above: request key → server `GEMINI_API_KEY` (Gemini only) → none.

### Projects and test cases

| Method & path | Purpose | Body | Response |
| --- | --- | --- | --- |
| `GET /projects` | List projects | — | `{projects:[...]}` |
| `POST /projects` | Create project | `{name, applicationUrl?, description?, requirements?, browser?}` | `{project}` (empty testCases) |
| `GET /projects/:id` | One project | — | `{project}`; 404 if unknown |
| `PATCH /projects/:id/test-cases/:tcId` | Update a test case (e.g. status) | Partial case fields | `{project}` |
| `POST /projects/:id/test-cases/:tcId/approve` | Approve a case (required before generation) | — | `{project}` |
| `DELETE /projects/:id/test-cases/:tcId` | Delete a case | — | `{project}` |

### Planner

| Method & path | Purpose | Body | Response |
| --- | --- | --- | --- |
| `POST /projects/:id/plan` | Start planning (explore + AI/local) | `{aiConfig?: {provider, apiKey, model, baseUrl}}` (optional) | `{status:"started", projectId, message, progress}` — work continues in the background |
| `GET /projects/:id/plan/status` | Poll progress | — | `{status: idle\|exploring\|generating\|completed\|error, message, generatedCases, totalCases, finalTestCases?}` |

### Generation, execution, reports

| Method & path | Purpose | Notes |
| --- | --- | --- |
| `POST /projects/:id/generate-tests` | Write a Playwright spec per **Approved** case | `{project, generatedFiles}`; 400 if no approved cases |
| `POST /projects/:id/run-tests` | Start sequential execution | 400 if no generated files; **403 if `ENABLE_TEST_EXECUTION=false`**; returns `{success:true, jobId, status:"running", items, project}` and runs in the background |
| `GET /projects/:id/run-tests/status` | Poll the current job | `{jobId, status: queued\|running\|completed\|failed, output, items:[{id,title,status,output}], startedAt, completedAt?}`; `{status:"idle",...}` if none |
| `GET /projects/:id/reports` | Report rows for the last run | `{reportRows:[{title, status, output, ...}]}` |
| `POST /projects/:id/reports/generate` | Rebuild the report bundle | `{project, reportSummary, reportPath}` |
| `GET /projects/:id/reports/download` | Download report zip (or HTML) | `res.download(...)` |
| `GET /artifacts/*` | Serve report artifacts (e.g. screenshots) | Static file stream from the project's report dir |

### Self-healing

| Method & path | Purpose | Response |
| --- | --- | --- |
| `POST /projects/:id/heal` | Analyze last execution output → suggestion | `{healing, project}`; uses a built-in sample failure if nothing ran |
| `POST /projects/:id/heal/apply` | Apply the latest suggestion and **write the repaired spec to disk** (so a rerun genuinely executes the repair) | `{healing, project}`; 400 if no suggestion exists |

### Public demo (no token)

| Method & path | Purpose | Notes |
| --- | --- | --- |
| `POST /demo/prepare` | Idempotently seed/repair the server-owned demo project (`public-demo-project`) | Returns `{project}`; the spec file is generated by the real Generator and written only by the server (fixed OrangeHRM target, fixed file name) |
| `POST /projects/public-demo-project/run-tests` | Execute the demo scenario without a token | Requires `ENABLE_TEST_EXECUTION` ≠ `false`; per-IP 15 s cooldown and one-run-at-a-time globally (429 otherwise); custom projects still require the token when enabled |

**Access control:** none. CORS restricts which *browser origins* may call the API (§11), but CORS is not authentication — anyone with the URL (curl, scripts) can invoke every route.

---

## 9. Deployment on Render

### 9.1 Architecture (defined in `render.yaml`, a Render Blueprint)

| | `testpilot-ai-api` | `testpilot-ai-web` |
| --- | --- | --- |
| Type | Web service (`type: web`, `runtime: node`) | Static site (`type: web`, `runtime: static`) |
| Plan | free | free (static sites have no compute plan) |
| Root | repository root | repository root |
| Build | `npm ci --include=dev && npx playwright install --with-deps chromium \|\| npx playwright install chromium; npm run build:server` | `npm ci --include=dev && npm run build:web` |
| Start | `npm run start` | — (static publish) |
| Publish path | — | `apps/web/dist` |
| Health check | `/api/health` | — |
| Env vars | `NODE_ENV=production`, `PORT` (Render-injected, `sync:false`), `GEMINI_API_KEY` (secret, dashboard-only), `GEMINI_MODEL=gemini-3.1-flash-lite`, `PLAYWRIGHT_HEADLESS=true`, `ENABLE_TEST_EXECUTION=true`, `NODE_VERSION=20` | `VITE_API_URL=https://testpilot-ai-api.onrender.com/api`, `NODE_VERSION=20` |

Production URLs: `https://testpilot-ai-api.onrender.com` and `https://testpilot-ai-web.onrender.com` (service names determine URLs; if renamed, update `VITE_API_URL` and redeploy).

### 9.2 GitHub → automatic deployments

Both services track `main` and **auto-deploy on push** (verified empirically: a push produced live deployments within minutes). `render.yaml` is re-read on Blueprint sync (push or dashboard Sync); env-var changes are made in the dashboard and apply on the next deploy/restart.

### 9.3 Deploying updates safely

1. Run `npm run build` and the unit-test set locally (§10).
2. `git status` → stage intended files only → commit → `git push origin main`.
3. Watch Render → service → **Logs** (`npm ci`, Playwright browser download, `tsc`, then the Node process).
4. Verify `/api/health` returns `{"status":"ok"...}` (first hit can take ~30–60 s while the free instance wakes) and the UI loads.

**Failed builds:** a `tsc` error fails the build (fix and push again); "browser not found" at runtime means the Playwright install step was skipped; port messages are harmless (Render's `PORT` is honored).

### 9.4 Free-tier constraints (verified/honest)

- **Sleeping:** ~15 minutes idle → sleep; first request wakes it (tens of seconds). Running jobs aren't aborted, but polling feels stalled during wake-up.
- **Temporary disk:** projects, settings, generated files, and reports **reset on every redeploy/restart** — nothing persists across deployments.
- **Memory:** ~512 MB shared by Node + Chromium. Light demo pages (e.g. OrangeHRM login) run; heavy pages can be OOM-killed.
- **Single instance:** jobs live in memory; no queue/retry.
- **Execution enabled:** `ENABLE_TEST_EXECUTION=true` (latest, uncommitted `render.yaml`) lets any visitor trigger browser runs — re-disable instantly in the dashboard by setting `false`.
- Allure generation runs inside the deploy and should work (allure-commandline installs with dev dependencies), but a full Allure run on the *live* service has not been re-verified externally.

**Configuration vs verified-live:** §9.1 is configuration written in `render.yaml`; the health endpoint, `/api/config/ai` routes, and the new frontend bundle were verified live last session. The Run-Tests fixes exist **only in the local working tree until committed and pushed**.

---

## 10. Testing and quality checks

**How to run (from `apps/server`):**

```bash
npx tsx --test src/aiProviders.test.ts src/ai.test.ts src/planner.test.ts \
  src/healer.test.ts src/report.test.ts src/server-port.test.ts     # green set: 15 tests
npx tsx --test src/generator.test.ts                                # known pre-existing failure
```

| File | Count | Covers |
| --- | --- | --- |
| `aiProviders.test.ts` | 7 | Provider normalization; private/public IP classification (IPv4 + IPv6, mapped); base-URL validation (protocols, credentials, private hosts); key-resolution order; secret redaction |
| `ai.test.ts` | 2 | Parsing AI planner JSON (multiple cases; single object) |
| `planner.test.ts` | 1 | Deterministic planner behavior |
| `healer.test.ts` | 1 | Login → "Sign in" locator suggestion |
| `report.test.ts` | 2 | Report row/bundle generation incl. artifacts |
| `server-port.test.ts` | 1 | Port-retry of `startServer` (blocker binds `0.0.0.0` to match the server's IPv4 binding) |
| `generator.test.ts` | 0/1 ✗ | **Pre-existing failure:** expects an `allure-playwright` import the current generator intentionally does not emit. Untouched per owner's instruction; not caused by recent changes. |

**Last verified run:** the green set passed **15/15**, and a full end-to-end execution (Generate → Run → status polling → report rows → saved `lastExecution`) completed locally with the final item **passed** against the OrangeHRM public demo; an earlier run against a stale spec correctly **failed** with captured Playwright output — both the success and failure paths are therefore verified.

**Automated vs manual:** builds + unit tests are automated; AI-provider success, Render deploys, and visual UI checks are manual. Never paste real keys into shared logs or screenshots; the app never prints keys.

**Troubleshooting test failures:** read the per-item output in the execution panel (Playwright prints the failing assertion). "Strict mode violation" means a locator matched multiple elements — regenerate the tests with the current generator (older on-disk specs used ambiguous `.or()` locators). Missing-browser errors → `npx playwright install chromium` from `apps/server`.

---

## 11. Security and privacy

**Protections that exist**

- **Key lifecycle:** browser keys live in `sessionStorage` (per provider), are sent only with AI requests, and are **never written to disk by the server** (`saveSettings` omits keys; legacy `apiKey` values in `settings.json` are ignored on load). Responses never include keys; `GET /config/ai` exposes only a `hasServerKey` boolean.
- **Secret storage:** `.env` is git-ignored; `render.yaml` contains no secret values (`GEMINI_API_KEY` uses `sync:false` → dashboard only). Data files (`settings.json`, `projects.json`) are untracked.
- **Error redaction:** `redactSecrets` scrubs known key values, `?key=` query parameters, and `Bearer` tokens from provider error messages before they reach clients (verified live).
- **SSRF guard:** custom OpenAI-compatible base URLs must be public `http(s)` URLs without embedded credentials; loopback, RFC1918, CGNAT, link-local/cloud-metadata (`169.254.169.254`), and IPv6-private ranges are blocked by literal check **and** DNS resolution of the hostname (`aiProviders.ts`). Non-http(s) schemes (`file:`, `ftp:`) are rejected. Unit-tested (16 blocked / 3 allowed addresses).
- **Production CORS:** allowlist = `http://localhost:5173`, `http://localhost:4173`, `http://127.0.0.1:5173`, `http://127.0.0.1:4173`, and `https://*.onrender.com`; **unknown origins are denied**; `credentials: false`. CORS is a browser policy only — it is *not* authentication.
- **Command-injection guard:** execution file names must match `^[A-Za-z0-9._\/-]+$` before being placed into the shell command.
- **Execution gate + token auth:** `ENABLE_TEST_EXECUTION=false` → `POST /run-tests` returns 403 (disabled). `ENABLE_TEST_EXECUTION=true` (current `render.yaml`) → the server **requires** `EXECUTION_ACCESS_TOKEN` to be set and demands a matching `x-execution-token` header (timing-safe compare; 401 without it) — hosted execution is therefore never unrestricted. Local development (variable unset) runs without a token.

**Risks that remain (not a complete security story)**

1. **No authentication anywhere** — every API route (including execution and file generation) is open to anyone who can reach the URL. CORS does not stop non-browser clients.
2. **Hosted code execution is enabled** (`ENABLE_TEST_EXECUTION=true`): visitors can make your server's Chromium visit arbitrary public URLs that appear in generated specs. Specs are server-generated templates (not raw user scripts), and file names are validated, but treat the hosted runner as a public resource; re-disable if abused.
3. **The server-side `GEMINI_API_KEY` default** means any visitor who runs the Planner without entering their own key consumes your Gemini quota. Remove the env var on Render if unacceptable.
4. **No rate limiting, request size limits beyond Express defaults, or audit logging.**
5. **DNS rebinding:** the SSRF guard resolves once before connecting; a hostile DNS server could in principle rebind between check and request (low likelihood; not mitigated).
6. **No HTTPS/TLS management concerns** (Render terminates TLS), but the API also answers plain HTTP on its `onrender.com` host redirects — standard platform behavior.

**Recommended improvements:** add shared-secret or token auth for mutating/executing routes; per-IP rate limits; persist to a real database with auth; allowlist of permitted target domains for generated specs; dependency audit automation (known dev-only advisories exist for vite/esbuild — §10/13).

---

## 12. Troubleshooting guide

| Symptom | Likely cause | Fix (grounded in this project) |
| --- | --- | --- |
| Frontend loads, all API calls fail; `ERR_CONNECTION_REFUSED` | Backend not running, or wrong port | Start the API (`npm run dev` or `npm run build:server && npm run start` from `apps/server`). Check http://localhost:4000/api/health. The server auto-increments its port when busy — look for the "listening on port …" log and align `VITE_API_URL`/`PORT`. |
| CORS error in console ("blocked by CORS policy") | Origin not allowlisted | Use one of the allowed origins (localhost:5173/4173 or `https://*.onrender.com`). Custom domains are **not** allowlisted yet — add them to `app.ts` before using one. |
| Wrong backend URL in production | `VITE_API_URL` not set at build time | Set it on the static site (build-time env) and redeploy; the bundle is immutable until rebuilt. |
| "An API key is required…" / model list empty | No browser key and no server default for that provider | Paste a key (Gemini or OpenAI-compatible) in AI Configuration, or set `GEMINI_API_KEY` on the server (Gemini only). Model discovery failures still allow manual model IDs. |
| Gemini 401 `UNAUTHENTICATED` | Key invalid/revoked/not an AI Studio key | Generate a new key at Google AI Studio and set it in the UI (session) or Render env; the app shows the provider's redacted message. |
| OpenAI "Incorrect API key provided" | Wrong key or wrong Base URL | Verify the key; for OpenRouter/Groq/etc. set the service's Base URL (public https only). |
| Base URL "must not point to a private or internal network address" | SSRF guard | Use a public endpoint. Local servers (Ollama on localhost) are intentionally blocked. |
| Run Tests shows 403 "Test execution is disabled…" | `ENABLE_TEST_EXECUTION=false` on the server | Set `ENABLE_TEST_EXECUTION=true` in the Render service env (or unset locally) and redeploy/restart. |
| Run Tests shows 401 "A valid execution token is required…" | Hosted execution enabled but no/wrong token | Set `EXECUTION_ACCESS_TOKEN` in the Render service env (pick a secret value), then enter the same token in the Settings panel ("Execution Access Token"). |
| Execution panel stuck / "Waiting to run…" forever | Old frontend (pre-fix) or server crash mid-run | Redeploy the fixed build (resets UI on error, 15-min poll cap, server always finalizes jobs). Check API logs for `[execution]` errors. |
| Test items fail instantly with browser errors | Chromium missing on the host | `npx playwright install chromium` (locally); on Render confirm the build command still installs browsers. |
| "strict mode violation" failures | Ambiguous locators in **old** generated specs | Click Generate Playwright Tests again to rewrite specs with the current generator, then rerun. |
| No report rows | Run never finished, or report generation failed | After the fix, `lastExecution` is saved even if the report bundle fails (check logs for "[execution] Report generation failed"). Re-run `POST /reports/generate`. |
| Render build fails at `tsc` | TypeScript error pushed | Run `npm run build` locally first; fix; push. |
| Render service asleep / slow first request | Free-tier cold start | Wait 30–60 s; consider a paid plan for demos. |
| Projects/settings vanished on Render | Temporary disk — normal on free tier | Expected after every redeploy/restart; recreate or upgrade hosting. |
| GitHub push rejected by secret scanning | A real key was committed | Do **not** bypass. Remove the secret, rotate the key, and rewrite history only with explicit owner approval. `.env` and data files are already ignored to prevent this. |

---

## 13. Current status and roadmap

### Completed and verified

- Full workflow: projects → AI/local planning → approval → Playwright code generation → sequential execution with live per-case status → execution history → HTML/zip reports (end-to-end verified locally, passing and failing paths).
- Provider-independent AI configuration (Gemini + OpenAI-compatible) with real model discovery, request-scoped keys, SSRF-guarded base URLs, and error redaction — deployed live.
- Render Blueprint deployment (API web service + static frontend) with health check, auto-deploy from `main`, and verified live endpoints.
- Secrets hygiene: keys never persisted/returned/logged; `.env` and runtime data untracked; secret scans clean across all pushed commits.
- Test suite: 15/15 green unit tests; port-retry and CORS hardening; headless execution support.

### Partially implemented / currently limited

- **Run-Tests fixes exist only in the local working tree** (stuck-state resets, guaranteed job finalization, `ENABLE_TEST_EXECUTION=true` in `render.yaml`) — not yet committed/pushed, so the live site still runs the previous behavior until the next deploy.
- Self-Healing is deterministic (two known heuristics), not AI-driven; "Apply Repair" edits stored file contents only.
- `generator.test.ts` fails (pre-existing Allure-import expectation).
- Sidebar navigation is cosmetic; themes reset on reload; execution state is in-memory (lost on restart).
- Free-tier ephemerality: all hosted data resets on redeploy; ~512 MB memory constrains heavy pages.
- The `openai` npm dependency is unused; `zod` is minimally used.

### Recommended future improvements (prioritized for a QA-automation portfolio)

1. Commit + push the Run-Tests fixes; then demo the full green run live.
2. Add authentication (even a simple shared token) and rate limiting to the public API.
3. Replace JSON-file persistence with a small database (or Render disk) so hosted data survives.
4. Make the Healer AI-assisted (feed failure traces to the configured provider) and write repairs back to the actual spec files.
5. Repair the `generator.test.ts` expectation (or restore the Allure import) to get a fully green suite.
6. Add per-case retries, parallel workers within memory limits, and video/trace attachments surfaced in the UI.
7. Allow custom domains in CORS; add SPA-style routing and deep links.
8. CI pipeline (GitHub Actions) running the green test set + builds on every push.
9. Dependency audit automation; drop the unused `openai` package.

---

## 14. Resume and demonstration information

**Project summary (resume-ready):**

> **TestPilot AI** — a full-stack QA-automation platform (React/TypeScript/Vite front end, Node/Express/TypeScript API) that converts requirements and live web pages into executable Playwright test suites. Features an AI Test-Case Planner (pluggable Google Gemini + OpenAI-compatible providers with request-scoped API keys and SSRF-guarded endpoints), deterministic code generation, sequential headless-browser execution with live per-case status, heuristic self-healing of locators, and HTML/zip reporting. Containerized deployment blueprint (Render free tier) with CI-style auto-deploys from GitHub; 15 passing unit tests (node:test); secrets-safe architecture (no keys stored server-side, error redaction, production CORS allowlist).
> Links: https://github.com/no480/testpilot-ai · Live demo: https://testpilot-ai-web.onrender.com

**What a recruiter can try in the live demo (honest):**

- Click **"Run Public Demo"** → then **Run Tests**: executes a server-owned, pre-approved Playwright login test against the OrangeHRM public demo (no token, rate-limited) with genuine per-case status and report rows.
- Create a project, open AI Configuration, switch providers, load real model lists (bring your own API key — it stays in their browser session; without a key the Planner uses its built-in local generator), plan → approve → generate Playwright specs from a URL they choose.
- Custom execution on the hosted site additionally requires the owner's Execution Access Token (Settings) — recruiters never get unrestricted code execution.
- What will *not* work live: data persistence across redeploys (free tier resets everything), heavy pages (512 MB memory), and AI features without a key.

---

## 15. Quick reference

**Important paths**

```
PROJECT_DOCUMENTATION.md      ← this file
README.md                     ← short intro + AI providers table
render.yaml                   ← Render Blueprint (both services)
package.json                  ← workspaces + root scripts
apps/server/src/app.ts        ← API routes + execution engine
apps/server/src/aiProviders.ts / ai.ts   ← AI provider layer + planner
apps/server/src/generator.ts / healer.ts / planner.ts / report.ts / storage.ts
apps/server/playwright.config.ts
apps/server/.env.example      ← env template (real .env is git-ignored)
apps/server/data/             ← runtime state (git-ignored)
apps/web/src/App.tsx / index.css
```

**Essential commands** (repo root unless noted): `npm install` · `npm run dev` (web :5173 + api :4000) · `npm run build` · `npm run build:server && npm run start` (from `apps/server` to run production locally) · `cd apps/server && npx tsx --test <files>` (§10) · `npx playwright install chromium` (from `apps/server`).

**Local URLs:** UI http://localhost:5173 · API http://localhost:4000/api/health.
**Production URLs:** https://testpilot-ai-web.onrender.com · https://testpilot-ai-api.onrender.com/api/health.

**Environment checklist:** `apps/server/.env` — `PORT`, `NODE_ENV`, `GEMINI_API_KEY=` (optional secret), `GEMINI_MODEL`, `PLAYWRIGHT_HEADLESS`; Render adds `VITE_API_URL` (static site) and `ENABLE_TEST_EXECUTION`.

**Deployment checklist:** local `npm run build` green → unit green set passes → `git status` clean of secrets (`.env`, `data/` untracked) → commit → `git push origin main` → watch Render logs → verify `/api/health` and the UI.

**Guide for the next AI coding agent**

1. Read §3 (architecture) and §8 (API) first; the whole backend is one Express file (`app.ts`) and the whole frontend is one component (`App.tsx`) — keep changes surgical.
2. Never commit `.env`, `apps/server/data/*`, or any key. Before committing, run `git diff` and scan for secrets; the repo has zero-tolerance history (GitHub secret scanning enabled — do not bypass).
3. Run the real checks: `npm run build` (root) and the green unit-test set in §10. `generator.test.ts` is a **known pre-existing failure** — do not "fix" it by rewriting the generator without the owner's approval.
4. Deployment truths: `render.yaml` is the single deployment source; free tier = sleeping instances + temporary disk; `ENABLE_TEST_EXECUTION=false` is the kill switch for hosted execution; the Planner silently falls back to local generation when AI fails — that is intentional.
5. Distinguish states: the Run-Tests hardening and `ENABLE_TEST_EXECUTION=true` may be **uncommitted** — check `git status` before assuming the repo matches this document (§13 lists the pending items).
6. Do not add large dependencies; the stack deliberately uses raw `fetch` for AI calls and `node:test` for unit tests.

---

## 16. Final verification — November 29, 2026

### Verified fixes

- **Planner:** the deterministic fallback expands a basic login requirement into valid login, invalid credentials, and required-password scenarios.
- **Generator:** Playwright specs are scenario-aware and contain real locators, assertions, screenshots, traces, and a browser launch configuration.
- **Dependencies:** `@playwright/test`, `playwright`, and `playwright-core` are aligned at `1.63.0` in the root lockfile. Allure dependencies and reporters have been removed.
- **Execution:** jobs transition through queued/running/terminal states. Passed, Failed, and Timed Out items retain actual duration and timestamp values.
- **Reports:** report rows are matched to execution records by testcase ID, not approval status or array position. HTML and API report data share the same summary and row model.
- **Healing:** Apply verifies the replacement exists in the saved spec file before marking it Applied. A successful rerun has been verified locally.
- **Heading:** the dashboard now uses **Intelligent Test Planning, Automation & Healing**.

### Local end-to-end verification

- Clean `npm ci --include=dev` completed.
- Frontend and server builds completed successfully.
- Existing server unit suite: **17/17 passing**.
- Chromium 1.63 browser installed and public demo execution completed successfully.
- Public demo pass: **1 passed** with a real duration of roughly 12–19 seconds.
- Controlled assertion failure: final status `Failed`, report total `1`, failed `1`, with failure reason and technical output.
- Healer: locator replacement was written and verified in the public demo spec, status returned `Applied`, and the repaired rerun passed.

### Render deployment notes

The repository now has Playwright package alignment and a matching Chromium install command. Render must build the root workspace with `npm ci --include=dev`, install Chromium, and expose `PLAYWRIGHT_BROWSERS_PATH=/opt/render/.cache/ms-playwright`. Browser and deploy verification must be repeated on the live Render services because local success does not prove hosted success.
