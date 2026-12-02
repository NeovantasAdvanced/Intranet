const STOP_WORDS = new Set('a al algo algunas algunos ante antes como con contra cual cuando de del desde donde dos el ella ellas ellos en entre era es esa esas ese eso esos esta estas este esto fue ha hacia hasta hay la las le les lo los más me mi mis mucho muy no nos o para pero por que se sin sobre su sus también te ti todo un una uno unas unos y ya'.split(' '));
const SYNONYMS = new Map([
  ['finanzas', 'banca'], ['bancario', 'banca'], ['bancaria', 'banca'], ['seguros', 'seguros'], ['aseguradora', 'seguros'],
  ['cobranza', 'cobranzas'], ['cobro', 'cobranzas'], ['retener', 'retencion'], ['retención', 'retencion'],
  ['ventas', 'venta'], ['comercial', 'venta'], ['comerciales', 'venta'], ['conductual', 'conductual'], ['sesgo', 'sesgos'],
  ['metodologías', 'metodologia'], ['metodologia', 'metodologia'], ['experiencias', 'experiencia'], ['proyectos', 'proyecto'],
]);

function normalize(value) { return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function stem(token) { const value = SYNONYMS.get(token) || token; return value.length > 5 && value.endsWith('s') ? value.slice(0, -1) : value; }
function tokens(value) { return normalize(value).split(' ').filter((term) => term && !STOP_WORDS.has(term)).map(stem); }
function list(project, key) { return Array.isArray(project[`${key}_LISTA`]) ? project[`${key}_LISTA`] : String(project[key] || '').split(/[,;\n]+/).filter(Boolean); }
function searchable(project) { return [project.PROYECTO, project.CLIENTE, project.SECTOR, project['PRODUCTO / ÁREA'], project.PAÍS, project.IDIOMA, project.RESPONSABLE, project['ÁREA PROPUESTA VALOR'], project.RESUMEN, project.IMPACTO, project.SESGOS, project.KEYWORDS, project.ENTREGABLES].filter(Boolean).join(' '); }
function fieldMatch(project, key, queryTokens) { return queryTokens.some((token) => tokens(project[key]).some((value) => value === token || value.includes(token) || token.includes(value))); }
function yearMatch(project, query) { const years = [...String(query).matchAll(/\b(19|20)\d{2}\b/g)].map((match) => Number(match[0])); if (!years.length) return true; const year = project.AÑO_NORMALIZADO || {}; return years.some((value) => value >= (year.start || 0) && value <= (year.end || value)); }
function looksAggregate(query) { return /\b(cuantos|cu[aá]ntos|n[uú]mero|recuento|total|por sector|por cliente|por pa[ií]s|por responsable|distribuci[oó]n)\b/i.test(query); }
function aggregate(projects, query) {
  const dimension = /sector/i.test(query) ? 'SECTOR' : /cliente/i.test(query) ? 'CLIENTE' : /pa[ií]s/i.test(query) ? 'PAÍS' : /responsable/i.test(query) ? 'RESPONSABLE' : /año|ano/i.test(query) ? 'AÑO' : 'ÁREA PROPUESTA VALOR';
  const counts = new Map();
  for (const project of projects) { const value = project[dimension] || 'Sin dato'; counts.set(value, (counts.get(value) || 0) + 1); }
  return { dimension, values: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([value, count]) => ({ value, count })) };
}
function searchProjects(projects, query, options = {}) {
  const queryTokens = tokens(query); const limit = Math.min(Math.max(Number(options.limit || 8), 1), 20);
  const results = projects.map((project) => {
    let score = 0; const matchedFields = [];
    const fields = [['CLIENTE', 12], ['SECTOR', 10], ['PAÍS', 9], ['RESPONSABLE', 8], ['ÁREA PROPUESTA VALOR', 8], ['PROYECTO', 7], ['PRODUCTO / ÁREA', 7], ['SESGOS', 6], ['KEYWORDS', 6], ['RESUMEN', 4], ['IMPACTO', 2]];
    for (const [key, weight] of fields) if (fieldMatch(project, key, queryTokens)) { score += weight; matchedFields.push(key); }
    if (yearMatch(project, query)) { if (/\b(19|20)\d{2}\b/.test(query)) score += 10; } else score = 0;
    const matchedTokens = queryTokens.filter((token) => tokens(searchable(project)).some((value) => value === token || value.includes(token) || token.includes(value))).length;
    score += matchedTokens * 2;
    return { project, score, matchedFields };
  }).filter((result) => result.score > 0).sort((a, b) => b.score - a.score || String(a.project.PROYECTO).localeCompare(String(b.project.PROYECTO), 'es')).slice(0, limit);
  return { results, aggregate: looksAggregate(query) ? aggregate(projects, query) : null };
}
function toProjectResult(project, score, matchedFields, correspondence = {}) {
  const year = project.AÑO_NORMALIZADO?.original || project.AÑO || null;
  return { sourceType: 'project-catalog', document: `Proyecto: ${project.PROYECTO}`, fragmentId: project.projectId, projectId: project.projectId, title: project.PROYECTO, client: project.CLIENTE, year, responsible: project.RESPONSABLE, route: project.RUTA, linkStatus: correspondence.status || 'not-found', url: correspondence.status === 'exact' || correspondence.status === 'normalized' ? correspondence.sharePointUrl : undefined, folderUrl: correspondence.status === 'folder' ? correspondence.sharePointUrl : undefined, text: [`Proyecto: ${project.PROYECTO}`, `Cliente: ${project.CLIENTE || 'no indicado'}`, `Año: ${year || 'no indicado'}`, `Responsable: ${project.RESPONSABLE || 'no indicado'}`, `Sector: ${project.SECTOR}`, `Área: ${project['ÁREA PROPUESTA VALOR']}`, `Resumen: ${project.RESUMEN}`, `Impacto registrado: ${project.IMPACTO || 'no indicado'}`, `Sesgos: ${project.SESGOS || 'no indicado'}`, `Keywords: ${project.KEYWORDS || 'no indicado'}`, `Entregables: ${project.ENTREGABLES || 'no indicado'}`].join('\n'), score, matchedFields };
}
module.exports = { normalize, tokens, looksAggregate, aggregate, searchProjects, toProjectResult };
