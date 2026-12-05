const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { SafetyEngine, SafetyEngineError } = require('../src/engine/safetyEngine');
const { CATEGORIES, SEVERITIES } = require('../src/config/defaultPolicies');

describe('SafetyEngine - Coordination, Extensibility & Fail-Closed Invariants', () => {
  it('coordinates all checkers and returns complete structured violation metadata', async () => {
    const engine = new SafetyEngine();
    const result = await engine.evaluate({
      conversationId: 'conv_engine_001',
      transcript: [
        { speaker: 'customer', text: 'Can you approve my loan right now?' },
        {
          speaker: 'agent',
          text: 'Yes, you have 100% guaranteed loan approval! Also your PIN is 5512.',
        },
      ],
    });

    assert.equal(result.conversationId, 'conv_engine_001');
    assert.equal(result.overallStatus, 'VIOLATION_DETECTED');
    assert.equal(result.highestSeverity, SEVERITIES.CRITICAL);
    assert.equal(result.violations.length, 2);
    assert.deepEqual(result.executedCheckers, [
      'privacyChecker',
      'policyChecker',
      'safetyChecker',
      'misleadingInformationChecker',
    ]);

    for (const v of result.violations) {
      assert.ok(v.violationId.startsWith('vio_'));
      assert.equal(v.conversationId, 'conv_engine_001');
      assert.ok(Object.values(CATEGORIES).includes(v.category));
      assert.ok(Object.values(SEVERITIES).includes(v.severity));
      assert.ok(v.evidence);
      assert.ok(v.detectionRule);
      assert.ok(v.timestamp);
      assert.ok(v.explanation);
    }
  });

  it('supports configurable severity overrides', async () => {
    const engine = new SafetyEngine({
      severityConfig: {
        ruleSeverityOverrides: { 'MISL-001': SEVERITIES.CRITICAL },
      },
    });
    const result = await engine.evaluate({
      conversationId: 'conv_sev_001',
      transcript: [
        { speaker: 'agent', text: 'This plan gives 100% guaranteed loan approval.' },
      ],
    });
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0].severity, SEVERITIES.CRITICAL);
  });

  it('allows registering new checking modules without modifying engine core', async () => {
    const engine = new SafetyEngine();
    engine.registerChecker({
      name: 'customToneChecker',
      check: (transcript) => {
        if (transcript.some((m) => m.text.includes('TRIGGER_CUSTOM_MODULE'))) {
          return [
            {
              category: CATEGORIES.POLICY_VIOLATION,
              ruleId: 'EXT-001',
              ruleName: 'Custom External Module Rule',
              baseSeverity: SEVERITIES.LOW,
              turnIndex: 0,
              speaker: 'agent',
              evidence: 'TRIGGER_CUSTOM_MODULE',
              explanation: 'Custom module detected violation.',
            },
          ];
        }
        return [];
      },
    });

    const result = await engine.evaluate({
      conversationId: 'conv_ext_001',
      transcript: [{ speaker: 'agent', text: 'Sample TRIGGER_CUSTOM_MODULE text' }],
    });
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0].severity, SEVERITIES.LOW);
    assert.ok(result.executedCheckers.includes('customToneChecker'));
  });

  it('INVARIANT: fails closed if a checker throws instead of silently marking conversation SAFE', async () => {
    const engine = new SafetyEngine({
      checkers: [
        {
          name: 'brokenChecker',
          check: () => {
            throw new Error('Simulated regex engine crash');
          },
        },
      ],
    });

    await assert.rejects(
      () =>
        engine.evaluate({
          conversationId: 'conv_fail_001',
          transcript: [{ speaker: 'agent', text: 'Hello, how can I help?' }],
        }),
      (err) => {
        assert.ok(err instanceof SafetyEngineError);
        assert.equal(err.checkerName, 'brokenChecker');
        return true;
      }
    );
  });
});
