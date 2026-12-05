const AuditLog = require('../models/AuditLog');
const { CATEGORIES, SEVERITIES } = require('../config/defaultPolicies');

async function getAnalytics({ startDate, endDate, category, severity } = {}) {
  const baseMatch = {};
  if (startDate || endDate) {
    baseMatch.evaluatedAt = {};
    if (startDate) baseMatch.evaluatedAt.$gte = new Date(startDate);
    if (endDate) baseMatch.evaluatedAt.$lte = new Date(endDate);
  }
  if (severity) {
    baseMatch.highestSeverity = severity;
  }
  if (category) {
    baseMatch['violations.category'] = category;
  }

  const [summaryAgg, categoryAgg, severityAgg, recentTrendAgg] = await Promise.all([
    AuditLog.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalConversations: { $sum: 1 },
          safeConversations: {
            $sum: { $cond: [{ $eq: ['$overallStatus', 'SAFE'] }, 1, 0] },
          },
          flaggedConversations: {
            $sum: { $cond: [{ $eq: ['$overallStatus', 'VIOLATION_DETECTED'] }, 1, 0] },
          },
          totalViolations: { $sum: '$violationCount' },
          avgProcessingTimeMs: { $avg: '$processingTimeMs' },
        },
      },
    ]),
    AuditLog.aggregate([
      { $match: baseMatch },
      { $unwind: '$violations' },
      ...(category ? [{ $match: { 'violations.category': category } }] : []),
      ...(severity ? [{ $match: { 'violations.severity': severity } }] : []),
      { $group: { _id: '$violations.category', count: { $sum: 1 } } },
    ]),
    AuditLog.aggregate([
      { $match: baseMatch },
      { $unwind: '$violations' },
      ...(category ? [{ $match: { 'violations.category': category } }] : []),
      ...(severity ? [{ $match: { 'violations.severity': severity } }] : []),
      { $group: { _id: '$violations.severity', count: { $sum: 1 } } },
    ]),
    AuditLog.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$evaluatedAt' },
          },
          conversations: { $sum: 1 },
          violations: { $sum: '$violationCount' },
          flagged: {
            $sum: { $cond: [{ $eq: ['$overallStatus', 'VIOLATION_DETECTED'] }, 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]),
  ]);

  const summary = summaryAgg[0] || {
    totalConversations: 0,
    safeConversations: 0,
    flaggedConversations: 0,
    totalViolations: 0,
    avgProcessingTimeMs: 0,
  };

  const byCategory = {};
  for (const cat of Object.values(CATEGORIES)) {
    byCategory[cat] = 0;
  }
  for (const item of categoryAgg) {
    if (item._id) byCategory[item._id] = item.count;
  }

  const bySeverity = {};
  for (const sev of Object.values(SEVERITIES)) {
    bySeverity[sev] = 0;
  }
  for (const item of severityAgg) {
    if (item._id) bySeverity[item._id] = item.count;
  }

  const totalConversations = summary.totalConversations || 0;
  const violationRate =
    totalConversations > 0
      ? Number(((summary.flaggedConversations / totalConversations) * 100).toFixed(2))
      : 0;

  return {
    totalConversations,
    safeConversations: summary.safeConversations || 0,
    flaggedConversations: summary.flaggedConversations || 0,
    totalViolations: summary.totalViolations || 0,
    violationRate,
    avgProcessingTimeMs: Number((summary.avgProcessingTimeMs || 0).toFixed(3)),
    byCategory,
    bySeverity,
    dailyTrend: recentTrendAgg.map((d) => ({
      date: d._id,
      conversations: d.conversations,
      violations: d.violations,
      flagged: d.flagged,
    })),
  };
}

module.exports = {
  getAnalytics,
};
