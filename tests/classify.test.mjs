import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, parseReply, fallback, buildAgendaPrompt, parseAgendaReply } from '../app/classify.js';

const text = 'need to chase the vendor invoice by Friday';
const ids = new Set(['p1', 'p2']);

test('buildPrompt includes the words, today, open items and the same-item rule', () => {
  const p = buildPrompt(text, [{ id: 'p1', title: 'Chase vendor invoice', type: 'Task' }], '2026-12-02');
  for (const part of [text, '2026-12-02', 'p1', 'Chase vendor invoice', 'same item', 'JSON']) assert.ok(p.includes(part), part);
});

test('valid reply passes through', () => {
  const r = parseReply({ type: 'Discuss', priority: 'High', title: 'Vendor invoice', due: '2026-12-04', matchId: 'p2' }, text, ids);
  assert.deepEqual(r, { type: 'Discuss', priority: 'High', title: 'Vendor invoice', due: '2026-12-04', matchId: 'p2' });
});

test('parse falls back on bad reply', () => {
  for (const raw of [null, 'oops', { type: 'Idea' }, undefined, 42]) assert.deepEqual(parseReply(raw, text, ids), fallback(text));
});

test('fallback shape', () => {
  assert.deepEqual(fallback('x'.repeat(100)), { type: 'Task', priority: 'Medium', title: 'x'.repeat(80), due: null, matchId: null });
});

test('bad priority alone becomes Medium', () => {
  assert.equal(parseReply({ type: 'Task', priority: 'Urgent', title: 'T' }, text, ids).priority, 'Medium');
});

test('unknown match id is ignored', () => {
  assert.equal(parseReply({ type: 'Task', priority: 'Low', title: 'T', matchId: 'zzz' }, text, ids).matchId, null);
});

test('due that is not YYYY-MM-DD becomes null', () => {
  assert.equal(parseReply({ type: 'Task', priority: 'Low', title: 'T', due: 'Friday' }, text, ids).due, null);
});

test('long title trimmed to 120, empty title uses fallback title', () => {
  assert.equal(parseReply({ type: 'Task', priority: 'Low', title: 'a'.repeat(200) }, text, ids).title.length, 120);
  assert.equal(parseReply({ type: 'Task', priority: 'Low', title: '  ' }, text, ids).title, text);
});

test('buildAgendaPrompt lists each item id and title', () => {
  const p = buildAgendaPrompt([{ id: 'p1', title: 'Switch vendor?', said: '[2026-12-01] should we switch' }]);
  for (const part of ['p1', 'Switch vendor?', 'JSON']) assert.ok(p.includes(part), part);
});

test('parseAgendaReply keeps known ids with strings only', () => {
  assert.deepEqual(parseAgendaReply({ p1: 'yes or no', zzz: 'x', p2: 7 }, ids), { p1: 'yes or no' });
  for (const raw of [null, 'junk', [1, 2]]) assert.deepEqual(parseAgendaReply(raw, ids), {});
});

test('fallback title never splits an emoji and skips leading blank lines', () => {
  const title = fallback('a'.repeat(79) + '🎉 more').title;
  assert.equal(title, 'a'.repeat(79) + '🎉');
  assert.equal(fallback('\n\n  chase invoice\nmore').title, 'chase invoice');
});
