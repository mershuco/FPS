import assert from 'node:assert/strict'
import test from 'node:test'
import { applyDamage, bossCoverStage, BOSS_HEAD_MULTIPLIER, BOSS_HEALTH, clock, reload, roundHealth, Run, weapons } from '../src/state.ts'
import { PointerMotion } from '../src/pointer.ts'

test('spare magazines are unlimited and each weapon retains its own magazine', () => {
  const { ammo } = new Run()
  for (let i = 0; i < 200; i++) {
    ammo[0].mag = 0
    reload(ammo[0], 0)
    assert.equal(ammo[0].mag, 24)
  }
  ammo[1].mag = 3
  reload(ammo[0], 0)
  assert.equal(ammo[1].mag, 3)
  reload(ammo[1], 1)
  assert.equal(ammo[1].mag, 12)
})

test('a full rifle magazine of boss headshots deals 25 percent of maximum health', () => {
  const rifle = weapons[0]
  const damage = rifle.capacity * rifle.damage * BOSS_HEAD_MULTIPLIER
  assert.ok(Math.abs(damage / BOSS_HEALTH - .25) < 1e-10)
  assert.equal(bossCoverStage(roundHealth(BOSS_HEALTH - damage), BOSS_HEALTH), .75)
})

test('pointer lock rejects recentering and invalid samples while preserving ordinary motion', () => {
  const motion = new PointerMotion()
  assert.equal(motion.accepts(18, -3, 10), false)
  motion.locked(100)
  assert.equal(motion.accepts(17, 6, 120), false)
  assert.equal(motion.accepts(900, -100, 150), false)
  assert.equal(motion.accepts(Infinity, 0, 150), false)
  assert.equal(motion.accepts(144, -64, 150), true)
  assert.equal(motion.accepts(-6, 3, 151), true)
  motion.clear()
  assert.equal(motion.accepts(18, -3, 170), false)
  motion.locked(200)
  assert.equal(motion.accepts(1, 0, 246), true)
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

test('the current cover attack survives sudden health drops and stays armed below 25%', () => {
  assert.equal(bossCoverStage(900, 1050), null)
  assert.equal(bossCoverStage(787.5, 1050), .75)
  assert.equal(bossCoverStage(525, 1050), .5)
  assert.equal(bossCoverStage(262.5, 1050), .25)
  assert.equal(bossCoverStage(70, 1050), .25)
  assert.equal(bossCoverStage(0, 1050), null)
})
