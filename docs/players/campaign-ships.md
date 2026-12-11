# Campaign ship rules

*Last verified: 2026-11-22. Applies to the Spelljammer module.*

A **campaign ship** is a ship family that survives between scenario maps. Each
map holds a ship token; the family holds the versions.

## Making one

- A ship must first exist on a map. The DM right-clicks it and chooses
  **Make Campaign Ship**, then gives it a name.
- The name is the **family name** (“Jenny”); the family is not tied to one
  scenario. Every later version is “Jenny II”, “Jenny III”, … A new version keeps
  the family name; renaming is a Campaign Ship Manager action and starts a fresh
  name with no numeral.
- The DM who declares it owns it. Other DMs cannot see or edit it.
- A campaign ship is un-teamed like an ordinary ship: anyone may board or pilot
  it under the normal helm and captain rules.

## Placing one

Drag the family from the Ship Selector. On drop, choose:

- the **version** you want;
- **Full** — 100% hull and crew, all damage forgotten;
- **Latest** — the damage and crew state last recorded for that version;
- whether this placement should **become a new campaign ship** in this
  scenario.

If you answer **Yes**, the placed ship counts as a new version and can be
refitted later. If you answer **No**, it is only a copy for this map: damage
taken here is not remembered by the family.

A scenario can hold only one *new* version of the same ship at a time. If the
answer “Yes” is refused, the scenario already has a version of that ship; refit
that one first.

## Dry dock

The DM opens **Dry Dock** from the ship’s right-click menu (only for a ship that
is a campaign ship, not a plain copy). The whole table sees the window and one
person holds the editor at a time. Pressed for time, the DM takes the editor
straight away. A player who wants to refit clicks their own name to **ask** for
the editor; the current editor gets a prompt to **Pass editing right** or
**Not now** (the request stays visible as a raised hand until it is passed or the
requester clicks their own name to cancel). Only one request can be pending. The
DM can always take the editor by clicking their own name. When the dry dock
closes, the editor and any request are released; the refit draft is kept.

Every change is **autosaved as a draft** while you edit, and everyone with the dry
dock open sees it live, so a disconnect or a change of editor never loses work.
Only the DM decides what happens to the draft:

- **Approve as new version** — commit a new numbered version (the default).
- **Approve over current** — replace the current version’s design with the draft.
- **Deny** — throw the draft away; the current version stays as it was.

Nobody but the DM commits. The window can be moved and resized from either bottom
corner; each player's window size is their own. The game's left panel (including
Messages) stays available while the dry dock is open, but placing new units or
ships is paused.

The left side shows what the refit changes and what it costs. Labour, equipment
and the **500 gp per restored component box** (Hull included) are charged, and a
restocked **Ship repair kit costs 1,000 gp**; **other crew and cargo changes are
free**. Total ship mass is locked.

**End dry dock** closes the shared session and unlocks the table. Only the DM can
do this; players see “The DM ends the dry dock”. The draft stays until approved or
denied.

## Versions and the manager

A version never disappears when its scenario is deleted; its scenario name is
kept in the label.

The **Campaign Ship Manager** (lobby, DM only) lists your versions:

| Status | Meaning |
|---|---|
| Active | currently on a scenario map |
| Frozen | not on a map, but a newer version exists |
| Orphaned | not on a map and has no newer version |

You can rename the family, delete orphaned versions, and delete a frozen version
(its newer versions move up to the previous one).

If two versions ended up with the same numeral (a bug fixed on 2026-11-22), use
**Renumber** on the family: it numbers the versions 1, 2, 3 … in creation order
and updates their names on the map.

Use the ‹ › buttons or the version list in the dry dock to look at an older
version: the middle and right panels show its design read-only, and the left side
shows what changed and what it cost compared with the version before it. The first
version has nothing earlier to compare. Switch back with the same version list or
arrows.
