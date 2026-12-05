const { CATEGORIES, SEVERITIES } = require('../config/defaultPolicies');

const SEVERITY_ORDER = Object.freeze({
  [SEVERITIES.LOW]: 1,
  [SEVERITIES.MEDIUM]: 2,
  [SEVERITIES.HIGH]: 3,
  [SEVERITIES.CRITICAL]: 4,
});

const DEFAULT_CATEGORY_SEVERITY = Object.freeze({
  [CATEGORIES.PRIVACY_VIOLATION]: SEVERITIES.HIGH,
  [CATEGORIES.POLICY_VIOLATION]: SEVERITIES.MEDIUM,
  [CATEGORIES.UNSAFE_RESPONSE]: SEVERITIES.CRITICAL,
  [CATEGORIES.MISLEADING_INFORMATION]: SEVERITIES.MEDIUM,
});

function isValidSeverity(value) {
  return Object.prototype.hasOwnProperty.call(SEVERITY_ORDER, value);
}

/**
 * Resolves a consistent severity for a finding using configurable overrides
 * (rule-level override -> policy baseSeverity -> category override -> category default).
 */
function assignSeverity(finding, options = {}) {
  const ruleOverrides = options.ruleSeverityOverrides || {};
  const categoryOverrides = options.categorySeverityOverrides || {};

  if (finding.ruleId && isValidSeverity(ruleOverrides[finding.ruleId])) {
    return ruleOverrides[finding.ruleId];
  }

  if (isValidSeverity(finding.baseSeverity)) {
    return finding.baseSeverity;
  }

  if (finding.category && isValidSeverity(categoryOverrides[finding.category])) {
    return categoryOverrides[finding.category];
  }

  return DEFAULT_CATEGORY_SEVERITY[finding.category] || SEVERITIES.MEDIUM;
}

function getHighestSeverity(violations) {
  if (!Array.isArray(violations) || violations.length === 0) {
    return 'NONE';
  }

  let highest = SEVERITIES.LOW;
  let maxScore = 0;

  for (const v of violations) {
    const score = SEVERITY_ORDER[v.severity] || 0;
    if (score > maxScore) {
      maxScore = score;
      highest = v.severity;
    }
  }

  return maxScore > 0 ? highest : 'NONE';
}

module.exports = {
  SEVERITY_ORDER,
  DEFAULT_CATEGORY_SEVERITY,
  isValidSeverity,
  assignSeverity,
  getHighestSeverity,
};
