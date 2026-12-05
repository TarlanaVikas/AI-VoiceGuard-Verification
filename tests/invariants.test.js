process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const Conversation = require('../src/models/Conversation');
const AuditLog = require('../src/models/AuditLog');
const conversationService = require('../src/services/conversationService');
const { SafetyEngine } = require('../src/engine/safetyEngine');
const { setupTestDatabase } = require('./helpers/testDb');

describe('System Invariants & Concurrency Tests', () => {
  let app;
  let dbHandle;

  before(async () => {
    dbHandle = await setupTestDatabase('invariants');
    app = createApp();
  });

  beforeEach(async () => {
    await Conversation.deleteMany({});
    await AuditLog.deleteMany({});
  });

  after(async () => {
    await dbHandle.cleanup();
  });

  it('INVARIANT: simultaneous distinct requests receive unique conversationIds and matching AuditLogs', async () => {
    const requests = Array.from({ length: 20 }, (_, idx) =>
      request(app)
        .post('/api/conversations')
        .send({
          agentId: `concurrent-agent-${idx}`,
          transcript: [
            { speaker: 'customer', text: `Question ${idx}` },
            { speaker: 'agent', text: `Standard safe response ${idx}` },
          ],
        })
    );

    const responses = await Promise.all(requests);
    const ids = new Set();

    for (const res of responses) {
      assert.equal(res.status, 201);
      const { conversation, auditLog } = res.body.data;
      assert.ok(conversation.conversationId);
      assert.equal(auditLog.conversationId, conversation.conversationId);
      ids.add(conversation.conversationId);
    }

    assert.equal(ids.size, 20);
    assert.equal(await Conversation.countDocuments({}), 20);
    assert.equal(await AuditLog.countDocuments({}), 20);
  });

  it('INVARIANT: concurrent identical idempotent requests never create duplicate audit records', async () => {
    const payload = {
      externalCallId: 'IDEMPOTENT-RACE-001',
      transcript: [
        { speaker: 'customer', text: 'Can you confirm my balance?' },
        { speaker: 'agent', text: 'Your current balance is INR 12,000.' },
      ],
    };

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/conversations')
          .set('Idempotency-Key', 'race-key-001')
          .send(payload)
      )
    );

    const convIds = new Set(responses.map((r) => r.body.data.conversation.conversationId));
    assert.equal(convIds.size, 1);
    assert.equal(await Conversation.countDocuments({}), 1);
    assert.equal(await AuditLog.countDocuments({}), 1);

    const createdCount = responses.filter((r) => r.status === 201 && r.body.duplicate === false).length;
    const duplicateCount = responses.filter((r) => r.status === 200 && r.body.duplicate === true).length;
    assert.equal(createdCount, 1);
    assert.equal(duplicateCount, 9);
  });

  it('INVARIANT: detection engine failure never persists a false SAFE conversation or audit log', async () => {
    const failingEngine = new SafetyEngine({
      checkers: [
        {
          name: 'failingChecker',
          check: () => {
            throw new Error('Unexpected detector failure');
          },
        },
      ],
    });

    await assert.rejects(() =>
      conversationService.processConversation(
        {
          transcript: [{ speaker: 'agent', text: 'Hello' }],
        },
        { safetyEngine: failingEngine }
      )
    );

    assert.equal(await Conversation.countDocuments({}), 0);
    assert.equal(await AuditLog.countDocuments({}), 0);
  });
});
