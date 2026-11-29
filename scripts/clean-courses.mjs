// Builds the bundled seed courses from a PC CADDIE course dump (data/courses.json).
// Keeps only the men's Schwarz, Weiß and Gelb Tees; Courses left without a Tee are dropped.
// Usage: node scripts/clean-courses.mjs [input] [output]
import { readFileSync, writeFileSync } from 'node:fs';

const KEPT_TEES = new Set(['Schwarz', 'Weiß', 'Gelb']);
const input = process.argv[2] ?? 'data/courses.json';
const output = process.argv[3] ?? 'src/courses/pcCaddieCourses.json';

const dump = JSON.parse(readFileSync(input, 'utf8'));
const courses = (Array.isArray(dump) ? dump : dump.courses)
  .map((course) => ({ ...course, tees: course.tees.filter((t) => t.gender === 'male' && KEPT_TEES.has(t.name)) }))
  .filter((course) => course.tees.length > 0)
  .sort((a, b) => a.clubName.localeCompare(b.clubName) || a.courseName.localeCompare(b.courseName));

// One Course per line: small file, readable diffs.
writeFileSync(output, `[\n${courses.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`);
const tees = courses.reduce((n, c) => n + c.tees.length, 0);
console.log(`${courses.length} Courses, ${tees} Tees written to ${output}`);
