# 6. Bundled PC CADDIE Seed Courses

## Status

Accepted (2026-11-29)

## Context

Importing Courses club by club from PC CADDIE needs a connection and the club's id. The golfer has a dump of 1,075 PC CADDIE courses (`data/courses.json`, 6 MB) and wants them available as soon as the app starts. The dump carries every Tee for women and men; the golfer only plays the men's Schwarz, Weiß and Gelb Tees.

## Decision

- `scripts/clean-courses.mjs` turns the dump into `src/courses/pcCaddieCourses.json`: only men's Tees named Schwarz, Weiß or Gelb are kept, and the 28 Courses left without a Tee (e.g. Tees named A–G or by number) are dropped. Re-run it when the dump changes; the raw dump stays in `data/` as its source.
- The JSON ships with the app as a lazily imported chunk (1.5 MB, 170 KB gzipped). The service worker precaches it, so seeding works offline.
- Schema version 7 adds a `pendingSeeds` table. Its upgrade (and `populate` for new databases) marks the PC CADDIE seed as pending; `ensureSeeded` then loads the chunk and adds the Courses once, and removes the mark. The data is loaded outside the schema upgrade, because a Dexie transaction commits as soon as it awaits anything else.
- A seed Course is skipped when a Course with its id or its PC CADDIE course id is already stored, so earlier imports and the hand-made Tuniberg seed are kept. Seeding happens once: a Course the golfer deletes does not come back.
- `pendingSeeds` is bookkeeping, not golfer data, so it is not in backups and `BACKUP_VERSION` stays 6.

## Consequences

- Seed Courses carry PC CADDIE course ids, so importing their club later updates them in place.
- A newer dump reaches existing installations only through a new pending mark, i.e. a new schema version.
- Women's Tees, and the other men's Tees, are not available for seed Courses until the club is imported from PC CADDIE.
