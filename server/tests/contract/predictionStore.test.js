// Needs a real MongoDB: checks the unique index, the scoring updates and the totals query.
import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import { createPredictionStore } from '../../src/live/predictionStore.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { checkPredictionStore } from '../helpers/predictionStoreRules.js';

beforeAll(startDb);
beforeEach(clearDb);
afterAll(stopDb);

describe('MongoDB prediction store', () => checkPredictionStore(() => createPredictionStore('demo')));
