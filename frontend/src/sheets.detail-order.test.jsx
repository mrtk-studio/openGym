// @vitest-environment happy-dom
// The exercise sheet answers "how do I do this?" first: picture, then the steps, then your numbers.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { EXIDX } from './lib/exercises.js'
import { exerciseDetailSheet } from './sheets.jsx'

it('puts the picture and the steps ahead of the calculators', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toasts: [] })
  useStore.setState({ S: { ...JSON.parse(JSON.stringify(DEF)), unit: 'kg' }, user: null })
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  exerciseDetailSheet(EXIDX['0025'])
  const sheet = useUI.getState().sheets.at(-1)
  act(() => root.render(sheet.render(() => {})))
  // The steps come in their own chunk the first time a sheet asks for them.
  await vi.waitFor(() => act(async () => { expect(host.querySelector('.steps-list')).toBeTruthy() }), { timeout: 5000 })
  const media = host.querySelector('.exdetail .exmedia'), steps = host.querySelector('.exdetail .steps-list')
  expect(media).toBeTruthy()
  expect(media.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const later = [...host.querySelectorAll('h4.sec')].filter(h => h.textContent !== 'How to')
  for (const h of later) expect(steps.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  act(() => root.unmount()); host.remove()
})
