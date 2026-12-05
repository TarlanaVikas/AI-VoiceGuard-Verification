const SafetyPolicy = require('../models/SafetyPolicy');
const { DEFAULT_POLICIES } = require('../config/defaultPolicies');
const { compileRegex } = require('../engine/textUtils');

let cachedPolicies = null;

async function ensureDefaultPolicies() {
  const ops = DEFAULT_POLICIES.map((policy) => ({
    updateOne: {
      filter: { ruleId: policy.ruleId },
      update: { $setOnInsert: policy },
      upsert: true,
    },
  }));
  await SafetyPolicy.bulkWrite(ops, { ordered: false });
  invalidatePolicyCache();
}

function invalidatePolicyCache() {
  cachedPolicies = null;
}

async function getActivePolicies({ bypassCache = false } = {}) {
  if (!bypassCache && Array.isArray(cachedPolicies)) {
    return cachedPolicies;
  }
  const policies = await SafetyPolicy.find({}).sort({ ruleId: 1 }).lean();
  if (policies.length === 0) {
    return DEFAULT_POLICIES;
  }
  cachedPolicies = policies;
  return policies;
}

async function listPolicies(filter = {}) {
  const query = {};
  if (filter.category) query.category = filter.category;
  if (filter.enabled !== undefined) query.enabled = filter.enabled;
  return SafetyPolicy.find(query).sort({ category: 1, ruleId: 1 }).lean();
}

async function createOrUpdatePolicy(payload) {
  if (Array.isArray(payload.patterns)) {
    for (const pattern of payload.patterns) {
      compileRegex(pattern, 'i');
    }
  }

  const doc = await SafetyPolicy.findOneAndUpdate(
    { ruleId: payload.ruleId },
    {
      $set: {
        name: payload.name,
        category: payload.category,
        defaultSeverity: payload.defaultSeverity,
        enabled: payload.enabled !== undefined ? payload.enabled : true,
        description: payload.description,
        patterns: payload.patterns || [],
        metadata: payload.metadata || { builtIn: false },
      },
    },
    { upsert: true, new: true, runValidators: true }
  ).lean();

  invalidatePolicyCache();
  return doc;
}

async function togglePolicy(ruleId, updates) {
  const allowed = {};
  if (updates.enabled !== undefined) allowed.enabled = Boolean(updates.enabled);
  if (updates.defaultSeverity) allowed.defaultSeverity = updates.defaultSeverity;
  if (updates.description) allowed.description = updates.description;
  if (Array.isArray(updates.patterns)) {
    for (const p of updates.patterns) compileRegex(p, 'i');
    allowed.patterns = updates.patterns;
  }

  const doc = await SafetyPolicy.findOneAndUpdate(
    { ruleId },
    { $set: allowed },
    { new: true, runValidators: true }
  ).lean();

  invalidatePolicyCache();
  return doc;
}

module.exports = {
  ensureDefaultPolicies,
  invalidatePolicyCache,
  getActivePolicies,
  listPolicies,
  createOrUpdatePolicy,
  togglePolicy,
};
