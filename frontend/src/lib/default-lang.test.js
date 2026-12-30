// #303: an instance-wide default language, and the browser's, apply only to a copy nobody has
// picked a language for — never to an existing profile, whose `lang: 'en'` may be a choice.
import { describe, expect, it } from 'vitest'
import { matchLocale as match, autoLang } from './default-lang.js'
import { LANGS } from './i18n-core.js'

// The tag reading is upstream's, over every pack; which of them the app offers is its own test below.
const matchLocale = tag => match(tag, Object.keys(LANGS))

describe('matchLocale', () => {
  it('matches the full tag first, in any case or separator', () => {
    expect(matchLocale('pt-BR')).toBe('pt-BR')
    expect(matchLocale('pt_br')).toBe('pt-BR')
    expect(matchLocale(' DE-ch ')).toBe('de-CH')
  })
  it('falls back to the base language, and to nothing for one the app does not have', () => {
    expect(matchLocale('de-AT')).toBe('de')
    expect(matchLocale('lt-LT')).toBe('lt')
    expect(matchLocale('en-US')).toBe('en')
    expect(matchLocale('pt')).toBe('pt')
    expect(matchLocale('ja-JP')).toBe('ja')
    expect(matchLocale('JA_jp')).toBe('ja')
    expect(matchLocale('nl-NL')).toBe(null)
    expect(matchLocale('')).toBe(null)
    expect(matchLocale(undefined)).toBe(null)
  })
  it('reads the Traditional Chinese tags as zh-TW and the rest of Chinese as zh', () => {
    expect(matchLocale('zh-TW')).toBe('zh-TW')
    expect(matchLocale('zh-Hant')).toBe('zh-TW')
    expect(matchLocale('zh-Hant-TW')).toBe('zh-TW')
    expect(matchLocale('zh-HK')).toBe('zh-TW')
    expect(matchLocale('zh-MO')).toBe('zh-TW')
    expect(matchLocale('zh-CN')).toBe('zh')
    expect(matchLocale('zh-Hans-CN')).toBe('zh')
    expect(matchLocale('zh')).toBe('zh')
  })
})

describe('the languages offered', () => {
  it('are English and French, and any other tag matches nothing', () => {
    expect(match('fr-CA')).toBe('fr')
    expect(match('en-GB')).toBe('en')
    for (const tag of ['de', 'pt-BR', 'ar', 'zh-TW']) expect(match(tag), tag).toBe(null)
  })
})

describe('autoLang', () => {
  const fresh = { lang: 'en', langAuto: true }
  it('leaves a copy alone that chose, or that predates the mark', () => {
    expect(autoLang({ lang: 'en' }, { default_lang: 'pt-BR' }, ['de-DE'])).toBe(null)
    expect(autoLang({ lang: 'en', langAuto: false }, { default_lang: 'pt-BR' }, ['de-DE'])).toBe(null)
  })
  it('puts DEFAULT_LANG before the browser, the browser before English', () => {
    expect(autoLang(fresh, { default_lang: 'fr-CA' }, ['en-US'])).toBe('fr')
    expect(autoLang(fresh, {}, ['nl-NL', 'fr-FR'])).toBe('fr')
    expect(autoLang(fresh, {}, ['nl-NL'])).toBe('en')
    expect(autoLang(fresh, { default_lang: 'xx' }, ['fr-FR'])).toBe('fr')
    expect(autoLang(fresh, {}, ['ja-JP', 'en-US'])).toBe('en')
  })
})
