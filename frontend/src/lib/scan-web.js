// Browser-side code decoding for the gym check-in — the PWA half of lib/scan.js. The app build
// hands scanning to ML Kit; here in a browser tab (installed PWA on a phone, most often) we do
// it ourselves: draw the source — an uploaded photo or a live <video> frame — onto an offscreen
// canvas and decode the pixels.
//
// Decoders, tried in order:
//   1. BarcodeDetector — the browser's own (Chrome/Edge on Android, Samsung Internet). Native
//      speed and quality when it exists; asked for QR and the 1D formats we can redraw.
//   2. jsQR (Apache-2.0, see NOTICE.md) — pure JS QR, works everywhere including iOS Safari,
//      which has no BarcodeDetector. Loaded with a dynamic import so it only ships when someone
//      scans.
//   3. lib/barcode.js — our own 1D reader, for the same browsers jsQR covers.
//
// decodeImageData is the pure core (pixels in, string out) and is what the unit test exercises;
// decodeSource wraps it with the canvas plumbing the browser paths need.
import { normalizeFmt } from './qr.js'
import { decodeBarcodeImage, decodeProductImage } from './barcode.js'

let _jsqr = null
async function loadJsQr() {
  if (!_jsqr) _jsqr = (await import('jsqr')).default
  return _jsqr
}

const CARDS = ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a']
const PRODUCTS = ['ean_13', 'ean_8', 'upc_a', 'upc_e']
const _detectors = new Map()
function nativeDetector(formats) {
  if (!_detectors.has(formats)) {
    let d = false
    try { if (typeof BarcodeDetector === 'function') d = new BarcodeDetector({ formats }) } catch (e) { /* none, or not these */ }
    _detectors.set(formats, d)
  }
  return _detectors.get(formats)
}
async function detect(formats, source) {
  const det = nativeDetector(formats)
  if (!det) return null
  try {
    const b = (await det.detect(source) || []).find(x => x.rawValue)
    return b ? { value: b.rawValue, fmt: normalizeFmt(b.format) } : null
  } catch (e) { return null /* our own readers have a go */ }
}

// { data, width, height } (an ImageData or anything shaped like one) → { value, fmt } | null.
// jsQR, then our 1D reader; the native detector wants a drawable, not raw pixels, so it lives
// in decodeSource.
export async function decodeImageData(img) {
  if (!img || !img.data || !img.width || !img.height) return null
  const jsQR = await loadJsQr()
  const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })
  return hit && hit.data ? { value: hit.data, fmt: 'qrcode' } : decodeBarcodeImage(img)
}

// Decode from anything drawImage accepts: <video>, <img>, ImageBitmap, canvas. The source is
// scaled down to at most `max` px on its long edge — plenty for a QR, and it keeps jsQR fast
// enough to run on every few video frames on a phone. A still photo gets more pixels (PHOTO_MAX):
// the thin bars of a 1D code on a card that fills only part of the shot need them. Reuses one
// canvas across calls.
const MAX = 800, PHOTO_MAX = 1600, PRODUCT_MAX = 1280
let _canvas = null
function draw(source, max) {
  const sw = source.videoWidth || source.naturalWidth || source.width || 0
  const sh = source.videoHeight || source.naturalHeight || source.height || 0
  if (!sw || !sh) return null
  const k = Math.min(1, max / Math.max(sw, sh))
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k))
  if (!_canvas) _canvas = document.createElement('canvas')
  _canvas.width = w; _canvas.height = h
  const ctx = _canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(source, 0, 0, w, h)
  return () => ctx.getImageData(0, 0, w, h)
}

export async function decodeSource(source, max = MAX) {
  const pixels = draw(source, max)
  if (!pixels) return null
  const hit = await detect(CARDS, _canvas)
  return hit ? { ...hit, fmt: hit.fmt || 'qrcode' } : decodeImageData(pixels())
}

// The barcode of a food package (EAN, UPC) in a camera frame, and nothing else: a QR code beside it
// is not what was meant.
export async function decodeProduct(source) {
  const pixels = draw(source, PRODUCT_MAX)
  return pixels && (await detect(PRODUCTS, _canvas) || decodeProductImage(pixels()))
}

// A picked File → { value, fmt } | null. createImageBitmap honours EXIF orientation where the
// browser supports it, which matters for photos of a card taken in portrait.
export async function importCodeFromImageWeb(file) {
  if (!file) return null
  let bmp
  if (typeof createImageBitmap === 'function') {
    bmp = await createImageBitmap(file)
  } else {
    bmp = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('bad image'))
      img.src = URL.createObjectURL(file)
    })
  }
  try { return await decodeSource(bmp, PHOTO_MAX) } finally { if (bmp.close) bmp.close() }
}
