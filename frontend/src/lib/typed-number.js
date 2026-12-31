// Plain JavaScript because the hosted function loads it too, and Vercel cannot load a .ts from there.
// @ts-check
/** Thousands as the app shows them ("2,300") or as typed in French ("2 300"). */
const grouped = /^[1-9]\d{0,2}(?:,\d{3})+$|^[1-9]\d{0,2}(?:\s\d{3})+$/

/** A typed number of 0 or more, or null. A comma before anything but three digits is a decimal.
 * @param {string} text @returns {number | null} */
export function parseValue(text) {
  const s = text.trim()
  if (grouped.test(s)) return Number(s.replace(/[,\s]/g, ''))
  const part = /^(\d{1,3})\/(\d{1,3})$/.exec(s)
  if (part) return Number(part[2]) ? Number(part[1]) / Number(part[2]) : null
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return null
  return Number(s.replace(',', '.'))
}
