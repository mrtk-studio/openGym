import { describe, expect, it } from 'vitest'
import { PAGES, arrange, cardState, isCustom, layoutOf, moveCard, orderedCards, placeCard, resetLayout, setCardState, dismissedNote } from './page-layout.js'

const ids = page => PAGES[page].map(c => c.id)

describe('page layout (Home and Stats, #1119)', () => {
  it('nothing stored is the page as it always was', () => {
    expect(orderedCards({}, 'home').map(c => c.id)).toEqual(ids('home'))
    expect(arrange({ layout: 'junk' }, 'stats', ids('stats'))).toEqual(ids('stats'))
    expect(isCustom({}, 'home')).toBe(false)
  })

  it('hides and folds a card, and a hidden card is not also folded', () => {
    const s = {}
    setCardState(s, 'home', 'deload', 'hidden')
    setCardState(s, 'home', 'streak', 'folded')
    expect(cardState(s, 'home', 'deload')).toBe('hidden')
    expect(cardState(s, 'home', 'streak')).toBe('folded')
    expect(arrange(s, 'home', ids('home'))).not.toContain('deload')
    setCardState(s, 'home', 'streak', 'hidden')
    expect(layoutOf(s, 'home').folded).toEqual([])
    setCardState(s, 'home', 'streak', 'shown')
    expect(cardState(s, 'home', 'streak')).toBe('shown')
  })

  it('only draws the cards the view can draw right now', () => {
    expect(arrange({}, 'home', ['food', 'streak'])).toEqual(['streak', 'food'])
  })

  it('moves a card among its neighbours and stops at the edge', () => {
    const s = {}
    expect(moveCard(s, 'home', 'streak', 1)).toBe(true)
    expect(arrange(s, 'home', ids('home')).slice(0, 2)).toEqual(['note', 'streak'])
    expect(moveCard(s, 'home', 'note', -1)).toBe(false)
  })

  it('Stats is one list: a card goes past any other', () => {
    const s = {}
    expect(PAGES.stats.some(c => c.group)).toBe(false)
    expect(moveCard(s, 'stats', 'progress', -1)).toBe(false)
    expect(placeCard(s, 'stats', 'recent', 'progress')).toBe(true)
    expect(orderedCards(s, 'stats')[0].id).toBe('recent')
  })

  it('a card that is new in a later version keeps its built-in place in a stored order', () => {
    const s = { layout: { home: { order: ['streak', 'recap', 'deload'] } } }
    const got = orderedCards(s, 'home').map(c => c.id)
    expect(got.slice(0, 4)).toEqual(['streak', 'note', 'food', 'goals'])
    expect(got).toHaveLength(ids('home').length)
    expect(got.indexOf('recovery')).toBe(got.indexOf('recap') + 1)
  })

  it('ignores ids it does not know', () => {
    const s = { layout: { home: { order: ['nope', 'streak'], hidden: ['ghost'], folded: [7], shown: ['nobody'] } } }
    expect(layoutOf(s, 'home')).toEqual({ order: ['streak'], hidden: [], folded: [], shown: [] })
  })

  it('the old body weight switch and the layout are one setting', () => {
    const s = { showWeightCard: false }
    expect(cardState(s, 'home', 'bodyweight')).toBe('hidden')
    setCardState(s, 'home', 'bodyweight', 'shown')
    expect(s.showWeightCard).toBe(true)
    setCardState(s, 'home', 'bodyweight', 'hidden')
    expect(s.showWeightCard).toBe(false)
    expect(layoutOf(s, 'home').hidden).toEqual(['bodyweight'])
  })

  it('reset brings everything back', () => {
    const s = {}
    setCardState(s, 'stats', 'time', 'hidden')
    setCardState(s, 'home', 'bodyweight', 'hidden')
    resetLayout(s, 'stats'); resetLayout(s, 'home')
    expect(isCustom(s, 'stats')).toBe(false)
    expect(s.showWeightCard).toBe(true)
    expect(arrange(s, 'stats', ids('stats'))).toEqual(ids('stats'))
  })
})

describe('cards that start switched off (the calm Today)', () => {
  const off = ['recap', 'recovery', 'challenges', 'bodyweight']

  it('are hidden until the person switches them on', () => {
    for (const id of off) expect(cardState({ showWeightCard: true }, 'home', id)).toBe('hidden')
    expect(arrange({}, 'home', ids('home'))).toEqual(['streak', 'note', 'food', 'goals', 'deload', 'checkin'])
    expect(isCustom({}, 'home')).toBe(false)
  })

  it('stay once switched on, and hide again', () => {
    for (const id of off) {
      const s = {}
      setCardState(s, 'home', id, 'shown')
      expect(cardState(s, 'home', id)).toBe('shown')
      expect(s.layout.home.shown).toEqual([id])
      expect(isCustom(s, 'home')).toBe(true)
      setCardState(s, 'home', id, 'hidden')
      expect(cardState(s, 'home', id)).toBe('hidden')
    }
  })

  it('can be folded, and Reset goes back to the start', () => {
    const s = {}
    setCardState(s, 'home', 'recap', 'folded')
    expect(cardState(s, 'home', 'recap')).toBe('folded')
    resetLayout(s, 'home')
    expect(cardState(s, 'home', 'recap')).toBe('hidden')
  })

  it('stay on a Today arranged before this change, also after its next change', () => {
    const s = { layout: { home: { order: ['food', 'recap', 'challenges'], hidden: ['deload'], folded: ['recap'] } } }
    const check = () => {
      expect(cardState(s, 'home', 'recap')).toBe('folded')
      expect(cardState(s, 'home', 'challenges')).toBe('shown')
      expect(cardState(s, 'home', 'deload')).toBe('hidden')
    }
    check()
    setCardState(s, 'home', 'food', 'folded')
    check()
  })

  it('stay for someone who only hid or folded a card, but not for the × on the Food row alone', () => {
    for (const home of [{ order: [], hidden: ['deload'], folded: [] }, { order: [], hidden: [], folded: ['streak'] }, { order: [], hidden: ['food', 'note'], folded: [] }])
      expect(cardState({ layout: { home } }, 'home', 'recap')).toBe('shown')
    const s = { layout: { home: { order: [], hidden: ['food'], folded: [] } } }
    expect(cardState(s, 'home', 'recap')).toBe('hidden')
    const fresh = {}
    setCardState(fresh, 'home', 'deload', 'hidden')
    expect(cardState(fresh, 'home', 'recap')).toBe('hidden')
  })
})

describe('placeCard (a drag in the Customize sheet)', () => {
  it('puts a card after the one it was dropped on going down, before it going up', () => {
    const s = {}
    expect(placeCard(s, 'home', 'recap', 'challenges')).toBe(true)
    expect(orderedCards(s, 'home').map(c => c.id).slice(0, 8)).toEqual(['streak', 'note', 'food', 'goals', 'recovery', 'deload', 'challenges', 'recap'])
    expect(placeCard(s, 'home', 'bodyweight', 'streak')).toBe(true)
    expect(orderedCards(s, 'home').map(c => c.id)[0]).toBe('bodyweight')
    expect(placeCard(s, 'home', 'streak', 'streak')).toBe(false)
    expect(placeCard(s, 'home', 'nope', 'streak')).toBe(false)
  })
})

describe('cards put away with their own × (Discord 2026-11-20)', () => {
  const now = new Date(2026, 10, 24, 12)
  it('says until when, and Show brings the challenges and the recovery tip back', () => {
    const s = { challengesHidden: '2026-11', recoveryHintDay: '2026-11-24' }
    expect(dismissedNote(s, 'home', 'challenges', now)).toBe('Hidden until next month.')
    expect(dismissedNote(s, 'home', 'recovery', now)).toBe('Hidden for today. Back tomorrow.')
    setCardState(s, 'home', 'challenges', 'shown')
    expect(dismissedNote(s, 'home', 'challenges', now)).toBe(null)
    expect(s.recoveryHintDay).toBe('2026-11-24')
    setCardState(s, 'home', 'recovery', 'folded')
    expect(dismissedNote(s, 'home', 'recovery', now)).toBe(null)
  })
  it('an old dismissal is no note, Hide keeps it, and Reset clears it', () => {
    expect(dismissedNote({ challengesHidden: '2026-10' }, 'home', 'challenges', now)).toBe(null)
    const s = { challengesHidden: '2026-11' }
    setCardState(s, 'home', 'challenges', 'hidden')
    expect(s.challengesHidden).toBe('2026-11')
    resetLayout(s, 'home')
    expect(s.challengesHidden).toBe(null)
    expect(dismissedNote({ challengesHidden: '2026-11' }, 'stats', 'challenges', now)).toBe(null)
  })
  it('the week recap put away on its day is listed, and Show brings it back (Discord 2026-11-24)', () => {
    const monday = new Date(2026, 10, 23, 12)
    const s = { weekStart: 1, recapSeen: 'w:2026-11-16' }
    expect(dismissedNote(s, 'home', 'recap', monday)).toBe('Hidden until the next recap.')
    expect(dismissedNote(s, 'home', 'recap', new Date(2026, 10, 30, 12))).toBe(null)
    setCardState(s, 'home', 'recap', 'shown')
    expect(s.recapSeen).toBe(null)
  })
})
