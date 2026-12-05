const express = require('express');
const conversationController = require('../controllers/conversationController');
const {
  requireDatabase,
  validateSingleConversation,
  validateBatchConversations,
  validateListQuery,
} = require('../middleware/validateRequest');

const router = express.Router();

router.use(requireDatabase);

router.post('/', validateSingleConversation, conversationController.createConversation);
router.post('/batch', validateBatchConversations, conversationController.createBatchConversations);
router.get('/', validateListQuery, conversationController.listConversations);
router.get('/:id', conversationController.getConversationById);

module.exports = router;
