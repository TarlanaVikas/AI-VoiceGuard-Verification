const express = require('express');
const policyController = require('../controllers/policyController');
const { requireDatabase, validatePolicyPayload } = require('../middleware/validateRequest');

const router = express.Router();

router.use(requireDatabase);
router.get('/', policyController.listPolicies);
router.post('/', validatePolicyPayload, policyController.upsertPolicy);
router.patch('/:ruleId', policyController.updatePolicy);

module.exports = router;
