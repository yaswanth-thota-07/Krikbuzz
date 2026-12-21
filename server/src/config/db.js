import mongoose from 'mongoose';
import { Ball } from '../models/Ball.js';
import { MatchRun } from '../models/MatchRun.js';
import { User } from '../models/User.js';

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // Wait for the unique indexes: they block duplicate emails and duplicate balls.
  await Promise.all([User.init(), Ball.init(), MatchRun.init()]);
  console.log('MongoDB connected');
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
