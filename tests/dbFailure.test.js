process.env.NODE_ENV = 'test';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');

describe('Database Failure & Resilience Tests', () => {
  after(async () => {
    await disconnectDatabase();
  });

  it('returns 503 DATABASE_UNAVAILABLE gracefully when database is disconnected without crashing', async () => {
    await disconnectDatabase();
    const app = createApp();

    const healthRes = await request(app).get('/api/health');
    assert.equal(healthRes.status, 503);
    assert.equal(healthRes.body.data.database, 'disconnected');

    const postRes = await request(app)
      .post('/api/conversations')
      .send({
        transcript: [{ speaker: 'agent', text: 'Hello' }],
      });
    assert.equal(postRes.status, 503);
    assert.equal(postRes.body.error.code, 'DATABASE_UNAVAILABLE');

    const analyticsRes = await request(app).get('/api/analytics');
    assert.equal(analyticsRes.status, 503);
    assert.equal(analyticsRes.body.error.code, 'DATABASE_UNAVAILABLE');
  });

  it('connectDatabase rejects cleanly after bounded retries when MongoDB is unreachable', async () => {
    await assert.rejects(() =>
      connectDatabase('mongodb://127.0.0.1:29999/unreachable_db', {
        retries: 2,
        retryDelayMs: 50,
        serverSelectionTimeoutMS: 200,
      })
    );
  });
});
