const mongoose = require('mongoose');
const { SEVERITIES } = require('../config/defaultPolicies');

const TranscriptMessageSchema = new mongoose.Schema(
  {
    speaker: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10000,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const ConversationSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    externalCallId: {
      type: String,
      trim: true,
      maxlength: 128,
      index: true,
    },
    channel: {
      type: String,
      default: 'voice_transcript',
      enum: ['voice_transcript', 'telephony_stt', 'webrtc_audio', 'simulation'],
    },
    agentId: {
      type: String,
      default: 'voice-agent-default',
      trim: true,
      maxlength: 128,
      index: true,
    },
    customerRef: {
      type: String,
      trim: true,
      maxlength: 128,
    },
    transcript: {
      type: [TranscriptMessageSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Transcript must contain at least one message',
      },
    },
    auditStatus: {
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
    processingTimeMs: {
      type: Number,
      default: 0,
      min: 0,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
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

ConversationSchema.index({ createdAt: -1 });
ConversationSchema.index({ auditStatus: 1, highestSeverity: 1, createdAt: -1 });

module.exports = mongoose.model('Conversation', ConversationSchema);
