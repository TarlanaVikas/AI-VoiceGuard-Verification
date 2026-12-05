/**
 * Cross-platform test runner.
 * Collects every *.test.js file under tests/ and hands the explicit list to
 * the Node.js built-in test runner. This avoids shell-specific glob expansion
 * (Windows cmd.exe) and the differing directory-argument behaviour between
 * Node.js 20 and newer releases.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function collect(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collect(full);
    return entry.name.endsWith('.test.js') ? [full] : [];
  });
}

const testsDir = path.join(__dirname, '..', 'tests');
const files = collect(testsDir).sort();
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(result.status === null ? 1 : result.status);
