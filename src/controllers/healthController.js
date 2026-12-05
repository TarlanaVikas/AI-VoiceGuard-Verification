const { isDatabaseConnected } = require('../config/database');
const config = require('../config/env');

function getHealth(_req, res) {
  const dbConnected = isDatabaseConnected();
  const statusCode = dbConnected ? 200 : 503;

  return res.status(statusCode).json({
    success: dbConnected,
    data: {
      status: dbConnected ? 'UP' : 'DEGRADED',
      service: 'ai-voiceguard-verification',
      database: dbConnected ? 'connected' : 'disconnected',
      aiSemanticLayer: config.aiProvider,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
}

module.exports = {
  getHealth,
};
