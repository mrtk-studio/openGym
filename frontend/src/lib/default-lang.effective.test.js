// @vitest-environment happy-dom
// effectiveLang: the language a copy is shown in on this device, and the cached instance default
// (rememberDefaultLang) that stands in for /api/config until it answers, so a boot does not flash
// the browser's language first.
import { beforeEach, describe, expect, it } from 'vitest'
import { effectiveLang, rememberDefaultLang, browserLangs, rememberLangPick, langPick } from './default-lang.js'

const auto = { lang: 'en', langAuto: true }

beforeEach(() => localStorage.clear())

describe('effectiveLang', () => {
  it('keeps a language somebody picked, whatever the instance or browser say', () => {
    expect(effectiveLang({ lang: 'fr' }, { default_lang: 'en' }, ['en'])).toBe('fr')
    expect(effectiveLang({ lang: 'en' }, { default_lang: 'fr' }, ['it'])).toBe('en')
  })
  it('falls back to English for a copy with no usable lang', () => {
    expect(effectiveLang(null, null, ['it'])).toBe('en')
    expect(effectiveLang({ lang: '' }, null, [])).toBe('en')
    // a profile from an app with more languages
    expect(effectiveLang({ lang: 'de' }, null, ['fr'])).toBe('en')
  })
  it('gives an unpicked copy the instance default, then the browser\'s language', () => {
    expect(effectiveLang(auto, { default_lang: 'fr' }, ['it'])).toBe('fr')
    expect(effectiveLang(auto, { default_lang: '' }, ['fr-FR'])).toBe('fr')
    expect(effectiveLang(auto, { default_lang: '' }, ['nl'])).toBe('en')
  })
  it('before the config is in, uses the default this device saw last', () => {
    rememberDefaultLang({ default_lang: 'fr' })
    expect(effectiveLang(auto, null, ['it'])).toBe('fr')
  })
  it('reads a remembered "no default" as no default, not as unknown', () => {
    rememberDefaultLang({})
    expect(localStorage.getItem('gym_default_lang')).toBe('')
    expect(effectiveLang(auto, null, ['fr'])).toBe('fr')
  })
  it('with nothing seen yet, shows the stored language unchanged until the config answers', () => {
    expect(effectiveLang({ lang: 'fr', langAuto: true }, null, ['en'])).toBe('fr')
  })
})

describe('the first screen\'s pick (#1037)', () => {
  it('outranks the instance default and the browser for a copy that never picked', () => {
    rememberLangPick('fr')
    expect(langPick()).toBe('fr')
    expect(effectiveLang(auto, { default_lang: 'en' }, ['en'])).toBe('fr')
    expect(effectiveLang(auto, null, ['en'])).toBe('fr')
  })
  it('never beats a language picked in Settings (a signed-in account keeps its own)', () => {
    rememberLangPick('en')
    expect(effectiveLang({ lang: 'fr' }, null, [])).toBe('fr')
  })
  it('forgets junk', () => {
    rememberLangPick('xx')
    expect(langPick()).toBeNull()
    localStorage.setItem('gym_lang_pick', 'nope')
    expect(effectiveLang(auto, { default_lang: 'fr' }, [])).toBe('fr')
  })
})

describe('browserLangs', () => {
  it('lists navigator.languages without blanks', () => {
    const langs = browserLangs()
    expect(Array.isArray(langs)).toBe(true)
    expect(langs.every(Boolean)).toBe(true)
  })
})
