const nodeFetch = require('node-fetch');
const API_BASE = 'https://api.curseforge.com';

async function search(query, apiKey, options = {}) {
  if (!apiKey) throw new Error('CurseForge API key required');
  const params = new URLSearchParams({ searchFilter: query, pageSize: String(options.limit || 20) });
  const url = `${API_BASE}/v1/mods/search?${params.toString()}`;
  const res = await nodeFetch(url, { headers: { 'x-api-key': apiKey } });
  if (!res.ok) throw new Error('CurseForge search failed');
  const data = await res.json();
  return (data.data || []).map(item => ({
    id: item.id,
    slug: item.slug,
    title: item.name,
    description: item.summary,
    icon: item.logo && item.logo.url,
    loaders: item.gameVersionLatestFiles ? item.gameVersionLatestFiles.map(v=>v.gameVersion) : [],
    projectType: item.classId
  }));
}

module.exports = { search };
