import TodayTitle from './TodayTitle.jsx'
import { t } from '../../lib/i18n.js'

// The first screen of a new install: no routines yet, nothing open. It answers one question, "how do
// I start?", with three steps. The main button (views/Home.jsx) opens the starter plans; building a
// plan by hand and training freestyle stay, as quiet text actions. Presentation only.
export default function TodayNewUser({ onBuild, onFreestyle }) {
  const steps = [t('Choose a routine'), t('Choose your training days'), t('Start your first workout')]
  return <section aria-label={t('Welcome')}>
    <TodayTitle names={[t("Let's build your first week.")]} />
    <ol className="td-steps">
      {steps.map((s, i) => <li key={i} className="td-row"><span className="td-step-n" aria-hidden="true">{i + 1}</span>{s}</li>)}
    </ol>
    <div className="td-alt">
      <button type="button" onClick={onBuild}>{t('Build my own plan')}</button>
      <button type="button" onClick={onFreestyle}>{t('Train without a plan')}</button>
    </div>
  </section>
}
