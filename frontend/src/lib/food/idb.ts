// Where the food documents are kept on this device: an IndexedDB database of their own, one record
// per account and document. Same shape and same fallbacks as lib/media-store-idb.js.
import type { FoodDoc } from './types.ts'

export interface Stored {
  owner: string
  id: string
  /** The server's revision this copy was last joined with; 0 for none. */
  rev: number
  /** Holds something that revision does not. */
  dirty: boolean
  doc: FoodDoc
}
export interface Backend {
  /** False when nothing can be stored here. */
  open(): Promise<boolean>
  all(owner: string): Promise<Stored[]>
  /** Reads, changes and writes one record with nothing in between, whichever tab asks. `fn` answers null to leave it. */
  update(owner: string, id: string, fn: (now: Stored | undefined) => Stored | null): Promise<void>
  remove(owner: string, ids: string[]): Promise<void>
}

const DB = 'opengym-food'
const STORE = 'docs'
const key = (owner: string, id: string) => [owner, id]

export function memoryBackend(): Backend {
  const kept = new Map<string, Stored>()
  const k = (owner: string, id: string) => owner + '|' + id
  return {
    open: async () => true,
    all: async owner => [...kept.values()].filter(r => r.owner === owner),
    update: async (owner, id, fn) => { const next = fn(kept.get(k(owner, id))); if (next) kept.set(k(owner, id), next) },
    remove: async (owner, ids) => { for (const id of ids) kept.delete(k(owner, id)) },
  }
}

const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve()
  tx.onerror = () => reject(tx.error)
  tx.onabort = () => reject(tx.error ?? new Error('aborted'))
})

export function idbBackend(idb: IDBFactory | undefined = globalThis.indexedDB): Backend {
  let db: IDBDatabase | null = null
  const connect = () => new Promise<IDBDatabase>((resolve, reject) => {
    if (!idb) return reject(new Error('no indexeddb'))
    const r = idb.open(DB, 1)
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: ['owner', 'id'] }) }
    r.onsuccess = () => {
      const d = r.result
      // Another tab upgrading a later version asks this one to let go; iOS drops connections itself.
      const gone = () => { if (db === d) db = null }
      d.onversionchange = () => { d.close(); gone() }
      d.onclose = gone
      resolve(d)
    }
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('blocked'))
  })
  const tx = async (mode: IDBTransactionMode) => {
    db ??= await connect()
    try { return db.transaction(STORE, mode) } catch { db = await connect(); return db.transaction(STORE, mode) }
  }
  return {
    async open() { try { await tx('readonly'); return true } catch { return false } },
    async all(owner) {
      const t = await tx('readonly')
      const r = t.objectStore(STORE).getAll(IDBKeyRange.bound(key(owner, ''), key(owner, '\uffff')))
      await done(t)
      return r.result as Stored[]
    },
    async update(owner, id, fn) {
      const t = await tx('readwrite'), s = t.objectStore(STORE)
      const r = s.get(key(owner, id))
      r.onsuccess = () => {
        try { const next = fn(r.result as Stored | undefined); if (next) s.put(next) } catch { t.abort() }
      }
      await done(t)
    },
    async remove(owner, ids) {
      const t = await tx('readwrite')
      for (const id of ids) t.objectStore(STORE).delete(key(owner, id))
      await done(t)
    },
  }
}
