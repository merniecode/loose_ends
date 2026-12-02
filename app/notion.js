// Notion adapter. Reaches Notion only through `call(tool, args)`, which the
// page wires to the artifact's `mcp` capability (Mernie's own Notion
// connector). It never deletes and never changes structure.
//
// Tool arguments (checked against the connector's schemas, 2026-12-02):
//   notion-search            { query, page_size }            -> { results: [{ id, title, type, parent_data_source_url? }] }
//   notion-fetch             { id }                          -> { metadata, title, url, text }  (text holds collection://<uuid>)
//   notion-query-data-sources{ data: { mode: 'rows', data_source_url, filter, limit } } -> { results: [row], has_more }
//   notion-create-pages      { parent: { type: 'data_source_id', data_source_id }, pages: [{ properties }], allow_async: false }
//   notion-update-page       { page_id, command: 'update_properties', properties }
// Rows are flat: property name -> value, dates as 'date:<Name>:start', plus the page `url`.

export const ALLOWED_TOOLS = ['notion-search', 'notion-fetch', 'notion-query-data-sources', 'notion-create-pages', 'notion-update-page'];
export const HOME_TITLE = 'Loose Ends items';

const FIELDS = [
  ['title', 'Task'], ['said', 'What I said'], ['type', 'Type'], ['priority', 'Priority'],
  ['mentions', 'Mentions'], ['status', 'Status'], ['teamAnswer', 'Team answer'],
];
const DATES = [['lastMentioned', 'Last mentioned'], ['due', 'Due']];

export function toProps(changes) {
  const props = {};
  for (const [key, name] of FIELDS) if (key in changes) props[name] = changes[key];
  for (const [key, name] of DATES) if (key in changes) props[`date:${name}:start`] = changes[key] || null;
  return props;
}

const idFromUrl = url => (String(url || '').match(/([0-9a-f]{32})(?:\?|$)/) || [])[1] || null;

export function fromRow(row) {
  const item = { id: idFromUrl(row.url) };
  for (const [key, name] of FIELDS) item[key] = row[name] ?? (key === 'mentions' ? 1 : key === 'teamAnswer' || key === 'said' ? '' : null);
  for (const [key, name] of DATES) item[key] = (row[`date:${name}:start`] || '').slice(0, 10) || null;
  item.mentions = Number(item.mentions) || 1;
  item.createdTime = row['Created time'] ?? null;
  return item;
}

const statusFilter = statuses => ({
  type: 'group', operator: 'or',
  filters: statuses.map(s => ({ type: 'property', property: 'Status', propertyType: 'select', operator: 'enum_is', value: { type: 'exact', value: s } })),
});

export function createNotion(call) {
  let dataSourceUrl = null;
  const guarded = (tool, args) => {
    if (!ALLOWED_TOOLS.includes(tool)) throw new Error(`tool not allowed: ${tool}`);
    return call(tool, args);
  };
  async function query(statuses) {
    const res = await guarded('notion-query-data-sources', {
      data: { mode: 'rows', data_source_url: dataSourceUrl, filter: statusFilter(statuses), limit: 100 },
    });
    return (res?.results || []).map(fromRow);
  }

  return {
    async findHome() {
      const res = await guarded('notion-search', { query: HOME_TITLE, page_size: 10 });
      const hit = (res?.results || []).find(r => r.title === HOME_TITLE && !r.parent_data_source_url && r.type !== 'page');
      if (!hit) return { error: 'not_set_up' };
      const db = await guarded('notion-fetch', { id: hit.id });
      const match = String(db?.text || '').match(/collection:\/\/[0-9a-f-]{36}/);
      if (!match) return { error: 'not_set_up' };
      dataSourceUrl = match[0];
      return { dataSourceUrl };
    },
    listOpen: () => query(['To do', 'Fading', 'Open']),
    listAnswered: () => query(['Answered']),
    async create(item) {
      const res = await guarded('notion-create-pages', {
        parent: { type: 'data_source_id', data_source_id: dataSourceUrl.replace('collection://', '') },
        pages: [{ properties: toProps(item) }],
        allow_async: false,
      });
      const page = res?.pages?.[0];
      return page?.id || idFromUrl(page?.url) || null;
    },
    update(id, changes) {
      return guarded('notion-update-page', { page_id: id, command: 'update_properties', properties: toProps(changes) });
    },
  };
}
