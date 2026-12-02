// Device-local capture queue. A thought is kept here from the moment Enter is
// pressed until Notion confirms it, so a closed tab or lost signal never loses
// it. Nothing is sent until its Undo window has passed.

const KEY = 'loose-ends-queue';

export function createQueue({ storage, now = () => Date.now(), undoMs = 5000 }) {
  // Every operation re-reads storage before changing it, so two open tabs
  // never overwrite each other's captures. `memory` is used only when
  // storage is unavailable.
  let memory = [];
  let entries = [];

  function load() {
    try {
      const raw = storage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      entries = Array.isArray(parsed) ? parsed : [];
    } catch { entries = memory; }
    return entries;
  }
  function save() {
    memory = entries;
    try { storage.setItem(KEY, JSON.stringify(entries)); } catch { /* keep in memory */ }
  }
  const find = id => load().find(e => e.localId === id);

  return {
    add(text) {
      const t = now();
      load();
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
      return load().filter(e => at >= e.holdUntil).map(e => ({ ...e }));
    },
    markSynced(localId) {
      entries = load().filter(e => e.localId !== localId);
      save();
    },
    markFailed(localId) {
      const e = find(localId);
      if (e) { e.status = 'failed'; save(); }
    },
    pending() {
      return load().map(e => ({ ...e }));
    },
  };
}
