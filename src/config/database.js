const mongoose = require('mongoose');
const config = require('./env');

mongoose.set('strictQuery', true);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

async function connectDatabase(uri = config.mongodbUri, options = {}) {
  const retries = options.retries ?? config.dbConnectRetries;
  const retryDelayMs = options.retryDelayMs ?? config.dbRetryDelayMs;

  if (isDatabaseConnected()) {
    return mongoose.connection;
  }

  let lastError;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: options.serverSelectionTimeoutMS || 5000,
        socketTimeoutMS: options.socketTimeoutMS || 20000,
        bufferCommands: false,
      });
      return mongoose.connection;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await delay(retryDelayMs);
      }
    }
  }

  throw lastError;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  isDatabaseConnected,
};
