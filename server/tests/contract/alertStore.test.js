// Needs a real MongoDB.
import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import { createAlertStore } from '../../src/live/alertStore.js';
import { checkAlertStore } from '../helpers/alertStoreRules.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';

beforeAll(startDb);
beforeEach(clearDb);
afterAll(stopDb);

describe('MongoDB alert store', () => checkAlertStore(() => createAlertStore('demo')));
