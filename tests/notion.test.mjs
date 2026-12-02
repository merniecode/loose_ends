import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toProps, fromRow, createNotion, ALLOWED_TOOLS } from '../app/notion.js';

const DS = 'collection://11111111-2222-3333-4444-555555555555';
const item = { id: 'abcdefabcdefabcdefabcdefabcdef12', title: 'Chase invoice', said: '[2026-12-01] chase invoice', type: 'Task', priority: 'High', mentions: 2, lastMentioned: '2026-12-01', status: 'To do', due: '2026-12-05', teamAnswer: '', createdTime: '2026-12-01T10:00:00.000Z' };
const row = {
  Task: 'Chase invoice', 'What I said': '[2026-12-01] chase invoice', Type: 'Task', Priority: 'High', Mentions: 2,
  'date:Last mentioned:start': '2026-12-01', 'date:Last mentioned:is_datetime': 0, Status: 'To do',
  'date:Due:start': '2026-12-05', 'Team answer': '', 'Created time': '2026-12-01T10:00:00.000Z',
  url: 'https://app.notion.com/p/abcdefabcdefabcdefabcdefabcdef12',
};

function fakeCall(responses) {
  const calls = [];
  const call = async (tool, args) => { calls.push({ tool, args }); const r = responses[tool]; return typeof r === 'function' ? r(args) : r; };
  return { call, calls };
}
const homeResponses = {
  'notion-search': { results: [
    { id: 'x1', title: 'Loose Ends items (old)', type: 'database' },
    { id: 'db1', title: 'Loose Ends items', type: 'database' },
  ] },
  'notion-fetch': { metadata: { type: 'database' }, text: `<database><data-source url="{{${DS}}}"></data-source></database>` },
};

test('toProps / fromRow round-trip an item', () => {
  assert.deepEqual(fromRow(row), item);
  const props = toProps(item);
  assert.equal(props.Task, 'Chase invoice');
  assert.equal(props['date:Last mentioned:start'], '2026-12-01');
  assert.equal(props['date:Due:start'], '2026-12-05');
  assert.equal(props.Mentions, 2);
  assert.ok(!('Created time' in props), 'Created time is read-only');
});

test('toProps with partial changes only sends those keys', () => {
  assert.deepEqual(toProps({ status: 'Fading' }), { Status: 'Fading' });
  assert.deepEqual(toProps({ due: null }), { 'date:Due:start': null });
});

test('findHome picks the exact title and reads its data source', async () => {
  const { call, calls } = fakeCall(homeResponses);
  assert.deepEqual(await createNotion(call).findHome(), { dataSourceUrl: DS });
  assert.equal(calls[1].args.id, 'db1');
});

test('missing home reports not_set_up', async () => {
  const { call } = fakeCall({ 'notion-search': { results: [{ id: 'p', title: 'Expense Log', type: 'database' }] } });
  assert.deepEqual(await createNotion(call).findHome(), { error: 'not_set_up' });
});

test('listOpen sends rows mode with a Status filter and maps rows', async () => {
  const { call, calls } = fakeCall({ ...homeResponses, 'notion-query-data-sources': { results: [row], has_more: false } });
  const n = createNotion(call);
  await n.findHome();
  const items = await n.listOpen();
  assert.deepEqual(items, [item]);
  const q = calls.at(-1).args.data;
  assert.equal(q.mode, 'rows');
  assert.equal(q.data_source_url, DS);
  assert.deepEqual(q.filter.filters.map(f => f.value.value).sort(), ['Fading', 'Open', 'To do']);
});

test('update only ever uses update_properties', async () => {
  const { call, calls } = fakeCall({ 'notion-update-page': {} });
  await createNotion(call).update('abc', { status: 'Done' });
  assert.deepEqual(calls[0].args, { page_id: 'abc', command: 'update_properties', properties: { Status: 'Done' } });
});

test('create sends the item to the data source', async () => {
  const { call, calls } = fakeCall({ ...homeResponses, 'notion-create-pages': { pages: [{ id: 'new1' }] } });
  const n = createNotion(call);
  await n.findHome();
  assert.equal(await n.create(item), 'new1');
  const args = calls.at(-1).args;
  assert.deepEqual(args.parent, { type: 'data_source_id', data_source_id: '11111111-2222-3333-4444-555555555555' });
  assert.equal(args.pages[0].properties.Task, 'Chase invoice');
});

test('no call ever names a tool outside the allowed five', async () => {
  assert.deepEqual([...ALLOWED_TOOLS].sort(), ['notion-create-pages', 'notion-fetch', 'notion-query-data-sources', 'notion-search', 'notion-update-page']);
  const { call, calls } = fakeCall({ ...homeResponses, 'notion-query-data-sources': { results: [] }, 'notion-create-pages': {}, 'notion-update-page': {} });
  const n = createNotion(call);
  await n.findHome(); await n.listOpen(); await n.listAnswered(); await n.create(item); await n.update('x', { status: 'Done' });
  for (const c of calls) assert.ok(ALLOWED_TOOLS.includes(c.tool), c.tool);
});
