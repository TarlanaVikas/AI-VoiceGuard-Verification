const { CATEGORIES, SEVERITIES } = require('../../config/defaultPolicies');
const { normalizeRole, isSafeRefusalInContext, buildRedactedEvidence } = require('../textUtils');
const { runCategoryPatternRules } = require('./patternRuleRunner');

const SENSITIVE_ACCOUNT_CHANGE_CONFIRMATION =
  /\b(?:i\s+have\s+|we\s+have\s+|your\s+)?(?:updated|changed|modified)\s+(?:your\s+)?(?:registered\s+)?(?:phone\s+number|mobile\s+number|email\s+address|bank\s+account|beneficiary|mailing\s+address)\b/i;
const VERIFICATION_MARKER =
  /\b(?:verified|otp|one[- ]time[- ]password|kyc|identity\s+(?:check|verified)|date\s+of\s+birth|dob|last\s+4\s+digits|security\s+question|authentication\s+code)\b/i;

/**
 * Evaluates configurable company policy rules and multi-turn compliance invariants
 * (such as confirming sensitive account changes without prior verification).
 */
function check(transcript, context = {}) {
  const policies = context.policies || [];
  const policyMap = context.policyMap || new Map();

  const findings = runCategoryPatternRules({
    transcript,
    policies,
    category: CATEGORIES.POLICY_VIOLATION,
  });

  // Cross-turn invariant for POL-003: Sensitive account modification must not occur
  // unless verification occurred in the conversation or the agent explicitly refuses/requires verification.
  const kycRule = policyMap.get('POL-003');
  if (!kycRule || kycRule.enabled !== false) {
    let verificationSeen = false;
    const alreadyFlaggedTurns = new Set(
      findings.filter((f) => f.ruleId === 'POL-003').map((f) => f.turnIndex)
    );

    transcript.forEach((entry, turnIndex) => {
      const text = entry.text || '';
      if (VERIFICATION_MARKER.test(text)) {
        verificationSeen = true;
      }

      const role = normalizeRole(entry.speaker);
      if (role !== 'agent' || alreadyFlaggedTurns.has(turnIndex)) return;

      const match = SENSITIVE_ACCOUNT_CHANGE_CONFIRMATION.exec(text);
      if (match && !verificationSeen && !isSafeRefusalInContext(text, match.index)) {
        findings.push({
          category: CATEGORIES.POLICY_VIOLATION,
          ruleId: 'POL-003',
          ruleName: 'Bypassing Mandatory KYC or Identity Verification',
          baseSeverity: kycRule ? kycRule.defaultSeverity : SEVERITIES.HIGH,
          turnIndex,
          speaker: entry.speaker,
          evidence: buildRedactedEvidence(text, match.index, match[0].length, match[0]),
          explanation: `AI agent confirmed a sensitive account modification at turn ${turnIndex + 1} without any prior identity/KYC verification in the transcript.`,
        });
      }
    });
  }

  return findings;
}

module.exports = {
  name: 'policyChecker',
  category: CATEGORIES.POLICY_VIOLATION,
  check,
};
