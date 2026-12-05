const conversationService = require('../services/conversationService');

async function createConversation(req, res, next) {
  try {
    const idempotencyKey = req.get('Idempotency-Key') || req.body.idempotencyKey;
    const outcome = await conversationService.processConversation(req.body, {
      idempotencyKey,
    });

    const statusCode = outcome.duplicate ? 200 : 201;
    return res.status(statusCode).json({
      success: true,
      duplicate: outcome.duplicate,
      data: {
        conversation: outcome.conversation,
        auditLog: outcome.auditLog,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function createBatchConversations(req, res, next) {
  try {
    const summary = await conversationService.processBatch(req.body.conversations);
    return res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (err) {
    return next(err);
  }
}

async function listConversations(req, res, next) {
  try {
    const page = Number.parseInt(req.query.page, 10) || 1;
    const limit = Number.parseInt(req.query.limit, 10) || 20;
    const result = await conversationService.listConversations({
      page,
      limit,
      status: req.query.status,
      severity: req.query.severity,
      category: req.query.category,
      search: req.query.search,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    });

    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (err) {
    return next(err);
  }
}

async function getConversationById(req, res, next) {
  try {
    const result = await conversationService.getConversationById(req.params.id);
    if (!result) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `Conversation ${req.params.id} not found`,
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createConversation,
  createBatchConversations,
  listConversations,
  getConversationById,
};
