// A packaged product by its barcode: this person's own foods first, then Open Food Facts, through
// the server (api/food-products.js) or, in a phone app that has none, straight from the phone.
import { eanValid, expandUpce } from '../barcode.js'
import { api, remoteAuth } from '../api.js'
import { MOBILE } from '../mobile.js'
import { useStore } from '../../store/useStore.js'
import { readFood } from './kept.ts'
import type { Food } from './types.ts'

/** `id` names the product, however its number was written; `ask` is what a database may know it by. */
export interface Code { id: string; ask: string[] }

/** The number of a product, or null when it is none: a QR code, a gym card, a digit mistyped. */
export function productCode(text: string, fmt?: string): Code | null {
  const s = text.replace(/[\s-]/g, '')
  if (!/^(?:\d{8}|\d{12,14})$/.test(s)) return null
  const long = s.length === 8 && fmt !== 'ean8' ? expandUpce(s) : null
  if (long) return { id: '0' + long, ask: ['0' + long, s] }
  if (!eanValid(s)) return null
  const id = s.length === 12 ? '0' + s : s.length === 14 && s[0] === '0' ? s.slice(1) : s
  return { id, ask: [id] }
}

export type Lookup = { food: Food } | { why: 'missing' | 'offline' | 'guest' | 'failed' }

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false
let direct: ((codes: string[]) => Promise<unknown>) | null = null
/** The offline Android build may not use the network at all, so there this fails and says offline. */
async function fromPhone(codes: string[]) {
  direct ??= (await import('../../../../api/food-products.js')).createProducts({ userAgent: '' })
  return direct!(codes)
}

export async function lookUp({ id, ask }: Code): Promise<Lookup> {
  const phone = MOBILE && !remoteAuth()
  if (offline()) return { why: 'offline' }
  if (!phone && !useStore.getState().user) return { why: 'guest' }
  try {
    const product = phone ? await fromPhone(ask) : (await api('/api/food/product?' + ask.map(c => 'code=' + c).join('&')) as { product?: unknown }).product
    if (!product) return { why: 'missing' }
    const food = readFood(product, 'off:' + id)
    return food ? { food } : { why: 'missing' }
  } catch (e) {
    const status = (e as { status?: number }).status
    return { why: status === 401 ? 'guest' : status ? 'failed' : 'offline' }
  }
}
