// Run during the image build under the same UID as the actual Node process.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

assert.notEqual(process.getuid(), 0, 'entrypoint access check must run as the service user');
const entry = process.argv[2];
assert(entry?.startsWith('/app/'), 'expected an application entrypoint');

for (const file of [entry, '/app/package.json', '/app/tsconfig.base.json']) {
  assert(fs.statSync(file).isFile(), `not a file: ${file}`);
  fs.readFileSync(file);
  for (let item = file; item !== '/'; item = path.dirname(item)) {
    const stat = fs.statSync(item);
    assert.equal(stat.uid, 0, `not root-owned: ${item}`);
    assert.equal(stat.gid, 0, `not in the root group: ${item}`);
    assert.equal(stat.mode & 0o222, 0, `write bit set: ${item}`);
    if (stat.isDirectory()) fs.accessSync(item, fs.constants.X_OK);
  }
}
console.log(`UID ${process.getuid()}: readable root-owned, read-only entrypoint ${entry}`);
