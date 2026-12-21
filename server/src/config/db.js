import mongoose from 'mongoose';
import { Ball } from '../models/Ball.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { InningsSummary } from '../models/InningsSummary.js';
import { MatchRun } from '../models/MatchRun.js';
import { Prediction } from '../models/Prediction.js';
import { PushDevice } from '../models/PushDevice.js';
import { User } from '../models/User.js';

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // Wait for the unique indexes: they block duplicate emails, balls and predictions.
  const models = [User, Ball, MatchRun, Prediction, ChatMessage, InningsSummary, PushDevice];
  await Promise.all(models.map((model) => model.init()));
  console.log('MongoDB connected');
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
