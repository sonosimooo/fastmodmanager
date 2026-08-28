const fs = require('fs');
const path = require('path');

function normalizeModFileName(name) {
  return String(name || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\.jar$/i, '')
    .toLowerCase();
}

function getLocalJarFiles(modsPath) {
  if (!modsPath || !fs.existsSync(modsPath)) return [];

  try {
    return fs.readdirSync(modsPath, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.jar$/i.test(entry.name))
      .map(entry => entry.name);
  } catch (e) {
    return [];
  }
}

function isJarLikelyValid(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (stat.size < 1024) return false;

    const buffer = fs.readFileSync(filePath);
    const sig = buffer.subarray(0, 4);
    const zipHeader = sig[0] === 0x50 && sig[1] === 0x4b;
    const validType = [0x03, 0x05, 0x07].includes(sig[2]) && [0x04, 0x06, 0x08].includes(sig[3]);

    return zipHeader && validType;
  } catch (e) {
    return false;
  }
}

function findMissingModsFromPack(modpack, modsPath) {
  if (!modpack || !Array.isArray(modpack.mods)) return [];

  const localJarNames = new Set(getLocalJarFiles(modsPath).map(name => name.toLowerCase()));
  const missing = [];

  for (const mod of modpack.mods) {
    if (!mod || typeof mod !== 'object') continue;

    const candidates = [mod.fileName, mod.title, mod.name].filter(Boolean);
    for (const candidate of candidates) {
      const expected = String(candidate).trim();
      if (!expected) continue;

      const exact = expected.toLowerCase();
      const normalized = normalizeModFileName(expected);
      const exists = localJarNames.has(exact) || localJarNames.has(`${normalized}.jar`);

      if (!exists) {
        missing.push({
          id: mod.id || expected,
          title: mod.title || mod.fileName || expected,
          expected,
          reason: 'missing'
        });
      }
      break;
    }
  }

  return missing;
}

function checkJarIntegrity(modsPath) {
  const jarFiles = getLocalJarFiles(modsPath);
  const invalid = [];

  for (const fileName of jarFiles) {
    const filePath = path.join(modsPath, fileName);
    if (!isJarLikelyValid(filePath)) invalid.push(fileName);
  }

  return {
    total: jarFiles.length,
    invalid,
    ok: invalid.length === 0
  };
}

function analyzeModpack(modpack, modsPath) {
  const missing = findMissingModsFromPack(modpack, modsPath);
  const integrity = checkJarIntegrity(modsPath);

  return {
    ok: missing.length === 0 && integrity.ok,
    missing,
    invalidJars: integrity.invalid,
    totalJars: integrity.total,
    totalMods: Array.isArray(modpack && modpack.mods) ? modpack.mods.length : 0
  };
}

module.exports = {
  normalizeModFileName,
  getLocalJarFiles,
  isJarLikelyValid,
  findMissingModsFromPack,
  checkJarIntegrity,
  analyzeModpack
};
