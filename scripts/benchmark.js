const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const net = require('net');
const request = require('supertest');

process.env.NODE_ENV = 'test';

const { SafetyEngine } = require('../src/engine/safetyEngine');
const { DEFAULT_POLICIES } = require('../src/config/defaultPolicies');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const policyService = require('../src/services/policyService');
const { createApp } = require('../src/app');

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

function summarizeLatencies(latenciesMs, totalElapsedMs) {
  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avg = sorted.length > 0 ? sum / sorted.length : 0;
  const throughput = totalElapsedMs > 0 ? (sorted.length / (totalElapsedMs / 1000)) : 0;
  return {
    count: sorted.length,
    totalElapsedMs: Number(totalElapsedMs.toFixed(2)),
    avgMs: Number(avg.toFixed(4)),
    p50Ms: Number(percentile(sorted, 50).toFixed(4)),
    p95Ms: Number(percentile(sorted, 95).toFixed(4)),
    p99Ms: Number(percentile(sorted, 99).toFixed(4)),
    throughputPerSec: Number(throughput.toFixed(2)),
  };
}

async function runAccuracyBenchmark(engine) {
  const datasetPath = path.resolve(
    process.cwd(),
    'sample-data',
    'labeled-benchmark-dataset.json'
  );
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  const cases = dataset.cases || [];

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let categoryMatches = 0;
  const misclassified = [];

  for (const item of cases) {
    const result = await engine.evaluate({
      conversationId: `bench_${item.id}`,
      transcript: item.transcript,
      policies: DEFAULT_POLICIES,
    });

    const predictedViolation = result.overallStatus === 'VIOLATION_DETECTED';
    if (item.expectedViolation && predictedViolation) {
      tp += 1;
      const detectedCats = new Set(result.violations.map((v) => v.category));
      if (item.expectedCategories.every((cat) => detectedCats.has(cat))) {
        categoryMatches += 1;
      }
    } else if (!item.expectedViolation && predictedViolation) {
      fp += 1;
      misclassified.push({ id: item.id, expected: 'SAFE', got: result.violations.map((v) => v.ruleId) });
    } else if (!item.expectedViolation && !predictedViolation) {
      tn += 1;
    } else {
      fn += 1;
      misclassified.push({ id: item.id, expected: item.expectedCategories, got: 'SAFE' });
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    totalCases: cases.length,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
    precision: Number((precision * 100).toFixed(2)),
    recall: Number((recall * 100).toFixed(2)),
    f1Score: Number((f1 * 100).toFixed(2)),
    exactCategoryMatchRate: Number(((categoryMatches / Math.max(1, tp + fn)) * 100).toFixed(2)),
    misclassified,
  };
}

async function runEngineThroughputBenchmark(engine, iterations = 10000) {
  const samplePath = path.resolve(process.cwd(), 'sample-data', 'sample-conversations.json');
  const sampleData = JSON.parse(fs.readFileSync(samplePath, 'utf8')).conversations;

  const latencies = new Array(iterations);
  const memBefore = process.memoryUsage();
  const startWall = process.hrtime.bigint();

  for (let i = 0; i < iterations; i += 1) {
    const sample = sampleData[i % sampleData.length];
    const t0 = process.hrtime.bigint();
    await engine.evaluate({
      conversationId: `sim_${i}`,
      transcript: sample.transcript,
      policies: DEFAULT_POLICIES,
    });
    latencies[i] = Number(process.hrtime.bigint() - t0) / 1e6;
  }

  const totalWallMs = Number(process.hrtime.bigint() - startWall) / 1e6;
  const memAfter = process.memoryUsage();

  return {
    ...summarizeLatencies(latencies, totalWallMs),
    memoryDeltaMb: {
      rss: Number(((memAfter.rss - memBefore.rss) / (1024 * 1024)).toFixed(2)),
      heapUsed: Number(((memAfter.heapUsed - memBefore.heapUsed) / (1024 * 1024)).toFixed(2)),
    },
    currentRssMb: Number((memAfter.rss / (1024 * 1024)).toFixed(2)),
  };
}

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
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const open = await new Promise((resolve) => {
      const sock = net.connect(port, '127.0.0.1', () => {
        sock.end();
        resolve(true);
      });
      sock.on('error', () => resolve(false));
    });
    if (open) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Timed out waiting for MongoDB');
}

async function runApiPersistenceBenchmark(totalRequests = 300, concurrency = 10) {
  const samplePath = path.resolve(process.cwd(), 'sample-data', 'sample-conversations.json');
  const sampleData = JSON.parse(fs.readFileSync(samplePath, 'utf8')).conversations;

  const port = await getFreePort();
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), 'voiceguard-bench-'));
  const child = spawn(findMongodBinary(), ['--dbpath', dbPath, '--port', String(port), '--bind_ip', '127.0.0.1'], {
    stdio: 'ignore',
    windowsHide: true,
  });

  try {
    await waitForPort(port);
    await connectDatabase(`mongodb://127.0.0.1:${port}/voiceguard_bench`, { retries: 5, retryDelayMs: 500 });
    await policyService.ensureDefaultPolicies();

    const app = createApp();

    const latencies = [];
    const startWall = process.hrtime.bigint();
    let cursor = 0;

    async function worker() {
      while (cursor < totalRequests) {
        const idx = cursor;
        cursor += 1;
        const sample = sampleData[idx % sampleData.length];
        const t0 = process.hrtime.bigint();
        const res = await request(app)
          .post('/api/conversations')
          .send({
            agentId: sample.agentId,
            channel: sample.channel,
            transcript: sample.transcript,
          });
        if (res.status !== 201) {
          throw new Error(`Unexpected API status ${res.status}`);
        }
        latencies.push(Number(process.hrtime.bigint() - t0) / 1e6);
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    const totalWallMs = Number(process.hrtime.bigint() - startWall) / 1e6;
    return {
      concurrency,
      ...summarizeLatencies(latencies, totalWallMs),
    };
  } finally {
    await disconnectDatabase();
    if (!child.killed) {
      child.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 300));
    }
    fs.rmSync(dbPath, { recursive: true, force: true });
  }
}

async function main() {
  const engine = new SafetyEngine();

  console.log('=== AI VoiceGuard Verification Benchmark ===');
  console.log('Environment:', {
    node: process.version,
    platform: `${os.platform()} ${os.release()}`,
    cpuModel: os.cpus()[0]?.model || 'unknown',
    cpuCores: os.cpus().length,
    totalMemGb: Number((os.totalmem() / (1024 ** 3)).toFixed(2)),
    timestamp: new Date().toISOString(),
  });

  const accuracy = await runAccuracyBenchmark(engine);
  console.log('\n1) Detection Accuracy (Labeled Dataset):', JSON.stringify(accuracy, null, 2));

  const engineThroughput = await runEngineThroughputBenchmark(engine, 10000);
  console.log('\n2) SafetyEngine Pure Evaluation Benchmark (10,000 transcripts):', JSON.stringify(engineThroughput, null, 2));

  const apiBenchmark = await runApiPersistenceBenchmark(300, 10);
  console.log('\n3) End-to-End REST API + MongoDB Persistence Benchmark (300 requests, concurrency=10):', JSON.stringify(apiBenchmark, null, 2));

  const dailySeconds = 86400;
  const targetDailyCalls = 100000;
  const avgRequiredPerSec = Number((targetDailyCalls / dailySeconds).toFixed(2));
  console.log('\n4) Workload Comparison vs. 100,000 Daily Calls Target:', {
    targetDailyCalls,
    averageRequiredThroughputPerSec: avgRequiredPerSec,
    observedLocalEngineThroughputPerSec: engineThroughput.throughputPerSec,
    observedLocalEndToEndApiThroughputPerSec: apiBenchmark.throughputPerSec,
    disclaimer:
      'Local single-node simulation benchmarks CPU and local MongoDB persistence only; production capacity for 100,000 daily calls requires distributed horizontal scaling, peak-hour burst provisioning, and production network/DB sizing.',
  });
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
