const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { bootstrap } = require('../src/server');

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

function isPortOpen(port, host = '127.0.0.1') {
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
    if (await isPortOpen(port)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for MongoDB on port ${port}`);
}

async function main() {
  let mongoChild = null;
  const mongoPort = 27017;
  const alreadyRunning = await isPortOpen(mongoPort);

  if (!alreadyRunning) {
    const dbPath = path.resolve(process.cwd(), 'data', 'db');
    fs.mkdirSync(dbPath, { recursive: true });
    const mongodBin = findMongodBinary();
    console.log(`[LocalRunner] Starting local MongoDB (${mongodBin}) with dbpath ${dbPath}...`);
    mongoChild = spawn(
      mongodBin,
      ['--dbpath', dbPath, '--port', String(mongoPort), '--bind_ip', '127.0.0.1'],
      { stdio: 'ignore', windowsHide: true }
    );
    mongoChild.on('error', (err) => {
      console.error(`[LocalRunner] Failed to launch mongod: ${err.message}`);
      process.exit(1);
    });
    await waitForPort(mongoPort);
    console.log('[LocalRunner] Local MongoDB is ready on port 27017.');
  } else {
    console.log('[LocalRunner] Detected existing MongoDB instance on port 27017.');
  }

  await bootstrap();

  const stopMongo = () => {
    if (mongoChild && !mongoChild.killed) {
      mongoChild.kill('SIGTERM');
    }
  };
  process.on('exit', stopMongo);
  process.on('SIGINT', stopMongo);
  process.on('SIGTERM', stopMongo);
}

main().catch((err) => {
  console.error('[LocalRunner] Fatal startup error:', err.message);
  process.exit(1);
});
