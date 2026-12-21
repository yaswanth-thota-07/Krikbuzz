import mongoose from 'mongoose';
import { User } from '../models/User.js';

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // Wait for the unique email index, so duplicates are blocked from the first request.
  await User.init();
  console.log('MongoDB connected');
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
