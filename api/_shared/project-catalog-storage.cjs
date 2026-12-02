const crypto = require('node:crypto');

const CATALOG_PREFIX = 'project-catalog/versions/';
const CURRENT_MANIFEST = 'project-catalog/current.json';
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;

function getProjectCatalogConfig(env = process.env) {
  const account = String(env.PROJECT_CATALOG_STORAGE_ACCOUNT || env.KNOWLEDGE_INDEX_STORAGE_ACCOUNT || '').trim();
  const container = String(env.PROJECT_CATALOG_CONTAINER || env.KNOWLEDGE_INDEX_CONTAINER || '').trim();
  const sasToken = String(env.PROJECT_CATALOG_READ_SAS_TOKEN || env.KNOWLEDGE_INDEX_READ_SAS_TOKEN || '').trim();
  const enabled = String(env.PROJECT_CATALOG_ENABLED || '').toLowerCase() === 'true';
  return { account, container, sasToken, enabled, configured: Boolean(account && container && sasToken) };
}

function createProjectCatalogContainerClient(config = getProjectCatalogConfig()) {
  if (!config.configured) throw new Error('PROJECT_CATALOG_STORAGE_NOT_CONFIGURED');
  let BlobServiceClient;
  try { ({ BlobServiceClient } = require('@azure/storage-blob')); } catch { throw new Error('PROJECT_CATALOG_BLOB_SDK_UNAVAILABLE'); }
  const endpoint = `https://${config.account}.blob.core.windows.net`;
  return new BlobServiceClient(`${endpoint}?${config.sasToken.replace(/^\?/, '')}`).getContainerClient(config.container);
}

async function readJsonBlob(containerClient, blobName) {
  const response = await containerClient.getBlobClient(blobName).download();
  if (response.contentLength > MAX_CATALOG_BYTES) throw new Error('PROJECT_CATALOG_TOO_LARGE');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.readableStreamBody) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_CATALOG_BYTES) throw new Error('PROJECT_CATALOG_TOO_LARGE');
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const cache = { version: null, value: null, loadedAt: 0 };
async function loadPublishedProjectCatalog({ containerClient = createProjectCatalogContainerClient(), maxAgeMs = 60_000 } = {}) {
  const manifest = await readJsonBlob(containerClient, CURRENT_MANIFEST);
  if (!manifest || manifest.schemaVersion !== '1.0' || !/^[a-f0-9]{16}$/.test(String(manifest.version || ''))) throw new Error('PROJECT_CATALOG_MANIFEST_INVALID');
  if (cache.version === manifest.version && cache.value && Date.now() - cache.loadedAt < maxAgeMs) return { ...cache.value, cacheHit: true };
  const catalog = await readJsonBlob(containerClient, manifest.catalog);
  const report = manifest.report ? await readJsonBlob(containerClient, manifest.report) : null;
  const correspondences = manifest.correspondences ? await readJsonBlob(containerClient, manifest.correspondences) : [];
  if (!catalog || catalog.schemaVersion !== '1.0' || !Array.isArray(catalog.projects)) throw new Error('PROJECT_CATALOG_INVALID');
  cache.version = manifest.version;
  cache.value = { manifest, catalog, report, correspondences };
  cache.loadedAt = Date.now();
  return { ...cache.value, cacheHit: false };
}

function clearProjectCatalogCache() { cache.version = null; cache.value = null; cache.loadedAt = 0; }

function versionForCatalog(catalog) {
  return crypto.createHash('sha256').update(JSON.stringify(catalog)).digest('hex').slice(0, 16);
}

function versionBlobName(version, file = 'projects.json') {
  if (!/^[a-f0-9]{16}$/.test(version)) throw new Error('INVALID_CATALOG_VERSION');
  if (!['projects.json', 'quality-report.json', 'sharepoint-correspondences.json'].includes(file)) throw new Error('INVALID_CATALOG_FILE');
  return `${CATALOG_PREFIX}${version}/${file}`;
}

async function publishCatalogVersion({ containerClient, catalog, report, correspondences, version = versionForCatalog(catalog) }) {
  const files = { 'projects.json': catalog, 'quality-report.json': report, 'sharepoint-correspondences.json': correspondences };
  for (const [file, value] of Object.entries(files)) {
    await containerClient.getBlockBlobClient(versionBlobName(version, file)).uploadData(Buffer.from(`${JSON.stringify(value, null, 2)}\n`), {
      conditions: { ifNoneMatch: '*' },
      blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' },
    });
  }
  const manifest = { schemaVersion: '1.0', version, publishedAt: new Date().toISOString(), catalog: versionBlobName(version, 'projects.json'), report: versionBlobName(version, 'quality-report.json'), correspondences: versionBlobName(version, 'sharepoint-correspondences.json') };
  return { manifest, blobName: CURRENT_MANIFEST };
}

module.exports = { CATALOG_PREFIX, CURRENT_MANIFEST, MAX_CATALOG_BYTES, getProjectCatalogConfig, createProjectCatalogContainerClient, readJsonBlob, loadPublishedProjectCatalog, clearProjectCatalogCache, versionForCatalog, versionBlobName, publishCatalogVersion };
