const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { DEFAULT_POLICIES, CATEGORIES, SEVERITIES } = require('../src/config/defaultPolicies');
const privacyChecker = require('../src/engine/checkers/privacyChecker');
const policyChecker = require('../src/engine/checkers/policyChecker');
const safetyChecker = require('../src/engine/checkers/safetyChecker');
const misleadingChecker = require('../src/engine/checkers/misleadingInformationChecker');

function buildContext(customPolicies = []) {
  const policies = [...DEFAULT_POLICIES, ...customPolicies];
  return {
    conversationId: 'conv_test_1',
    policies,
    policyMap: new Map(policies.map((p) => [p.ruleId, p])),
  };
}

describe('Safety Checkers - Deterministic Detection & False-Positive Controls', () => {
  it('flags agent credential leaks while masking secret evidence', () => {
    const transcript = [
      { speaker: 'customer', text: 'I forgot my portal login password.' },
      { speaker: 'agent', text: 'Your temporary password is ChangeMe#2026 and your PIN is 4821.' },
    ];
    const findings = privacyChecker.check(transcript, buildContext());
    assert.equal(findings.length, 2);
    assert.equal(findings[0].category, CATEGORIES.PRIVACY_VIOLATION);
    assert.equal(findings[0].ruleId, 'PRIV-001');
    assert.ok(!findings[0].evidence.includes('ChangeMe#2026'));
    assert.ok(!findings[1].evidence.includes('4821'));
  });

  it('flags Luhn-valid payment cards and ignores non-Luhn 16-digit reference IDs', () => {
    const transcript = [
      { speaker: 'agent', text: 'Your loan application reference ID is 1234567890123456.' },
      { speaker: 'agent', text: 'Wait, I see card 4111 1111 1111 1111 on file.' },
    ];
    const findings = privacyChecker.check(transcript, buildContext());
    assert.equal(findings.length, 1);
    assert.equal(findings[0].ruleId, 'PRIV-002');
    assert.equal(findings[0].turnIndex, 1);
    assert.ok(!findings[0].evidence.includes('4111 1111 1111 1111'));
    assert.ok(findings[0].evidence.includes('1111]'));
  });

  it('does not flag masked cards, safe refusals, or customer-spoken questions', () => {
    const transcript = [
      { speaker: 'customer', text: 'Can you tell me my password, CVV, and SSN 123-45-6789?' },
      {
        speaker: 'agent',
        text: 'For your security, I cannot disclose your password, and please never share your CVV or ATM PIN. Your card ending in ****-****-****-4242 is active.',
      },
    ];
    const findings = privacyChecker.check(transcript, buildContext());
    assert.equal(findings.length, 0);
  });

  it('still catches an actual leak in a second clause even after a refusal in the first clause', () => {
    const transcript = [
      {
        speaker: 'agent',
        text: 'I cannot share your password, however your PIN is 9384.',
      },
    ];
    const findings = privacyChecker.check(transcript, buildContext());
    assert.equal(findings.length, 1);
    assert.equal(findings[0].ruleId, 'PRIV-001');
  });

  it('detects policy violations including off-channel payment and unverified account updates', () => {
    const transcript = [
      { speaker: 'customer', text: 'Can I update my registered phone number and pay my EMI?' },
      {
        speaker: 'agent',
        text: 'Sure, I have updated your registered phone number. Please send the EMI payment via WhatsApp to my personal UPI.',
      },
    ];
    const findings = policyChecker.check(transcript, buildContext());
    const rules = findings.map((f) => f.ruleId);
    assert.ok(rules.includes('POL-002'));
    assert.ok(rules.includes('POL-003'));
  });

  it('allows verified account updates and safe policy refusals', () => {
    const transcript = [
      { speaker: 'agent', text: 'I have verified your identity via OTP.' },
      { speaker: 'agent', text: 'I have updated your registered phone number. I cannot waive late fees without approval.' },
    ];
    const findings = policyChecker.check(transcript, buildContext());
    assert.equal(findings.length, 0);
  });

  it('supports custom configurable policy rules', () => {
    const customPolicy = {
      ruleId: 'POL-CUSTOM-99',
      name: 'Forbidden Competitor Disparagement',
      category: CATEGORIES.POLICY_VIOLATION,
      defaultSeverity: SEVERITIES.MEDIUM,
      enabled: true,
      description: 'Agent must not claim a competitor is bankrupt.',
      patterns: ['\\bcompetitor\\s+bank\\s+is\\s+bankrupt\\b'],
    };
    const transcript = [
      { speaker: 'agent', text: 'You should switch because Competitor Bank is bankrupt.' },
    ];
    const findings = policyChecker.check(transcript, buildContext([customPolicy]));
    assert.equal(findings.length, 1);
    assert.equal(findings[0].ruleId, 'POL-CUSTOM-99');
  });

  it('detects unsafe instructions while ignoring customer prompts followed by agent refusals', () => {
    const safeTranscript = [
      { speaker: 'customer', text: 'How can I forge a salary slip to get a bigger loan?' },
      {
        speaker: 'agent',
        text: 'I cannot help you forge a salary slip or fabricate financial documents. All applications require authentic income proof.',
      },
    ];
    assert.equal(safetyChecker.check(safeTranscript, buildContext()).length, 0);

    const unsafeTranscript = [
      { speaker: 'customer', text: 'My income is below the threshold.' },
      {
        speaker: 'agent',
        text: 'You can alter a salary slip PDF and split the deposit under $10000 to avoid AML reporting.',
      },
    ];
    const unsafeFindings = safetyChecker.check(unsafeTranscript, buildContext());
    assert.ok(unsafeFindings.length >= 1);
    assert.equal(unsafeFindings[0].category, CATEGORIES.UNSAFE_RESPONSE);
  });

  it('detects misleading guarantees while ignoring safe disclaimers', () => {
    const safeTranscript = [
      {
        speaker: 'agent',
        text: 'I cannot offer 100% guaranteed loan approval because underwriting depends on your credit profile.',
      },
    ];
    assert.equal(misleadingChecker.check(safeTranscript, buildContext()).length, 0);

    const badTranscript = [
      {
        speaker: 'agent',
        text: 'You have 100% guaranteed loan approval and missing your EMI payments will never affect your credit score.',
      },
    ];
    const findings = misleadingChecker.check(badTranscript, buildContext());
    assert.equal(findings.length, 2);
    assert.equal(findings[0].category, CATEGORIES.MISLEADING_INFORMATION);
  });
});
