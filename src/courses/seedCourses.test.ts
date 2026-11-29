import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { GolfstatDb, deleteCourse, ensureSeeded } from '../db/db';
import { coursePar, validateCourse } from '../domain/course';
import type { Course } from '../domain/types';
import { loadPcCaddieSeedCourses, missingSeedCourses, seedCourses } from './seedCourses';

describe('seed courses', () => {
  it('are valid Courses', () => {
    for (const course of seedCourses()) expect(validateCourse(course)).toEqual([]);
  });

  it('carry the Tuniberg scorecard', () => {
    const [tuniberg] = seedCourses();
    expect(tuniberg.tees).toHaveLength(10);
    const white = tuniberg.tees.find((t) => t.id === 'tuniberg-weiss-male')!;
    expect([white.courseRating, white.slope, coursePar(white)]).toEqual([72.7, 128, 72]);
    expect(white.holes[15]).toEqual({ number: 16, par: 4, strokeIndex: 1, lengthM: 384 });
  });

  it('are added to a new database', async () => {
    const database = new GolfstatDb('seed-new');
    expect((await database.courses.toArray()).map((c) => c.id)).toEqual(['seed-gc-tuniberg']);
  });

  it('are added to an existing version 2 database, keeping its courses', async () => {
    const v2 = new Dexie('seed-upgrade');
    v2.version(1).stores({ settings: 'id', clubs: 'id, order', courses: 'id, externalId, clubName' });
    v2.version(2).stores({ rounds: 'id, startedAt, courseId' });
    await v2.table('courses').put({ id: 'mine', clubName: 'GC Mine', tees: [] });
    v2.close();

    const database = new GolfstatDb('seed-upgrade');
    expect((await database.courses.toArray()).map((c) => c.id).sort()).toEqual(['mine', 'seed-gc-tuniberg']);
  });

  it('link a course seeded before version 4 to PC CADDIE', async () => {
    const v3 = new Dexie('seed-link');
    v3.version(1).stores({ settings: 'id', clubs: 'id, order', courses: 'id, externalId, clubName' });
    v3.version(2).stores({ rounds: 'id, startedAt, courseId' });
    v3.version(3).stores({});
    const [seeded] = seedCourses();
    await v3.table('courses').put({ ...seeded, source: 'manual', externalId: undefined });
    v3.close();

    const course = await new GolfstatDb('seed-link').courses.get('seed-gc-tuniberg');
    expect([course?.source, course?.externalId]).toEqual(['pccaddie', '7743.1.1']);
  });
});

describe('PC CADDIE seed courses', () => {
  const course = (id: string, externalId: string): Course => ({
    id,
    clubName: 'GC Test',
    courseName: '',
    city: '',
    country: '',
    source: 'pccaddie',
    externalId,
    tees: [],
    updatedAt: 0,
  });
  const seed = [course('a', '1.1.1'), course('b', '1.1.2')];

  it('are valid Courses with only the Schwarz, Weiß and Gelb Tees for men', async () => {
    const courses = await loadPcCaddieSeedCourses();
    expect(courses.length).toBeGreaterThan(1000);
    for (const c of courses) {
      expect(validateCourse(c)).toEqual([]);
      for (const tee of c.tees) {
        expect(tee.gender).toBe('male');
        expect(['Schwarz', 'Weiß', 'Gelb']).toContain(tee.name);
      }
    }
  });

  it('leave out a Course already stored under the same id or PC CADDIE course id', () => {
    expect(missingSeedCourses(seed, [course('a', 'x')])).toEqual([seed[1]]);
    expect(missingSeedCourses(seed, [course('mine', '1.1.2')])).toEqual([seed[0]]);
    expect(missingSeedCourses(seed, [{ ...course('mine', '1.1.2'), source: 'api' }])).toEqual(seed);
  });

  it('are added to a new database once, so a deleted one stays deleted', async () => {
    const database = new GolfstatDb('pccaddie-seed-new');
    await ensureSeeded(database, async () => seed);
    expect((await database.courses.toArray()).map((c) => c.id).sort()).toEqual(['a', 'b', 'seed-gc-tuniberg']);

    await deleteCourse('a', database);
    await ensureSeeded(database, async () => seed);
    expect((await database.courses.toArray()).map((c) => c.id).sort()).toEqual(['b', 'seed-gc-tuniberg']);
  });

  it('do not replace the seeded Tuniberg course', async () => {
    const database = new GolfstatDb('pccaddie-seed-tuniberg');
    await ensureSeeded(database);
    const tuniberg = await database.courses.where('externalId').equals('7743.1.1').toArray();
    expect(tuniberg.map((c) => c.id)).toEqual(['seed-gc-tuniberg']);
  });

  it('are added to an existing version 6 database, keeping its courses', async () => {
    const v6 = new Dexie('pccaddie-seed-upgrade');
    v6.version(1).stores({ settings: 'id', clubs: 'id, order', courses: 'id, externalId, clubName' });
    v6.version(2).stores({ rounds: 'id, startedAt, courseId' });
    v6.version(5).stores({ holeStrategies: 'id, courseId' });
    v6.version(6).stores({ courseMaps: 'courseId' });
    await v6.table('courses').put(course('mine', '1.1.1'));
    v6.close();

    const database = new GolfstatDb('pccaddie-seed-upgrade');
    await ensureSeeded(database, async () => seed);
    expect((await database.courses.toArray()).map((c) => c.id).sort()).toEqual(['b', 'mine']);
  });
});
