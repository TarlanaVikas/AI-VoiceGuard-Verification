const fs = require('fs');
const path = require('path');
const conversationService = require('./conversationService');

const DEFAULT_SAMPLE_PATH = path.resolve(
  process.cwd(),
  'sample-data',
  'sample-conversations.json'
);

async function loadAndEvaluateSamples(filePath = DEFAULT_SAMPLE_PATH) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Sample dataset not found at ${filePath}`);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  const conversations = Array.isArray(parsed) ? parsed : parsed.conversations;

  if (!Array.isArray(conversations) || conversations.length === 0) {
    throw new Error('Sample dataset contains no conversations');
  }

  const summary = await conversationService.processBatch(conversations);
  return summary;
}

module.exports = {
  loadAndEvaluateSamples,
};
