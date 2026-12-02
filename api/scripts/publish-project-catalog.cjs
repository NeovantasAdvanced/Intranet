const fs = require('node:fs');
const path = require('node:path');
const { BlobServiceClient } = require('@azure/storage-blob');
const storage = require('../_shared/project-catalog-storage.cjs');

const inputDir = path.resolve(process.env.PROJECT_CATALOG_INPUT_DIR || '.tmp-neo-project-catalog');
const config = storage.getProjectCatalogConfig({ ...process.env, PROJECT_CATALOG_READ_SAS_TOKEN: process.env.PROJECT_CATALOG_WRITE_SAS_TOKEN || process.env.KNOWLEDGE_INDEX_BLOB_SAS_TOKEN || process.env.PROJECT_CATALOG_READ_SAS_TOKEN });
const writeSas = String(process.env.PROJECT_CATALOG_WRITE_SAS_TOKEN || process.env.KNOWLEDGE_INDEX_BLOB_SAS_TOKEN || '').trim();

function client() {
  if (!config.account || !config.container || !writeSas) throw new Error('Set PROJECT_CATALOG_STORAGE_ACCOUNT, PROJECT_CATALOG_CONTAINER and PROJECT_CATALOG_WRITE_SAS_TOKEN.');
  return new BlobServiceClient(`https://${config.account}.blob.core.windows.net?${writeSas.replace(/^\?/, '')}`).getContainerClient(config.container);
}
function read(name) { return JSON.parse(fs.readFileSync(path.join(inputDir, name), 'utf8')); }
function assertVersion(version) { if (!/^[a-f0-9]{16}$/.test(version)) throw new Error('Invalid catalog version.'); }
async function writeManifest(container, manifest) {
  const blob = container.getBlockBlobClient(storage.CURRENT_MANIFEST);
  let conditions = { ifNoneMatch: '*' };
  try { conditions = { ifMatch: (await blob.getProperties()).etag }; } catch (error) { if (error.statusCode !== 404) throw error; }
  await blob.uploadData(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), { conditions, blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' } });
}
async function publish() {
  const catalog = read('projects.json'); const report = read('quality-report.json'); const correspondences = read('sharepoint-correspondences.json');
  const version = storage.versionForCatalog(catalog); const container = client();
  for (const [file, value] of Object.entries({ 'projects.json': catalog, 'quality-report.json': report, 'sharepoint-correspondences.json': correspondences })) {
    await container.getBlockBlobClient(storage.versionBlobName(version, file)).uploadData(Buffer.from(`${JSON.stringify(value, null, 2)}\n`), { conditions: { ifNoneMatch: '*' }, blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' } });
  }
  await writeManifest(container, { schemaVersion: '1.0', version, publishedAt: new Date().toISOString(), catalog: storage.versionBlobName(version, 'projects.json'), report: storage.versionBlobName(version, 'quality-report.json'), correspondences: storage.versionBlobName(version, 'sharepoint-correspondences.json') });
  console.log(`Published project catalog version ${version}`);
}
async function rollback(version) {
  assertVersion(version); const container = client();
  const manifest = { schemaVersion: '1.0', version, publishedAt: new Date().toISOString(), catalog: storage.versionBlobName(version, 'projects.json'), report: storage.versionBlobName(version, 'quality-report.json'), correspondences: storage.versionBlobName(version, 'sharepoint-correspondences.json') };
  for (const file of ['projects.json', 'quality-report.json', 'sharepoint-correspondences.json']) await container.getBlobClient(storage.versionBlobName(version, file)).getProperties();
  await writeManifest(container, manifest); console.log(`Rolled back project catalog to ${version}`);
}
const rollbackVersion = process.argv[2] === '--rollback' ? process.argv[3] : null;
(rollbackVersion ? rollback(rollbackVersion) : publish()).catch((error) => { console.error(error.message); process.exitCode = 1; });
