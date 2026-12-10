/* global __dirname */

// Run the real server-clock module. create_event takes starts_at_ms as a bigint, so every time
// built from serverNow() has to be a whole number of milliseconds or the server refuses it.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const root = resolve(__dirname, '../..');

function loadServerClock() {
  const source = readFileSync(resolve(root, 'src/lib/server-clock.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function('module', 'exports', outputText)(module, module.exports);
  return module.exports;
}

test('serverNow stays a whole number when the request took an odd number of milliseconds', () => {
  const clock = loadServerClock();
  // Sent at 1000, answered at 1003: halfway is 1001.5.
  clock.syncServerClock(5_000, 1_000, 1_003);
  assert.ok(Number.isInteger(clock.serverNow()), `serverNow() returned ${clock.serverNow()}`);
});

test('the offset is still how far the phone is off, to the nearest millisecond', () => {
  const clock = loadServerClock();
  const before = Date.now();
  clock.syncServerClock(before + 60_000, before, before + 4);
  const offset = clock.serverNow() - Date.now();
  assert.ok(Math.abs(offset - 59_998) <= 5, `offset was ${offset}`);
});
