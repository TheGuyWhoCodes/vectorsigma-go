import { expect, test } from 'vitest'
import { axisOf, landing, resist } from '../src/renderer/src/deck'

test('a small move is still a tap, and a clear one picks a direction', () => {
  expect(axisOf(6, 5)).toBeNull()
  expect(axisOf(-14, 6)).toBe('x')
  expect(axisOf(5, 18)).toBe('y')
})

test('a swipe lands on the nearest page, or the next one after a flick', () => {
  expect(landing(1, 1.3, 0, 3)).toBe(1)
  expect(landing(1, 1.6, 0, 3)).toBe(2)
  expect(landing(1, 1.15, 3, 3)).toBe(2)
  expect(landing(1, 0.85, -3, 3)).toBe(0)
  // Changing your mind halfway goes back.
  expect(landing(1, 1.7, -2, 3)).toBe(1)
})

test('one swipe moves one page at most, and never past the ends', () => {
  expect(landing(1, 1.9, 20, 5)).toBe(2)
  expect(landing(0, -0.1, -9, 3)).toBe(0)
  expect(landing(3, 3.2, 9, 3)).toBe(3)
})

test('pulling past an end gives a little', () => {
  expect(resist(1.5, 3)).toBe(1.5)
  expect(resist(-1, 3)).toBeCloseTo(-0.12)
  expect(resist(4, 3)).toBeCloseTo(3.2)
})
