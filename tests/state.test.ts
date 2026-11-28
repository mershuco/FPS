import assert from 'node:assert/strict'
import test from 'node:test'
import { applyDamage, clock, reload, Run } from '../src/state.ts'

test('reload transfers only available rounds and keeps ammunition independent', () => {
  const { ammo } = new Run()
  ammo[0] = { mag: 12, reserve: 3 }
  reload(ammo[0], 0)
  assert.deepEqual(ammo, [{ mag: 15, reserve: 0 }, { mag: 12, reserve: 36 }])
  reload(ammo[0], 0)
  assert.equal(ammo[0].mag + ammo[0].reserve, 15)
})

test('shield absorbs damage first and health cannot become negative', () => {
  const run = new Run()
  assert.equal(applyDamage(run, 81), 6)
  assert.equal(run.shield, 0)
  assert.equal(run.hp, 94)
  assert.equal(applyDamage(run, 150), 94)
  assert.equal(run.hp, 0)
})

test('time freezes while paused, and timeout records a single outcome', () => {
  const run = new Run()
  run.tick(50)
  assert.equal(run.stats.time, 0)
  run.active = true
  run.tick(299.5)
  assert.equal(clock(300 - run.stats.time), '00:01')
  run.tick(.6)
  assert.equal(run.stats.time, 300)
  assert.equal(run.outcome, 'timeout')
  assert.equal(run.finish('escaped'), false)
  assert.equal(run.active, false)
})

test('a new run resets vitals, ammunition, stats and outcome', () => {
  const old = new Run()
  old.hp = 19; old.ammo[0].mag = 2; old.stats.kills = 9; old.finish('dead')
  const next = new Run()
  assert.equal(next.hp, 100)
  assert.equal(next.shield, 75)
  assert.equal(next.ammo[0].mag, 24)
  assert.equal(next.stats.kills, 0)
  assert.equal(next.outcome, null)
})
