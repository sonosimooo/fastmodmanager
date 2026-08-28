const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { download } = require('../src/api/modrinth');

test('download follows redirects and writes the final file', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'modrinth-download-'));
  const finalFile = path.join(tmpDir, 'final-mod.jar');
  const realFilePath = path.join(tmpDir, 'actual.jar');
  fs.writeFileSync(realFilePath, Buffer.from('MOD_CONTENT', 'utf8'));

  const server = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: 'http://127.0.0.1:' + server.address().port + '/final.jar' });
      res.end();
      return;
    }

    if (req.url === '/final.jar') {
      const buffer = fs.readFileSync(realFilePath);
      res.writeHead(200, { 'Content-Type': 'application/java-archive', 'Content-Length': buffer.length });
      res.end(buffer);
      return;
    }

    res.writeHead(404);
    res.end('not found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const dest = path.join(tmpDir, 'saved.jar');
  await download('http://127.0.0.1:' + server.address().port + '/redirect', dest);

  const body = fs.readFileSync(dest);
  assert.equal(body.toString('utf8'), 'MOD_CONTENT');

  server.close();
});
