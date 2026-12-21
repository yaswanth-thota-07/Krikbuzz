import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../../src/config/db.js';
import { Ball } from '../../src/models/Ball.js';
import { ChatMessage } from '../../src/models/ChatMessage.js';
import { InningsSummary } from '../../src/models/InningsSummary.js';
import { Match } from '../../src/models/Match.js';
import { MatchRun } from '../../src/models/MatchRun.js';
import { Prediction } from '../../src/models/Prediction.js';
import { PushDevice } from '../../src/models/PushDevice.js';
import { User } from '../../src/models/User.js';

let mongo;

// A real, temporary MongoDB, so indexes behave as they do in production.
export async function startDb() {
  mongo = await MongoMemoryServer.create();
  await connectDb(mongo.getUri());
}

export async function clearDb() {
  await Promise.all([User, Ball, Match, MatchRun, Prediction, ChatMessage, InningsSummary, PushDevice].map((model) => model.deleteMany({})));
}

export async function stopDb() {
  await disconnectDb();
  await mongo?.stop();
}
