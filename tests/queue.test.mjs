import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../app/queue.js';

const memStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const throwingStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };

test('add then undo within the window removes it', () => {
  let t = 1000;
  const q = createQueue({ storage: memStorage(), now: () => t });
  const e = q.add('chase invoice');
  t += 3000;
  assert.equal(q.undo(e.localId), true);
  assert.deepEqual(q.pending(), []);
});

test('undo after the window is refused', () => {
  let t = 1000;
  const q = createQueue({ storage: memStorage(), now: () => t });
  const e = q.add('x');
  t += 6000;
  assert.equal(q.undo(e.localId), false);
  assert.equal(q.pending().length, 1);
});

test('ready excludes entries younger than 5 seconds', () => {
  let t = 1000;
  const q = createQueue({ storage: memStorage(), now: () => t });
  q.add('old');
  t += 5000;
  q.add('new');
  assert.deepEqual(q.ready(t).map(e => e.text), ['old']);
});

test('hold restarts the undo window (shown merge note)', () => {
  let t = 1000;
  const q = createQueue({ storage: memStorage(), now: () => t });
  const e = q.add('x');
  t += 4000;
  q.hold(e.localId);
  t += 4000;
  assert.deepEqual(q.ready(t), []);
  assert.equal(q.undo(e.localId), true);
});

test('queue survives reload', () => {
  const storage = memStorage();
  createQueue({ storage, now: () => 1 }).add('keep me');
  assert.deepEqual(createQueue({ storage, now: () => 2 }).pending().map(e => e.text), ['keep me']);
});

test('synced entries leave, failed entries stay pending and ready', () => {
  let t = 1000;
  const q = createQueue({ storage: memStorage(), now: () => t });
  const a = q.add('a'), b = q.add('b');
  t += 6000;
  q.markSynced(a.localId);
  q.markFailed(b.localId);
  assert.deepEqual(q.pending().map(e => e.text), ['b']);
  assert.deepEqual(q.ready(t).map(e => e.text), ['b']);
});

test('storage that throws still works in memory', () => {
  const q = createQueue({ storage: throwingStorage, now: () => 1 });
  q.add('x');
  assert.equal(q.pending().length, 1);
});

test('text is kept exactly', () => {
  const storage = memStorage();
  const words = '<b>hi</b> "quoted" 🎉\nline2';
  createQueue({ storage, now: () => 1 }).add(words);
  assert.equal(createQueue({ storage, now: () => 2 }).pending()[0].text, words);
});

test('two tabs on the same storage do not wipe each other', () => {
  const storage = memStorage();
  const tabA = createQueue({ storage, now: () => 1 });
  const tabB = createQueue({ storage, now: () => 2 });
  tabA.add('X');
  tabB.add('Y');
  assert.deepEqual(createQueue({ storage, now: () => 3 }).pending().map(e => e.text).sort(), ['X', 'Y']);
});
