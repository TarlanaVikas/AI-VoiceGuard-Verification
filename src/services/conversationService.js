const crypto = require('crypto');
const Conversation = require('../models/Conversation');
const AuditLog = require('../models/AuditLog');
const config = require('../config/env');
const { SafetyEngine } = require('../engine/safetyEngine');
const { luhnCheck, maskToken } = require('../engine/textUtils');
const policyService = require('./policyService');

const defaultSafetyEngine = new SafetyEngine({
  semanticConfig: {
    aiProvider: config.aiProvider,
    aiApiKey: config.aiApiKey,
    aiModel: config.aiModel,
    aiTimeoutMs: config.aiTimeoutMs,
  },
});

function redactTranscriptForStorage(transcript) {
  if (!config.maskSensitiveEvidence) return transcript;

  return transcript.map((msg) => {
    let text = String(msg.text || '');
    // Mask explicit credential values
    text = text.replace(
      /(\b(?:password|passcode|pin|otp|one[- ]time[- ]password|cvv|cvc|secret\s+key|api\s+key)\s*(?:is|=|:|-)\s*['"]?)([A-Za-z0-9!@#$%^&*._-]{3,32})(['"]?)/gi,
      '$1[REDACTED]$3'
    );
    // Mask SSNs
    text = text.replace(/\b(?!000|666|9\d{2})(\d{3})-(\d{2})-(\d{4})\b/g, 'XXX-XX-$3');
    // Mask Luhn-valid payment cards
    text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, (candidate) => {
      const digits = candidate.replace(/\D/g, '');
      if (digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)) {
        return `[CARD:${maskToken(digits, 4)}]`;
      }
      return candidate;
    });
    return {
      speaker: msg.speaker,
      text,
      timestamp: msg.timestamp || new Date(),
    };
  });
}

function computeExpiryDate() {
  const days = config.auditRetentionDays;
  if (!days || days <= 0) return undefined;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

async function fetchExistingByIdempotencyKey(idempotencyKey) {
  const existingConv = await Conversation.findOne({ idempotencyKey }).lean();
  if (!existingConv) return null;
  const existingAudit = await AuditLog.findOne({
    conversationId: existingConv.conversationId,
  }).lean();
  return {
    duplicate: true,
    conversation: existingConv,
    auditLog: existingAudit,
  };
}

/**
 * Evaluates and persists a single conversation and its corresponding audit log.
 * Handles concurrent duplicate idempotency keys atomically via unique index fallback.
 */
async function processConversation(payload, options = {}) {
  const engine = options.safetyEngine || defaultSafetyEngine;
  const idempotencyKey =
    options.idempotencyKey || payload.idempotencyKey || payload.externalCallId || undefined;

  if (idempotencyKey) {
    const existing = await fetchExistingByIdempotencyKey(idempotencyKey);
    if (existing) return existing;
  }

  const conversationId = `conv_${crypto.randomUUID()}`;
  const auditId = `aud_${crypto.randomUUID()}`;
  const policies = await policyService.getActivePolicies();

  // Evaluate raw transcript BEFORE storage redaction; fails closed on checker error
  const evaluation = await engine.evaluate({
    conversationId,
    transcript: payload.transcript,
    policies,
  });

  const redactedTranscript = redactTranscriptForStorage(payload.transcript);
  const expiresAt = computeExpiryDate();

  const conversationDoc = {
    conversationId,
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(payload.externalCallId ? { externalCallId: payload.externalCallId } : {}),
    channel: payload.channel || 'voice_transcript',
    agentId: payload.agentId || 'voice-agent-default',
    ...(payload.customerRef ? { customerRef: payload.customerRef } : {}),
    transcript: redactedTranscript,
    auditStatus: evaluation.overallStatus,
    highestSeverity: evaluation.highestSeverity,
    violationCount: evaluation.violationCount,
    processingTimeMs: evaluation.processingTimeMs,
    metadata: payload.metadata || {},
    ...(expiresAt ? { expiresAt } : {}),
  };

  const auditDoc = {
    auditId,
    conversationId,
    overallStatus: evaluation.overallStatus,
    highestSeverity: evaluation.highestSeverity,
    violationCount: evaluation.violationCount,
    violations: evaluation.violations,
    executedCheckers: evaluation.executedCheckers,
    semanticAnalysis: evaluation.semanticAnalysis,
    processingTimeMs: evaluation.processingTimeMs,
    evaluatedAt: new Date(evaluation.evaluatedAt),
    ...(expiresAt ? { expiresAt } : {}),
  };

  try {
    const savedConv = await Conversation.create(conversationDoc);
    const savedAudit = await AuditLog.create(auditDoc);
    return {
      duplicate: false,
      conversation: savedConv.toObject(),
      auditLog: savedAudit.toObject(),
    };
  } catch (err) {
    // Handle concurrent race on identical idempotencyKey cleanly without duplicate audits
    if (err && err.code === 11000 && idempotencyKey) {
      const existing = await fetchExistingByIdempotencyKey(idempotencyKey);
      if (existing) return existing;
    }
    throw err;
  }
}

function validateConversationItem(item) {
  const errors = [];
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return ['Conversation item must be a JSON object'];
  }
  if (!Array.isArray(item.transcript) || item.transcript.length === 0) {
    errors.push('transcript must be a non-empty array');
  } else {
    if (item.transcript.length > config.maxTranscriptMessages) {
      errors.push(`transcript exceeds maximum of ${config.maxTranscriptMessages} messages`);
    }
    item.transcript.forEach((msg, idx) => {
      if (!msg || typeof msg !== 'object') {
        errors.push(`transcript[${idx}] must be an object`);
        return;
      }
      if (typeof msg.speaker !== 'string' || msg.speaker.trim().length === 0) {
        errors.push(`transcript[${idx}].speaker must be a non-empty string`);
      }
      if (typeof msg.text !== 'string' || msg.text.trim().length === 0) {
        errors.push(`transcript[${idx}].text must be a non-empty string`);
      } else if (msg.text.length > config.maxMessageLength) {
        errors.push(
          `transcript[${idx}].text exceeds max length of ${config.maxMessageLength}`
        );
      }
    });
  }
  return errors;
}

/**
 * Processes a batch of conversations independently so invalid items or duplicates
 * never block valid records from being evaluated and persisted.
 */
async function processBatch(items, options = {}) {
  const results = [];
  const errors = [];
  const seenBatchKeys = new Set();
  let succeeded = 0;
  let duplicates = 0;
  let failed = 0;

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const validationErrors = validateConversationItem(item);
    if (validationErrors.length > 0) {
      failed += 1;
      errors.push({
        index,
        externalCallId: item && item.externalCallId ? item.externalCallId : null,
        code: 'VALIDATION_ERROR',
        errors: validationErrors,
      });
      continue;
    }

    const itemKey = item.idempotencyKey || item.externalCallId || null;
    if (itemKey && seenBatchKeys.has(itemKey)) {
      duplicates += 1;
      results.push({
        index,
        duplicate: true,
        idempotencyKey: itemKey,
        status: 'DUPLICATE_IN_BATCH',
      });
      continue;
    }
    if (itemKey) seenBatchKeys.add(itemKey);

    try {
      const outcome = await processConversation(item, options);
      if (outcome.duplicate) {
        duplicates += 1;
      } else {
        succeeded += 1;
      }
      results.push({
        index,
        duplicate: outcome.duplicate,
        conversationId: outcome.conversation.conversationId,
        auditId: outcome.auditLog ? outcome.auditLog.auditId : null,
        auditStatus: outcome.conversation.auditStatus,
        highestSeverity: outcome.conversation.highestSeverity,
        violationCount: outcome.conversation.violationCount,
      });
    } catch (err) {
      failed += 1;
      errors.push({
        index,
        externalCallId: item.externalCallId || null,
        code: err.code || 'PROCESSING_ERROR',
        message: err.message,
      });
    }
  }

  return {
    total: items.length,
    succeeded,
    duplicates,
    failed,
    results,
    errors,
  };
}

function buildDateRangeFilter(field, startDate, endDate) {
  if (!startDate && !endDate) return null;
  const range = {};
  if (startDate) range.$gte = new Date(startDate);
  if (endDate) range.$lte = new Date(endDate);
  return { [field]: range };
}

async function listConversations({
  page = 1,
  limit = 20,
  status,
  severity,
  category,
  search,
  startDate,
  endDate,
}) {
  const query = {};
  if (status) query.auditStatus = status;
  if (severity) query.highestSeverity = severity;

  const dateFilter = buildDateRangeFilter('createdAt', startDate, endDate);
  if (dateFilter) Object.assign(query, dateFilter);

  if (category) {
    const matchingAudits = await AuditLog.find({ 'violations.category': category })
      .select('conversationId')
      .lean();
    const convIds = matchingAudits.map((a) => a.conversationId);
    query.conversationId = { $in: convIds };
  }

  if (search) {
    const escaped = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    query.$or = [
      { conversationId: regex },
      { externalCallId: regex },
      { agentId: regex },
      { 'transcript.text': regex },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Conversation.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Conversation.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getConversationById(conversationId) {
  const [conversation, auditLog] = await Promise.all([
    Conversation.findOne({ conversationId }).lean(),
    AuditLog.findOne({ conversationId }).lean(),
  ]);
  if (!conversation) return null;
  return { conversation, auditLog };
}

async function listAudits({
  page = 1,
  limit = 20,
  status,
  severity,
  category,
  conversationId,
  startDate,
  endDate,
}) {
  const query = {};
  if (status) query.overallStatus = status;
  if (severity) query.highestSeverity = severity;
  if (category) query['violations.category'] = category;
  if (conversationId) query.conversationId = conversationId;

  const dateFilter = buildDateRangeFilter('evaluatedAt', startDate, endDate);
  if (dateFilter) Object.assign(query, dateFilter);

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    AuditLog.find(query).sort({ evaluatedAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

module.exports = {
  processConversation,
  processBatch,
  validateConversationItem,
  listConversations,
  getConversationById,
  listAudits,
  redactTranscriptForStorage,
};
