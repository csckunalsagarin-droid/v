import { Collection, Db, Document, MongoClient } from 'mongodb';
import { isRealEnvValue, SetupRequiredError } from '../config/env.ts';

let client: MongoClient | null = null;
let db: Db | null = null;
let indexesEnsured = false;

export function sanitizeMongoDocument<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMongoDocument(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        throw new Error(`Invalid field name "${key}": operator or dot notation is prohibited.`);
      }
      clean[key] = sanitizeMongoDocument(val);
    }
    return clean as T;
  }
  return value;
}

export async function getMongoDb(): Promise<Db> {
  if (!isRealEnvValue(process.env.MONGODB_URI)) {
    throw new SetupRequiredError(
      'MongoDB Atlas',
      'Setup Required — MongoDB Atlas (MONGODB_URI) is not configured.'
    );
  }
  if (!client) {
    client = new MongoClient(process.env.MONGODB_URI.trim(), {
      maxPoolSize: 20, // Safe within M0 100-connection limit
      serverSelectionTimeoutMS: 6000,
    });
    await client.connect();
  }
  if (!db) {
    const dbName = isRealEnvValue(process.env.MONGODB_DB_NAME)
      ? process.env.MONGODB_DB_NAME.trim()
      : 'varkyro';
    db = client.db(dbName);
  }
  if (!indexesEnsured) {
    await Promise.all([
      db.collection('ai_model_metadata').createIndex({ listingId: 1 }, { unique: true }),
      db.collection('dataset_metadata').createIndex({ listingId: 1 }, { unique: true }),
      db.collection('software_manifests').createIndex({ listingId: 1 }, { unique: true }),
      db.collection('verification_reports').createIndex({ listingId: 1, checkedAt: -1 }),
    ]);
    indexesEnsured = true;
  }
  return db;
}

export async function getMongoCollection<T extends Document = Document>(
  name: 'ai_model_metadata' | 'dataset_metadata' | 'software_manifests' | 'verification_reports'
): Promise<Collection<T>> {
  const database = await getMongoDb();
  return database.collection<T>(name);
}

export async function testMongoConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  if (!isRealEnvValue(process.env.MONGODB_URI)) {
    return {
      configured: false,
      connected: false,
      message: 'Setup Required — Set MONGODB_URI (and optional MONGODB_DB_NAME) in server environment.',
    };
  }
  try {
    const database = await getMongoDb();
    await database.command({ ping: 1 });
    return {
      configured: true,
      connected: true,
      message: `Connected to MongoDB Atlas database "${database.databaseName}".`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      configured: true,
      connected: false,
      message: `Connection failed: ${msg}`,
    };
  }
}
