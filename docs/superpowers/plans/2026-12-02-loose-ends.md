# Loose Ends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Claude artifact that captures a thought in seconds and keeps it, sorted, merged and ranked, in Mernie's Notion.

**Architecture:** A small multi-file artifact: `index.html` for the screens, plus plain JavaScript modules. The rules (fading, merging, agenda, sorting) are pure functions with no browser or Notion access, so they are tested with Node's built-in test runner. Notion is reached only through the artifact's `mcp` capability (Mernie's own connector) and sorting through the `sample` capability; both sit behind thin adapters that the screenshot tests replace with fakes.

**Tech Stack:** HTML, CSS, JavaScript ES modules, no build step and no npm dependencies. Tests: `node --test` (Node 22). Screenshots: the preinstalled Playwright + Chromium.

**Spec:** `docs/superpowers/specs/2026-12-02-loose-ends-design.md`

## Global Constraints

- Notion tools the page may declare: search, fetch, query-data-sources, create-pages, update-page. Never a delete tool or a structure-changing tool.
- Notion queries use `"mode": "rows"`, never SQL mode (plan-limited).
- Fading: starting days Low 7, Medium 14, High 21; fade after `start × Mentions` days of silence, capped at 60. Due-dated items never fade before Due. Discuss items never fade.
- Priority on merge rises one level at the 3rd mention and again at the 5th; a merge never lowers it.
- Undo window: 5 seconds before anything is sent to Notion.
- Status values: Task → To do, Done, Fading. Discuss → Open, Answered.
- Type values: Task, Discuss, held in one list (`TYPES`) so more can be added.
- Values from Notion, Claude or the user are set with `textContent`, never as HTML.
- No keys, tokens or passwords anywhere in the repository or the page.
- Every Notion database Claude creates has Created time and Created by. Every structure change is proposed, OK'd by Mernie, then logged in the Change Log.
- Every pull request: what changed, how to test (what to click, what to see), how to merge, screenshots for visual changes. Never push to main.

## Review Focus

1. **Tab closed or signal lost before syncing** → the thought must still be there next time the app opens and sync then. (Task 3 test `queue survives reload`.)
2. **Claude's sorting fails or returns junk** → save anyway as Task, Medium, title = the first 80 characters of what was typed. (Task 2 test `parse falls back on bad reply`.)
3. **Claude names a match id that isn't an open item** → treat as new, never update an unrelated page. (Task 2 test `unknown match id is ignored`.)
4. **Notion page missing** (new workspace, renamed page) → a clear "Loose Ends isn't set up in this Notion yet" screen, captures stay queued. (Task 5 test `missing home reports not_set_up`.)
5. **Text with `<`, quotes, emoji or many lines** → shown and saved exactly as typed. (Task 1 test `mergeWords keeps text exactly`; Task 6 screenshot with `<b>hi</b> "quoted" 🎉`.)

## File structure

| File | Responsibility |
|---|---|
| `app/index.html` | Page, styles, screens, wiring |
| `app/rules.js` | Pure rules: fading, merging, priority, sorting, agenda text, answer search |
| `app/classify.js` | Builds the request to Claude and checks its reply |
| `app/queue.js` | Device-local queue with Undo window and retry |
| `app/notion.js` | Notion adapter: find home, read items, create, update; Notion ⇄ item mapping |
| `tests/*.test.mjs` | Node tests, one per module |
| `tests/screens.mjs` | Opens `app/index.html` with fake Notion and Claude, saves screenshots to `docs/screenshots/` |

Item shape used everywhere (plain object):
`{ id, title, said, type, priority, mentions, lastMentioned, status, due, teamAnswer, createdTime }` — dates as `YYYY-MM-DD` strings in Mernie's local time zone; `id` is the Notion page id (or a local id while queued).

---

### Task 1: Rules (pull request A)

**Files:** Create `app/rules.js`, `tests/rules.test.mjs`, `package.json` (only `{"type":"module","scripts":{"test":"node --test tests/"}}`).

**Interfaces — Produces:**
- `TYPES = ['Task','Discuss']`, `PRIORITIES = ['High','Medium','Low']`
- `fadeDate(item) -> string|null` (null for Discuss)
- `shouldFade(item, today: string) -> boolean`
- `applyFading(items, today) -> Array<{id, status:'Fading'}>` (only changes)
- `mergeInto(item, words: string, today) -> item` (Mentions +1, lastMentioned, said appended as `\n[YYYY-MM-DD] words`, priority bump, Fading → To do)
- `bumpPriority(priority, mentions) -> priority`
- `sortOpen(items) -> items` (priority, then mentions desc, then lastMentioned desc)
- `agendaText(items, dateLabel: string, decisions: Record<id,string>) -> string`
- `searchAnswers(items, query) -> items` (case-insensitive over title, said, teamAnswer; Status Answered only)

- [ ] **Step 1: Write failing tests** in `tests/rules.test.mjs`:
  - Low, 1 mention, last mentioned 2026-12-01 → `fadeDate` 2026-12-08; Medium ×3 → +42 days; High ×4 → +60 (cap).
  - `shouldFade` false on the fade date, true the day after; false when `due` is later than today; false for Discuss.
  - `bumpPriority('Low',3)==='Medium'`, `('Medium',5)==='High'`, `('High',3)==='High'`, `('Medium',2)==='Medium'`.
  - `mergeInto` on a Fading item returns status `To do`, mentions +1, `said` ends with `\n[2026-12-02] ugh, still the invoice`.
  - `mergeWords keeps text exactly`: words `<b>hi</b> "quoted" 🎉\nline2` appear unchanged in `said`.
  - `agendaText` for two Discuss items gives exactly:
    ```
    Team agenda (Dec 3)
    1. Switch to the new vendor? [High, raised 3x]
       Decision needed: yes or no, and who owns it
    2. Move standup to 9:30 [Medium]
       Decision needed: new time
    ```
    (`raised Nx` only when mentions > 1; a missing decision line is omitted.)
  - `searchAnswers` finds "vendor" in a team answer, ignores Open items.
- [ ] **Step 2:** `npm test` → fails (module missing).
- [ ] **Step 3:** Implement `app/rules.js`. Date math on `YYYY-MM-DD` strings via UTC `Date` to avoid time-zone shifts.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `feat: fading, merging and agenda rules`.

### Task 2: Sorting request and reply check

**Files:** Create `app/classify.js`, `tests/classify.test.mjs`.

**Interfaces — Consumes:** `TYPES`, `PRIORITIES`. **Produces:**
- `buildPrompt(text, openItems: Array<{id,title,type}>, today) -> string` — asks for JSON only: `{type, priority, title, due|null, matchId|null}`, explains "match only when it is the same item, not merely related", gives today's date for due dates.
- `parseReply(raw: unknown, text, openIds: Set<string>) -> {type, priority, title, due, matchId}`
- `fallback(text) -> {type:'Task', priority:'Medium', title:text.slice(0,80), due:null, matchId:null}`
- `buildAgendaPrompt(items) -> string` and `parseAgendaReply(raw, ids: Set<string>) -> Record<id,string>` — one short "Decision needed" line per Discuss item, written when Make agenda is pressed (nothing is stored in Notion); unknown ids and non-strings dropped.

- [ ] **Step 1: Failing tests:** valid reply passes through; `parse falls back on bad reply` (null, a string, `{type:'Idea'}`) → `fallback(text)`; bad priority alone → `Medium`; `unknown match id is ignored` → `matchId:null`; `due` not `YYYY-MM-DD` → null; title longer than 120 chars is trimmed; `parseAgendaReply` drops unknown ids and returns `{}` for junk.
- [ ] **Step 2:** run, expect fail. **Step 3:** implement. **Step 4:** run, expect pass.
- [ ] **Step 5:** Commit `feat: build and check sorting requests`.

### Task 3: Capture queue

**Files:** Create `app/queue.js`, `tests/queue.test.mjs`.

**Interfaces — Produces:** `createQueue({storage, now, undoMs=5000})` returning
`{ add(text) -> entry, undo(localId) -> boolean, ready(now) -> entries past the undo window, markSynced(localId), markFailed(localId), pending() -> entries }`.
`storage` is anything with `getItem/setItem` (tests pass a Map-backed fake); every read/write is wrapped in try/catch and works in memory if storage throws.

- [ ] **Step 1: Failing tests:** add then `undo` within 5 s removes it; `ready` excludes entries younger than 5 s; `queue survives reload` (new queue on the same storage sees pending entries); failed entries stay pending; storage that throws still works in memory.
- [ ] **Steps 2–4:** fail, implement, pass.
- [ ] **Step 5:** Commit `feat: device-local capture queue with undo`.

### Task 4: Notion mapping and adapter

**Files:** Create `app/notion.js`, `tests/notion.test.mjs`.

**Interfaces — Consumes:** item shape. **Produces:**
- `toProps(item) -> object` and `fromRow(row) -> item` (property names exactly as in the spec table; dates as `date:<Name>:start`)
- `createNotion(call)` where `call(tool, args) -> Promise<payload>`, returning `{ findHome() -> {dataSourceUrl}|{error:'not_set_up'}, listOpen(), listAnswered(), create(item), update(id, changes) }`

- [ ] **Step 0:** In the Claude session, read the current input schemas of `notion-search`, `notion-fetch`, `notion-query-data-sources`, `notion-create-pages`, `notion-update-page`, and make one safe read call to learn the `rows` result shape. Record argument names in a comment at the top of `notion.js`. Never guess.
- [ ] **Step 1: Failing tests** with a fake `call`: `toProps`/`fromRow` round-trip an item; `missing home reports not_set_up` when search finds no "Loose Ends" page; `listOpen` sends `mode:'rows'` and a Status filter; no call ever names a tool outside the allowed five.
- [ ] **Steps 2–4:** fail, implement, pass.
- [ ] **Step 5:** Commit `feat: Notion adapter`. **Open pull request A** (Tasks 1–4) with test output in the description.

### Task 5: Pick the look (Mernie decides)

- [ ] **Step 1:** Publish a throwaway page with 3–4 calm-but-intriguing looks of the main screen (same content, different type, color, spacing and one quiet signature detail each), light and dark.
- [ ] **Step 2:** Mernie picks one (or mixes). Record the choice as CSS tokens in the design doc.

### Task 6: Screens (pull request B)

**Files:** Create `app/index.html`, `tests/screens.mjs`, `docs/screenshots/*.png`.

**Interfaces — Consumes:** everything above; `claude.use('mcp')`, `claude.use('sample')` (null → show "Open this in Claude to connect Notion" and keep capturing to the queue).

- [ ] **Step 1:** Main screen per spec sketch: auto-focused box, Enter saves, "Just captured" list with syncing dot and tappable Type/Priority labels, "Added to: <title> (Undo)" note, buttons Discuss / Make agenda / Tasks / Answers.
- [ ] **Step 2:** Views: Discuss (Close → optional Team answer → Answered), Make agenda (Copy button), Tasks (Done; "maybe drop?" pile with Keep/Drop, Drop = Done), Answers (search).
- [ ] **Step 3:** On open: `findHome` → `listOpen` → `applyFading` → `update` each change → flush `queue.ready()`.
- [ ] **Step 4:** `tests/screens.mjs` loads the page with fake `claude.use` and captures phone (390 px) and desktop (1280 px) screenshots of: main screen, after capture with merge note, Discuss, agenda, Tasks with fading pile, Answers, not-set-up screen, and the special-characters item. Run: `node tests/screens.mjs` → 16 PNGs written, no console errors.
- [ ] **Step 5:** Commit; **open pull request B** with the screenshots embedded.

### Task 7: Build the Notion side (Claude in chat, after Mernie's OK)

- [ ] **Step 1:** Show Mernie the exact page, databases and properties (spec table, including Created time and Created by); wait for OK.
- [ ] **Step 2:** Create the "Loose Ends" top-level page, the items database and the Change Log; add one Change Log row per structure change.
- [ ] **Step 3:** Fetch both databases and confirm every property name and option matches the spec.

### Task 8: Publish and prove it end to end (pull request C)

- [ ] **Step 1:** Publish `app/` as an artifact with `capabilities: {mcp: {servers: [{server: 'Notion', tools: [the five]}]}, sample: {}}`.
- [ ] **Step 2:** With Mernie: capture "test: chase vendor invoice", then "test: still need to chase the vendor invoice"; confirm in Notion one row with Mentions 2. Close a test Discuss item with an answer and find it in Answers. Screenshot each.
- [ ] **Step 3:** Mark the test rows Done (no deletes). Add the artifact link and setup steps to `README.md`; **open pull request C**.
