// Packaged food: scanning its barcode, or typing its nutrition label when nobody knows it.
import { useEffect, useRef, useState } from 'react'
import { keptFoods } from '../../lib/food/kept.ts'
import { foodFromLabel, labelOf, tooMuch } from '../../lib/food/label.ts'
import { useFood } from '../../lib/food/live.ts'
import { keepFood } from '../../lib/food/log.ts'
import { lookUp, productCode } from '../../lib/food/products.ts'
import { NUTRIENTS } from '../../lib/food/types.ts'
import { parseAmount, parseValue } from '../../lib/food/values.ts'
import { uid } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { MOBILE } from '../../lib/mobile.js'
import { MODULE_MISSING, scanCode, webScanner } from '../../lib/scan.js'
import { decodeProduct } from '../../lib/scan-web.js'
import { useUI } from '../../store/useUI.js'
import { useCamera } from '../CameraScan.jsx'
import Icon from '../Icon.jsx'
import { Field, Pills } from '../entry-parts.jsx'
import { useFoodWords, valueName } from './parts.jsx'

const open = render => useUI.getState().openSheet(render)

/* ---------- scan ---------- */

// The thin bars of a package need more than the 640 pixels a browser gives unasked.
const SHARP = { width: { ideal: 1920 }, height: { ideal: 1080 } }

function Camera({ onCode }) {
  const latest = useRef(onCode)
  latest.current = onCode
  const [found] = useState(() => code => latest.current(code))
  const { videoRef, error } = useCamera(decodeProduct, found, SHARP)
  if (error) return <p className="fd-note" role="status">{error === 'denied'
    ? t('Camera access was denied. Allow it in your browser, or type the number below the barcode.')
    : t('No camera available here. Type the number below the barcode.')}</p>
  return <>
    <div className="cam-wrap fd-cam">
      <video ref={videoRef} playsInline muted autoPlay />
      <div className="cam-frame" aria-hidden="true" />
    </div>
    <p className="fd-note">{t('Point the camera at the barcode.')}</p>
  </>
}

const WHY = () => ({
  missing: t('We couldn’t find this product. Add it from the label once, and the next scan finds it.'),
  offline: t('You’re offline. Only products you’ve used before can be found.'),
  guest: t('Products are looked up when you’re signed in. Without an account, add it from the label once and the next scan finds it.'),
  failed: t('The product list did not answer. Try again, or add it from the label.'),
  values: t('We found this product, but not its calories. Add them from the label.'),
  other: t('That is not a product barcode.'),
})

/** `onFood` gets a food to set the amount of, `onLabel` what is known of one that has to be typed. */
function ScanSheet({ onFood, onLabel, close }) {
  const [state, setState] = useState({ at: 'camera' })   // or { at: 'looking' }, { at: 'stuck', why, code, food }
  const [web, setWeb] = useState(!MOBILE)
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const go = async code => {
    if (!code) { setState({ at: 'stuck', why: 'other' }); return }
    const kept = keptFoods(useFood.getState().docs).byCode(code.id)
    if (kept) { close(); onFood(kept); return }
    setState({ at: 'looking' })
    const got = await lookUp(code)
    if (!here.current) return
    if (got.food && got.food.v.kcal !== null) { close(); onFood(got.food) }
    else setState({ at: 'stuck', why: got.why ?? 'values', code, food: got.food })
  }
  // The phone apps bring a camera screen of their own; without it, or when it fails, this sheet's.
  const native = async () => {
    try {
      if (await webScanner()) { setWeb(true); return }
      const code = await scanCode()
      if (code && here.current) await go(productCode(code.value, code.fmt))
    } catch (e) {
      if (e?.message !== MODULE_MISSING) console.warn('scan:', e?.message)
      setWeb(true)
    }
  }
  useEffect(() => { if (MOBILE) void native() }, [])
  const again = () => { setState({ at: 'camera' }); if (!web) void native() }
  const stuck = state.at === 'stuck'
  const digits = text.replace(/[\s-]/g, '')

  return <div className="fd-sheet fd-scan kb-lift">
    <h3>{t('Scan a barcode')}</h3>
    {state.at === 'camera' && web && <Camera onCode={code => { void go(productCode(code.value, code.fmt)) }} />}
    <div role="status" className="fd-status">
      {state.at === 'looking' && <p className="fd-note">{t('Looking it up…')}</p>}
      {stuck && <p className="fd-note">{WHY()[state.why]}</p>}
    </div>
    {stuck && <div className="fd-pair">
      {state.code && <button type="button" className="fd-main" onClick={() => { close(); onLabel({ code: state.code.id, food: state.food }) }}>{t('Add from the label')}</button>}
      {['offline', 'failed'].includes(state.why) && <button type="button" className="fd-alt" onClick={() => { void go(state.code) }}>{t('Try again')}</button>}
    </div>}
    {(stuck || (state.at === 'camera' && !web)) && <button type="button" className="fd-alt" onClick={again}><Icon name="barcode" />{stuck ? t('Scan another') : t('Open the camera')}</button>}
    <form className="fd-number" onSubmit={e => {
      e.preventDefault()
      const code = productCode(text)
      setWrong(!code)
      if (code) void go(code)
    }}>
      <Field label={t('Barcode number')} value={text} onChange={s => { setText(s); setWrong(false) }} inputMode="numeric" maxLength={24}
        aria-invalid={wrong || undefined} aria-describedby={wrong ? 'fd-wrong' : undefined} />
      <button type="submit" className="fd-alt" disabled={digits.length < 8 || state.at === 'looking'}>{t('Look up')}</button>
      {wrong && <p id="fd-wrong" className="fd-err" role="alert">{t('Check the number: a digit is wrong or missing.')}</p>}
    </form>
  </div>
}
export const scanSheet = props => open(close => <ScanSheet {...props} close={close} />)

/* ---------- a nutrition label ---------- */

const MAIN_VALUES = ['protein', 'carbs', 'fat']
const MORE_VALUES = ['fibre', 'sugar', 'satFat', 'sodium']

/** Labels give values per serving, so this does too. A blank value is unknown, not 0. */
function LabelSheet({ code, food, name: typedName, onSaved, close }) {
  const w = useFoodWords()
  const [start] = useState(() => labelOf(food))
  const [name, setName] = useState(food ? w.name(food) : typedName ?? '')
  const [brand, setBrand] = useState(start.brand)
  const [sizeText, setSize] = useState(w.typed(start.size))
  const [base, setBase] = useState(start.liquid ? 'ml' : 'g')
  const [texts, setTexts] = useState(() => Object.fromEntries(NUTRIENTS.map(n => [n, w.typed(start.v[n])])))

  const size = parseAmount(sizeText)
  const v = Object.fromEntries(NUTRIENTS.map(n => [n, parseValue(texts[n])]))
  const unread = NUTRIENTS.filter(n => texts[n].trim() !== '' && v[n] === null)
  const heavy = size === null ? [] : tooMuch(size, v)
  const ready = name.trim() !== '' && size !== null && v.kcal !== null && !unread.length && !heavy.length
  const value = n => <Field key={n} label={valueName(n)} value={texts[n]} onChange={s => setTexts(x => ({ ...x, [n]: s }))}
    suffix={n === 'kcal' ? 'kcal' : n === 'sodium' ? 'mg' : 'g'} inputMode="decimal"
    error={unread.includes(n) ? t('Enter a number') : heavy.includes(n) ? t('Too much for this serving') : null} />

  return <form className="fd-sheet fd-label kb-lift" onSubmit={e => {
    e.preventDefault()
    if (!ready) return
    const own = foodFromLabel({ name, brand, size, liquid: base === 'ml', v }, code ? 'own:' + code : food?.src === 'own' ? food.ref : 'own:' + uid())
    keepFood(own)
    close(); onSaved(own)
  }}>
    <h3>{t('Add from the label')}</h3>
    {code && <p className="fd-src fd-num">{t('Barcode {0}, kept for the next scan', code)}</p>}
    <Field label={t('Food name')} value={name} onChange={setName} maxLength={120} />
    <Field label={t('Brand (optional)')} value={brand} onChange={setBrand} maxLength={80} />
    <div className="fd-two">
      <Field label={t('Serving size')} value={sizeText} onChange={setSize} suffix={base === 'ml' ? 'mL' : 'g'} inputMode="decimal" />
      <Pills label={t('Measured in')} options={[{ id: 'g', label: 'g' }, { id: 'ml', label: 'mL' }]} value={base} onChange={setBase} />
    </div>
    <h4>{t('Per serving')}</h4>
    {value('kcal')}
    <div className="fd-three">{MAIN_VALUES.map(value)}</div>
    <p className="fd-note">{t('Leave a value blank if you don’t know it.')}</p>
    <details className="fd-more" open={MORE_VALUES.some(n => heavy.includes(n) || unread.includes(n)) || undefined}>
      <summary>{t('More values')}<Icon name="chevronDown" /></summary>
      <div className="fd-two">{MORE_VALUES.map(value)}</div>
    </details>
    <button type="submit" className="fd-main" disabled={!ready}>{t('Save and set the amount')}</button>
  </form>
}
export const labelSheet = props => open(close => <LabelSheet {...props} close={close} />)
