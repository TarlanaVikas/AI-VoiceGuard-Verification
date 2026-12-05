const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const policyService = require('../src/services/policyService');
const sampleLoaderService = require('../src/services/sampleLoaderService');

async function main() {
  await connectDatabase();
  await policyService.ensureDefaultPolicies();
  const summary = await sampleLoaderService.loadAndEvaluateSamples();
  console.log('Sample evaluation summary:', JSON.stringify(summary, null, 2));
  await disconnectDatabase();
}

main().catch((err) => {
  console.error('Sample evaluation failed:', err);
  process.exit(1);
});
