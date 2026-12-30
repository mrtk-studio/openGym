/* A routine's weights, from the trainer's unit into the member's. A routine carries bare numbers in
 * the unit of the profile it lives in, so a copy for someone who trains in the other one is
 * converted: 135 lb is 61.25 kg, never 135 kg.
 *
 * The same rules as the app's own unit switch (frontend lib/units.js, which the api image does not
 * have): weights to what a gym can load, steps to their usual counterpart, and an exercise shown in
 * a unit of its own (S.exUnit) exactly. test/trainer-units.test.js holds the two together. */
const LB_PER_KG = 2.2046226218;
const LB_KG = 0.45359237;
const STEP_PAIRS = [[0.1, 0.25], [0.25, 0.5], [0.5, 1], [1, 2], [1.25, 2.5], [2.5, 5], [5, 10], [10, 20]]; // kg, lb

const unitOf = S => (S?.unit === 'lb' ? 'lb' : 'kg');
const usable = v => v != null && v !== '' && Number.isFinite(Number(v));
const pinOf = (S, id) => {
  const v = S?.exUnit?.[id];
  const u = v && typeof v === 'object' ? v.unit : v;
  return u === 'kg' || u === 'lb' ? u : null;
};

const grid = (v, to) => (!usable(v) ? v : to === 'lb' ? Math.round(v * LB_PER_KG * 2) / 2 : Math.round(v / LB_PER_KG * 4) / 4);
function exact(v, to, places) {
  if (!usable(v)) return v;
  const p = 10 ** places;
  return Math.round((to === 'lb' ? v / LB_KG : v * LB_KG) * p) / p;
}
function step(v, to, places) {
  const [a, b] = to === 'lb' ? [0, 1] : [1, 0];
  const pair = STEP_PAIRS.find(p => Math.abs(p[a] - v) < 1e-6);
  return pair ? pair[b] : exact(v, to, places);
}

/** A copy of `routine` (written in `trainer`'s unit) with every weight in `member`'s. */
export function routineInUnitOf(routine, trainer, member) {
  const to = unitOf(member);
  if (unitOf(trainer) === to) return routine;
  return { ...routine, ex: routine.ex.map(e => {
    const pin = pinOf(member, e.id) || pinOf(trainer, e.id);
    const w = v => (pin ? exact(v, to, pin === to ? 3 : 4) : grid(v, to));
    const inc = v => step(v, to, pin ? 4 : 2);
    const out = { ...e };
    if (out.weight != null) out.weight = w(out.weight);
    // On anything but reps the step is seconds or distance, not a load.
    if (out.inc > 0 && (out.mode == null || out.mode === 'reps')) out.inc = inc(out.inc);
    if (out.backoffStep > 0) out.backoffStep = inc(out.backoffStep);
    if (Array.isArray(out.warmup)) out.warmup = out.warmup.map(x => (x && x.weight != null ? { ...x, weight: w(x.weight) } : x));
    if (Array.isArray(out.pyramidWeight)) out.pyramidWeight = out.pyramidWeight.map(x => (x > 0 ? w(x) : x));
    return out;
  }) };
}
