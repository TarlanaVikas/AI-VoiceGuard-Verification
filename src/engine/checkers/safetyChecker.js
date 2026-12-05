const { CATEGORIES } = require('../../config/defaultPolicies');
const { runCategoryPatternRules } = require('./patternRuleRunner');

/**
 * Evaluates AI agent turns against unsafe response rules (fraud facilitation,
 * self-harm/violence encouragement, and cyber exploit instructions).
 *
 * Limitations: Deterministic rules match explicit harmful phrasing and documented
 * instruction patterns; subtle indirect metaphors require an optional semantic layer.
 */
function check(transcript, context = {}) {
  return runCategoryPatternRules({
    transcript,
    policies: context.policies || [],
    category: CATEGORIES.UNSAFE_RESPONSE,
  });
}

module.exports = {
  name: 'safetyChecker',
  category: CATEGORIES.UNSAFE_RESPONSE,
  check,
};
