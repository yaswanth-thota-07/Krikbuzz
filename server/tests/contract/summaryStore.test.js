// Needs a real MongoDB.
import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import { createSummaryStore } from '../../src/live/summaryStore.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { checkSummaryStore } from '../helpers/summaryStoreRules.js';

beforeAll(startDb);
beforeEach(clearDb);
afterAll(stopDb);

describe('MongoDB summary store', () => checkSummaryStore(() => createSummaryStore('demo')));
