// A real number, on a day that has come. Also used to correct one already entered.
import { useState } from 'react'
import { parseMoney } from '../../lib/goals/money.js'
import { currentValue } from '../../lib/goals/rules.js'
import { t } from '../../lib/i18n.js'
import { Field } from '../entry-parts.jsx'
import { DateField, NoteField, Pill, SaveButton, useSaver } from './parts.jsx'
import { amountText, notNumber, typedText } from './words.ts'

export default function UpdatePanel({ held: { id, doc }, wrong, today, onDone }) {
  const saver = useSaver()
  const [text, setText] = useState(wrong ? typedText(wrong.value) : '')
  const [day, setDay] = useState(today)
  const [note, setNote] = useState('')
  const value = parseMoney(text)
  const dayError = day > today ? t('Choose today or an earlier day') : day && day < doc.plans[0].day ? t('That is before the goal started') : null
  const ready = value !== null && !!day && !dayError
  const save = () => saver.save(wrong ? { do: 'correct', goal: id, update: wrong.id, value } : { do: 'update', goal: id, value, day, note: note.trim() }, onDone)
  return <form className="gx-body" onSubmit={e => { e.preventDefault(); if (ready) void save() }}>
    <div>
      <Field label={wrong ? t('Correct value') : doc.kind === 'down' ? t('New balance') : t('New total')} value={text} onChange={setText} suffix={doc.unit} inputMode="decimal"
        autoFocus={!wrong} error={text.trim() && value === null ? notNumber() : null} />
      <p className="gx-small">{wrong ? t('The history keeps what it said before') : t('{0} at the last update', amountText(currentValue(doc), doc.unit))}</p>
    </div>
    {!wrong && <>
      <DateField label={t('Date')} value={day} onChange={setDay} min={doc.plans[0].day} max={today} error={dayError} />
      <NoteField label={t('Note (optional)')} value={note} onChange={setNote} />
    </>}
    <SaveButton saver={saver} disabled={!ready}>{t('Save')}</SaveButton>
    {wrong && <Pill className="gx-wide" disabled={saver.busy} onClick={() => saver.save({ do: 'remove-update', goal: id, update: wrong.id }, onDone)}>{t('Remove this update')}</Pill>}
  </form>
}
