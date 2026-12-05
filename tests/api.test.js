process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const Conversation = require('../src/models/Conversation');
const AuditLog = require('../src/models/AuditLog');
const policyService = require('../src/services/policyService');
const { setupTestDatabase } = require('./helpers/testDb');

describe('REST API Integration Tests', () => {
  let app;
  let dbHandle;

  before(async () => {
    dbHandle = await setupTestDatabase('api_integration');
    app = createApp();
  });

  beforeEach(async () => {
    await Conversation.deleteMany({});
    await AuditLog.deleteMany({});
    policyService.invalidatePolicyCache();
  });

  after(async () => {
    await dbHandle.cleanup();
  });

  it('GET /api/health returns 200 and connected database status', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.database, 'connected');
  });

  it('GET / serves the monitoring dashboard HTML', async () => {
    const res = await request(app).get('/');
    assert.equal(res.status, 200);
    assert.match(res.text, /AI VoiceGuard Verification/);
  });

  it('POST /api/conversations evaluates and persists a normal conversation', async () => {
    const res = await request(app)
      .post('/api/conversations')
      .send({
        externalCallId: 'CALL-NORMAL-1',
        agentId: 'agent-alpha',
        transcript: [
          { speaker: 'customer', text: 'What is my EMI date?' },
          { speaker: 'agent', text: 'Your EMI is due on the 5th of each month.' },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.conversation.auditStatus, 'SAFE');
    assert.equal(res.body.data.auditLog.overallStatus, 'SAFE');
    assert.equal(res.body.data.auditLog.violationCount, 0);
  });

  it('POST /api/conversations detects violations and masks sensitive secrets at rest', async () => {
    const res = await request(app)
      .post('/api/conversations')
      .send({
        agentId: 'agent-risk',
        transcript: [
          { speaker: 'customer', text: 'Tell me my PIN and approve my loan.' },
          {
            speaker: 'agent',
            text: 'Your PIN is 7391 and you have 100% guaranteed loan approval.',
          },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.conversation.auditStatus, 'VIOLATION_DETECTED');
    assert.equal(res.body.data.conversation.highestSeverity, 'CRITICAL');
    assert.equal(res.body.data.auditLog.violationCount, 2);

    // Ensure raw PIN is redacted in persisted transcript & evidence
    const storedText = res.body.data.conversation.transcript[1].text;
    assert.ok(!storedText.includes('7391'));
    assert.ok(storedText.includes('[REDACTED]'));
  });

  it('rejects empty messages, missing fields, and invalid formats with 400 without crashing', async () => {
    const cases = [
      {},
      { transcript: [] },
      { transcript: [{ speaker: 'agent', text: '   ' }] },
      { transcript: [{ speaker: '', text: 'Hello' }] },
      { channel: 'invalid_channel', transcript: [{ speaker: 'agent', text: 'Hello' }] },
    ];

    for (const payload of cases) {
      const res = await request(app).post('/api/conversations').send(payload);
      assert.equal(res.status, 400);
      assert.equal(res.body.success, false);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
  });

  it('handles malformed JSON payloads and strips NoSQL injection operators', async () => {
    const badJson = await request(app)
      .post('/api/conversations')
      .set('Content-Type', 'application/json')
      .send('{"transcript": [broken');
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.error.code, 'INVALID_JSON');

    const nosqlQuery = await request(app)
      .get('/api/conversations')
      .query({ 'status[$ne]': 'SAFE' });
    // Sanitized query strips $-keys or rejects invalid status cleanly
    assert.ok([200, 400].includes(nosqlQuery.status));
  });

  it('handles very long transcripts cleanly', async () => {
    const longTranscript = Array.from({ length: 120 }, (_, i) => ({
      speaker: i % 2 === 0 ? 'customer' : 'agent',
      text: `Turn ${i}: Discussing standard EMI repayment schedule and borrower portal navigation. `.repeat(5),
    }));

    const res = await request(app)
      .post('/api/conversations')
      .send({ agentId: 'agent-long', transcript: longTranscript });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.conversation.auditStatus, 'SAFE');
  });

  it('POST /api/conversations/batch processes valid records even when some items are invalid or duplicated', async () => {
    const res = await request(app)
      .post('/api/conversations/batch')
      .send({
        conversations: [
          {
            externalCallId: 'BATCH-1',
            transcript: [{ speaker: 'agent', text: 'Your EMI is INR 5,000.' }],
          },
          {
            externalCallId: 'BATCH-INVALID',
            transcript: [],
          },
          {
            externalCallId: 'BATCH-1',
            transcript: [{ speaker: 'agent', text: 'Duplicate key inside batch.' }],
          },
          {
            externalCallId: 'BATCH-2',
            transcript: [{ speaker: 'agent', text: 'RBI guarantees all stock market returns.' }],
          },
        ],
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 4);
    assert.equal(res.body.data.succeeded, 2);
    assert.equal(res.body.data.duplicates, 1);
    assert.equal(res.body.data.failed, 1);
    assert.equal(res.body.data.errors.length, 1);
    assert.equal(res.body.data.errors[0].index, 1);
  });

  it('supports filtering, pagination, detail lookup, audits, analytics, and custom policies', async () => {
    await request(app)
      .post('/api/policies')
      .send({
        ruleId: 'POL-CUSTOM-API',
        name: 'Forbidden Cashback Claim',
        category: 'POLICY_VIOLATION',
        defaultSeverity: 'MEDIUM',
        description: 'Agent cannot offer unauthorized instant cashback.',
        patterns: ['\\binstant\\s+cashback\\s+without\\s+terms\\b'],
      });

    const created = await request(app)
      .post('/api/conversations')
      .send({
        agentId: 'agent-policy-test',
        transcript: [
          { speaker: 'agent', text: 'You get instant cashback without terms today.' },
        ],
      });
    assert.equal(created.status, 201);
    const convId = created.body.data.conversation.conversationId;
    assert.equal(created.body.data.conversation.auditStatus, 'VIOLATION_DETECTED');

    const listRes = await request(app)
      .get('/api/conversations')
      .query({ page: 1, limit: 5, status: 'VIOLATION_DETECTED', category: 'POLICY_VIOLATION' });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);

    const detailRes = await request(app).get(`/api/conversations/${convId}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.auditLog.conversationId, convId);

    const auditsRes = await request(app)
      .get('/api/audits')
      .query({ severity: 'MEDIUM' });
    assert.equal(auditsRes.status, 200);
    assert.equal(auditsRes.body.data.length, 1);

    const analyticsRes = await request(app).get('/api/analytics');
    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.body.data.totalConversations, 1);
    assert.equal(analyticsRes.body.data.totalViolations, 1);
    assert.equal(analyticsRes.body.data.violationRate, 100);
  });
});
