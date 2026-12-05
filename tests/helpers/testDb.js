const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { connectDatabase, disconnectDatabase } = require('../../src/config/database');
const policyService = require('../../src/services/policyService');

function findMongodBinary() {
  if (process.env.MONGOD_PATH && fs.existsSync(process.env.MONGOD_PATH)) {
    return process.env.MONGOD_PATH;
  }
  const winBase = 'C:\\Program Files\\MongoDB\\Server';
  if (fs.existsSync(winBase)) {
    const versions = fs.readdirSync(winBase).sort().reverse();
    for (const ver of versions) {
      const candidate = path.join(winBase, ver, 'bin', 'mongod.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return 'mongod';
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

function checkPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect(port, host, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkPortOpen(port)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for local mongod on port ${port}`);
}

async function setupTestDatabase(suiteName = 'test') {
  const safeSuite = suiteName.replace(/[^a-zA-Z0-9_]/g, '_');

  if (process.env.MONGODB_URI) {
    const baseUri = process.env.MONGODB_URI.replace(/\/[^/?]+(\?|$)/, `/${safeSuite}_${process.pid}$1`);
    await connectDatabase(baseUri, { retries: 3, retryDelayMs: 500 });
    await policyService.ensureDefaultPolicies();
    return {
      uri: baseUri,
      cleanup: async () => {
        const mongoose = require('mongoose');
        if (mongoose.connection.readyState === 1) {
          await mongoose.connection.dropDatabase();
        }
        await disconnectDatabase();
      },
    };
  }

  const defaultPortOpen = await checkPortOpen(27017);
  if (defaultPortOpen) {
    const uri = `mongodb://127.0.0.1:27017/${safeSuite}_${process.pid}`;
    await connectDatabase(uri, { retries: 3, retryDelayMs: 500 });
    await policyService.ensureDefaultPolicies();
    return {
      uri,
      cleanup: async () => {
        const mongoose = require('mongoose');
        if (mongoose.connection.readyState === 1) {
          await mongoose.connection.dropDatabase();
        }
        await disconnectDatabase();
      },
    };
  }

  const mongodBin = findMongodBinary();
  const port = await getFreePort();
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), `voiceguard-mongo-${safeSuite}-`));

  const child = spawn(mongodBin, ['--dbpath', dbPath, '--port', String(port), '--bind_ip', '127.0.0.1'], {
    stdio: 'ignore',
    windowsHide: true,
  });

  await waitForPort(port);
  const uri = `mongodb://127.0.0.1:${port}/${safeSuite}`;
  await connectDatabase(uri, { retries: 5, retryDelayMs: 500 });
  await policyService.ensureDefaultPolicies();

  return {
    uri,
    cleanup: async () => {
      await disconnectDatabase();
      if (!child.killed) {
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 300));
      }
      fs.rmSync(dbPath, { recursive: true, force: true });
    },
  };
}

module.exports = {
  setupTestDatabase,
};
