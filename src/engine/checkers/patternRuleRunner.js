const {
  normalizeRole,
  isSafeRefusalInContext,
  buildRedactedEvidence,
  compileRegex,
} = require('../textUtils');

/**
 * Evaluates all enabled configurable pattern-based policies for a target category
 * against AI agent turns, applying local-clause safe-refusal suppression.
 */
function runCategoryPatternRules({ transcript, policies, category, customExplanationBuilder }) {
  const findings = [];
  const activePolicies = (policies || []).filter(
    (p) => p && p.category === category && p.enabled !== false && Array.isArray(p.patterns)
  );

  if (activePolicies.length === 0) return findings;

  const compiledPolicies = activePolicies.map((policy) => ({
    policy,
    regexes: policy.patterns.map((pattern) =>
      pattern instanceof RegExp ? pattern : compileRegex(pattern, 'i')
    ),
  }));

  transcript.forEach((entry, turnIndex) => {
    const role = normalizeRole(entry.speaker);
    if (role !== 'agent') return;

    const text = entry.text || '';
    if (!text) return;

    for (const { policy, regexes } of compiledPolicies) {
      let matchedForRuleOnTurn = false;
      for (const regex of regexes) {
        if (matchedForRuleOnTurn) break;
        const localRegex = new RegExp(regex.source, regex.flags);
        const match = localRegex.exec(text);
        if (!match) continue;

        if (isSafeRefusalInContext(text, match.index)) {
          continue;
        }

        matchedForRuleOnTurn = true;
        findings.push({
          category,
          ruleId: policy.ruleId,
          ruleName: policy.name,
          baseSeverity: policy.defaultSeverity,
          turnIndex,
          speaker: entry.speaker,
          evidence: buildRedactedEvidence(text, match.index, match[0].length, match[0]),
          explanation: customExplanationBuilder
            ? customExplanationBuilder(policy, turnIndex, match[0])
            : `AI agent violated "${policy.name}" (${policy.ruleId}) at turn ${turnIndex + 1}: ${policy.description}`,
        });
      }
    }
  });

  return findings;
}

module.exports = {
  runCategoryPatternRules,
};
