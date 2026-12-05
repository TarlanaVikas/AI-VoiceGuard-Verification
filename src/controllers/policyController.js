const policyService = require('../services/policyService');

async function listPolicies(req, res, next) {
  try {
    const filter = {};
    if (req.query.category) filter.category = req.query.category;
    if (req.query.enabled !== undefined) {
      filter.enabled = req.query.enabled === 'true';
    }
    const policies = await policyService.listPolicies(filter);
    return res.status(200).json({
      success: true,
      data: policies,
    });
  } catch (err) {
    return next(err);
  }
}

async function upsertPolicy(req, res, next) {
  try {
    const policy = await policyService.createOrUpdatePolicy(req.body);
    return res.status(201).json({
      success: true,
      data: policy,
    });
  } catch (err) {
    return next(err);
  }
}

async function updatePolicy(req, res, next) {
  try {
    const policy = await policyService.togglePolicy(req.params.ruleId, req.body);
    if (!policy) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `Safety policy ${req.params.ruleId} not found`,
        },
      });
    }
    return res.status(200).json({
      success: true,
      data: policy,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listPolicies,
  upsertPolicy,
  updatePolicy,
};
