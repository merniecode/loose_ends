# Loose Ends: design

Date: 2026-12-02 · Status: approved by Mernie 2026-12-02 (with review comments folded in)

## Why

Small work tasks and things to raise with the team pop into Mernie's head at
random moments. Writing them down today costs enough focus that they either get
lost or derail what Mernie was doing. Loose Ends makes capture take a few
seconds, then quietly sorts, merges and ranks what was captured, so Mernie can
see where things stand and walk into team meetings with a ready agenda.

## Goals

1. Capture a thought in a few seconds, on phone or computer.
2. Sort each thought into a type (Task or Discuss to start) and a priority
   (High, Medium, Low), guessed from the wording and easy to change.
3. Things mentioned again rise; things never mentioned again fade into a
   "maybe drop?" pile.
4. One tap shows open Discuss items by priority; one tap builds a meeting agenda.
5. Team answers to Discuss items are recorded and searchable.
6. Everything lives in Notion, separate from Scatterbrain, and survives a move
   to another workspace by reconnecting only.

## Non-goals (for now)

- Keyboard shortcut for capture from anywhere (e.g. Ctrl+Shift+Space). Possible
  later through the Claude desktop app's install-as-app feature.
- Sharing the app with teammates or multiple users.
- Calendar or reminder notifications.

## Anti-goals (would make it a failure even if it "works")

- Capture that makes Mernie wait or answer questions before moving on.
- Playful or busy visuals. (It should still be visually interesting and a
  little intriguing: calm, with character. The exact look is picked from a
  page of options before the screens are built.)
- The app deleting anything in Notion or changing Notion structure on its own.
  Claude, working in chat, does build and restructure Notion as needed:
  propose the change, get Mernie's OK, make it, log it in the Change Log.
- Passwords or keys stored in the page or the repository.

## Approaches considered

| Approach | Tradeoff | Verdict |
|---|---|---|
| **A. Claude artifact that uses Mernie's own Notion connector** (the artifact's `mcp` capability) | No keys anywhere; the page can only call the Notion actions it lists; works wherever Mernie is signed in to Claude. Each save takes a couple of seconds, so it runs in the background. | **Chosen** |
| B. Artifact keeps its own storage, with Notion as an occasional export | Faster, but Notion stops being the real record, which contradicts decision 6. | Rejected |
| C. Page talks to the Notion API with a Notion key | The key would sit in the page where it could leak. Breaks the "never commit keys" rule. | Rejected |

## Decisions made together

1. **Instant capture.** Enter clears the box at once. Sorting and saving to
   Notion happen in the background, with a small "syncing" dot until done.
2. **Merge repeats with Undo.** If a new thought is the *same* item as an open
   one (not merely related), it merges: Mentions +1, Last mentioned = today,
   the new wording is added under the old in "What I said", and a note shows
   "Added to: <item> (Undo)" for a few seconds.
3. **Fading by growing half-life.** Fade date = Last mentioned + starting days ×
   Mentions, capped at 60 days. Starting days: Low 7, Medium 14, High 21.
   Checked whenever the app opens; past-date items get Status = Fading.
   Items with a Due date never fade before it. Discuss items never fade.
4. **Agenda format.** Numbered, highest priority first; each item shows its
   priority, how many times it was raised, and a "Decision needed:" line.
   Plain text that pastes cleanly into email, Slack or Notion.
5. **Name:** Loose Ends.

## How it works

### Notion structure (created only after Mernie's OK, logged in Change Log)

A new top-level page **Loose Ends** holding two databases.

**Loose Ends items**

| Property | Notion type | Notes |
|---|---|---|
| Task | Title | Short, cleaned-up title Claude writes |
| What I said | Text | Original words, each mention on its own dated line |
| Type | Select | Task, Discuss (more can be added later) |
| Priority | Select | High, Medium, Low |
| Mentions | Number | Starts at 1 |
| Last mentioned | Date | |
| Status | Select | To do, Done, Fading (Task); Open, Answered (Discuss) |
| Due | Date | Only when Mernie's words give a time |
| Team answer | Text | Filled when a Discuss item is closed |
| Created time | Created time | Filled by Notion automatically |
| Created by | Created by | Filled by Notion automatically |

**Change Log**: Change (title), Date, Reason, Approved by, Created time,
Created by.

**Standing rule:** every Notion database Claude creates gets Created time
and Created by properties, as an audit trail.

### Capture flow

1. Mernie types and presses Enter (or taps Save). The thought appears at once
   under "Just captured" with a syncing dot. It is also kept in this device's
   browser storage so it survives a closed tab or lost signal.
2. A short Undo window (about 5 seconds) passes before anything is sent, so
   Undo never needs to delete from Notion.
3. Claude (through the artifact's `sample` capability) receives the thought plus
   the titles of open items and returns: type, priority, title, due date if
   any, and the id of a matching open item if it is the same thing.
4. New item: create a page in the database. Match: update that page as in
   decision 2. A Fading item that is mentioned again goes back to To do.
5. The dot disappears once Notion confirms. On failure the item stays queued
   and retries next time the app opens.

### Other screens

- **Discuss**: open Discuss items, by priority then mentions. Each has a Close
  button that opens an optional "Team answer" box and sets Status = Answered.
- **Make agenda**: builds the agenda text (decision 4) with a Copy button.
- **Tasks**: open tasks by priority, with Done; plus the "maybe drop?" pile
  with Keep (resets Last mentioned) and Drop.
- **Answers**: search box over answered Discuss items and their team answers.
- Tapping an item's Type or Priority label changes it.

### Notion access and safety

The page declares only these Notion connector tools: search, fetch, query,
create pages, update page. No delete tools and no structure-changing tools.
The app finds its database by searching for the "Loose Ends items"
database (inside the "Loose Ends" page), then remembers it on that device. Queries use Notion's "rows" mode, which avoids
the plan-limited SQL mode.

### Moving workspaces

Reconnect Notion in Claude's settings to the new workspace, then ask Claude to
create the same structure there (with OK and Change Log). The app finds the new
page by name; nothing is rebuilt.

## Calls left to the builder (Claude's own, Mernie can overrule)

- **Priority on merge** rises one level at the 3rd mention and again at the
  5th, and never drops because of a merge.
- **Drop** in the "maybe drop?" pile sets Status = Done, since the agreed
  Status list has no Dropped value. A "Dropped" value can be proposed later.
- **Code layout:** one HTML file for the artifact; the sorting, merging,
  fading and agenda rules kept as small separate functions with automated
  tests; screenshots taken with a test browser using pretend Notion data.
