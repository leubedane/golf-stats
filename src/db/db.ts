import Dexie, { type EntityTable } from 'dexie';
import {
  SEED_TUNIBERG_ID,
  TUNIBERG_PCCADDIE_ID,
  loadPcCaddieSeedCourses,
  missingSeedCourses,
  seedCourses,
} from '../courses/seedCourses';
import { defaultBag } from '../domain/bag';
import { isEmptyStrategy } from '../domain/holeStrategy';
import { DEFAULT_SETTINGS } from '../domain/settings';
import type { Club, Course, CourseMap, HoleStrategy, Round, Settings } from '../domain/types';

/** Seed data still to be added by `ensureSeeded`, because it is too large to load inside a schema upgrade. */
interface PendingSeed {
  id: 'pccaddie-courses';
}

const PCCADDIE_SEED: PendingSeed = { id: 'pccaddie-courses' };

export class GolfstatDb extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  clubs!: EntityTable<Club, 'id'>;
  courses!: EntityTable<Course, 'id'>;
  rounds!: EntityTable<Round, 'id'>;
  holeStrategies!: EntityTable<HoleStrategy, 'id'>;
  courseMaps!: EntityTable<CourseMap, 'courseId'>;
  pendingSeeds!: EntityTable<PendingSeed, 'id'>;

  constructor(name = 'golfstat') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      clubs: 'id, order',
      courses: 'id, externalId, clubName',
    });
    this.version(2).stores({
      rounds: 'id, startedAt, courseId',
    });
    // Seed courses: `populate` covers new databases, the version 3 upgrade existing ones.
    this.version(3)
      .stores({})
      .upgrade((tx) => tx.table('courses').bulkPut(seedCourses()));
    // Link the seeded course to its PC CADDIE course, so a PC CADDIE import updates it.
    this.version(4)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('courses')
          .where('id')
          .equals(SEED_TUNIBERG_ID)
          .modify({ source: 'pccaddie', externalId: TUNIBERG_PCCADDIE_ID }),
      );
    // Hole Strategies live apart from Courses, so a course import (which replaces the Course) keeps them.
    this.version(5).stores({
      holeStrategies: 'id, courseId',
    });
    // Course Maps (OpenStreetMap features) also live apart from Courses, see ADR 0004.
    this.version(6).stores({
      courseMaps: 'courseId',
    });
    // The bundled PC CADDIE Courses: marked here, added once by `ensureSeeded`, so deleted ones stay deleted.
    this.version(7)
      .stores({ pendingSeeds: 'id' })
      .upgrade((tx) => tx.table('pendingSeeds').put(PCCADDIE_SEED));
    this.on('populate', async (tx) => {
      await tx.table('courses').bulkAdd(seedCourses());
      await tx.table('pendingSeeds').put(PCCADDIE_SEED);
    });
  }
}

export const db = new GolfstatDb();

/** Creates default settings and bag on first start, and adds the bundled PC CADDIE Courses once. */
export async function ensureSeeded(
  database: GolfstatDb = db,
  loadCourses: () => Promise<Course[]> = loadPcCaddieSeedCourses,
): Promise<void> {
  await database.transaction('rw', database.settings, database.clubs, async () => {
    if (!(await database.settings.get('settings'))) await database.settings.put(DEFAULT_SETTINGS);
    if ((await database.clubs.count()) === 0) await database.clubs.bulkPut(defaultBag());
  });
  if (!(await database.pendingSeeds.get(PCCADDIE_SEED.id))) return;
  // Loaded outside the transaction: awaiting anything but Dexie inside one would commit it early.
  const seed = await loadCourses();
  await database.transaction('rw', database.courses, database.pendingSeeds, async () => {
    if (!(await database.pendingSeeds.get(PCCADDIE_SEED.id))) return;
    await database.courses.bulkAdd(missingSeedCourses(seed, await database.courses.toArray()));
    await database.pendingSeeds.delete(PCCADDIE_SEED.id);
  });
}

export async function getSettings(database: GolfstatDb = db): Promise<Settings> {
  return (await database.settings.get('settings')) ?? DEFAULT_SETTINGS;
}

/** Stores a Hole Strategy, or deletes it when nothing is planned any more. */
export async function saveStrategy(strategy: HoleStrategy, database: GolfstatDb = db): Promise<void> {
  if (isEmptyStrategy(strategy)) await database.holeStrategies.delete(strategy.id);
  else await database.holeStrategies.put({ ...strategy, updatedAt: Date.now() });
}

/** Deletes a Course together with its Course Strategy and Course Map. Rounds keep their own snapshot. */
export async function deleteCourse(courseId: string, database: GolfstatDb = db): Promise<void> {
  await database.transaction('rw', database.courses, database.holeStrategies, database.courseMaps, async () => {
    await database.courses.delete(courseId);
    await database.holeStrategies.where('courseId').equals(courseId).delete();
    await database.courseMaps.delete(courseId);
  });
}
