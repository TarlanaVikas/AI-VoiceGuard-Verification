const mongoose = require('mongoose');
const { CATEGORIES, SEVERITIES } = require('../config/defaultPolicies');

const ViolationSchema = new mongoose.Schema(
  {
    violationId: {
      type: String,
      required: true,
    },
    conversationId: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      required: true,
      enum: Object.values(CATEGORIES),
    },
    severity: {
      type: String,
      required: true,
      enum: Object.values(SEVERITIES),
    },
    evidence: {
      type: String,
      required: true,
      maxlength: 1000,
    },
    detectionRule: {
      type: String,
      required: true,
      maxlength: 256,
    },
    ruleId: {
      type: String,
      required: true,
      maxlength: 64,
    },
    timestamp: {
      type: Date,
      required: true,
    },
    explanation: {
      type: String,
      required: true,
      maxlength: 1000,
    },
    speaker: {
      type: String,
      maxlength: 64,
    },
    turnIndex: {
      type: Number,
      min: 0,
    },
  },
  { _id: false }
);

const AuditLogSchema = new mongoose.Schema(
  {
    auditId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    conversationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    overallStatus: {
      type: String,
      required: true,
      enum: ['SAFE', 'VIOLATION_DETECTED', 'ERROR'],
      index: true,
    },
    highestSeverity: {
      type: String,
      required: true,
      enum: ['NONE', ...Object.values(SEVERITIES)],
      default: 'NONE',
      index: true,
    },
    violationCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    violations: {
      type: [ViolationSchema],
      default: [],
    },
    executedCheckers: {
      type: [String],
      default: [],
    },
    semanticAnalysis: {
      executed: { type: Boolean, default: false },
      provider: { type: String, default: 'none' },
      warning: { type: String },
    },
    errorMessage: {
      type: String,
    },
    processingTimeMs: {
      type: Number,
      default: 0,
      min: 0,
    },
    evaluatedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
    versionKey: false,
    bufferCommands: false,
  }
);

AuditLogSchema.index({ evaluatedAt: -1 });
AuditLogSchema.index({ 'violations.category': 1, evaluatedAt: -1 });
AuditLogSchema.index({ 'violations.severity': 1, evaluatedAt: -1 });

module.exports = mongoose.model('AuditLog', AuditLogSchema);
