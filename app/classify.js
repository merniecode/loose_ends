// Builds requests to Claude (via the artifact's `sample` capability) and
// checks its replies. Claude's reply is untrusted: anything unexpected falls
// back to safe defaults so a capture is never lost.
import { TYPES, PRIORITIES } from './rules.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function fallback(text) {
  const firstLine = text.split('\n').map(l => l.trim()).find(Boolean) || '';
  return { type: 'Task', priority: 'Medium', title: Array.from(firstLine).slice(0, 80).join(''), due: null, matchId: null };
}

export function buildPrompt(text, openItems, today) {
  const list = openItems.map(i => `- id: ${i.id} | ${i.type} | ${i.title}`).join('\n') || '(none)';
  return `You sort quick work notes for one person. Today is ${today}.

Their note:
"""${text}"""

Their open items:
${list}

Reply with JSON only, no other text:
{"type": one of ${JSON.stringify(TYPES)},
 "priority": one of ${JSON.stringify(PRIORITIES)},
 "title": a short clean title (under 80 characters),
 "due": "YYYY-MM-DD" only if the note gives a time, else null,
 "matchId": the id of an open item ONLY if the note is about the same item, not merely related, else null}

"Task" = something they need to do. "Discuss" = something to raise with their team and get a decision on.
Guess priority from urgency and stakes in their words.`;
}

export function parseReply(raw, text, openIds) {
  if (!isObject(raw) || !TYPES.includes(raw.type)) return fallback(text);
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 120) : fallback(text).title;
  return {
    type: raw.type,
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'Medium',
    title,
    due: typeof raw.due === 'string' && DATE_RE.test(raw.due) ? raw.due : null,
    matchId: typeof raw.matchId === 'string' && openIds.has(raw.matchId) ? raw.matchId : null,
  };
}

export function buildAgendaPrompt(items) {
  const list = items.map(i => `- id: ${i.id} | ${i.title} | they said: ${(i.said || '').replace(/\n/g, ' / ')}`).join('\n');
  return `For each team discussion item below, write one short line saying what decision the team needs to make (under 12 words, no ending period).

${list}

Reply with JSON only: an object mapping each id to its line.`;
}

export function parseAgendaReply(raw, ids) {
  if (!isObject(raw)) return {};
  const out = {};
  for (const [id, line] of Object.entries(raw)) {
    if (ids.has(id) && typeof line === 'string' && line.trim()) out[id] = line.trim().slice(0, 200);
  }
  return out;
}
