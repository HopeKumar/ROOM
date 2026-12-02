import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';

let isConnected = false;

export interface IDbHealth {
  provider: 'mongodb';
  connected: boolean;
  state: string;
  dbName: string;
  host: string | null;
  readyState: number;
}

export async function connectMongoDB(): Promise<typeof mongoose> {
  const provider = (process.env.DATABASE_PROVIDER || 'mongodb').toLowerCase();
  const strictDb = process.env.STRICT_DB === 'true' || process.env.NODE_ENV === 'production';
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'room_production';

  if (provider !== 'mongodb' && strictDb) {
    throw new Error(
      `FATAL CONFIGURATION ERROR: DATABASE_PROVIDER is set to "${provider}". ROOM requires DATABASE_PROVIDER=mongodb as the single source of truth.`
    );
  }

  if (!uri) {
    throw new Error(
      'FATAL CONFIGURATION ERROR: MONGODB_URI environment variable is required to start the ROOM server.'
    );
  }

  try {
    mongoose.set('strictQuery', true);
    const conn = await mongoose.connect(uri, {
      dbName,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });

    isConnected = true;
    console.log(`✅ [MongoDB] Successfully connected to database: ${dbName} at ${mongoose.connection.host}`);

    mongoose.connection.on('disconnected', () => {
      isConnected = false;
      console.warn('⚠️ [MongoDB] Disconnected from server.');
    });

    mongoose.connection.on('error', (err) => {
      isConnected = false;
      console.error('❌ [MongoDB] Runtime error:', err);
    });

    return conn;
  } catch (err: any) {
    isConnected = false;
    const msg = `❌ [MongoDB] Connection failure: ${err?.message || err}`;
    console.error(msg);
    throw new Error(msg);
  }
}

export function isMongoConnected(): boolean {
  return isConnected || mongoose.connection.readyState === 1;
}

export function getDatabaseHealth(firestoreAdminDb?: any): IDbHealth {
  const readyState = mongoose.connection.readyState;
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const state = states[readyState] || 'unknown';
  const connected = readyState === 1;

  return {
    provider: 'mongodb',
    connected,
    state,
    dbName: mongoose.connection.name || process.env.MONGODB_DB_NAME || 'room_production',
    host: connected ? mongoose.connection.host : null,
    readyState,
  };
}

export async function disconnectMongoDB(): Promise<void> {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      isConnected = false;
      console.log('🔌 [MongoDB] Connection closed gracefully.');
    }
  } catch (err) {
    console.error('❌ [MongoDB] Error closing connection:', err);
  }
}

export { connectMongoDB as connectToMongoDB, disconnectMongoDB as disconnectFromMongoDB };
