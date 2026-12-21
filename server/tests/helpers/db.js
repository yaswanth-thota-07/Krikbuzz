import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../../src/config/db.js';
import { User } from '../../src/models/User.js';

let mongo;

// A real, temporary MongoDB, so indexes behave as they do in production.
export async function startDb() {
  mongo = await MongoMemoryServer.create();
  await connectDb(mongo.getUri());
}

export async function clearDb() {
  await User.deleteMany({});
}

export async function stopDb() {
  await disconnectDb();
  await mongo?.stop();
}
