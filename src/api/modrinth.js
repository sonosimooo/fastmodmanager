const nodeFetch = require('node-fetch');
const https = require('https');
const http = require('http');
const fs = require('fs');

const API = 'https://api.modrinth.com/v2';

function buildSearchUrl(query, options = {}) {
  const params = new URLSearchParams({
    query: query || '',
    limit: String(options.limit || 20),
    index: options.sort || 'relevance'
  });

  const facets = [];
  if (options.category) facets.push(`categories:${options.category}`);
  if (options.loader) facets.push(`categories:${options.loader.toLowerCase()}`);
  if (options.version) facets.push(`versions:${options.version}`);
  if (options.projectType) facets.push(`project_type:${options.projectType}`);

  if (facets.length) params.set('facets', JSON.stringify([facets]));

  return `${API}/search?${params.toString()}`;
}

async function search(query, options = {}) {
  const url = buildSearchUrl(query, options);
  const res = await nodeFetch(url);
  if (!res.ok) throw new Error('Modrinth search failed');
  const data = await res.json();

  return (data.hits || []).map(h => ({
    id: h.project_id,
    slug: h.slug,
    title: h.title,
    description: h.summary,
    icon: h.icon_url,
    categories: Array.isArray(h.categories) ? h.categories : [],
    downloads: h.downloads || 0,
    follows: h.follows || 0,
    projectType: h.project_type || 'mod',
    loaders: Array.isArray(h.loaders) ? h.loaders : [],
    versions: Array.isArray(h.versions) ? h.versions : []
  }));
}

async function getMinecraftVersions() {
  const url = `${API}/tag/game_version`;
  const res = await nodeFetch(url);
  if (!res.ok) throw new Error('Failed to get Minecraft versions');

  const data = await res.json();
  const versions = (data || [])
    .map(item => item.version || item.game_version || item.name || item.value)
    .filter(Boolean)
    .filter(value => /^\d+\.\d+(?:\.\d+)?$/.test(String(value)))
    .filter((value, index, arr) => arr.indexOf(value) === index)
    .sort((a, b) => compareVersions(b, a));

  return versions;
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  const max = Math.max(pa.length, pb.length);

  for (let i = 0; i < max; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va - vb;
  }

  return 0;
}

async function getVersions(projectId) {
  const url = `${API}/project/${projectId}/version`;
  const res = await nodeFetch(url);
  if (!res.ok) throw new Error('Failed to get versions');
  const data = await res.json();
  return data.map(v => ({
    id: v.id,
    name: v.name || v.version_number,
    files: v.files.map(f => ({ url: f.url, filename: f.filename, hash: f.hashes }))
  }));
}

function download(url, dest, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const visit = (currentUrl, redirectsLeft) => {
      const client = currentUrl.startsWith('https:') ? https : http;

      const req = client.get(currentUrl, (res) => {
        const status = res.statusCode || 0;

        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = res.headers.location;
          if (!location) {
            res.resume();
            return reject(new Error('Redirect without Location for ' + currentUrl));
          }
          if (redirectsLeft <= 0) {
            res.resume();
            return reject(new Error('Too many redirects while downloading ' + currentUrl));
          }
          res.resume();
          return visit(new URL(location, currentUrl).toString(), redirectsLeft - 1);
        }

        if (status >= 400) {
          res.resume();
          return reject(new Error('Failed to download ' + currentUrl + ' (' + status + ')'));
        }

        const file = fs.createWriteStream(dest, { flags: 'w' });
        res.pipe(file);
        file.on('finish', () => file.close(resolve));
        file.on('error', (err) => {
          try { fs.unlinkSync(dest); } catch (e) {}
          reject(err);
        });
      });

      req.on('error', (err) => {
        try { fs.unlinkSync(dest); } catch (e) {}
        reject(err);
      });
    };

    visit(url, maxRedirects);
  });
}

module.exports = { search, getMinecraftVersions, getVersions, download };
