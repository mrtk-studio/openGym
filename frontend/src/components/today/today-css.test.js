// The main button of Today and the rest timer share the foot of the screen; neither covers the other.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(process.cwd(), 'src/components/today/today.css'), 'utf8')
const index = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

describe("Today's main button", () => {
  it('stands above the timer while a rest runs', () => {
    const timer = +index.match(/#timer\{[^}]*bottom:calc\((\d+)px \+ var\(--sab\)\)/)[1]
    const go = css.match(/body\.resting \.today-go\{bottom:calc\((\d+)px \+ ([\d.]+)rem/)
    expect(+go[1]).toBeGreaterThanOrEqual(timer)
    expect(+go[2]).toBeGreaterThanOrEqual(4.5)   // the timer's own height, which grows with the text
  })
  it('stands above the two-row bar of holds that start by themselves', () => {
    expect(css).toMatch(/body\.resting:has\(#timer\.auto\) \.today-go\{bottom:calc\([^}]*\)\}/)
    expect(css).toMatch(/body\.resting:has\(#timer\.auto\) \.today\.has-go\{padding-bottom:/)
  })
  it('has its own places on a computer, where the tab bar floats and the timer sits higher', () => {
    const wide = css.slice(css.indexOf('@media (min-width:1000px)'))
    expect(wide).toMatch(/\.today-go\{bottom:/)
    expect(wide).toMatch(/body\.resting \.today-go\{bottom:/)
  })
  it('leaves room to scroll the last row clear of it', () => {
    expect(css).toMatch(/\.today\.has-go\{padding-bottom:\d+px\}/)
    expect(css).toMatch(/body\.resting \.today\.has-go\{padding-bottom:\d+px\}/)
  })
})
