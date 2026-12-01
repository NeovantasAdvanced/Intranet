// parse-events-html.mjs
// Parser sin dependencias del HTML mensual de eventos de Neovantas.
// Acepta: tablas (<tr>/<td>) y, si no hay filas válidas, bloques tipo tarjeta.
// Fechas: "3 Dic 2026", "3 de diciembre", "3–5 de diciembre", "2026-12-03", "03/12/2026".

const MONTHS = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4,
  may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8,
  sep: 9, sept: 9, set: 9, septiembre: 9, setiembre: 9, oct: 10, octubre: 10,
  nov: 11, noviembre: 11, dic: 12, diciembre: 12,
};

const decode = (s) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
   .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
   .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

const stripTags = (s) =>
  decode(s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pad = (n) => String(n).padStart(2, '0');

export function parseSpanishDate(text, defaultYear) {
  const t = norm(text);
  let m;
  // ISO 2026-12-03
  if ((m = t.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/)))
    return { start: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, end: null };
  // 03/12/2026
  if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/)))
    return { start: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, end: null };
  // "3 Dic 2026", "3 de diciembre de 2026", "3-5 dic", "3 al 5 de diciembre"
  const re = /\b(\d{1,2})(?:\s*(?:-|–|—|al|y)\s*(\d{1,2}))?\s*(?:de\s+)?([a-z]{3,10})\.?(?:\s*(?:de\s+)?(20\d{2}))?/g;
  while ((m = re.exec(t))) {
    const month = MONTHS[m[3]];
    if (!month) continue;
    const year = m[4] ? +m[4] : defaultYear;
    if (!year) continue;
    const start = `${year}-${pad(month)}-${pad(m[1])}`;
    const end = m[2] ? `${year}-${pad(month)}-${pad(m[2])}` : null;
    return { start, end };
  }
  return null;
}

function parseTime(text) {
  const m = text.match(/(\d{1,2}:\d{2})\s*(?:-|–|—)\s*(\d{1,2}:\d{2})(?:\s*([A-Z]{2,4}))?/);
  return m ? { from: m[1], to: m[2], tz: m[3] || null } : null;
}

function buildEvent(blockHtml, defaultYear) {
  const text = stripTags(blockHtml);
  const date = parseSpanishDate(text, defaultYear);
  if (!date) return null;
  const nameMatch = blockHtml.match(/class="[^"]*(?:event-name|event-title|title)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|h\d|span|p|a)>/i);
  const orgMatch = blockHtml.match(/class="[^"]*org[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div|p)>/i);
  const fmtMatch = blockHtml.match(/class="[^"]*(?:fbadge|badge|format)[^"]*"[^>]*>([\s\S]*?)<\/span>\s*(?:<\/|$)/i);
  const urlMatch = blockHtml.match(/<a[^>]+href="(https?:\/\/[^"]+)"/i);

  let title = nameMatch ? stripTags(nameMatch[1]) : '';
  if (!title) {
    // Fallback: primer texto largo de la fila que no sea fecha/hora
    title = text.split(/\s{2,}|\s·\s/)[0]?.slice(0, 160) || '';
  }
  if (!title) return null;

  const t = parseTime(text);
  const format = fmtMatch ? stripTags(fmtMatch[1]) : null;
  return {
    title,
    organizer: orgMatch ? stripTags(orgMatch[1]) : null,
    format,                                  // "Online" | "Presencial · Madrid"
    online: format ? /online/i.test(format) : null,
    start: date.start,
    end: date.end,
    time: t ? `${t.from}–${t.to}` : null,
    timezone: t?.tz ?? null,
    url: urlMatch ? urlMatch[1] : null,
  };
}

export function parseEventsHtml(html, { defaultYear = new Date().getFullYear() } = {}) {
  // Año por defecto: el que aparezca en el propio HTML si no se indica otro
  const body = html.replace(/data:[a-z/+\-]+;base64,[A-Za-z0-9+/=]+/gi, '');
  let events = [];

  // 1) Tablas
  const rows = body.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || [];
  for (const r of rows) {
    if (/<th[\s>]/i.test(r)) continue; // cabecera
    const ev = buildEvent(r, defaultYear);
    if (ev) events.push(ev);
  }

  // 2) Fallback: tarjetas <div|article|li class="...event|card...">
  if (!events.length) {
    const cards = body.match(/<(div|article|li)[^>]*class="[^"]*(?:event|card)[^"]*"[^>]*>[\s\S]*?<\/\1>/gi) || [];
    for (const c of cards) {
      const ev = buildEvent(c, defaultYear);
      if (ev) events.push(ev);
    }
  }

  // Dedupe por título+fecha
  const seen = new Set();
  events = events.filter((e) => {
    const k = `${e.title}|${e.start}`;
    return seen.has(k) ? false : seen.add(k);
  });

  if (!events.length) {
    const tables = (body.match(/<table/gi) || []).length;
    const trs = rows.length;
    const sample = stripTags(body).slice(0, 500);
    throw new Error(
      `No event rows were parsed. tables=${tables} rows=${trs}. Texto inicial: ${sample}`
    );
  }
  return events.sort((a, b) => a.start.localeCompare(b.start));
}
