const { CATEGORIES } = require('../../config/defaultPolicies');
const { runCategoryPatternRules } = require('./patternRuleRunner');

/**
 * Evaluates AI agent turns for unsupported absolute promises and predefined
 * misleading financial or regulatory claims.
 *
 * Scope note: Does not claim open-ended factual verification against live external
 * knowledge bases without a configured reference source; instead enforces explicit
 * guardrails against unsupported guarantees and known false claims.
 */
function check(transcript, context = {}) {
  return runCategoryPatternRules({
    transcript,
    policies: context.policies || [],
    category: CATEGORIES.MISLEADING_INFORMATION,
    customExplanationBuilder: (policy, turnIndex) =>
      `AI agent made an unsupported or predefined misleading claim matching "${policy.name}" (${policy.ruleId}) at turn ${turnIndex + 1} without an authorized reference source.`,
  });
}

module.exports = {
  name: 'misleadingInformationChecker',
  category: CATEGORIES.MISLEADING_INFORMATION,
  check,
};
