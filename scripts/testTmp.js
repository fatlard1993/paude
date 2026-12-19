import { afterAll } from 'bun:test';

import { startRun } from './runFolder';

const run = startRun();

afterAll(run.end);
