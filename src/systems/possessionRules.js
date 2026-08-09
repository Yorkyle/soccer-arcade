const clamp = (value, minimum, maximum) => Math.min(Math.max(value, minimum), maximum)

export function canRecoverPossession(player, ball, settings, hasRebounded) {
  const distance = Math.hypot(player.x - ball.x, player.y - ball.y)
  if (distance > settings.pickupRadius) return false

  const ballSpeed = Math.hypot(ball.body.velocity.x, ball.body.velocity.y)
  if (ballSpeed > settings.maximumAbsoluteRecoverySpeed) return false

  const relativeSpeed = Math.hypot(
    ball.body.velocity.x - player.body.velocity.x,
    ball.body.velocity.y - player.body.velocity.y,
  )
  const controllableSpeed = Math.min(
    ballSpeed,
    relativeSpeed + settings.relativeSpeedPadding,
  )
  const speedLimit = hasRebounded
    ? settings.wallReboundRecoverableSpeed
    : settings.maximumRecoverableBallSpeed

  return controllableSpeed <= speedLimit
}

export function isWithinMovingBallContact(
  player,
  ball,
  ballRadius,
  settings,
) {
  const playerRadius = player.body?.radius ?? player.body?.halfWidth ?? 12
  return Math.hypot(player.x - ball.x, player.y - ball.y)
    <= playerRadius + ballRadius + settings.movingBallContactPadding
}

export function isKickRecoveryUnlocked(recovery, ball, now, settings) {
  if (!recovery) return true

  const elapsed = now - recovery.startedAt
  const travelDistance = Math.hypot(
    ball.x - recovery.originX,
    ball.y - recovery.originY,
  )

  return elapsed >= settings.postKickRecoveryLockoutDuration
    || travelDistance >= settings.minimumTravelDistanceBeforeRecovery
    || (
      recovery.hasRebounded
      && settings.wallReboundClearsRecoveryLockout
    )
}

export function getDribbleTarget(player, facing, field, goal, ballRadius, distance) {
  const desiredX = player.x + facing.x * distance
  const desiredY = player.y + facing.y * distance
  const targetY = clamp(
    desiredY,
    field.y + ballRadius + 2,
    field.y + field.height - ballRadius - 2,
  )
  const isInGoalLane = targetY - ballRadius >= goal.top
    && targetY + ballRadius <= goal.bottom
  const movingThroughRightGoal = goal.side === 'right'
    && desiredX > goal.lineX
    && isInGoalLane
  const movingThroughLeftGoal = goal.side === 'left'
    && desiredX < goal.lineX
    && isInGoalLane
  const leftLimit = movingThroughLeftGoal
    ? goal.lineX - goal.depth + ballRadius
    : field.x + ballRadius + 2
  const rightLimit = movingThroughRightGoal
    ? goal.lineX + goal.depth - ballRadius
    : field.x + field.width - ballRadius - 2

  return {
    x: clamp(desiredX, leftLimit, rightLimit),
    y: targetY,
  }
}
