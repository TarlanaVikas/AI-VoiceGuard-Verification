const analyticsService = require('../services/analyticsService');

async function getAnalytics(req, res, next) {
  try {
    const analytics = await analyticsService.getAnalytics({
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      category: req.query.category,
      severity: req.query.severity,
    });

    return res.status(200).json({
      success: true,
      data: analytics,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAnalytics,
};
