import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LADDER, ROUND, pickRound, skillLevel } from '../shared/levels.ts'
import { existsSync } from 'node:fs'
import { ENGLISH } from '../src/games/letters/english.ts'
import { ALL_CLIPS, NUMBER_CLIPS, clipText, letterClip, numberClips } from '../shared/phrases.ts'

test('numbers are joined from recorded parts', () => {
  assert.deepEqual(numberClips(7), ['n7'])
  assert.deepEqual(numberClips(21), ['n20', 'v1'])
  assert.deepEqual(numberClips(40), ['n40'])
  assert.deepEqual(numberClips(105), ['n100', 'v5'])
  assert.deepEqual(numberClips(130), ['n100', 'v30'])
  assert.deepEqual(numberClips(999), ['n900', 'n90', 'v9'])
  assert.deepEqual(numberClips(1000), [])
  for (let n = 0; n < 1000; n++) for (const c of numberClips(n)) assert.ok(clipText(c), `${n}: ${c}`)
  assert.ok(NUMBER_CLIPS.v2.startsWith('וּ') && NUMBER_CLIPS.v30.startsWith('וּ') && NUMBER_CLIPS.v8.startsWith('וּ'))
  assert.ok(NUMBER_CLIPS.v1.startsWith('וְ') && NUMBER_CLIPS.v5.startsWith('וְ'))
  assert.equal(new Set(ALL_CLIPS).size, ALL_CLIPS.length)
})

test('a skill is comfortable only after two good days', () => {
  const day = (d: string, s: string) => [...s].map((c) => ({ day: d, ok: c === '1' }))
  assert.equal(skillLevel(day('a', '1111')), 0)
  assert.equal(skillLevel(day('a', '1111111111')), 1)
  assert.equal(skillLevel([...day('a', '11101'), ...day('b', '11111')]), 2)
  assert.equal(skillLevel([...day('a', '11101'), ...day('b', '11111'), ...day('c', '00010')]), 1)
})

test('a round fits the stage', () => {
  for (const s of ['kinder', 'grade1'] as const) {
    const r = pickRound(s, {})
    assert.equal(r.length, ROUND[s])
    assert.ok(r.every((k) => LADDER[s].includes(k)))
  }
  assert.deepEqual(new Set(pickRound('kinder', {})), new Set(['count5', 'match5', 'build5']))
  assert.equal(pickRound('kinder', Object.fromEntries(LADDER.kinder.map((k) => [k, 2]))).length, 5)
})

test('every skill makes solvable questions', async () => {
  const { makeQuestion } = await import('../src/games/math/questions.ts')
  for (const st of ['kinder', 'grade1'] as const) for (const s of LADDER[st]) for (let i = 0; i < 300; i++) {
    const q = makeQuestion(s, st === 'kinder')
    for (const x of q.line) assert.ok(typeof x === 'number' ? numberClips(x).length : clipText(x), `${s} ${x}`)
    if (q.mode === 'choice') {
      assert.ok(q.options.includes(q.answer), `${s}: ${q.answer} not in ${q.options}`)
      assert.equal(new Set(q.options).size, q.options.length)
      if (st === 'kinder') assert.equal(q.options.length, 3)
      const v = q.visual
      if (v.t === 'items') assert.equal(q.answer, String(v.n))
      if (v.t === 'vases') assert.equal(Number(q.answer) + v.a, v.total)
      if (v.t === 'frames') assert.equal(v.a.filter(Boolean).length === v.b.filter(Boolean).length, q.answer === '=')
    }
    if (q.mode === 'build') assert.ok(q.target >= 1 && q.target <= (s === 'build5' ? 5 : 10))
    if (q.mode === 'order') assert.equal(new Set(q.nums).size, 4)
  }
})

test('26 English letters, each with strokes and a recording in both voices', () => {
  assert.equal(ENGLISH.map((l) => l.char).join(''), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')
  for (const l of ENGLISH) {
    assert.ok(l.strokes.length && l.strokes.every((d) => d.startsWith('M')), l.char)
    assert.equal(clipText(letterClip(l.char)), l.char)
    for (const v of ['lady', 'cow']) assert.ok(existsSync(new URL(`../public/voice/${v}/${letterClip(l.char)}.mp3`, import.meta.url)), `${v} ${l.char}`)
  }
})
