const config = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const policyService = require('./services/policyService');
const sampleLoaderService = require('./services/sampleLoaderService');
const { createApp } = require('./app');

async function bootstrap() {
  console.log('[Startup] Connecting to MongoDB...');
  await connectDatabase();
  console.log('[Startup] MongoDB connected.');

  await policyService.ensureDefaultPolicies();
  console.log('[Startup] Default safety policies verified.');

  if (config.autoLoadSamples) {
    try {
      const summary = await sampleLoaderService.loadAndEvaluateSamples();
      console.log(
        `[Startup] Sample evaluation complete: total=${summary.total}, newlyAudited=${summary.succeeded}, duplicatesSkipped=${summary.duplicates}, failed=${summary.failed}`
      );
    } catch (err) {
      console.warn(`[Startup] Sample evaluation warning: ${err.message}`);
    }
  }

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    console.log(
      `[Server] AI VoiceGuard Verification listening at http://localhost:${config.port}`
    );
  });

  const shutdown = async (signal) => {
    console.log(`[Shutdown] Received ${signal}, closing HTTP server and DB connection...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return { app, server };
}

if (require.main === module) {
  bootstrap().catch((err) => {
    console.error('[Fatal] Application startup failed:', err.message);
    process.exit(1);
  });
}

module.exports = { bootstrap };
