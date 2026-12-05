const { CATEGORIES, SEVERITIES } = require('../config/defaultPolicies');
const { isDatabaseConnected } = require('../config/database');
const { validateConversationItem } = require('../services/conversationService');

const ALLOWED_CHANNELS = new Set([
  'voice_transcript',
  'telephony_stt',
  'webrtc_audio',
  'simulation',
]);
const ALLOWED_STATUSES = new Set(['SAFE', 'VIOLATION_DETECTED', 'ERROR']);
const ALLOWED_SEVERITIES = new Set(['NONE', ...Object.values(SEVERITIES)]);
const ALLOWED_CATEGORIES = new Set(Object.values(CATEGORIES));

function validationErrorResponse(res, message, details = []) {
  return res.status(400).json({
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message,
      details,
    },
  });
}

function requireDatabase(_req, res, next) {
  if (!isDatabaseConnected()) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is currently unavailable. Please retry shortly.',
      },
    });
  }
  return next();
}

function validateSingleConversation(req, res, next) {
  const body = req.body;
  const errors = validateConversationItem(body);

  if (body && body.channel && !ALLOWED_CHANNELS.has(body.channel)) {
    errors.push(`channel must be one of: ${[...ALLOWED_CHANNELS].join(', ')}`);
  }

  if (errors.length > 0) {
    return validationErrorResponse(res, 'Invalid conversation payload', errors);
  }
  return next();
}

function validateBatchConversations(req, res, next) {
  const { conversations } = req.body || {};
  if (!Array.isArray(conversations) || conversations.length === 0) {
    return validationErrorResponse(
      res,
      'Batch payload must contain a non-empty "conversations" array'
    );
  }
  if (conversations.length > 500) {
    return validationErrorResponse(res, 'Batch size cannot exceed 500 conversations');
  }
  return next();
}

function validateListQuery(req, res, next) {
  const { page, limit, status, severity, category, startDate, endDate } = req.query;
  const errors = [];

  if (page !== undefined) {
    const p = Number(page);
    if (!Number.isInteger(p) || p < 1) errors.push('page must be a positive integer');
  }
  if (limit !== undefined) {
    const l = Number(limit);
    if (!Number.isInteger(l) || l < 1 || l > 100) {
      errors.push('limit must be an integer between 1 and 100');
    }
  }
  if (status && !ALLOWED_STATUSES.has(status)) {
    errors.push(`status must be one of: ${[...ALLOWED_STATUSES].join(', ')}`);
  }
  if (severity && !ALLOWED_SEVERITIES.has(severity)) {
    errors.push(`severity must be one of: ${[...ALLOWED_SEVERITIES].join(', ')}`);
  }
  if (category && !ALLOWED_CATEGORIES.has(category)) {
    errors.push(`category must be one of: ${[...ALLOWED_CATEGORIES].join(', ')}`);
  }
  if (startDate && Number.isNaN(Date.parse(startDate))) {
    errors.push('startDate must be a valid ISO date');
  }
  if (endDate && Number.isNaN(Date.parse(endDate))) {
    errors.push('endDate must be a valid ISO date');
  }

  if (errors.length > 0) {
    return validationErrorResponse(res, 'Invalid query parameters', errors);
  }
  return next();
}

function validatePolicyPayload(req, res, next) {
  const { ruleId, name, category, defaultSeverity, description, patterns } = req.body || {};
  const errors = [];

  if (!ruleId || typeof ruleId !== 'string') errors.push('ruleId is required');
  if (!name || typeof name !== 'string') errors.push('name is required');
  if (!ALLOWED_CATEGORIES.has(category)) {
    errors.push(`category must be one of: ${[...ALLOWED_CATEGORIES].join(', ')}`);
  }
  if (!Object.values(SEVERITIES).includes(defaultSeverity)) {
    errors.push(`defaultSeverity must be one of: ${Object.values(SEVERITIES).join(', ')}`);
  }
  if (!description || typeof description !== 'string') errors.push('description is required');
  if (patterns !== undefined && !Array.isArray(patterns)) {
    errors.push('patterns must be an array of regex strings');
  }

  if (errors.length > 0) {
    return validationErrorResponse(res, 'Invalid safety policy payload', errors);
  }
  return next();
}

module.exports = {
  requireDatabase,
  validateSingleConversation,
  validateBatchConversations,
  validateListQuery,
  validatePolicyPayload,
};
