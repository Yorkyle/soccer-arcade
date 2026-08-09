export function resolveMovement(keyboardX, keyboardY, touchX, touchY) {
  const keyboardLength = Math.hypot(keyboardX, keyboardY)
  if (keyboardLength > 0) {
    return {
      x: keyboardX / keyboardLength,
      y: keyboardY / keyboardLength,
    }
  }

  const touchLength = Math.hypot(touchX, touchY)
  if (touchLength > 1) {
    return {
      x: touchX / touchLength,
      y: touchY / touchLength,
    }
  }

  return { x: touchX, y: touchY }
}

const ANIMATION_DIRECTIONS = [
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
  'north',
  'northeast',
]

export function getNearestAnimationDirection(direction) {
  if (direction.x === 0 && direction.y === 0) return null
  const angle = Math.atan2(direction.y, direction.x)
  const index = Math.round(angle / (Math.PI / 4))
  return ANIMATION_DIRECTIONS[(index + 8) % 8]
}
