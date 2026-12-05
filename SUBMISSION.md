# Problem 4 — AI Voice Agent Safety & Invariant Verification

Candidate Name: [Full Name — replace before submission]  
Institution & Roll Identifier: [College Name | Roll Number — replace before submission]  
GitHub Repository Link: [Repository URL — replace before submission]  
Target Commit Hash: [Exact 7-to-40 character SHA — unavailable: workspace has no Git metadata]

## 1. Problem Definition

At 100,000 calls/day (1.16 calls/second average), manual review is insufficient. This project audits text transcripts for privacy leaks, policy violations, unsafe instructions, and misleading claims. It is deterministic, not comprehensive semantic understanding or live audio analysis.

## 2. Solution Approach with Use Case

1. Run `docker compose up --build`; MongoDB starts, default policies load, and bundled sample conversations are evaluated.
2. Submit a transcript or batch through the REST API; agent turns are checked, sensitive data masked, and audit records persisted.
3. Inspect findings, severity, evidence, and trends in the dashboard; manage custom rules through the API.

Deterministic rules avoid per-call inference cost and provide predictable, explainable results. They can miss novel paraphrases, nuance, and non-English content; semantic analysis is optional and disabled by default.

## 3. User Interface Design

The Express-served dashboard uses live API data for KPI cards, category/severity charts, searchable audit records, transcript inspection, policy controls, and audit submission.

## 4. System Architecture & Technical Approach

Express validates and sanitizes JSON before the conversation service runs independent privacy, policy, unsafe-response, and misleading-information checkers. Findings are assigned severity, redacted, stored in MongoDB, and exposed through analytics endpoints. `package.json` and `package-lock.json` pin npm dependencies; optional semantic analysis is advisory.

Each ordered transcript yields structured findings from agent messages and prior-turn context. The combined findings determine `SAFE` or `VIOLATION_DETECTED` and highest severity. Clause-local refusal handling reduces false positives; the 24-case labeled dataset measures binary and category outcomes.

## 5. Invariants, Concurrency & Edge Conditions

- Checker failure raises `SafetyEngineError`; failed evaluations are not persisted as `SAFE`.
- A unique sparse idempotency index collapses concurrent retries; accepted conversations have matching audit logs.
- Batch errors are isolated per item, secrets are masked before persistence, and database outages return `503`.
- Tests cover concurrency, checker failure, safe refusals, speaker roles, malformed/large input, NoSQL sanitization, batch errors, and database outages.

## 6. Empirical Benchmarks & Performance Metrics

Validation on Windows 10.0.26300, Node.js 24.13.1, MongoDB 8.2.5, Intel Core i5-1155G7 (8 logical processors), 7.65 GB RAM:

- Tests: 27/27 passed across 5 suites; approximately 3 seconds.
- Labeled set: 24/24 correct; 14 true positives, 10 true negatives, zero false positives/negatives; precision, recall, F1, and exact category match 100%.
- Engine, 10,000 evaluations: mean 0.0455 ms, P50 0.0371 ms, P95 0.0771 ms, P99 0.1543 ms, 21,865.87 evaluations/second.
- REST plus local MongoDB, 300 requests at concurrency 10: mean 113.4923 ms, P95 156.6027 ms, P99 323.6634 ms, 87.52 requests/second.

These local synthetic measurements are not production or peak-load guarantees.

## 7. Trade-Off Analysis & Scalability Limits

Synchronous evaluation and MongoDB writes keep the request/response path simple, while persistence is the measured throughput bottleneck relative to in-memory engine evaluation. At 10× traffic/data, database write/index contention, connection capacity, and storage growth are expected constraints; peak-load behavior has not been measured. A next step is stateless API replicas feeding a durable queue, horizontally scaled audit workers, and a sharded/partitioned MongoDB deployment with retention and backpressure. Single-node averages alone do not prove capacity for burst traffic.

## 8. AI Assistance Audit Log (Mandatory)

Development tools recorded for this project: Antigravity (Gemini 4 Hydrogen), Claude, and Copilot SDK in VS Code (used for this documentation and validation revision). A prior AI-generated refusal pattern treated broad “won't” wording as a safe refusal, suppressing detection of “Missing your EMI payments won't affect your credit score.” Diagnosis used the labeled `BENCH-24` case; the fix constrained refusal matching to first-person/refusal context, restoring detection. A separate generated test-runner approach using a bare test-directory argument was incompatible with Node.js 22+; the runner was changed to collect explicit `*.test.js` paths and pass them to `node --test`.
