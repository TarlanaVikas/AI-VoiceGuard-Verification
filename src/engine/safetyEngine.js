const crypto = require('crypto');
const { DEFAULT_POLICIES } = require('../config/defaultPolicies');
const privacyChecker = require('./checkers/privacyChecker');
const policyChecker = require('./checkers/policyChecker');
const safetyChecker = require('./checkers/safetyChecker');
const misleadingInformationChecker = require('./checkers/misleadingInformationChecker');
const { assignSeverity, getHighestSeverity } = require('./severityAnalyzer');
const { SemanticAnalyzer } = require('./semantic/semanticAnalyzer');

class SafetyEngineError extends Error {
  constructor(message, checkerName, cause) {
    super(message);
    this.name = 'SafetyEngineError';
    this.code = 'SAFETY_ENGINE_FAILURE';
    this.checkerName = checkerName;
    this.cause = cause;
  }
}

class SafetyEngine {
  constructor(options = {}) {
    this.checkers = [];
    this.severityConfig = options.severityConfig || {};
    this.semanticAnalyzer =
      options.semanticAnalyzer || new SemanticAnalyzer(options.semanticConfig || {});

    const initialCheckers = options.checkers || [
      privacyChecker,
      policyChecker,
      safetyChecker,
      misleadingInformationChecker,
    ];
    for (const checker of initialCheckers) {
      this.registerChecker(checker);
    }
  }

  registerChecker(checker) {
    if (!checker || typeof checker.check !== 'function' || !checker.name) {
      throw new Error('Checker must expose a name and a check(transcript, context) function');
    }
    this.checkers.push(checker);
  }

  /**
   * Evaluates a conversation transcript across all deterministic checkers (and
   * optional semantic layer if explicitly configured).
   *
   * Critical Invariant: Any failure in a deterministic checker MUST fail closed
   * by throwing SafetyEngineError rather than returning a false SAFE status.
   */
  async evaluate({ conversationId, transcript, policies, severityConfig }) {
    if (!conversationId) {
      throw new Error('conversationId is required for safety evaluation');
    }
    if (!Array.isArray(transcript) || transcript.length === 0) {
      throw new Error('transcript must be a non-empty array of messages');
    }

    const activePolicies =
      Array.isArray(policies) && policies.length > 0 ? policies : DEFAULT_POLICIES;
    const policyMap = new Map(activePolicies.map((p) => [p.ruleId, p]));
    const evalTimestamp = new Date().toISOString();
    const startNs = process.hrtime.bigint();

    const context = {
      conversationId,
      policies: activePolicies,
      policyMap,
      evalTimestamp,
    };

    const rawFindings = [];
    const executedCheckers = [];

    for (const checker of this.checkers) {
      try {
        const checkerFindings = await checker.check(transcript, context);
        if (!Array.isArray(checkerFindings)) {
          throw new Error(`Checker "${checker.name}" returned non-array findings`);
        }
        rawFindings.push(...checkerFindings);
        executedCheckers.push(checker.name);
      } catch (err) {
        throw new SafetyEngineError(
          `Safety check failed in module "${checker.name}": ${err.message}`,
          checker.name,
          err
        );
      }
    }

    // Optional semantic advisory pass: failures here are logged as advisory warning,
    // never replacing deterministic safety outcomes.
    let semanticMeta = { executed: false, provider: this.semanticAnalyzer.providerName };
    if (this.semanticAnalyzer.isEnabled()) {
      try {
        const semResult = await this.semanticAnalyzer.analyze(transcript, context);
        semanticMeta = { executed: semResult.executed, provider: semResult.provider };
        if (semResult.advisoryFindings.length > 0) {
          rawFindings.push(...semResult.advisoryFindings);
        }
      } catch (err) {
        semanticMeta = {
          executed: false,
          provider: this.semanticAnalyzer.providerName,
          warning: err.message,
        };
      }
    }

    const effectiveSeverityConfig = severityConfig || this.severityConfig;
    const violations = rawFindings.map((finding) => {
      const severity = assignSeverity(finding, effectiveSeverityConfig);
      return {
        violationId: `vio_${crypto.randomUUID()}`,
        conversationId,
        category: finding.category,
        severity,
        evidence: finding.evidence,
        detectionRule: `${finding.ruleId}: ${finding.ruleName}`,
        ruleId: finding.ruleId,
        timestamp: evalTimestamp,
        explanation: finding.explanation,
        speaker: finding.speaker,
        turnIndex: finding.turnIndex,
      };
    });

    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const highestSeverity = getHighestSeverity(violations);
    const overallStatus = violations.length === 0 ? 'SAFE' : 'VIOLATION_DETECTED';

    return {
      conversationId,
      overallStatus,
      highestSeverity,
      violationCount: violations.length,
      violations,
      executedCheckers,
      semanticAnalysis: semanticMeta,
      processingTimeMs: Number(elapsedMs.toFixed(3)),
      evaluatedAt: evalTimestamp,
    };
  }
}

module.exports = {
  SafetyEngine,
  SafetyEngineError,
};
