const express = require('express');
const conversationRoutes = require('./conversationRoutes');
const auditRoutes = require('./auditRoutes');
const analyticsRoutes = require('./analyticsRoutes');
const policyRoutes = require('./policyRoutes');
const healthRoutes = require('./healthRoutes');

const router = express.Router();

router.use('/conversations', conversationRoutes);
router.use('/audits', auditRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/policies', policyRoutes);
router.use('/health', healthRoutes);

module.exports = router;
