const clamp = (value, minimum, maximum) => Math.min(Math.max(value, minimum), maximum)

const normalize = (direction, fallback = { x: 1, y: 0 }) => {
  const length = Math.hypot(direction.x, direction.y)
  return length > 0.001
    ? { x: direction.x / length, y: direction.y / length }
    : { ...fallback }
}

const distanceToSegment = (point, start, end) => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const amount = clamp(
    ((point.x - start.x) * dx + (point.y - start.y) * dy)
      / Math.max(dx * dx + dy * dy, 0.001),
    0,
    1,
  )
  return Math.hypot(
    point.x - (start.x + dx * amount),
    point.y - (start.y + dy * amount),
  )
}

export function getCrossFlightTime(verticalVelocity, gravity) {
  return verticalVelocity > 0 && gravity > 0
    ? verticalVelocity * 2 / gravity
    : 0
}

export function predictBallLanding(ball, gravity) {
  const z = Math.max(ball.z ?? 0, 0)
  const verticalVelocity = ball.verticalVelocity ?? 0
  const discriminant = verticalVelocity ** 2 + 2 * gravity * z
  const time = gravity > 0
    ? (verticalVelocity + Math.sqrt(Math.max(discriminant, 0))) / gravity
    : 0
  return {
    x: ball.x + ball.body.velocity.x * time,
    y: ball.y + ball.body.velocity.y * time,
    time,
  }
}

export function isCrossEligible({ carrier, teammates, field, previous, settings }) {
  const sign = carrier.team === 'blue' ? 1 : -1
  const progress = carrier.team === 'blue'
    ? (carrier.x - field.x) / field.width
    : (field.x + field.width - carrier.x) / field.width
  const threshold = previous
    ? settings.activationExitFraction
    : settings.activationEnterFraction
  if (progress < threshold) return false
  const lateralProgress = (carrier.y - field.y) / field.height
  const hysteresis = previous ? settings.wideChannelHysteresis : 0
  const leftEnd = settings.leftWideChannelEndFraction + hysteresis
  const rightStart = settings.rightWideChannelStartFraction - hysteresis
  if (lateralProgress > leftEnd && lateralProgress < rightStart) return false
  return teammates.some((teammate) => (
    teammate !== carrier
    && (teammate.x - carrier.x) * sign > -30
    && Math.hypot(teammate.x - carrier.x, teammate.y - carrier.y)
      <= settings.maximumTargetDistance
  ))
}

export function selectCrossTarget({
  carrier,
  teammates,
  opponents,
  aimDirection,
  field,
  settings,
  holdDuration = settings.holdThreshold,
  opposingGoalkeeper = null,
  attackerSettings = null,
}) {
  const aim = normalize(aimDirection, carrier.facing)
  const sign = carrier.team === 'blue' ? 1 : -1
  const coneCosine = Math.cos(settings.targetingConeDegrees * Math.PI / 180)
  const flightTime = getCrossFlightTime(
    settings.verticalLaunchSpeed,
    settings.gravity,
  )
  const holdProgress = clamp(
    (holdDuration - settings.holdThreshold)
      / Math.max(settings.maximumHoldTime - settings.holdThreshold, 1),
    0,
    1,
  )
  const desiredDepth = holdProgress < 0.34
    ? settings.nearCrossDepth
    : holdProgress < 0.72
      ? settings.centralCrossDepth
      : settings.farCrossDepth
  const opposingGoalX = carrier.team === 'blue'
    ? field.x + field.width
    : field.x
  const desiredX = opposingGoalX - sign * desiredDepth
  const legalGoalkeeperX = opposingGoalkeeper && attackerSettings
    ? opposingGoalkeeper.x - sign * attackerSettings.goalkeeperLineSafetyBuffer
    : opposingGoalX - sign * 24
  const clampAttackingX = (x) => carrier.team === 'blue'
    ? Math.min(x, legalGoalkeeperX)
    : Math.max(x, legalGoalkeeperX)
  const candidates = teammates
    .filter((teammate) => {
      if (teammate === carrier) return false
      const behindGoalkeeper = carrier.team === 'blue'
        ? teammate.x > legalGoalkeeperX
        : teammate.x < legalGoalkeeperX
      const attackingRegionDistance = Math.abs(opposingGoalX - teammate.x)
      return !behindGoalkeeper
        && attackingRegionDistance <= settings.farCrossDepth + 90
    })
    .map((teammate) => {
      const lead = {
        x: teammate.x + teammate.body.velocity.x
          * flightTime * settings.landingPredictionStrength,
        y: teammate.y + teammate.body.velocity.y
          * flightTime * settings.landingPredictionStrength,
      }
      lead.x = clampAttackingX(clamp(
        lead.x * 0.38 + desiredX * 0.62,
        field.x + 20,
        field.x + field.width - 20,
      ))
      lead.y = clamp(lead.y, field.y + 20, field.y + field.height - 20)
      const dx = lead.x - carrier.x
      const dy = lead.y - carrier.y
      const distance = Math.hypot(dx, dy)
      const direction = normalize({ x: dx, y: dy })
      const alignment = direction.x * aim.x + direction.y * aim.y
      const forward = (teammate.x - carrier.x) * sign
      const laneClearance = opponents.length > 0
        ? Math.min(...opponents.map((opponent) => (
          distanceToSegment(opponent, carrier, lead)
        )))
        : field.width
      const centrality = 1 - Math.abs(lead.y - (field.y + field.height / 2))
        / (field.height / 2)
      return {
        teammate,
        landingPoint: lead,
        direction,
        distance,
        alignment,
        score: alignment * 180 + Math.max(forward, 0) * 0.2
          + laneClearance * 0.32 + centrality * 42 - distance * 0.05
          - Math.abs(lead.x - desiredX) * 0.44,
      }
    })
    .filter((candidate) => (
      candidate.distance <= settings.maximumTargetDistance
      && candidate.alignment >= coneCosine
    ))
    .sort((first, second) => second.score - first.score
      || first.teammate.id.localeCompare(second.teammate.id))
  const selected = candidates[0] ?? null
  const fallbackDistance = Math.min(
    settings.horizontalSpeed * flightTime,
    settings.maximumTargetDistance,
  )
  const landingPoint = selected?.landingPoint ?? {
    x: clampAttackingX(clamp(
      desiredX,
      field.x + 20,
      field.x + field.width - 20,
    )),
    y: clamp(carrier.y + aim.y * fallbackDistance, field.y + 20, field.y + field.height - 20),
  }
  return {
    target: selected?.teammate ?? null,
    landingPoint,
    direction: normalize({
      x: landingPoint.x - carrier.x,
      y: landingPoint.y - carrier.y,
    }, aim),
    candidates,
  }
}
