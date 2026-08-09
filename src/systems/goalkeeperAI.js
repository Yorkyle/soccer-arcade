const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

const getAttackSign = (team) => (team === 'blue' ? 1 : -1)

export function getGoalkeeperArea(team, goal, field, settings) {
  const attackSign = getAttackSign(team)
  const innerX = goal.lineX + attackSign * settings.goalLineInset
  const forwardX = goal.lineX
    + attackSign * settings.emergencyMaximumForwardDepth
  return {
    minimumX: Math.min(innerX, forwardX),
    maximumX: Math.max(innerX, forwardX),
    minimumY: goal.top + settings.lateralPostInset,
    maximumY: goal.bottom - settings.lateralPostInset,
  }
}

export function getGoalkeeperTarget({
  goalkeeper,
  ball,
  ballOwner = null,
  goal,
  field,
  settings,
}) {
  const attackSign = getAttackSign(goalkeeper.team)
  const distanceFromGoal = Math.abs(ball.x - goal.lineX)
  const area = getGoalkeeperArea(
    goalkeeper.team,
    goal,
    field,
    settings,
  )
  const predictedY = ball.airborne && ball.predictedLandingPoint
    ? ball.predictedLandingPoint.y
    : ball.y + ball.body.velocity.y * settings.predictionSeconds
  const goalCenterY = (goal.top + goal.bottom) / 2
  const movingTowardGoal = ball.body.velocity.x * attackSign < -20
  const crossLandingInArea = Boolean(
    ball.airborne
    && ball.verticalVelocity <= 0
    && ball.predictedLandingPoint
    && Math.abs(ball.predictedLandingPoint.x - goal.lineX)
      <= settings.emergencyMaximumForwardDepth
    && ball.predictedLandingPoint.y >= goal.top - settings.saveReach
    && ball.predictedLandingPoint.y <= goal.bottom + settings.saveReach
  )
  const looseCollectable = !ballOwner
    && distanceFromGoal <= settings.looseBallCollectionRadius
    && ball.body.speed <= settings.looseBallCollectionSpeedThreshold
  const attackerClose = ballOwner
    && ballOwner.team !== goalkeeper.team
    && distanceFromGoal <= settings.normalMaximumForwardDepth + 60
  const immediateDanger = (
    !ballOwner
    && movingTowardGoal
    && distanceFromGoal <= settings.forwardStepDangerThreshold
  ) || crossLandingInArea || looseCollectable || attackerClose
  const emergency = immediateDanger
    && distanceFromGoal <= settings.emergencyMaximumForwardDepth
  const depth = emergency
    ? settings.emergencyMaximumForwardDepth
    : immediateDanger
      ? settings.normalMaximumForwardDepth
      : settings.homeDepth
  const trackingStrength = immediateDanger
    ? settings.lateralTrackingStrength
    : 1 - settings.goalCenterReturnStrength
  return {
    x: clamp(
      goal.lineX + attackSign * depth,
      area.minimumX,
      area.maximumX,
    ),
    y: clamp(
      goalCenterY + (predictedY - goalCenterY) * trackingStrength,
      area.minimumY,
      area.maximumY,
    ),
    depthState: emergency ? 'emergency' : immediateDanger ? 'step' : 'home',
    homePosition: {
      x: goal.lineX + attackSign * settings.homeDepth,
      y: goalCenterY,
    },
  }
}

export function clampGoalkeeperToArea(goalkeeper, goal, field, settings) {
  const area = getGoalkeeperArea(goalkeeper.team, goal, field, settings)
  return {
    x: clamp(goalkeeper.x, area.minimumX, area.maximumX),
    y: clamp(goalkeeper.y, area.minimumY, area.maximumY),
  }
}

export function classifyGoalkeeperContact(
  goalkeeper,
  ball,
  settings,
  interceptionHeight = Number.POSITIVE_INFINITY,
  allowRising = false,
) {
  const distance = Math.hypot(
    goalkeeper.x - ball.x,
    goalkeeper.y - ball.y,
  )
  if (distance > settings.saveReach) return null
  if ((ball.z ?? 0) > interceptionHeight) return null
  if (!allowRising && ball.airborne && ball.verticalVelocity > 0) return null
  const speed = Math.hypot(
    ball.body.velocity.x,
    ball.body.velocity.y,
  )
  return speed <= settings.catchSpeedThreshold ? 'catch' : 'deflect'
}

export function getGoalkeeperDeflection(goalkeeper, ball, settings) {
  const speed = Math.hypot(
    ball.body.velocity.x,
    ball.body.velocity.y,
  )
  const awayX = goalkeeper.team === 'blue' ? 1 : -1
  const raw = {
    x: awayX * 0.82,
    y: (ball.y - goalkeeper.y) / Math.max(settings.saveReach, 1),
  }
  const length = Math.hypot(raw.x, raw.y) || 1
  const retainedSpeed = Math.max(
    settings.distributionPassSpeed,
    Math.min(speed, settings.deflectionThreshold)
      * settings.deflectionSpeedRetention,
  )
  return {
    x: raw.x / length * retainedSpeed,
    y: raw.y / length * retainedSpeed,
  }
}

const distanceToSegment = (point, start, end) => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared <= 0.001) return Math.hypot(point.x - start.x, point.y - start.y)
  const amount = clamp(
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared,
    0,
    1,
  )
  return Math.hypot(
    point.x - (start.x + dx * amount),
    point.y - (start.y + dy * amount),
  )
}

export function isGoalkeeperViewBlocked(
  goalkeeper,
  ball,
  players,
  tolerance,
) {
  const totalDistance = Math.hypot(
    ball.x - goalkeeper.x,
    ball.y - goalkeeper.y,
  )
  if (totalDistance <= 0.001) return false
  return players.some((player) => {
    const goalkeeperDistance = Math.hypot(
      player.x - goalkeeper.x,
      player.y - goalkeeper.y,
    )
    const ballDistance = Math.hypot(player.x - ball.x, player.y - ball.y)
    return goalkeeperDistance < totalDistance
      && ballDistance < totalDistance
      && distanceToSegment(player, goalkeeper, ball) <= tolerance
  })
}

export function selectGoalkeeperDistribution({
  goalkeeper,
  teammates,
  opponents,
  laneTolerance,
}) {
  const candidates = teammates.map((teammate) => {
    const distance = Math.hypot(
      teammate.x - goalkeeper.x,
      teammate.y - goalkeeper.y,
    )
    const laneClearance = opponents.length > 0
      ? Math.min(...opponents.map((opponent) => (
        distanceToSegment(opponent, goalkeeper, teammate)
      )))
      : Number.POSITIVE_INFINITY
    const roleBonus = teammate.role === 'anchor' ? 130 : 0
    const blockedPenalty = laneClearance < laneTolerance ? 500 : 0
    return {
      teammate,
      score: distance - roleBonus + blockedPenalty,
      laneClearance,
    }
  }).sort((first, second) => (
    first.score - second.score
    || first.teammate.id.localeCompare(second.teammate.id)
  ))
  return candidates[0]?.teammate ?? null
}
