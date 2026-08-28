const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const IGNORE = ['node_modules', 'dist', '.git'];
const TEXT_EXTS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html', '.htm', '.json', '.md', '.sh', '.bash', '.zsh', '.txt'];

function isIgnored(p) {
  return IGNORE.some(ig => p.split(path.sep).includes(ig));
}

function walk(dir, cb) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (isIgnored(full)) continue;
    if (e.isDirectory()) walk(full, cb);
    else cb(full);
  }
}

function removeComments(content, ext) {
  switch (ext) {
    case '.html':
    case '.htm':
      return content.replace(/<!--([\s\S]*?)-->/g, '');
    case '.css':
    case '.scss':
      return content.replace(/\/\*([\s\S]*?)\*\//g, '');
    case '.md':
    case '.txt':
      return content; 
    case '.sh':
    case '.bash':
    case '.zsh':
      return content.split('\n').filter((line, i) => {
        if (i === 0 && line.startsWith('#!')) return true;
        return !/^\s*#/.test(line);
      }).join('\n');
    default:
      
      
      let out = content.replace(/\/\*[\s\S]*?\*\//g, '');
      
      out = out.replace(/(^|[^:\\])\/\/.*$/gm, '$1');
      return out;
  }
}

const files = [];
walk(ROOT, f => {
  const ext = path.extname(f).toLowerCase();
  if (TEXT_EXTS.includes(ext)) files.push(f);
});

let changed = 0;
for (const f of files) {
  try {
    const ext = path.extname(f).toLowerCase();
    const original = fs.readFileSync(f, 'utf8');
    const stripped = removeComments(original, ext);
    if (stripped !== original) {
      fs.writeFileSync(f, stripped, 'utf8');
      changed++;
      console.log('Updated:', path.relative(ROOT, f));
    }
  } catch (err) {
    console.error('Error processing', f, err.message);
  }
}
console.log(`Done. Files changed: ${changed}`);
