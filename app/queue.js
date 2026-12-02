// Device-local capture queue. A thought is kept here from the moment Enter is
// pressed until Notion confirms it, so a closed tab or lost signal never loses
// it. Nothing is sent until its Undo window has passed.

const KEY = 'loose-ends-queue';

export function createQueue({ storage, now = () => Date.now(), undoMs = 5000 }) {
  let entries = load();

  function load() {
    try {
      const raw = storage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  function save() {
    try { storage.setItem(KEY, JSON.stringify(entries)); } catch { /* keep in memory */ }
  }
  const find = id => entries.find(e => e.localId === id);

  return {
    add(text) {
      const t = now();
      const entry = { localId: `local-${t}-${Math.random().toString(36).slice(2, 8)}`, text, createdAt: t, holdUntil: t + undoMs, status: 'pending' };
      entries.push(entry);
      save();
      return { ...entry };
    },
    hold(localId) {
      const e = find(localId);
      if (e) { e.holdUntil = now() + undoMs; save(); }
    },
    undo(localId) {
      const e = find(localId);
      if (!e || now() >= e.holdUntil) return false;
      entries = entries.filter(x => x !== e);
      save();
      return true;
    },
    ready(at = now()) {
      return entries.filter(e => at >= e.holdUntil).map(e => ({ ...e }));
    },
    markSynced(localId) {
      entries = entries.filter(e => e.localId !== localId);
      save();
    },
    markFailed(localId) {
      const e = find(localId);
      if (e) { e.status = 'failed'; save(); }
    },
    pending() {
      return entries.map(e => ({ ...e }));
    },
  };
}
