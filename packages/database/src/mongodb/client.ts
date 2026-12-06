import { MongoClient, type Db, type MongoClientOptions, type ClientSession } from 'mongodb';

export type MongoConfig = {
  uri: string;
  database: string;
  maxPoolSize?: number;
  serverSelectionTimeoutMS?: number;
  connectTimeoutMS?: number;
};

const globalState = globalThis as typeof globalThis & {
  __skhMongo?: { client: MongoClient; db?: Db; configKey: string };
};

function configFromEnv(): MongoConfig {
  const uri = process.env.MONGODB_URI ?? process.env.MongoURI;
  if (!uri) throw new Error('MONGODB_URI (or legacy MongoURI) is required for MongoDB access');
  const database = process.env.MONGODB_DATABASE ?? 'sipsara_knowledge_hub';
  return {
    uri,
    database,
    maxPoolSize: Number(process.env.MONGODB_MAX_POOL_SIZE ?? 20),
    serverSelectionTimeoutMS: Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS ?? 5000),
    connectTimeoutMS: Number(process.env.MONGODB_CONNECT_TIMEOUT_MS ?? 5000),
  };
}

export function mongoConfig(): MongoConfig {
  return configFromEnv();
}

export function mongoClient(config = configFromEnv()): MongoClient {
  const configKey = `${config.uri}|${config.database}`;
  if (globalState.__skhMongo?.configKey === configKey) return globalState.__skhMongo.client;
  const options: MongoClientOptions = {
    maxPoolSize: config.maxPoolSize,
    serverSelectionTimeoutMS: config.serverSelectionTimeoutMS,
    connectTimeoutMS: config.connectTimeoutMS,
  };
  const client = new MongoClient(config.uri, options);
  globalState.__skhMongo = { client, configKey };
  return client;
}

export async function mongoDb(config = configFromEnv()): Promise<Db> {
  const client = mongoClient(config);
  await client.connect();
  return client.db(config.database);
}

export async function checkMongoHealth(config = configFromEnv()): Promise<{ ok: true; database: string }> {
  const db = await mongoDb(config);
  await db.command({ ping: 1 });
  return { ok: true, database: db.databaseName };
}

export async function withMongoTransaction<T>(work: (session: ClientSession) => Promise<T>, config = configFromEnv()): Promise<T> {
  const client = mongoClient(config);
  await client.connect();
  return client.withSession((session) => session.withTransaction(() => work(session)));
}

export async function closeMongo(): Promise<void> {
  const state = globalState.__skhMongo;
  if (state) {
    await state.client.close();
    delete globalState.__skhMongo;
  }
}
