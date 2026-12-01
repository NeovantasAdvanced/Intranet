import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseEventsHtml, parseSpanishDate } from '../parse-events-html.mjs';
import { parseEventsFromHtml } from '../sync-outlook-events.mjs';

const fixture = await readFile('scripts/fixtures/NEOVANTAS-eventos-diciembre-2026.html', 'utf8');
const parsed = parseEventsHtml(fixture, { defaultYear: 2026 });
assert.equal(parsed.length, 4);
assert.deepEqual(parsed.map((event) => event.start), ['2026-12-03', '2026-12-04', '2026-12-10', '2026-12-15']);
assert.ok(parsed.every((event) => event.url?.startsWith('https://')));
assert.ok(parsed.every((event) => !/online|presencial/i.test(event.title)));

assert.deepEqual(parseSpanishDate('3 Dic 2026', 2026), { start: '2026-12-03', end: null });
assert.deepEqual(parseSpanishDate('3 de diciembre', 2026), { start: '2026-12-03', end: null });
assert.deepEqual(parseSpanishDate('3–5 de diciembre', 2026), { start: '2026-12-03', end: '2026-12-05' });
assert.deepEqual(parseSpanishDate('MIÉ 3 dic', 2026), { start: '2026-12-03', end: null });
assert.deepEqual(parseSpanishDate('2026-12-03', 2026), { start: '2026-12-03', end: null });
assert.deepEqual(parseSpanishDate('03/12/2026', 2026), { start: '2026-12-03', end: null });

const adapted = parseEventsFromHtml(fixture, { attachmentName: 'NEOVANTAS-eventos-diciembre-2026.html' });
assert.equal(adapted.length, 4);
assert.deepEqual(adapted.map((event) => event.startDate), ['2026-12-03', '2026-12-04', '2026-12-10', '2026-12-15']);
assert.ok(adapted.every((event) => event.url.startsWith('https://')));
assert.ok(adapted.every((event) => event.id.startsWith('event-')));

const previousFixture = await readFile('features/NEOVANTAS-eventos-junio-2026.html', 'utf8');
const previousEvents = parseEventsFromHtml(previousFixture, { attachmentName: 'NEOVANTAS-eventos-junio-2026.html' });
assert.equal(previousEvents.length, 9, 'the existing June fixture must remain parseable');
assert.equal(previousEvents[0].startDate, '2026-06-01');

console.log(JSON.stringify(adapted, null, 2));
console.log('outlook events parser tests passed');
