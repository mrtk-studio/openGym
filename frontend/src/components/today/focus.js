import { t, getLang, dateLocale } from '../../lib/i18n.js'
import { exCount } from '../../lib/format.js'
import { MUSCLE_NAME } from '../../lib/muscles.js'

// "chest, shoulders and triceps", in the reader's language. English lowers the names mid-sentence;
// the other languages set them after a colon, where their own casing stands.
export const listOf = muscles => {
  const names = muscles.map(m => t(MUSCLE_NAME[m] || m)).map(n => (getLang() === 'en' ? n.toLowerCase() : n.charAt(0).toLowerCase() + n.slice(1)))
  try { return new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(names) } catch { return names.join(', ') }
}

/** "6 exercises for chest, shoulders and triceps", or the count alone. */
export const focusLine = (count, muscles) => (muscles?.length ? t('{0} for {1}', exCount(count), listOf(muscles)) : exCount(count))
