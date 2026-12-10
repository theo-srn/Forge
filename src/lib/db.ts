// Accès minimal à IndexedDB : quatre collections indexées par `id`,
// plus un magasin clé-valeur pour les réglages et l'état en cours.
import type { BodyWeight, Exercise, RestTimer, Settings, Template, Workout } from './types';

const DB_NAME = 'forge';
const DB_VERSION = 1;
const COLLECTIONS = ['exercises', 'workouts', 'bodyweights', 'templates'] as const;
const KV = 'kv';

export type CollectionName = (typeof COLLECTIONS)[number];

/** `value: undefined` supprime l'entrée. */
export interface WriteOp {
  store: CollectionName | typeof KV;
  key: string;
  value: unknown;
}

export interface Snapshot {
  exercises: Exercise[];
  workouts: Workout[];
  bodyweights: BodyWeight[];
  templates: Template[];
  settings: Partial<Settings> | undefined;
  active: Workout | undefined;
  rest: RestTimer | undefined;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of COLLECTIONS) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet'));
  });
  return dbPromise;
}

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction annulée'));
  });
}

export async function loadAll(): Promise<Snapshot> {
  const db = await open();
  const tx = db.transaction([...COLLECTIONS, KV], 'readonly');
  const kv = tx.objectStore(KV);
  const [exercises, workouts, bodyweights, templates, settings, active, rest] = await Promise.all([
    result(tx.objectStore('exercises').getAll() as IDBRequest<Exercise[]>),
    result(tx.objectStore('workouts').getAll() as IDBRequest<Workout[]>),
    result(tx.objectStore('bodyweights').getAll() as IDBRequest<BodyWeight[]>),
    result(tx.objectStore('templates').getAll() as IDBRequest<Template[]>),
    result(kv.get('settings') as IDBRequest<Partial<Settings> | undefined>),
    result(kv.get('active') as IDBRequest<Workout | undefined>),
    result(kv.get('rest') as IDBRequest<RestTimer | undefined>),
  ]);
  return { exercises, workouts, bodyweights, templates, settings, active, rest };
}

// Les écritures sont enchaînées pour garantir leur ordre.
let queue: Promise<void> = Promise.resolve();

export function write(ops: WriteOp[]): Promise<void> {
  if (!ops.length) return queue;
  const run = async () => {
    const db = await open();
    const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
    for (const op of ops) {
      const store = tx.objectStore(op.store);
      if (op.value === undefined) store.delete(op.key);
      else if (op.store === KV) store.put(op.value, op.key);
      else store.put(op.value);
    }
    await finished(tx);
  };
  const next = queue.then(run);
  queue = next.catch(() => undefined);
  return next;
}
