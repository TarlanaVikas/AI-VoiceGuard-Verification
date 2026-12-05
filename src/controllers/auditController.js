const conversationService = require('../services/conversationService');

async function listAudits(req, res, next) {
  try {
    const page = Number.parseInt(req.query.page, 10) || 1;
    const limit = Number.parseInt(req.query.limit, 10) || 20;
    const result = await conversationService.listAudits({
      page,
      limit,
      status: req.query.status,
      severity: req.query.severity,
      category: req.query.category,
      conversationId: req.query.conversationId,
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

module.exports = {
  listAudits,
};
