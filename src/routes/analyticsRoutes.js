const express = require('express');
const analyticsController = require('../controllers/analyticsController');
const { requireDatabase, validateListQuery } = require('../middleware/validateRequest');

const router = express.Router();

router.use(requireDatabase);
router.get('/', validateListQuery, analyticsController.getAnalytics);

module.exports = router;
