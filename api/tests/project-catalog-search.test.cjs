const assert = require('node:assert/strict');
const search = require('../_shared/project-catalog-search.cjs');
const ask = require('../knowledge-ask/index.cjs');

const projects = [
  { projectId: 'proj-axa', PROYECTO: 'Retención de clientes', CLIENTE: 'AXA', SECTOR: 'Seguros', 'PRODUCTO / ÁREA': 'Auto', PAÍS: 'España', RESPONSABLE: 'Beatriz', 'ÁREA PROPUESTA VALOR': 'BEHAVIORAL ECONOMICS', RESUMEN: 'Optimizar retención con argumentarios conductuales', IMPACTO: '+2 p.p.', SESGOS: 'Aversión a la incertidumbre', KEYWORDS: 'Retención, BECO', ENTREGABLES: '1 ppt', AÑO: '2024', AÑO_NORMALIZADO: { start: 2024, end: 2024 } },
  { projectId: 'proj-bbva', PROYECTO: 'Adopción digital', CLIENTE: 'BBVA', SECTOR: 'Banca', 'PRODUCTO / ÁREA': 'Digital', PAÍS: 'España', RESPONSABLE: 'Fernando', 'ÁREA PROPUESTA VALOR': 'BEHAVIORAL ECONOMICS', RESUMEN: 'Mejorar adopción de herramientas', IMPACTO: '+50%', SESGOS: 'Statu quo', KEYWORDS: 'Adopción, BECO', ENTREGABLES: '1 ppt', AÑO: '2023', AÑO_NORMALIZADO: { start: 2023, end: 2023 } },
  { projectId: 'proj-recobro', PROYECTO: 'Mejorar resultados de recobro', CLIENTE: 'Santander', SECTOR: 'Agencia de recobro', 'PRODUCTO / ÁREA': 'Cobranzas', PAÍS: 'España', RESPONSABLE: 'Fernando', 'ÁREA PROPUESTA VALOR': 'ADVANCED ANALYTICS', RESUMEN: 'Speech Analytics para recobro', IMPACTO: '+9 p.p.', SESGOS: 'Reciprocidad', KEYWORDS: 'Speech Analytics, Cobranzas', ENTREGABLES: '1 ppt', AÑO: '2023', AÑO_NORMALIZADO: { start: 2023, end: 2023 } },
  { projectId: 'proj-axa-2', PROYECTO: 'Retención en seguros', CLIENTE: 'AXA', SECTOR: 'Seguros', 'PRODUCTO / ÁREA': 'Auto', PAÍS: 'España', RESPONSABLE: 'Beatriz', 'ÁREA PROPUESTA VALOR': 'ADVANCED ANALYTICS', RESUMEN: 'Optimizar la retención de clientes', IMPACTO: '+1 p.p.', SESGOS: 'Anclaje', KEYWORDS: 'Retención', ENTREGABLES: '1 ppt', AÑO: '2022', AÑO_NORMALIZADO: { start: 2022, end: 2022 } },
];

function resultIds(question) { return search.searchProjects(projects, question).results.map((item) => item.project.projectId); }

assert.equal(resultIds('¿Qué proyectos hemos realizado para BBVA?')[0], 'proj-bbva');
assert.ok(resultIds('¿Qué proyectos tenemos para bbva?').includes('proj-bbva'));
assert.ok(resultIds('¿Qué resultados hemos conseguido en proyectos de recobro?').includes('proj-recobro'));
assert.deepEqual(resultIds('¿Dónde puedo encontrar los materiales de los proyectos de AXA?').sort(), ['proj-axa', 'proj-axa-2']);
assert.ok(resultIds('Tengo una oportunidad con una aseguradora que quiere mejorar la retención de clientes. ¿Qué experiencias previas podemos aprovechar?').length > 0);
assert.ok(resultIds('¿Qué experiencia tenemos evitando bajas de clientes en seguros?').includes('proj-axa'));
assert.ok(resultIds('¿Hemos trabajado en fidelización de asegurados?').includes('proj-axa'));
assert.ok(resultIds('¿Qué proyectos pueden servir de referencia para reducir cancelaciones de pólizas?').includes('proj-axa'));
assert.deepEqual(resultIds('¿Cuáles son las condiciones de teletrabajo en Neovantas?'), []);
assert.ok(resultIds('¿Y cuáles fueron los resultados? BBVA').includes('proj-bbva'));
assert.ok(resultIds('¿Quién fue el responsable? BBVA').includes('proj-bbva'));
assert.ok(resultIds('¿Dónde puedo encontrar los materiales? AXA').includes('proj-axa'));

const total = search.searchProjects(projects, '¿Cuántos registros de proyectos tenemos en nuestro catálogo?');
assert.equal(total.aggregate.total, 4);
assert.equal(total.aggregate.matchedCount, 4);
assert.equal(total.results.length, 0);

const distribution = search.searchProjects(projects, '¿Cómo se distribuyen los proyectos por área de propuesta de valor?');
assert.deepEqual(distribution.aggregate.values, [{ value: 'ADVANCED ANALYTICS', count: 2 }, { value: 'BEHAVIORAL ECONOMICS', count: 2 }]);

const filtered = search.searchProjects(projects, '¿Cómo se distribuyen los proyectos de AXA por sector?');
assert.equal(filtered.aggregate.total, 4);
assert.equal(filtered.aggregate.matchedCount, 2);
assert.deepEqual(filtered.aggregate.values, [{ value: 'Seguros', count: 2 }]);

const aggregateResult = { sourceType: 'project-catalog-aggregate', document: 'Catálogo de proyectos · agregado por valueArea', fragmentId: 'aggregate-valueArea', aggregate: distribution.aggregate };
const validAggregate = ask.validateModelAnswer({ answer: 'Total 4 proyectos. Advanced Analytics: 2. Behavioral Economics: 2.', references: [{ document: aggregateResult.document, fragmentId: aggregateResult.fragmentId }], answerStatus: 'answered', answerType: 'internal-document' }, [aggregateResult], 'internal-document');
assert.equal(validAggregate.answerStatus, 'answered');
const invalidAggregate = ask.validateModelAnswer({ answer: 'Total 8 proyectos. Advanced Analytics: 1. Behavioral Economics: 1.', references: [{ document: aggregateResult.document, fragmentId: aggregateResult.fragmentId }], answerStatus: 'answered', answerType: 'internal-document' }, [aggregateResult], 'internal-document');
assert.equal(invalidAggregate.answerStatus, 'insufficient-evidence');

const newerCatalog = [...projects, { ...projects[0], projectId: 'proj-new-client', CLIENTE: 'Nuevocliente' }];
assert.equal(search.searchProjects(newerCatalog, '¿Qué proyectos tenemos para Nuevocliente?').results[0].project.projectId, 'proj-new-client');

const reference = search.toProjectResult(projects[0], 10, ['client'], { status: 'folder', sharePointUrl: 'https://sharepoint.test/folder' });
assert.equal(reference.folderUrl, 'https://sharepoint.test/folder');
assert.equal(reference.url, undefined);
assert.equal(reference.projectId, 'proj-axa');
assert.match(reference.text, /carpeta del cliente/);
const documentReference = search.toProjectResult(projects[0], 10, ['client'], { status: 'exact', sharePointUrl: 'https://sharepoint.test/document' });
assert.match(documentReference.text, /enlace verificado al documento/);
console.log('project catalog search tests passed');
