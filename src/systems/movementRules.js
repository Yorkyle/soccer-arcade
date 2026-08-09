const moveToward = (current, target, maximumDelta) => {
  if (current < target) return Math.min(current + maximumDelta, target)
  return Math.max(current - maximumDelta, target)
}

export function getResponsiveVelocity(
  currentVelocity,
  direction,
  delta,
  settings,
  maximumSpeed,
) {
  const inputMagnitude = Math.hypot(direction.x, direction.y)
  const frameSeconds = Math.min(delta, 50) / 1000

  if (inputMagnitude <= 0.001) {
    const deceleration = settings.movementDeceleration * frameSeconds
    return {
      x: moveToward(currentVelocity.x, 0, deceleration),
      y: moveToward(currentVelocity.y, 0, deceleration),
    }
  }

  const directionX = direction.x / inputMagnitude
  const directionY = direction.y / inputMagnitude
  const analogMagnitude = Math.min(inputMagnitude, 1)
  const targetX = directionX * maximumSpeed * analogMagnitude
  const targetY = directionY * maximumSpeed * analogMagnitude
  const currentSpeed = Math.hypot(currentVelocity.x, currentVelocity.y)
  const alignment = currentSpeed > 0
    ? (currentVelocity.x * directionX + currentVelocity.y * directionY) / currentSpeed
    : 1

  let velocityX
  let velocityY

  if (alignment < 0.8) {
    const response = 1 - Math.pow(
      1 - settings.directionChangeResponsiveness,
      frameSeconds * 60,
    )
    velocityX = currentVelocity.x + (targetX - currentVelocity.x) * response
    velocityY = currentVelocity.y + (targetY - currentVelocity.y) * response
  } else {
    const acceleration = settings.movementAcceleration * frameSeconds
    velocityX = moveToward(currentVelocity.x, targetX, acceleration)
    velocityY = moveToward(currentVelocity.y, targetY, acceleration)
  }

  const speed = Math.hypot(velocityX, velocityY)
  if (speed > maximumSpeed) {
    velocityX = (velocityX / speed) * maximumSpeed
    velocityY = (velocityY / speed) * maximumSpeed
  }

  return { x: velocityX, y: velocityY }
}
