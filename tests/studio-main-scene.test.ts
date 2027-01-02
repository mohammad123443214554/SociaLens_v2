import test from 'node:test'
import assert from 'node:assert/strict'
import { createStudioBlankMainSceneClip, createStudioMainSceneElement, resolveStudioBlankSceneColor } from '../lib/studio/main-scene.ts'

const source = {
  id: 'source-scene',
  kind: 'video' as const,
  name: 'main-scene.mp4',
  url: 'blob:main-scene',
  duration: 42,
  trimStart: 3,
  trimEnd: 31,
  timelineStart: 8,
  fileSize: 1024,
  storagePath: 'projects/project/main-scene.mp4',
}

test('converts a main scene into a full-canvas element without changing its source range', () => {
  const element = createStudioMainSceneElement(source, 'element-scene')
  assert.deepEqual(
    { id: element.id, kind: element.kind, x: element.x, y: element.y, width: element.width, height: element.height },
    { id: 'element-scene', kind: 'video', x: 0, y: 0, width: 100, height: 100 },
  )
  assert.equal(element.timelineStart, source.timelineStart)
  assert.equal(element.trimStart, source.trimStart)
  assert.equal(element.trimEnd, source.trimEnd)
  assert.equal(element.duration, source.duration)
  assert.equal(element.storagePath, source.storagePath)
  assert.equal(element.playbackRate, 1)
})

test('replaces a converted main scene with a blank checkerboard scene at the exact same timeline range', () => {
  const blank = createStudioBlankMainSceneClip(source, 'blank-scene', 'data:image/svg+xml,blank')
  assert.equal(blank.id, 'blank-scene')
  assert.equal(blank.kind, 'image')
  assert.equal(blank.isBlankScene, true)
  assert.equal(blank.name, 'Blank scene')
  assert.equal(blank.url, 'data:image/svg+xml,blank')
  assert.equal(blank.timelineStart, source.timelineStart)
  assert.equal(blank.trimStart, source.trimStart)
  assert.equal(blank.trimEnd, source.trimEnd)
  assert.equal(blank.duration, source.duration)
  assert.equal(blank.fileSize, 0)
  assert.equal(blank.storagePath, undefined)
})

test('keeps image main scenes as image elements without adding video playback speed', () => {
  const image = createStudioMainSceneElement({ ...source, kind: 'image' }, 'image-element')
  assert.equal(image.kind, 'image')
  assert.equal(image.playbackRate, undefined)
})


test('uses a white theme default for light appearance and black for dark or unresolved system appearance', () => {
  assert.equal(resolveStudioBlankSceneColor('light'), '#ffffff')
  assert.equal(resolveStudioBlankSceneColor('dark'), '#000000')
  assert.equal(resolveStudioBlankSceneColor(undefined), '#000000')
})

test('preserves a valid custom blank-scene colour regardless of the active theme', () => {
  assert.equal(resolveStudioBlankSceneColor('dark', '#aBcDeF'), '#abcdef')
  assert.equal(resolveStudioBlankSceneColor('light', '#123456'), '#123456')
})

test('ignores invalid custom colour values and falls back to the current theme', () => {
  assert.equal(resolveStudioBlankSceneColor('light', 'hotpink'), '#ffffff')
  assert.equal(resolveStudioBlankSceneColor('dark', '#12345'), '#000000')
})
