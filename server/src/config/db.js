import mongoose from 'mongoose';

export async function connectDb(uri) {
  if (!uri) {
    console.warn('MONGODB_URI is not set: starting without a database');
    return;
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  console.log('MongoDB connected');
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
