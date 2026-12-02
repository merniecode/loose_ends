// Loose Ends rules: pure functions, no browser or Notion access.
// Dates are 'YYYY-MM-DD' strings in Mernie's local time zone.

export const TYPES = ['Task', 'Discuss'];
export const PRIORITIES = ['High', 'Medium', 'Low'];

const START_DAYS = { Low: 7, Medium: 14, High: 21 };
const MAX_FADE_DAYS = 60;

export function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function fadeDate(item) {
  if (item.type === 'Discuss') return null;
  const from = item.lastMentioned || (item.createdTime || '').slice(0, 10);
  if (!from) return null;
  const start = START_DAYS[item.priority] ?? START_DAYS.Medium;
  const days = Math.min(start * Math.max(1, item.mentions || 1), MAX_FADE_DAYS);
  return addDays(from, days);
}

export function shouldFade(item, today) {
  if (item.type !== 'Task' || item.status !== 'To do') return false;
  if (item.due && item.due >= today) return false;
  const fade = fadeDate(item);
  return fade !== null && today > fade;
}

export function applyFading(items, today) {
  return items.filter(i => shouldFade(i, today)).map(i => ({ id: i.id, status: 'Fading' }));
}

export function bumpPriority(priority, mentions) {
  if (mentions !== 3 && mentions !== 5) return priority;
  const idx = PRIORITIES.indexOf(priority);
  return idx > 0 ? PRIORITIES[idx - 1] : priority;
}

export function mergeInto(item, words, today) {
  const mentions = (item.mentions || 1) + 1;
  const said = item.said ? `${item.said}\n[${today}] ${words}` : `[${today}] ${words}`;
  return {
    ...item,
    mentions,
    lastMentioned: today,
    said,
    priority: bumpPriority(item.priority, mentions),
    status: item.status === 'Fading' ? 'To do' : item.status,
  };
}

export function sortOpen(items) {
  const rank = p => { const i = PRIORITIES.indexOf(p); return i < 0 ? 1 : i; };
  return [...items].sort((a, b) =>
    rank(a.priority) - rank(b.priority) ||
    (b.mentions || 1) - (a.mentions || 1) ||
    (b.lastMentioned || '').localeCompare(a.lastMentioned || ''));
}

export function agendaText(items, dateLabel, decisions) {
  const lines = [`Team agenda (${dateLabel})`];
  sortOpen(items).forEach((item, n) => {
    const raised = (item.mentions || 1) > 1 ? `, raised ${item.mentions}x` : '';
    lines.push(`${n + 1}. ${item.title} [${item.priority}${raised}]`);
    const decision = decisions[item.id];
    if (decision) lines.push(`   Decision needed: ${decision}`);
  });
  return lines.join('\n');
}

export function searchAnswers(items, query) {
  const q = query.trim().toLowerCase();
  return items.filter(i => i.status === 'Answered' &&
    [i.title, i.said, i.teamAnswer].some(f => (f || '').toLowerCase().includes(q)));
}
