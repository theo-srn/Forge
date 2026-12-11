// Accès minimal à IndexedDB : cinq collections indexées par `id`,
// plus un magasin clé-valeur pour les réglages et l'état en cours.
import type { BodyWeight, DayLog, Exercise, RestTimer, Settings, Template, Workout } from './types';

const DB_NAME = 'forge';
// Version 2 : ajout du journal quotidien (`days`).
const DB_VERSION = 2;
const COLLECTIONS = ['exercises', 'workouts', 'bodyweights', 'templates', 'days'] as const;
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
  days: DayLog[];
  settings: Partial<Settings> | undefined;
  active: Workout | undefined;
  rest: RestTimer | undefined;
}

let dbPromise: Promise<IDBDatabase> | null = null;
/** Nombre de fois où la base a dû être créée de zéro depuis le lancement de l'appli. */
let created = 0;

/** Compteur des créations : s'il bouge en cours de route, la base a été effacée puis recréée vide. */
export const creations = () => created;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (event.oldVersion === 0) created += 1;
      for (const name of COLLECTIONS) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Une version plus récente de l'appli veut faire évoluer la base : on lui laisse la place.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      // Connexion coupée par le navigateur (appli restée longtemps en arrière-plan, par exemple) :
      // la prochaine lecture ou écriture en rouvrira une.
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    // Base encore ouverte par un autre onglet resté sur l'ancienne version : l'ouverture aboutit
    // dès qu'il est fermé. On attend, plutôt que de travailler sans rien enregistrer.
    req.onblocked = () => console.warn('Base de données en attente : ferme les autres onglets de Forge.');
  }).catch((err) => {
    // Un échec ne doit pas condamner les essais suivants.
    dbPromise = null;
    throw err;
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

/** Rejoue `run` sur une connexion neuve si la première a lâché. */
async function withRetry<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
  try {
    return await run(await open());
  } catch {
    dbPromise = null;
    return run(await open());
  }
}

export function loadAll(): Promise<Snapshot> {
  return withRetry(async (db) => {
    const tx = db.transaction([...COLLECTIONS, KV], 'readonly');
    const kv = tx.objectStore(KV);
    const [exercises, workouts, bodyweights, templates, days, settings, active, rest] = await Promise.all([
      result(tx.objectStore('exercises').getAll() as IDBRequest<Exercise[]>),
      result(tx.objectStore('workouts').getAll() as IDBRequest<Workout[]>),
      result(tx.objectStore('bodyweights').getAll() as IDBRequest<BodyWeight[]>),
      result(tx.objectStore('templates').getAll() as IDBRequest<Template[]>),
      result(tx.objectStore('days').getAll() as IDBRequest<DayLog[]>),
      result(kv.get('settings') as IDBRequest<Partial<Settings> | undefined>),
      result(kv.get('active') as IDBRequest<Workout | undefined>),
      result(kv.get('rest') as IDBRequest<RestTimer | undefined>),
    ]);
    return { exercises, workouts, bodyweights, templates, days, settings, active, rest };
  });
}

// Les écritures sont enchaînées pour garantir leur ordre.
let queue: Promise<void> = Promise.resolve();

function enqueue(run: (db: IDBDatabase) => Promise<void>): Promise<void> {
  const next = queue.then(() => withRetry(run));
  queue = next.catch(() => undefined);
  return next;
}

export function write(ops: WriteOp[]): Promise<void> {
  if (!ops.length) return queue;
  return enqueue(async (db) => {
    const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
    for (const op of ops) {
      const store = tx.objectStore(op.store);
      if (op.value === undefined) store.delete(op.key);
      else if (op.store === KV) store.put(op.value, op.key);
      else store.put(op.value);
    }
    await finished(tx);
  });
}

/**
 * Réécrit toute la base d'après l'état en mémoire, en une seule transaction. Sert à se remettre
 * d'écritures perdues : la base redevient l'image exacte de ce que l'appli affiche.
 */
export function saveAll(snap: Snapshot): Promise<void> {
  return enqueue(async (db) => {
    const tx = db.transaction([...COLLECTIONS, KV], 'readwrite');
    for (const name of COLLECTIONS) {
      const store = tx.objectStore(name);
      store.clear();
      for (const item of snap[name]) store.put(item);
    }
    const kv = tx.objectStore(KV);
    kv.clear();
    if (snap.settings) kv.put(snap.settings, 'settings');
    if (snap.active) kv.put(snap.active, 'active');
    if (snap.rest) kv.put(snap.rest, 'rest');
    await finished(tx);
  });
}
