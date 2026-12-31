// Plain JavaScript because the hosted function loads it too, and Vercel cannot load a .ts from there.
// @ts-check
import { parseValue } from '../typed-number.js'

/** Grouped thousands with cents: "7,400.50", or "7 400,50" as typed in French. */
const withCents = /^[1-9]\d{0,2}(?:(?:,\d{3})+\.|(?:\s\d{3})+[.,])\d{1,2}$/

/** Reads "7,400", "7 400 $", "7400,50", "$7,400.50". Null when it is empty or not a number.
 * @param {string} text @returns {number | null} */
export function parseMoney(text) {
  const plain = text.replace('$', '').trim()
  if (plain.includes('/')) return null
  if (!withCents.test(plain)) return parseValue(plain)
  const cents = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(','))
  return Number(plain.slice(0, cents).replace(/[,\s]/g, '') + '.' + plain.slice(cents + 1))
}
