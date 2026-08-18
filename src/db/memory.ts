/**
 * Stockage de repli en mémoire.
 *
 * IndexedDB n'est pas toujours disponible : navigation privée verrouillée,
 * politique d'entreprise, ou page servie dans un cadre isolé — c'est le cas
 * de la preview autonome en fichier unique. Plutôt que d'afficher un écran
 * d'erreur, l'application bascule sur ce stockage volatil : tout fonctionne à
 * l'identique, seule la persistance entre deux sessions est perdue.
 */

interface Ordered<T> {
  reverse(): { toArray(): Promise<T[]> }
  toArray(): Promise<T[]>
}

interface WhereClause {
  equals(value: string): { delete(): Promise<unknown> }
}

/** Sous-ensemble de l'API Dexie réellement utilisé par l'application. */
export interface StoreTable<T, K = string> {
  toArray(): Promise<T[]>
  get(key: K): Promise<T | undefined>
  put(item: T): Promise<unknown>
  bulkPut(items: T[]): Promise<unknown>
  delete(key: K): Promise<unknown>
  bulkDelete(keys: K[]): Promise<unknown>
  where(index: string): WhereClause
  orderBy(index: string): Ordered<T>
}

export class MemoryTable<T extends object, K extends string = string> implements StoreTable<T, K> {
  private rows = new Map<K, T>()

  constructor(private readonly keyPath: string) {}

  private keyOf(item: T): K {
    return (item as Record<string, unknown>)[this.keyPath] as K
  }

  async toArray(): Promise<T[]> {
    return [...this.rows.values()]
  }

  async get(key: K): Promise<T | undefined> {
    return this.rows.get(key)
  }

  async put(item: T): Promise<K> {
    const key = this.keyOf(item)
    this.rows.set(key, item)
    return key
  }

  async bulkPut(items: T[]): Promise<void> {
    for (const item of items) this.rows.set(this.keyOf(item), item)
  }

  async delete(key: K): Promise<void> {
    this.rows.delete(key)
  }

  async bulkDelete(keys: K[]): Promise<void> {
    for (const key of keys) this.rows.delete(key)
  }

  where(index: string): WhereClause {
    return {
      delete: async () => 0,
      equals: (value: string) => ({
        delete: async () => {
          let removed = 0
          for (const [key, row] of this.rows) {
            if ((row as Record<string, unknown>)[index] === value) {
              this.rows.delete(key)
              removed++
            }
          }
          return removed
        },
      }),
    } as WhereClause
  }

  orderBy(index: string): Ordered<T> {
    const sorted = () =>
      [...this.rows.values()].sort((a, b) => {
        const x = (a as Record<string, unknown>)[index]
        const y = (b as Record<string, unknown>)[index]
        if (typeof x === 'number' && typeof y === 'number') return x - y
        return String(x).localeCompare(String(y), 'fr')
      })
    return {
      toArray: async () => sorted(),
      reverse: () => ({ toArray: async () => sorted().reverse() }),
    }
  }
}

/** Les transactions n'ont pas de sens sans moteur : on exécute simplement. */
export async function memoryTransaction<T>(
  _mode: string,
  _tables: unknown,
  fn: () => Promise<T>,
): Promise<T> {
  return fn()
}

/** IndexedDB est-il réellement utilisable ici ? */
export async function isIndexedDbUsable(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false
  try {
    return await new Promise<boolean>((resolve) => {
      const probe = indexedDB.open('atelier-verre-probe')
      probe.onsuccess = () => {
        probe.result.close()
        try {
          indexedDB.deleteDatabase('atelier-verre-probe')
        } catch {
          // Suppression refusée : l'ouverture suffit à valider le support.
        }
        resolve(true)
      }
      probe.onerror = () => resolve(false)
      probe.onblocked = () => resolve(true)
      // Certains navigateurs ne déclenchent aucun évènement en cadre isolé.
      setTimeout(() => resolve(false), 2500)
    })
  } catch {
    return false
  }
}
