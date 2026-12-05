const express = require('express');
const auditController = require('../controllers/auditController');
const { requireDatabase, validateListQuery } = require('../middleware/validateRequest');

const router = express.Router();

router.use(requireDatabase);
router.get('/', validateListQuery, auditController.listAudits);

module.exports = router;
