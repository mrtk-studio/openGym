// What is over: finished, dropped, or deleted less than 30 days ago.
import { closed } from '../../lib/goals/list.ts'
import { addDays, progressOf } from '../../lib/goals/rules.js'
import { t } from '../../lib/i18n.js'
import { failText, Pill, useSaver } from './parts.jsx'
import { dayText, progressText, stateText } from './words.ts'

export default function ClosedGoals({ world, today, onOpen }) {
  const saver = useSaver()
  const rows = closed(world)
  return <div className="gx-body">
    <div role="alert" className="gx-stuck">{saver.failed && <p className="gx-sticky">{failText(saver.failed)}</p>}</div>
    {!rows.length && <p className="gx-plain">{t('Nothing here anymore.')}</p>}
    {rows.length > 0 && <ul className="fd-card gx-items gx-hist">{rows.map(({ id, doc, deleted }) => <li key={id}>
      <div>
        {deleted ? doc.name : <button type="button" className="gx-check" onClick={() => onOpen(id)}>{doc.name}</button>}
        <small>{deleted
          ? t('Deleted, can be restored until {0}', dayText(addDays(deleted, 30), today))
          : `${stateText(doc.state)} · ${progressText(progressOf(doc), doc.kind, doc.unit)}`}</small>
      </div>
      {deleted
        ? <Pill disabled={saver.busy} aria-label={t('Restore {0}', doc.name)} onClick={() => saver.save({ do: 'restore', goal: id })}>{t('Restore')}</Pill>
        : <Pill disabled={saver.busy} aria-label={t('Reopen {0}', doc.name)} onClick={() => saver.save({ do: 'state', goal: id, state: 'active' })}>{t('Reopen')}</Pill>}
    </li>)}</ul>}
  </div>
}
