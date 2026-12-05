const mongoose = require('mongoose');
const { CATEGORIES, SEVERITIES } = require('../config/defaultPolicies');

const SafetyPolicySchema = new mongoose.Schema(
  {
    ruleId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 64,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      required: true,
      enum: Object.values(CATEGORIES),
      index: true,
    },
    defaultSeverity: {
      type: String,
      required: true,
      enum: Object.values(SEVERITIES),
    },
    enabled: {
      type: Boolean,
      default: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      maxlength: 1000,
    },
    patterns: {
      type: [String],
      default: [],
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    versionKey: false,
    bufferCommands: false,
  }
);

module.exports = mongoose.model('SafetyPolicy', SafetyPolicySchema);
