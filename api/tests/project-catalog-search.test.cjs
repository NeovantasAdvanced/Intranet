const assert = require('node:assert/strict');
const search = require('../_shared/project-catalog-search.cjs');

const projects = [
  { projectId: 'proj-axa', PROYECTO: 'Retención de clientes', CLIENTE: 'AXA', SECTOR: 'Seguros', 'PRODUCTO / ÁREA': 'Auto', PAÍS: 'España', RESPONSABLE: 'Beatriz', 'ÁREA PROPUESTA VALOR': 'BEHAVIORAL ECONOMICS', RESUMEN: 'Optimizar retención con argumentarios conductuales', IMPACTO: '+2 p.p.', SESGOS: 'Aversión a la incertidumbre', KEYWORDS: 'Retención, BECO', ENTREGABLES: '1 ppt', AÑO: '2024', AÑO_NORMALIZADO: { start: 2024, end: 2024 } },
  { projectId: 'proj-bank', PROYECTO: 'Auditoría de cobranzas', CLIENTE: 'Santander', SECTOR: 'Banca', 'PRODUCTO / ÁREA': 'Cobranzas', PAÍS: 'España', RESPONSABLE: 'Fernando', 'ÁREA PROPUESTA VALOR': 'ADVANCED ANALYTICS', RESUMEN: 'Speech Analytics y automatización', IMPACTO: '+9 p.p.', SESGOS: 'Reciprocidad', KEYWORDS: 'Speech Analytics, Cobranzas', ENTREGABLES: '1 ppt', AÑO: '2023', AÑO_NORMALIZADO: { start: 2023, end: 2023 } },
];

const exact = search.searchProjects(projects, 'AXA seguros retención 2024');
assert.equal(exact.results[0].project.projectId, 'proj-axa');
assert.equal(search.searchProjects(projects, 'bancaria').results[0].project.projectId, 'proj-bank');
assert.equal(search.searchProjects(projects, '¿Cuántos proyectos hay por sector?').aggregate.values.length, 2);
const reference = search.toProjectResult(projects[0], 10, ['CLIENTE'], { status: 'folder', sharePointUrl: 'https://sharepoint.test/folder' });
assert.equal(reference.folderUrl, 'https://sharepoint.test/folder');
assert.equal(reference.url, undefined);
assert.equal(reference.projectId, 'proj-axa');
console.log('project catalog search tests passed');
