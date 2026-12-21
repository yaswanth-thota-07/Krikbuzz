// Needs a real MongoDB.
import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import { createChatStore } from '../../src/live/chatStore.js';
import { checkChatStore } from '../helpers/chatStoreRules.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';

beforeAll(startDb);
beforeEach(clearDb);
afterAll(stopDb);

describe('MongoDB chat store', () => checkChatStore(() => createChatStore('demo')));
