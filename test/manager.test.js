import test from 'node:test';
import assert from 'node:assert/strict';
import { repoFrom } from '../manager/server.mjs';

test('repoFrom reads pasted GitHub links', () => {
  assert.equal(repoFrom('https://github.com/buzzjay84/school-fund-planner'), 'buzzjay84/school-fund-planner');
  assert.equal(repoFrom('https://github.com/buzzjay84/school-fund-planner/releases/latest'), 'buzzjay84/school-fund-planner');
  assert.equal(repoFrom('github.com/a/b.git'), 'a/b');
  assert.equal(repoFrom('buzzjay84/Zee-ing-Bee'), 'buzzjay84/Zee-ing-Bee');
  assert.equal(repoFrom('https://drive.google.com/file/d/abc/view'), null);
});
