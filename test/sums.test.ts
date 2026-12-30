import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { STEPS, SUM_ROUND, answerOf, bringBack, currentStep, factId, hardFacts, parseSum, picFor, pickSums, stepLevel, sumKey, type SumAnswer } from '../shared/sums.ts'
import { clipText } from '../shared/phrases.ts'

const a = (o: Partial<SumAnswer> = {}): SumAnswer => ({ step: 1, fact: '1+2', pic: 0, help: false, miss: 0, day: 'a', ...o })
const many = (n: number, o: Partial<SumAnswer> = {}) => Array.from({ length: n }, () => a(o))

test('the steps cover every exercise within ten', () => {
  const early = new Set(STEPS.slice(0, 8).flatMap((s) => s.facts.map(factId)))
  for (let x = 1; x <= 9; x++) for (let y = 1; x + y <= 10; y++) { assert.ok(early.has(`${x}+${y}`), `${x}+${y}`); assert.ok(early.has(`${x + y}-${y}`), `${x + y}-${y}`) }
  for (const s of STEPS) for (const f of s.facts) {
    assert.ok(answerOf(f) >= 0 && answerOf(f) <= 10 && f.a <= 10 && (f.op !== '?' || f.a + f.b === 10), factId(f))
    assert.ok(sumKey({ step: 9, fact: factId(f), pic: 2, help: true }).length <= 20)
  }
})

test('an answer survives the trip through an event key', () => {
  for (const x of [a({ fact: '10-3', pic: 1, help: true, miss: 2 }), a({ step: 6, fact: '7?3', pic: 2 })]) assert.deepEqual(parseSum(sumKey(x), x.miss, x.day), x)
  assert.equal(parseSum('count', 0, 'a'), null)
})

test('the picture fades with success and returns after two hard exercises', () => {
  const pic = (l: SumAnswer[]) => picFor(l, 1)
  assert.equal(pic([]), 2)
  assert.equal(pic(many(3)), 2)
  assert.equal(pic([...many(3), a({ miss: 1 }), a()]), 1)
  assert.equal(pic([...many(3), a({ help: true }), a({ help: true })]), 2)
  assert.equal(pic(many(8)), 0)
  assert.equal(pic([...many(8), a({ miss: 2 })]), 0)
  assert.equal(pic([...many(8), a({ miss: 2 }), a({ miss: 3 })]), 2)
  assert.equal(pic([...many(8), ...many(5, { step: 2, miss: 3 })]), 0)
})

test('a step is comfortable only without a picture, on two days', () => {
  assert.equal(stepLevel([], 1), 0)
  assert.equal(stepLevel([...many(9, { pic: 2 }), ...many(9, { pic: 2, day: 'b' })], 1), 1)
  assert.equal(stepLevel([...many(9, { help: true }), ...many(9, { help: true, day: 'b' })], 1), 1)
  const good = [...many(5), ...many(5, { day: 'b' })]
  assert.equal(stepLevel(good, 1), 2)
  assert.equal(currentStep([]), 1)
  assert.equal(currentStep(good), 2)
  assert.equal(currentStep(STEPS.flatMap((_, i) => good.map((x) => ({ ...x, step: i + 1 })))), 9)
})

test('a round: four current, one review, one easy, no repeats', () => {
  for (let cur = 1; cur <= 9; cur++) for (let k = 0; k < 200; k++) {
    const all = STEPS.slice(0, cur - 1).flatMap((s, i) => [...many(5), ...many(5, { day: 'b' })].map((x) => ({ ...x, step: i + 1, fact: factId(s.facts[0]) })))
    const r = pickSums(all)
    assert.equal(r.length, SUM_ROUND)
    assert.ok([0, 1, 3, 4].every((i) => r[i].step === cur))
    assert.ok(r[2].step <= cur && r[5].step === 1 && r[5].f.b === 1)
    assert.ok(r.filter((t) => t.f.a === 0 || t.f.b === 0).length <= 1)
    if (cur !== 7) assert.equal(new Set(r.map((t) => factId(t.f))).size, SUM_ROUND, `step ${cur}`)
  }
})

test('a hard exercise comes back once and the round keeps its length', () => {
  const r = pickSums([])
  const b = bringBack(r, 1)
  assert.equal(b.length, SUM_ROUND)
  assert.equal(b[3], r[1])
  assert.equal(bringBack(b, 3), b)
  assert.equal(bringBack(r, 5), r)
  assert.equal(bringBack(r, 4)[5], r[4])
  assert.deepEqual(hardFacts([a({ miss: 1 }), a({ fact: '2+2' })]), [{ step: 1, fact: '1+2' }])
  assert.deepEqual(hardFacts([a({ miss: 1 }), a()]), [])
  assert.equal(factId(pickSums([a({ fact: '2+2', miss: 1 })])[2].f), '2+2')
})

test('the new sentences are recorded in both voices', () => {
  for (const id of ['plus', 'minus', 'equals', 'together', 'left', 'howmany', 'picnic', 'check', 'count2', 'pic', 'done2']) {
    assert.ok(clipText(id, 'm') && clipText(id, 'f'))
    for (const v of ['lady', 'cow']) assert.ok(existsSync(new URL(`../public/voice/${v}/${id}.mp3`, import.meta.url)), `${v} ${id}`)
  }
})
