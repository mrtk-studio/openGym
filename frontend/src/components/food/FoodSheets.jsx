// The sheets of the food diary: adding food, an amount, a quick entry, repeating a day, a saved meal.
import { useEffect, useMemo, useRef, useState } from 'react'
import { MEALS, NUTRIENTS } from '../../lib/food/types.ts'
import { eatAgain, itemsOf, lastUses, proteinFoods, savedMeals, todays } from '../../lib/food/diary.ts'
import { findFoods, foodFor } from '../../lib/food/find.ts'
import { useFood } from '../../lib/food/live.ts'
import { searchable } from '../../lib/food/catalogue.ts'
import { codeOf, keptFoods, MILLILITRE } from '../../lib/food/kept.ts'
import { addFoods, changeEntry, deleteEntry, deleteMeal, keepFood, saveMeal } from '../../lib/food/log.ts'
import { grams, mealAt, parseAmount, parseValue, scaled, sum } from '../../lib/food/values.ts'
import { todayISO } from '../../lib/format.js'
import { t, tn } from '../../lib/i18n.js'
import { useUI } from '../../store/useUI.js'
import Icon from '../Icon.jsx'
import { SearchField } from '../ui.jsx'
import { Field, Pills, RoundButton, undoToast } from '../entry-parts.jsx'
import { FoodLines, mealName, mealOptions, useCatalogue, useFoodWords, valueName } from './parts.jsx'
import { labelSheet, scanSheet } from './ScanSheets.jsx'

const open = render => useUI.getState().openSheet(render)
const NO_FOODS = []
const unknown = Object.fromEntries(NUTRIENTS.map(n => [n, null]))
const kcalOf = item => scaled(item).kcal

/** Every food there is to pick from: this person's own and kept ones, then the Canadian file once it is there. */
function useFoods() {
  const { list, failed, retry } = useCatalogue()
  const docs = useFood(s => s.docs)
  const kept = keptFoods(docs)
  const foods = useMemo(() => [...kept.foods.map(f => searchable(f)), ...(list ?? NO_FOODS)], [kept, list])
  return { foods, loaded: !!list, failed, retry }
}

const Submit = ({ children, ...rest }) => <button type="submit" className="fd-main" {...rest}>{children}</button>

/* ---------- amount ---------- */

const GRAM = 'g'
const poured = food => !!food.ml && food.src !== 'cnf'
/** A drink whose label counts in mL says nothing about grams, so there it offers none. */
const unitsOf = food => [...(poured(food) ? [] : [{ id: GRAM }]), ...(food.ml ? [{ id: 'ml', unit: { ...MILLILITRE, g: food.ml } }] : []),
  ...food.units.map((unit, i) => ({ id: 'u' + i, unit }))]

/** Where a food's values come from. */
const sourceOf = food => [food.brand, food.src === 'cnf' ? t('Canadian Nutrient File') : food.src === 'off' ? 'Open Food Facts' : food.src === 'own' ? t('From the label') : null].filter(Boolean).join(' · ')

/** How much, and at which meal: for a food being added and for one already logged. */
function AmountSheet({ food, amount, meal: first, submit, onSubmit, onDelete, onCorrect, close }) {
  const w = useFoodWords()
  const units = useMemo(() => unitsOf(food), [food])
  const idOf = u => (u && units.find(x => x.unit && x.unit.en === u.en && x.unit.g === u.g)?.id) || units[0].id
  const [unitId, setUnitId] = useState(() => idOf(amount.unit))
  const [text, setText] = useState(() => w.typed(amount.q))
  const [meal, setMeal] = useState(first)
  const unit = units.find(u => u.id === unitId)?.unit
  const q = parseAmount(text)
  const now = q === null ? null : { q, ...(unit && { unit }) }
  const v = scaled({ ...food, amount: now ?? { q: 0 } })
  const show = n => (now ? w.value(n, v[n]) : '–')
  // Between grams and millilitres the food stays the same; a measure starts at one of it.
  const choose = id => {
    if (id === unitId) return
    const to = units.find(u => u.id === id).unit
    const loose = id === GRAM || id === 'ml'
    setText(loose ? (now ? w.typed(Math.round(grams(now) / (to?.g ?? 1))) : '') : w.typed(1))
    setUnitId(id)
  }
  return <form className="fd-sheet kb-lift" onSubmit={e => { e.preventDefault(); if (now) { close(); onSubmit({ amount: now, meal }) } }}>
    <h3>{w.name(food)}</h3>
    <p className="fd-src">{sourceOf(food)}</p>
    <Field label={t('Amount')} value={text} onChange={setText} suffix={unitId === GRAM ? 'g' : unitId === 'ml' ? 'mL' : '×'} inputMode="decimal" onFocus={e => e.target.select()} />
    {units.length > 1 && <Pills label={t('Measure')} options={units.map(u => ({ id: u.id, label: w.unit(u.unit) }))} value={unitId} onChange={choose} />}
    <div className="fd-card">
      <div className="fd-now" aria-live="polite">
        <p className="fd-big fd-num">{now ? w.value('kcal', v.kcal) : '– kcal'}</p>
        <p className="fd-num">{valueName('protein')} {show('protein')}</p>
      </div>
      <details className="fd-more">
        <summary>{t('More values')}<Icon name="chevronDown" /></summary>
        <dl>{NUTRIENTS.slice(2).map(n => <div key={n}><dt>{valueName(n)}</dt><dd className="fd-num">{show(n)}</dd></div>)}</dl>
      </details>
    </div>
    <Pills label={t('Meal')} options={mealOptions(MEALS)} value={meal} onChange={setMeal} />
    <Submit disabled={!now}>{submit}</Submit>
    {onCorrect && <button type="button" className="fd-quiet" onClick={() => { close(); onCorrect() }}>{t('Correct the values')}</button>}
    {onDelete && <button type="button" className="fd-quiet" onClick={() => { close(); onDelete() }}>{t('Delete')}</button>}
  </form>
}

/* ---------- quick entry ---------- */

/** For a meal nobody can look up: calories are enough. */
function QuickSheet({ start, meal: first, submit, onSubmit, onDelete, close }) {
  const w = useFoodWords()
  const [name, setName] = useState(start?.name ?? '')
  const [kcalText, setKcal] = useState(w.typed(start?.v.kcal))
  const [proteinText, setProtein] = useState(w.typed(start?.v.protein))
  const [meal, setMeal] = useState(first)
  const kcal = parseAmount(kcalText)
  const protein = parseValue(proteinText)
  const badProtein = proteinText.trim() !== '' && protein === null
  return <form className="fd-sheet kb-lift" onSubmit={e => {
    e.preventDefault()
    if (kcal === null || badProtein) return
    close(); onSubmit({ name: name.trim(), v: { ...(start?.v ?? unknown), kcal, protein }, meal })
  }}>
    <h3>{t('Quick entry')}</h3>
    <div className="fd-two">
      <Field label={t('Calories')} value={kcalText} onChange={setKcal} suffix="kcal" inputMode="decimal" />
      <Field label={t('Protein (optional)')} value={proteinText} onChange={setProtein} suffix="g" inputMode="decimal" error={badProtein ? t('Enter a number') : null} />
    </div>
    <Field label={t('Name (optional)')} value={name} onChange={setName} maxLength={120} />
    <Pills label={t('Meal')} options={mealOptions(MEALS)} value={meal} onChange={setMeal} />
    <Submit disabled={kcal === null || badProtein}>{submit}</Submit>
    {onDelete && <button type="button" className="fd-quiet" onClick={() => { close(); onDelete() }}>{t('Delete')}</button>}
  </form>
}

/* ---------- an entry of the day ---------- */

/** The amount screen with every measure the food file has, once it is there. */
function EntrySheet({ logged, close }) {
  const w = useFoodWords()
  const { foods, loaded, failed } = useFoods()
  const { entry } = logged
  const save = change => undoToast(t('Saved'), changeEntry(logged, change))
  const drop = () => undoToast(t('Deleted: {0}', w.short(entry)), deleteEntry(logged))
  if (!entry.amount) return <QuickSheet start={entry} meal={entry.meal} submit={t('Save')} onSubmit={save} onDelete={drop} close={close} />
  if (!loaded && !failed && entry.src === 'cnf') return <div className="fd-sheet"><h3>{w.name(entry)}</h3></div>
  return <Entry entry={entry} list={foods} save={save} drop={drop} close={close} />
}
function Entry({ entry, list, save, drop, close }) {
  const food = useMemo(() => foodFor(entry, list), [entry, list])
  return <AmountSheet food={food} amount={entry.amount} meal={entry.meal} submit={t('Save')} onSubmit={save} onDelete={drop} close={close} />
}
export const entrySheet = logged => open(close => <EntrySheet logged={logged} close={close} />)

/* ---------- a food picked, scanned or typed from its label ---------- */

const copyOf = ({ units: _units, ml: _ml, start: _start, ref, ...f }) => ({ ...f, ...(f.src !== 'quick' && { ref }) })

/** `to`: { day, meal, onDone }. */
function AddAmount({ food, to, close }) {
  const w = useFoodWords()
  const mine = food.src === 'own' || food.src === 'off'
  return <AmountSheet food={food} amount={food.start} meal={to.meal} submit={t('Add')} close={close}
    onCorrect={mine ? () => addFromLabel(to, { code: codeOf(food.ref), food }) : undefined}
    onSubmit={({ amount, meal }) => {
      if (mine) keepFood(food)
      undoToast(t('Added: {0}', w.short(food)), addFoods(to.day, meal, [{ ...copyOf(food), amount }]))
      to.onDone?.()
    }} />
}
const addAmount = (food, to) => open(close => <AddAmount food={food} to={to} close={close} />)
const addFromLabel = (to, known) => labelSheet({ ...known, onSaved: food => addAmount(food, to) })
export const addByScan = to => scanSheet({ onFood: food => addAmount(food, to), onLabel: known => addFromLabel(to, known) })

/* ---------- repeat a day ---------- */

function RepeatSheet({ entries, title, day, close }) {
  const [off, setOff] = useState(() => new Set())
  const chosen = entries.filter(x => !off.has(x.id))
  const toggle = id => setOff(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  return <form className="fd-sheet" onSubmit={e => {
    e.preventDefault()
    if (!chosen.length) return
    close()
    undoToast(tn('{0} food added', '{0} foods added', chosen.length), addFoods(day, chosen.map(x => x.entry.meal), itemsOf(chosen)))
  }}>
    <h3>{title}</h3>
    <ul className="fd-card fd-list">
      <FoodLines items={entries.map(x => ({ id: x.id, item: x.entry, kcal: kcalOf(x.entry) }))}>
        {(id, line) => <li key={id}><label className="fd-line"><input type="checkbox" checked={!off.has(id)} onChange={() => toggle(id)} />{line}</label></li>}
      </FoodLines>
    </ul>
    <Submit disabled={!chosen.length}>{tn('Add {0} food', 'Add {0} foods', chosen.length)}</Submit>
  </form>
}
export const repeatSheet = props => open(close => <RepeatSheet {...props} close={close} />)

/* ---------- saved meals ---------- */

function SavedMealSheet({ saved, items, name: start, close }) {
  const [name, setName] = useState(start)
  const ok = name.trim() !== ''
  return <form className="fd-sheet kb-lift" onSubmit={e => {
    e.preventDefault()
    if (!ok) return
    close(); saveMeal(name.trim(), items, saved?.id)
    useUI.getState().toast(saved ? t('Saved') : t('Meal saved. Find it under Add food.'))
  }}>
    <h3>{saved ? t('Saved meal') : t('Save as meal')}</h3>
    <Field label={t('Name')} value={name} onChange={setName} maxLength={80} onFocus={e => e.target.select()} />
    <ul className="fd-card fd-list">
      <FoodLines items={items.map((item, i) => ({ id: i, item, kcal: kcalOf(item) }))}>{(id, line) => <li key={id} className="fd-line">{line}</li>}</FoodLines>
    </ul>
    <Submit disabled={!ok}>{t('Save')}</Submit>
    {saved && <button type="button" className="fd-quiet" onClick={() => { close(); undoToast(t('Deleted: {0}', saved.meal.name), deleteMeal(saved)) }}>{t('Delete meal')}</button>}
  </form>
}
export const saveAsMealSheet = (items, name) => open(close => <SavedMealSheet items={items} name={name} close={close} />)
const savedMealSheet = saved => open(close => <SavedMealSheet saved={saved} items={saved.meal.items} name={saved.meal.name} close={close} />)

/* ---------- add food ---------- */

const AddRow = ({ name, detail, onOpen, onAdd }) => <li className="fd-add">
  <button type="button" onClick={onOpen}><span>{name}</span><small className="fd-num">{detail}</small></button>
  <RoundButton icon="plus" label={t('Add {0}, {1}', name, detail)} onClick={onAdd} />
</li>

const List = ({ title, children }) => <section>
  {title && <h4>{title}</h4>}
  <ul className="fd-card fd-list">{children}</ul>
</section>

/** Usual foods first; typing searches. Plus adds the amount shown, the name opens it. */
function AddSheet({ day, meal, focus, close }) {
  const w = useFoodWords()
  const docs = useFood(s => s.docs)
  const { foods, loaded, failed, retry } = useFoods()
  const [query, setQuery] = useState('')
  const input = useRef(null)
  useEffect(() => { if (focus) input.current?.focus() }, [])
  // What was logged from this sheet moves nothing in it: a row stays under the finger.
  const [seen] = useState(docs)
  const usual = useMemo(() => eatAgain(seen, meal, todayISO()), [seen, meal])
  const again = useMemo(() => usual.map(item => todays(item, keptFoods(docs))), [usual, docs])
  const uses = useMemo(() => lastUses(docs), [docs])
  const saved = useMemo(() => savedMeals(docs), [docs])
  const searching = query.trim() !== ''
  const found = useMemo(() => (searching ? findFoods(query, foods, uses) : NO_FOODS), [query, foods, uses])

  const log = (items, name, at = meal) => undoToast(t('Added: {0}', name), addFoods(day, at, items))
  const to = { day, meal, onDone: () => setQuery('') }
  const openQuick = start => open(shut => <QuickSheet start={start} meal={meal} submit={t('Add')} close={shut}
    onSubmit={({ name, v, meal: at }) => { log([{ src: 'quick', name, v }], name || t('Quick entry'), at); setQuery('') }} />)
  const kcal = item => w.value('kcal', kcalOf(item))
  const row = (food, item) => <AddRow key={food.ref} name={w.name(food)} detail={[w.amount(item.amount), kcal(item)].filter(Boolean).join(' · ')}
    onOpen={() => (item.amount ? addAmount(food, to) : openQuick(item))} onAdd={() => log([{ ...copyOf(food), ...(item.amount && { amount: item.amount }) }], w.short(food))} />

  return <div className="fd-sheet fd-addsheet kb-lift">
    <div className="fd-top"><h3>{mealName(meal)}</h3><button type="button" className="fd-done" onClick={close}>{t('Done')}</button></div>
    <SearchField ref={input} value={query} onChange={e => setQuery(e.target.value)} onClear={() => setQuery('')} type="search" enterKeyHint="search"
      aria-label={t('Search foods')} placeholder={t('Search in English or French')} autoComplete="off" autoCorrect="off" spellCheck={false}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    <div className="fd-pills">
      <button type="button" className="fd-pill" onClick={() => addByScan(to)}><Icon name="barcode" />{t('Scan')}</button>
      <button type="button" className="fd-pill" onClick={() => openQuick()}><Icon name="pencil" />{t('Quick entry')}</button>
      {searching && <button type="button" className="fd-pill" onClick={() => addFromLabel(to, { name: query.trim() })}><Icon name="note" />{t('Add from the label')}</button>}
    </div>
    {searching ? <>
      {found.length > 0 && <List>{found.map(f => row(f, { ...f, amount: f.src === 'quick' ? undefined : f.start }))}</List>}
      {failed ? <p className="fd-note" role="status">{t('The food list did not load.')} <button type="button" onClick={retry}>{t('Try again')}</button></p>
        : !loaded ? <p className="fd-note" role="status">{t('Loading foods…')}</p>
          : !found.length && <p className="fd-note" role="status">{t('No match for “{0}”. Try another word, or add it from the label.', query.trim())}</p>}
    </> : <>
      {again.length > 0 && <List title={t('Eat again')}>{again.map(item => row(foodFor(item, foods), item))}</List>}
      {saved.length > 0 && <List title={t('Saved meals')}>{saved.map(m => <AddRow key={m.id} name={m.meal.name}
        detail={tn('{0} food', '{0} foods', m.meal.items.length) + ' · ' + w.total('kcal', sum(m.meal.items).kcal)}
        onOpen={() => savedMealSheet(m)} onAdd={() => log(m.meal.items, m.meal.name)} />)}</List>}
      {!again.length && !saved.length && <p className="fd-note">{t('Foods you log show up here.')}</p>}
    </>}
  </div>
}
/** What is eaten anyway that carries the most protein, by the amount it was last eaten in. */
function ProteinSheet({ close }) {
  const w = useFoodWords()
  const { foods } = useFoods()
  const docs = useFood(s => s.docs)
  const [list] = useState(() => proteinFoods(docs))
  const to = { day: todayISO(), meal: mealAt(new Date()) }
  return <div className="fd-sheet">
    <div className="fd-top"><h3>{t('High-protein foods you eat')}</h3><button type="button" className="fd-done" onClick={close}>{t('Done')}</button></div>
    {list.length ? <List>{list.map(item => <AddRow key={item.ref} name={w.name(item)}
      detail={[w.amount(item.amount), t('{0} protein', w.value('protein', scaled(item).protein)), w.value('kcal', kcalOf(item))].join(' · ')}
      onOpen={() => addAmount(foodFor(item, foods), to)}
      onAdd={() => undoToast(t('Added: {0}', w.short(item)), addFoods(to.day, to.meal, [item]))} />)}</List>
      : <p className="fd-note">{t('Nothing you logged so far is high in protein. Try searching for chicken, tofu, Greek yogurt or eggs.')}</p>}
    <button type="button" className="fd-quiet" onClick={() => { close(); addFoodSheet({ ...to, focus: true }) }}>{t('Search foods')}</button>
  </div>
}
export const proteinSheet = () => open(close => <ProteinSheet close={close} />)
export const addFoodSheet = props => open(close => <AddSheet {...props} close={close} />)
