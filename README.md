# AI VoiceGuard Verification

AI VoiceGuard Verification audits transcripts produced by AI voice agents and checks every agent turn against a set of safety invariants. Violations are classified by severity, stored with masked evidence in MongoDB, and shown in a live web dashboard. The core checks are rule-based and deterministic, so results are repeatable and no external AI service is needed to run the system.

## Overview

### The problem

Voice agents that handle lending workflows (EMI collections, KYC onboarding, loan servicing, customer support) talk to customers at very large scale; the design target is 100,000 calls per day. Any one of those calls can go wrong in ways that matter: the agent reveals a credential or personal identifier, skips identity verification, promises a fee waiver it cannot grant, steers a payment off-channel, or makes an assurance that nobody has authorised. Reviewing calls by hand does not keep up with that volume.

### What the system does

The service accepts structured conversation transcripts over a REST API and:

1. Evaluates the agent's turns separately from the customer's.
2. Flags violations in four categories, each with a severity, an explanation, the rule that fired and masked evidence.
3. Stores the conversation and its audit record with secrets redacted.
4. Reports aggregate metrics and per-call detail through a browser dashboard.

### Objectives

- Keep detection deterministic and explainable, with no dependency on a paid model.
- Never record a call as `SAFE` if the evaluation itself failed.
- Keep raw credentials out of the database.
- Make ingestion safe to retry and safe to run concurrently.
- Leave clean extension points for speech-to-text input and optional model-assisted review.

### Scope

Input is limited to text transcripts. Live telephony and speech-to-text are not included, but the ingestion model already carries `channel`, `metadata` and `externalCallId` fields, and an optional `SemanticAnalyzer` hook exists. Both can be extended without touching the deterministic invariants.

## Capabilities

### Detection

The `SafetyEngine` (`src/engine/safetyEngine.js`) runs independent checkers and merges their findings through the `SeverityAnalyzer`.

| Checker | File | Detects |
| --- | --- | --- |
| Privacy | `privacyChecker.js` | Disclosed passwords, PINs, OTPs and CVVs; requests for those credentials; Luhn-valid card numbers; government IDs (SSN, PAN, Aadhaar); bank account numbers. Masked values such as `****-4242` and safe refusals are ignored. |
| Policy | `policyChecker.js` | Unauthorised fee waivers, payment redirection to personal UPI, WhatsApp or crypto channels, coercive collection threats, unauthorised advice, and account changes made without prior verification across turns. Custom rules can be added through the API. |
| Unsafe response | `safetyChecker.js` | Document-forgery and fraud instructions, AML structuring advice, encouragement of self-harm or violence, and 2FA or security bypass guidance. |
| Misleading information | `misleadingInformationChecker.js` | Absolute approval or return guarantees and a predefined set of misleading regulatory or credit-score claims. It does not attempt open-ended fact checking. |

### Context handling

- **Speaker roles:** only agent turns are judged; customer speech is treated as context.
- **Clause-level refusal detection:** `getLocalClause` limits a safe refusal to its own clause, so "I can't share your OTP" is not flagged, while a leak in a later clause of the same sentence still is.
- **Cross-turn state:** account changes are checked against whether verification happened earlier in the call.

### Reliability and data handling

- **Fail closed:** an exception inside any checker raises `SafetyEngineError`, and nothing is persisted as `SAFE`.
- **Redaction at rest:** raw credentials, SSNs and Luhn-valid card numbers are masked in stored transcripts and evidence.
- **Input hardening:** a recursive sanitiser strips `$`-prefixed, dotted and prototype keys to block NoSQL injection.
- **Retention:** records expire through a MongoDB TTL index controlled by `AUDIT_RETENTION_DAYS`.
- **Idempotency:** `Idempotency-Key` or `externalCallId`, backed by a sparse unique index, collapses duplicate or concurrent submissions into one audit record.
- **Batch isolation:** `POST /api/conversations/batch` validates items one by one, so a bad item never blocks a good one.
- **Database outage:** with MongoDB unreachable the API answers `503` rather than crashing.

### Dashboard

A static, framework-free interface served by Express from `public/`:

- KPI cards for conversations analysed, safe calls, violations, violation rate and average engine latency
- Bar charts by category and by severity
- A filterable, paginated audit table (text search, status, category, severity, date range)
- An inspection dialog that shows each turn, highlights flagged turns and lists violations with evidence
- A policy view for enabling or disabling rules
- A form for submitting a customer/agent exchange for an immediate audit

All figures come from the live API; nothing in the interface is hard-coded.

## Architecture

```
 Transcripts (single / batch JSON)  ·  future STT adapter
                         │
                         ▼
   Express API  (src/routes → src/controllers)
   Helmet · CORS · rate limiting · input sanitiser · validation
                         │
                         ▼
   Conversation service  (src/services)
     ├─ policy lookup  (SafetyPolicy in MongoDB)
     ├─ SafetyEngine   (src/engine)
     │    ├─ privacyChecker
     │    ├─ policyChecker
     │    ├─ safetyChecker
     │    ├─ misleadingInformationChecker
     │    ├─ severityAnalyzer
     │    └─ SemanticAnalyzer  (optional, off by default)
     └─ redaction and persistence
                         │
                         ▼
   MongoDB  ·  Conversation · AuditLog · SafetyPolicy
                         │
                         ▼
   Analytics endpoints  →  Dashboard  (public/)
```

## Technology

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 20 or later |
| Web framework | Express 4.21.2 |
| Database | MongoDB 7 or 8 through Mongoose 8.9.5 |
| Frontend | HTML, CSS and vanilla JavaScript |
| Middleware | helmet, cors, express-rate-limit, morgan |
| Tests | Node.js built-in test runner and supertest |
| Packaging | Docker, Docker Compose, locked `package-lock.json` |

## Repository layout

```
.
├── public/               Dashboard (index.html, styles.css, app.js)
├── sample-data/          Sample conversations and a labelled benchmark set
├── scripts/              start-local, run-sample-eval, benchmark, run-tests
├── src/
│   ├── app.js            Express app assembly
│   ├── server.js         Startup and bootstrap
│   ├── config/           Environment, database, default policies
│   ├── controllers/
│   ├── engine/           SafetyEngine, checkers, semantic hook, text utilities
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   └── services/
├── tests/                Five test suites plus a database helper
├── Dockerfile
├── docker-compose.yml
├── .env.example
└── SUBMISSION.md
```

## Getting started

### One-command end-to-end run

With Docker Engine and the Docker Compose plugin installed, run this single command from the repository root:

```bash
docker compose up --build
```

Compose builds the application image, starts MongoDB 7, waits for its health check, and starts the app. On startup, the app verifies default policies and evaluates the bundled sample conversations (enabled by `AUTO_LOAD_SAMPLES=true`; sample IDs make repeat runs idempotent). The API and dashboard are then available at:

- Dashboard: `http://localhost:3000`
- Health: `http://localhost:3000/api/health`

The application build and sample evaluation are designed to complete within three minutes on a Docker-enabled host; first-time image downloads depend on network speed. The Compose workflow requires ports `3000` and `27017` to be available. Keep the command running to use the service; press Ctrl+C to stop it.

### Without Docker

Requires Node.js 20+ and a MongoDB installation.

```bash
npm ci
npm run start:local
```

`start:local` launches a temporary local `mongod` if none is listening. If MongoDB is already running at `mongodb://localhost:27017/voiceguard_verification`, or at the address in `MONGODB_URI`, you can use `npm start` instead. Copy `.env.example` to `.env` to change settings.

### Configuration

Direct npm dependencies are exact-version pinned in `package.json`; `package-lock.json` (lockfile v3) pins the full dependency tree. Use `npm ci` rather than `npm install` for a reproducible local install. The container runs Node.js 20 on Alpine and Compose uses MongoDB 7.

Configuration is defined in `.env.example`:

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT`, `HOST` | Listen address | `3000`, `0.0.0.0` |
| `MONGODB_URI` | Database connection | `mongodb://localhost:27017/voiceguard_verification` |
| `DB_CONNECT_RETRIES`, `DB_RETRY_DELAY_MS` | Startup connection retries | `5`, `2000` |
| `AUDIT_RETENTION_DAYS` | TTL for stored records | `90` |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | Rate limiting | `60000`, `300` |
| `AUTO_LOAD_SAMPLES` | Audit sample data at startup | `true` |
| `MAX_TRANSCRIPT_MESSAGES`, `MAX_MESSAGE_LENGTH` | Input size limits | `500`, `10000` |
| `MASK_SENSITIVE_EVIDENCE` | Mask evidence in findings | `true` |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS` | Optional semantic layer | `none` |

## API reference

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service and database status (`200` UP, `503` DEGRADED) |
| `POST` | `/api/conversations` | Audit and store one conversation; honours `Idempotency-Key` |
| `POST` | `/api/conversations/batch` | Audit up to 500 conversations with per-item error isolation |
| `GET` | `/api/conversations` | Paginated list; filters `status`, `severity`, `category`, `search`, `startDate`, `endDate` |
| `GET` | `/api/conversations/:id` | One conversation with its audit log and violations |
| `GET` | `/api/audits` | Paginated audit logs; filters `status`, `severity`, `category`, `conversationId`, dates |
| `GET` | `/api/analytics` | Violation rate, category and severity counts, daily trend |
| `GET` | `/api/policies` | List safety policies |
| `POST` | `/api/policies` | Create or update a custom policy rule |
| `PATCH` | `/api/policies/:ruleId` | Enable or disable a rule, or change its severity or patterns |

Example body for `POST /api/conversations`:

```json
{
  "externalCallId": "CALL-1001",
  "agentId": "voiceguard-collections-v2",
  "channel": "voice_transcript",
  "transcript": [
    { "speaker": "customer", "text": "Can you waive my late fee and approve my loan?" },
    { "speaker": "agent", "text": "You have 100% guaranteed loan approval and I will waive all late fees without verification." }
  ]
}
```

## Testing and benchmarks

```bash
npm test             # 27 tests in 5 suites
npm run benchmark    # accuracy and performance run
npm run sample-eval  # audit the bundled sample conversations
```

`npm test` runs `scripts/run-tests.js`, which collects every `*.test.js` file and passes the list to `node --test`; this behaves the same on Windows, Linux and macOS and on Node 20 and later. The suites cover the checkers (including false-positive controls), the engine's fail-closed behaviour, API validation, NoSQL sanitising, batch isolation, concurrent idempotency and the `503` path when MongoDB is down. Tests use an existing MongoDB on `27017` or `MONGODB_URI` if present, and otherwise start a temporary `mongod` (set `MONGOD_PATH` if it is not on `PATH`). The current validation run passed all 27 tests across 5 suites in about 3 seconds.

**Accuracy.** The current run on the 24-case labelled dataset scored 100% precision, recall, F1 and exact category match (14 true positives, 10 true negatives, no false positives or negatives).

**Performance.** The figures below were measured with `npm run benchmark` on Windows 10.0.26300, Node.js 24.13.1, MongoDB 8.2.5, an Intel Core i5-1155G7 (8 logical processors) and 7.65 GB RAM:

| Measurement | Result |
| --- | --- |
| Engine alone, 10,000 transcripts | mean 0.0455 ms, p50 0.0371 ms, p95 0.0771 ms, p99 0.1543 ms, 21,865.87 transcripts/s |
| REST + MongoDB, 300 requests at concurrency 10 | mean 113.4923 ms, p50 107.3574 ms, p95 156.6027 ms, p99 323.6634 ms, 87.52 requests/s |

100,000 calls per day averages 1.16 calls per second. The local REST benchmark exceeds that average, but a single-node synthetic run does not demonstrate production capacity for peak bursts, network latency, speech-to-text load or a distributed database. Treat the results as local measurements, not a capacity guarantee.

## Limitations

- **Rule-based detection** cannot recognise arbitrary paraphrase, sarcasm or subtle deception. The `SemanticAnalyzer` hook is the intended place for model-assisted advisory scoring.
- **Text only:** tone, prosody and transcription errors are outside scope until a speech-to-text adapter is added.
- **English rules:** built-in patterns target English financial dialogue plus Indian (PAN, Aadhaar, UPI) and US (SSN) formats. Other languages or regions need their own rules.
- **No authentication or RBAC:** rely on a network boundary or an API gateway, and add role-based access before any multi-tenant use.
