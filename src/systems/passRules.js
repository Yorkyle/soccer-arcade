const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

export const normalizeDirection = (direction, fallback = { x: 1, y: 0 }) => {
  const length = Math.hypot(direction.x, direction.y)
  return length > 0.0001
    ? { x: direction.x / length, y: direction.y / length }
    : { ...fallback }
}

export function getLimitedSteeringDirection(
  currentDirection,
  desiredDirection,
  maximumTurningRate,
  delta,
) {
  const current = normalizeDirection(currentDirection)
  const desired = normalizeDirection(desiredDirection, current)
  if (current.x * desired.x + current.y * desired.y <= 0) return current
  const currentAngle = Math.atan2(current.y, current.x)
  const desiredAngle = Math.atan2(desired.y, desired.x)
  const difference = Math.atan2(
    Math.sin(desiredAngle - currentAngle),
    Math.cos(desiredAngle - currentAngle),
  )
  const maximumTurn = maximumTurningRate * Math.min(delta, 50) / 1000
  const nextAngle = currentAngle + clamp(
    difference,
    -maximumTurn,
    maximumTurn,
  )
  return { x: Math.cos(nextAngle), y: Math.sin(nextAngle) }
}

const distanceToSegment = (point, start, end) => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared <= 0.0001) {
    return {
      distance: Math.hypot(point.x - start.x, point.y - start.y),
      amount: 0,
    }
  }
  const amount = clamp(
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared,
    0,
    1,
  )
  return {
    distance: Math.hypot(
      point.x - (start.x + dx * amount),
      point.y - (start.y + dy * amount),
    ),
    amount,
  }
}

export function isPassLaneBlocked(passer, teammate, opponents, tolerance) {
  return opponents.some((opponent) => {
    const lane = distanceToSegment(opponent, passer, teammate)
    return lane.amount > 0.08
      && lane.amount < 0.92
      && lane.distance < tolerance
  })
}

export function getPredictedReceivingPoint(
  passer,
  teammate,
  settings,
  field,
) {
  const distance = Math.hypot(teammate.x - passer.x, teammate.y - passer.y)
  const travelTime = distance / settings.passSpeed
  const speed = Math.hypot(
    teammate.body.velocity.x,
    teammate.body.velocity.y,
  )
  const rawLeadDistance = Math.min(
    speed * travelTime * settings.receiverLeadAmount,
    settings.maximumReceiverLeadDistance,
  )
  const movementDirection = speed > 0.001
    ? {
      x: teammate.body.velocity.x / speed,
      y: teammate.body.velocity.y / speed,
    }
    : { x: 0, y: 0 }
  const wallInset = 28
  return {
    x: clamp(
      teammate.x + movementDirection.x * rawLeadDistance,
      field.x + wallInset,
      field.x + field.width - wallInset,
    ),
    y: clamp(
      teammate.y + movementDirection.y * rawLeadDistance,
      field.y + wallInset,
      field.y + field.height - wallInset,
    ),
  }
}

export function selectAssistedPass({
  passer,
  teammates,
  opponents,
  aimDirection,
  settings,
  field,
}) {
  const aim = normalizeDirection(aimDirection, passer.facing)
  const minimumAlignment = Math.cos(
    settings.passTargetingConeDegrees * Math.PI / 180,
  )
  const candidates = teammates
    .filter((teammate) => teammate !== passer)
    .map((teammate) => {
      const dx = teammate.x - passer.x
      const dy = teammate.y - passer.y
      const distance = Math.hypot(dx, dy)
      const targetPoint = getPredictedReceivingPoint(
        passer,
        teammate,
        settings,
        field,
      )
      const direction = normalizeDirection({
        x: targetPoint.x - passer.x,
        y: targetPoint.y - passer.y,
      })
      const alignment = aim.x * direction.x + aim.y * direction.y
      const blocked = isPassLaneBlocked(
        passer,
        targetPoint,
        opponents,
        settings.passLaneObstructionTolerance,
      )
      const roleBonus = teammate.role === 'forward'
        ? 0.14
        : teammate.role === 'support'
          ? 0.1
        : teammate.role === 'anchor'
          ? 0.05
          : 0
      const score = alignment * 1.5
        - distance / settings.maximumAssistedPassDistance * 0.35
        + roleBonus
      return {
        teammate,
        targetPoint,
        direction,
        distance,
        alignment,
        blocked,
        score,
      }
    })
    .filter((candidate) => (
      candidate.distance <= settings.maximumAssistedPassDistance
      && candidate.alignment >= minimumAlignment
      && !candidate.blocked
    ))
    .sort((first, second) => (
      second.score - first.score
      || first.teammate.id.localeCompare(second.teammate.id)
    ))

  const selected = candidates[0] ?? null
  if (!selected) {
    return {
      direction: aim,
      target: null,
      targetPoint: null,
      candidates,
    }
  }

  return {
    direction: normalizeDirection({
      x: aim.x + (selected.direction.x - aim.x) * settings.passAssistStrength,
      y: aim.y + (selected.direction.y - aim.y) * settings.passAssistStrength,
    }),
    target: selected.teammate,
    targetPoint: selected.targetPoint,
    candidates,
  }
}

export function selectAiPass({
  passer,
  teammates,
  opponents,
  settings,
  field,
}) {
  const attackSign = passer.team === 'blue' ? 1 : -1
  const candidates = teammates
    .filter((teammate) => teammate !== passer)
    .map((teammate) => {
      const targetPoint = getPredictedReceivingPoint(
        passer,
        teammate,
        settings,
        field,
      )
      const distance = Math.hypot(
        targetPoint.x - passer.x,
        targetPoint.y - passer.y,
      )
      const blocked = isPassLaneBlocked(
        passer,
        targetPoint,
        opponents,
        settings.passLaneObstructionTolerance,
      )
      const nearestOpponent = Math.min(...opponents.map((opponent) => (
        Math.hypot(opponent.x - targetPoint.x, opponent.y - targetPoint.y)
      )))
      const forwardProgress = (targetPoint.x - passer.x) * attackSign
        / settings.maximumAssistedPassDistance
      const roleBonus = teammate.role === 'forward'
        ? 0.2
        : teammate.role === 'support'
          ? 0.15
          : 0.08
      const openness = clamp(nearestOpponent / 180, 0, 1) * 0.45
      const score = forwardProgress * 0.55
        + openness
        + roleBonus
        - distance / settings.maximumAssistedPassDistance * 0.18
      return { teammate, targetPoint, distance, blocked, score }
    })
    .filter((candidate) => (
      candidate.distance <= settings.maximumAssistedPassDistance
      && !candidate.blocked
      && candidate.score >= settings.aiPassMinimumScore
    ))
    .sort((first, second) => (
      second.score - first.score
      || first.teammate.id.localeCompare(second.teammate.id)
    ))
  const selected = candidates[0] ?? null
  if (!selected) return null
  return {
    target: selected.teammate,
    targetPoint: selected.targetPoint,
    direction: normalizeDirection({
      x: selected.targetPoint.x - passer.x,
      y: selected.targetPoint.y - passer.y,
    }),
    candidates,
  }
}
