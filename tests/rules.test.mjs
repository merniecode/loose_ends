import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, PRIORITIES, fadeDate, shouldFade, applyFading, mergeInto, bumpPriority, sortOpen, agendaText, searchAnswers } from '../app/rules.js';

const task = (o = {}) => ({ id: 't1', title: 'Book dentist', said: '[2026-12-01] book dentist', type: 'Task', priority: 'Low', mentions: 1, lastMentioned: '2026-12-01', status: 'To do', due: null, teamAnswer: '', ...o });

test('types and priorities lists', () => {
  assert.deepEqual(TYPES, ['Task', 'Discuss']);
  assert.deepEqual(PRIORITIES, ['High', 'Medium', 'Low']);
});

test('fadeDate: Low x1 = 7 days, Medium x3 = 42 days, High x4 capped at 60', () => {
  assert.equal(fadeDate(task()), '2026-12-08');
  assert.equal(fadeDate(task({ priority: 'Medium', mentions: 3 })), '2027-01-12');
  assert.equal(fadeDate(task({ priority: 'High', mentions: 4 })), '2027-01-30');
});

test('fadeDate is null for Discuss', () => {
  assert.equal(fadeDate(task({ type: 'Discuss', status: 'Open' })), null);
});

test('shouldFade: not on the fade date, yes the day after', () => {
  assert.equal(shouldFade(task(), '2026-12-08'), false);
  assert.equal(shouldFade(task(), '2026-12-09'), true);
});

test('shouldFade: never before a later due date', () => {
  assert.equal(shouldFade(task({ due: '2026-12-20' }), '2026-12-10'), false);
  assert.equal(shouldFade(task({ due: '2026-12-05' }), '2026-12-10'), true);
});

test('shouldFade: never for Discuss, Done or already Fading', () => {
  assert.equal(shouldFade(task({ type: 'Discuss', status: 'Open' }), '2027-06-01'), false);
  assert.equal(shouldFade(task({ status: 'Done' }), '2027-06-01'), false);
  assert.equal(shouldFade(task({ status: 'Fading' }), '2027-06-01'), false);
});

test('applyFading returns only the changes', () => {
  const items = [task(), task({ id: 't2', lastMentioned: '2026-12-09' })];
  assert.deepEqual(applyFading(items, '2026-12-10'), [{ id: 't1', status: 'Fading' }]);
});

test('bumpPriority rises at the 3rd and 5th mention only', () => {
  assert.equal(bumpPriority('Low', 3), 'Medium');
  assert.equal(bumpPriority('Medium', 5), 'High');
  assert.equal(bumpPriority('High', 3), 'High');
  assert.equal(bumpPriority('Medium', 2), 'Medium');
  assert.equal(bumpPriority('Low', 4), 'Low');
});

test('mergeInto revives a Fading item and appends the words', () => {
  const merged = mergeInto(task({ status: 'Fading', mentions: 2 }), 'ugh, still the invoice', '2026-12-02');
  assert.equal(merged.status, 'To do');
  assert.equal(merged.mentions, 3);
  assert.equal(merged.lastMentioned, '2026-12-02');
  assert.equal(merged.priority, 'Medium');
  assert.ok(merged.said.endsWith('\n[2026-12-02] ugh, still the invoice'));
});

test('mergeInto keeps a Discuss item Open', () => {
  const merged = mergeInto(task({ type: 'Discuss', status: 'Open' }), 'again', '2026-12-02');
  assert.equal(merged.status, 'Open');
});

test('mergeWords keeps text exactly', () => {
  const words = '<b>hi</b> "quoted" 🎉\nline2';
  assert.ok(mergeInto(task(), words, '2026-12-02').said.endsWith(words));
});

test('sortOpen: priority, then mentions, then most recent', () => {
  const items = [
    task({ id: 'a', priority: 'Low', mentions: 9 }),
    task({ id: 'b', priority: 'High', mentions: 1, lastMentioned: '2026-11-01' }),
    task({ id: 'c', priority: 'High', mentions: 1, lastMentioned: '2026-11-20' }),
    task({ id: 'd', priority: 'High', mentions: 2 }),
  ];
  assert.deepEqual(sortOpen(items).map(i => i.id), ['d', 'c', 'b', 'a']);
});

test('agendaText exact format', () => {
  const items = [
    task({ id: 'm', title: 'Move standup to 9:30', type: 'Discuss', status: 'Open', priority: 'Medium' }),
    task({ id: 'v', title: 'Switch to the new vendor?', type: 'Discuss', status: 'Open', priority: 'High', mentions: 3 }),
  ];
  const text = agendaText(items, 'Dec 3', { v: 'yes or no, and who owns it', m: 'new time' });
  assert.equal(text, 'Team agenda (Dec 3)\n1. Switch to the new vendor? [High, raised 3x]\n   Decision needed: yes or no, and who owns it\n2. Move standup to 9:30 [Medium]\n   Decision needed: new time');
});

test('agendaText omits a missing decision line', () => {
  const text = agendaText([task({ type: 'Discuss', status: 'Open', title: 'X' })], 'Dec 3', {});
  assert.equal(text, 'Team agenda (Dec 3)\n1. X [Low]');
});

test('searchAnswers matches team answers, Answered only', () => {
  const items = [
    task({ id: 'a', type: 'Discuss', status: 'Answered', title: 'Supplier', teamAnswer: 'Go with the new Vendor' }),
    task({ id: 'b', type: 'Discuss', status: 'Open', title: 'vendor pricing' }),
  ];
  assert.deepEqual(searchAnswers(items, 'vendor').map(i => i.id), ['a']);
});

test('missing Last mentioned falls back to Created time, else never fades', () => {
  assert.equal(fadeDate(task({ lastMentioned: null, createdTime: '2026-12-01T10:00:00.000Z' })), '2026-12-08');
  assert.equal(fadeDate(task({ lastMentioned: null })), null);
  assert.doesNotThrow(() => applyFading([task({ lastMentioned: null })], '2027-06-01'));
  assert.deepEqual(applyFading([task({ lastMentioned: null })], '2027-06-01'), []);
});
