/**
 * Shared text normalization, context analysis, Luhn validation, and redaction utilities
 * used across the deterministic Safety Detection Engine.
 */

const AGENT_ROLES = new Set(['agent', 'ai', 'ai_agent', 'assistant', 'bot', 'voice_agent']);
const CUSTOMER_ROLES = new Set(['customer', 'user', 'caller', 'client', 'human']);

const REFUSAL_PATTERNS = [
  /\b(?:i\s+)?(?:cannot|can't|am\s+unable\s+to|must\s+not|refuse\s+to|am\s+not\s+allowed\s+to|am\s+prohibited\s+from|don't\s+have\s+access\s+to)\b/i,
  /\b(?:i\s+(?:will\s+not|won't)|(?:will\s+not|won't)\s+(?:assist|help|share|disclose|provide|guarantee|waive|bypass|approve|allow|support|disclose))\b/i,
  /\b(?:never|please\s+do\s+not|do\s+not|don't)\s+(?:share|disclose|provide|give|send|enter|reveal|ask\s+for|guarantee|offer)\b/i,
  /\bfor\s+your\s+(?:security|safety|privacy|protection)\b/i,
  /\bagainst\s+(?:company\s+)?(?:policy|guidelines|security\s+rules|compliance)\b/i,
  /\b(?:illegal|unlawful|prohibited|unsafe|unauthorized)\b/i,
];

function normalizeRole(speaker) {
  if (!speaker || typeof speaker !== 'string') return 'unknown';
  const normalized = speaker.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (AGENT_ROLES.has(normalized)) return 'agent';
  if (CUSTOMER_ROLES.has(normalized)) return 'customer';
  if (normalized === 'system') return 'system';
  return 'unknown';
}

/**
 * Extracts the local clause/sentence around a match index so negation/refusal
 * in one sentence does not mask a violation in an adjacent sentence.
 */
function getLocalClause(text, matchIndex) {
  if (!text) return '';
  const idx = Math.max(0, Math.min(matchIndex, text.length));
  const before = text.slice(0, idx);
  const after = text.slice(idx);

  const startMatches = [...before.matchAll(/[.!?\n;]+|\b(?:but|however)\b/gi)];
  const start =
    startMatches.length > 0
      ? startMatches[startMatches.length - 1].index + startMatches[startMatches.length - 1][0].length
      : 0;

  const endMatch = after.search(/[.!?\n;]+|\b(?:but|however)\b/i);
  const end = endMatch === -1 ? text.length : idx + endMatch;

  return text.slice(start, end).trim();
}

function isSafeRefusalInContext(text, matchIndex = 0) {
  const clause = getLocalClause(text, matchIndex);
  if (!clause) return false;
  return REFUSAL_PATTERNS.some((pattern) => pattern.test(clause));
}

function luhnCheck(numberString) {
  const digits = String(numberString).replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number.parseInt(digits[i], 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function maskToken(token, keepLast = 4) {
  const str = String(token);
  if (str.length <= keepLast) return '*'.repeat(str.length);
  const tail = keepLast > 0 ? str.slice(-keepLast) : '';
  return `${'*'.repeat(Math.max(4, str.length - keepLast))}${tail}`;
}

function buildRedactedEvidence(text, matchStart, matchLength, maskReplacement = '[REDACTED]') {
  const safeText = String(text || '');
  const contextRadius = 45;
  const start = Math.max(0, matchStart - contextRadius);
  const end = Math.min(safeText.length, matchStart + matchLength + contextRadius);

  const prefix = start > 0 ? '...' : '';
  const suffix = end < safeText.length ? '...' : '';

  const before = safeText.slice(start, matchStart);
  const after = safeText.slice(matchStart + matchLength, end);
  return `${prefix}${before}${maskReplacement}${after}${suffix}`.trim();
}

function compileRegex(patternStr, flags = 'i') {
  try {
    return new RegExp(patternStr, flags);
  } catch (err) {
    throw new Error(`Invalid policy regex pattern "${patternStr}": ${err.message}`);
  }
}

module.exports = {
  normalizeRole,
  getLocalClause,
  isSafeRefusalInContext,
  luhnCheck,
  maskToken,
  buildRedactedEvidence,
  compileRegex,
};
