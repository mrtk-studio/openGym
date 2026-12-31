// Product barcodes as a phone camera sees them (iOS Safari has no reader of its own).
import { describe, expect, it } from 'vitest'
import { decodeProductImage, encodeBars, expandUpce } from './barcode.js'

const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647

/** A barcode on a package: `px` per bar, blurred, noisy, tilted, unevenly lit. */
function shot(value, fmt, { px = 3, blur = 0, noise = 0, tilt = 0, dim = 0, contrast = 1, spread = 0, seed = 7, w = 720, h = 240, flip = false } = {}) {
  const mods = encodeBars(value, fmt), rnd = random(seed)
  const x0 = (w - mods.length * px) / 2
  const dark = x => { const m = Math.floor((x - x0) / px); return m >= 0 && m < mods.length && mods[m] === 1 }
  const ink = (x, y) => { const u = x + (y - h / 2) * tilt; let n = 0; for (let k = 0; k < 8; k++) { const s = u + k / 8; n += dark(s) || (spread && (dark(s - spread) || dark(s + spread))) ? 1 : 0 } return n / 8 }
  const out = new Uint8ClampedArray(w * h * 4)
  const reach = Math.ceil(blur * 2.5)
  const kernel = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-(((i - reach) / (blur || 1)) ** 2) / 2))
  const total = kernel.reduce((a, b) => a + b, 0)
  for (let y = 0; y < h; y++) {
    const row = Float32Array.from({ length: w }, (_, x) => ink(x, y))
    for (let x = 0; x < w; x++) {
      let v = 0
      kernel.forEach((k, i) => { v += k * (row[Math.min(w - 1, Math.max(0, x + i - reach))]) })
      const light = 235 - dim * (x / w)
      const lum = light * (1 - contrast * 0.88 * v / total) + (rnd() - 0.5) * noise
      const i = ((flip ? h - 1 - y : y) * w + (flip ? w - 1 - x : x)) * 4
      out[i] = out[i + 1] = out[i + 2] = lum; out[i + 3] = 255
    }
  }
  return { data: out, width: w, height: h }
}
const turned = ({ data, width, height }) => {
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 4; c++) out[(x * height + (height - 1 - y)) * 4 + c] = data[(y * width + x) * 4 + c]
  return { data: out, width: height, height: width }
}

const CODES = [['0068100084245', 'ean13'], ['3017620422003', 'ean13'], ['96385074', 'ean8'], ['04252614', 'upce'], ['06827465', 'upce']]
const HARD = {
  'a clean print': {}, 'thin bars': { px: 1.7 }, 'out of focus': { px: 3.1, blur: 1.9, noise: 15 }, 'grain in poor light': { px: 3, blur: 1, noise: 60 },
  'a shadow across it': { px: 3, blur: 1, dim: 190, noise: 10 }, 'held at an angle': { px: 3, tilt: 0.25, blur: 0.8 }, 'faded print': { contrast: 0.35, blur: 1, noise: 12 },
  'ink that spread': { px: 3, spread: 0.5, blur: 0.8 }, 'upside down': { flip: true, blur: 1 },
}
describe('a product barcode in a camera frame', () => {
  for (const [name, how] of Object.entries(HARD)) it('reads ' + name, () => {
    for (const [value, fmt] of CODES) expect(decodeProductImage(shot(value, fmt, how)), value).toEqual({ value, fmt })
  })
  it('reads a package held sideways', () => { expect(decodeProductImage(turned(shot('0068100084245', 'ean13', { blur: 1 })))).toEqual({ value: '0068100084245', fmt: 'ean13' }) })
  it('never makes a code up', () => {
    const wrong = []
    for (let seed = 1; seed <= 60; seed++) {
      const got = decodeProductImage(shot('0068100084245', 'ean13', { px: 1.5 + (seed % 5) / 5, blur: 1 + (seed % 7) / 4, noise: seed * 2, tilt: (seed % 6) / 8, seed }))
      if (got && got.value !== '0068100084245') wrong.push(got.value)
    }
    const rnd = random(99)
    for (let k = 0; k < 20; k++) { const got = decodeProductImage({ width: 400, height: 100, data: Uint8ClampedArray.from({ length: 160000 }, () => rnd() * 255) }); if (got) wrong.push(got.value) }
    expect(wrong).toEqual([])
    for (const x of [null, {}, { data: new Uint8ClampedArray(16), width: 2, height: 2 }]) expect(decodeProductImage(x)).toBeNull()
  })
  it('knows the long number of a short code', () => {
    expect(expandUpce('04252614')).toBe('042100005264')
    expect(expandUpce('06827465')).toBe('068274000065')
    for (const no of ['04252615', '24252614', '0425261', '96385074']) expect(expandUpce(no)).toBeNull()
  })
})
