const morgan = require('morgan');
const config = require('../config/env');

// Logs only method, path, status, and response time; never logs request bodies or sensitive data.
function createRequestLogger() {
  if (config.nodeEnv === 'test') {
    return (_req, _res, next) => next();
  }
  return morgan(':method :url :status :res[content-length] - :response-time ms');
}

module.exports = {
  createRequestLogger,
};
