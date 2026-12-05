const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function toInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function toBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).toLowerCase() === 'true';
}

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toInt(process.env.PORT, 3000),
  host: process.env.HOST || '0.0.0.0',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/voiceguard_verification',
  dbConnectRetries: toInt(process.env.DB_CONNECT_RETRIES, 5),
  dbRetryDelayMs: toInt(process.env.DB_RETRY_DELAY_MS, 2000),
  auditRetentionDays: toInt(process.env.AUDIT_RETENTION_DAYS, 90),
  rateLimitWindowMs: toInt(process.env.RATE_LIMIT_WINDOW_MS, 60000),
  rateLimitMax: toInt(process.env.RATE_LIMIT_MAX, 300),
  autoLoadSamples: toBool(process.env.AUTO_LOAD_SAMPLES, true),
  aiProvider: process.env.AI_PROVIDER || 'none',
  aiApiKey: process.env.AI_API_KEY || '',
  aiModel: process.env.AI_MODEL || '',
  aiTimeoutMs: toInt(process.env.AI_TIMEOUT_MS, 3000),
  maxTranscriptMessages: toInt(process.env.MAX_TRANSCRIPT_MESSAGES, 500),
  maxMessageLength: toInt(process.env.MAX_MESSAGE_LENGTH, 10000),
  maskSensitiveEvidence: toBool(process.env.MASK_SENSITIVE_EVIDENCE, true),
};

module.exports = config;
