const { SafetyEngineError } = require('../engine/safetyEngine');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request payload',
      },
    });
  }

  if (err instanceof SafetyEngineError) {
    return res.status(500).json({
      success: false,
      error: {
        code: err.code,
        message: 'Safety verification engine failed; failing closed without marking conversation safe',
        details: [{ checker: err.checkerName }],
      },
    });
  }

  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: err.message,
      },
    });
  }

  if (
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongooseServerSelectionError'
  ) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database operation failed due to connectivity issue',
      },
    });
  }

  const statusCode = err.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: statusCode >= 500 ? 'An unexpected internal error occurred' : err.message,
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
