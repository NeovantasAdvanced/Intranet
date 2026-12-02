const assert = require('node:assert/strict');
const storage = require('../_shared/project-catalog-storage.cjs');

assert.equal(storage.getProjectCatalogConfig({ PROJECT_CATALOG_ENABLED: 'true', PROJECT_CATALOG_STORAGE_ACCOUNT: 'a', PROJECT_CATALOG_CONTAINER: 'c', PROJECT_CATALOG_READ_SAS_TOKEN: 's' }).enabled, true);
assert.equal(storage.getProjectCatalogConfig({}).enabled, false);
assert.equal(storage.versionBlobName('0123456789abcdef', 'projects.json'), 'project-catalog/versions/0123456789abcdef/projects.json');
assert.throws(() => storage.versionBlobName('bad'), /INVALID_CATALOG_VERSION/);
console.log('project catalog storage tests passed');
