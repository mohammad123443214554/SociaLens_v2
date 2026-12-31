import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleMotion, resolveMotionId, MOTION_IDS } from '../lib/studio/motion-pack.ts'
const o = { start: 2, length: 4, duration: 1, delay: 0, intensity: 1, exit: true }
test('settles, moves, exits, deterministic', () => {
  for (const id of MOTION_IDS) {
    assert.deepEqual(sampleMotion(id, 4, o).pose, { scale: 1, offsetY: 0 })
    assert.notDeepEqual(sampleMotion(id, 2.1, o).pose, { scale: 1, offsetY: 0 })
    assert.deepEqual(sampleMotion(id, 5.9, o), sampleMotion(id, 5.9, o))
    assert.equal(sampleMotion(id, 5.9, o).phase, 'exit')
    assert.equal(sampleMotion(id, 1, o).visible, false)
  }
  assert.equal(resolveMotionId('phonk-impact'), 'beat-impact')
})
