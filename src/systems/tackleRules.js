const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

const getVelocity = (entity) => entity.body?.velocity ?? { x: 0, y: 0 }

const normalizeDirection = (x, y) => {
  const length = Math.hypot(x, y)
  if (length <= 0.0001) return null
  return { x: x / length, y: y / length }
}

const getCollisionRadius = (entity) => (
  entity.body?.radius ?? entity.body?.halfWidth ?? 12
)

const getBehindTackleGeometry = (
  challenger,
  carrier,
  ball,
  settings,
  carrierFacing = carrier.facing,
) => {
  const facing = normalizeDirection(
    carrierFacing?.x ?? 0,
    carrierFacing?.y ?? 0,
  ) ?? { x: 1, y: 0 }
  const carrierToChallenger = normalizeDirection(
    challenger.x - carrier.x,
    challenger.y - carrier.y,
  ) ?? { x: -facing.x, y: -facing.y }
  const contactDot = facing.x * carrierToChallenger.x
    + facing.y * carrierToChallenger.y
  const isBehind = contactDot < settings.frontSideAngleThreshold
  const slideDirection = normalizeDirection(
    challenger.tackleState?.slideDirection?.x ?? getVelocity(challenger).x,
    challenger.tackleState?.slideDirection?.y ?? getVelocity(challenger).y,
  ) ?? { x: -carrierToChallenger.x, y: -carrierToChallenger.y }
  const ballOffset = {
    x: ball.x - challenger.x,
    y: ball.y - challenger.y,
  }
  const carrierOffset = {
    x: carrier.x - challenger.x,
    y: carrier.y - challenger.y,
  }
  const ballForwardDistance = ballOffset.x * slideDirection.x
    + ballOffset.y * slideDirection.y
  const ballLateralDistance = Math.abs(
    ballOffset.x * slideDirection.y - ballOffset.y * slideDirection.x,
  )
  const carrierLateralDistance = Math.abs(
    carrierOffset.x * slideDirection.y
      - carrierOffset.y * slideDirection.x,
  )
  const alignedWithBallSide = ballForwardDistance >= 0
    && ballLateralDistance <= settings.ballSideAlignmentTolerance
  const directThroughBack = carrierLateralDistance
    <= settings.directBehindBodyAlignmentTolerance
  const ballDistance = Math.hypot(ballOffset.x, ballOffset.y)
  const reachesExtendedBallSide = isBehind
    && alignedWithBallSide
    && !directThroughBack
    && ballDistance <= settings.tackleRange
      + settings.behindTackleReachAllowance

  return {
    contactDot,
    isBehind,
    alignedWithBallSide,
    directThroughBack,
    reachesExtendedBallSide,
  }
}

function seededUnit(seed, attemptId, salt) {
  let value = (seed ^ Math.imul(attemptId + 1, 0x45d9f3b) ^ salt) >>> 0
  value ^= value >>> 16
  value = Math.imul(value, 0x7feb352d)
  value ^= value >>> 15
  value = Math.imul(value, 0x846ca68b)
  value ^= value >>> 16
  return (value >>> 0) / 0x100000000
}

export function createTackleState() {
  return {
    phase: 'idle',
    phaseStartedAt: 0,
    phaseUntil: 0,
    cooldownUntil: 0,
    stunnedUntil: 0,
    attemptId: 0,
    contactResolved: false,
    slideDirection: { x: 1, y: 0 },
    contactType: null,
  }
}

export function startTackle(
  state,
  now,
  settings,
  attemptId,
  slideDirection,
) {
  if (state.phase !== 'idle' || now < state.cooldownUntil) return false

  state.phase = 'startup'
  state.phaseStartedAt = now
  state.phaseUntil = now + settings.startupDuration
  state.cooldownUntil = now + settings.cooldown
  state.attemptId = attemptId
  state.contactResolved = false
  state.slideDirection = normalizeDirection(
    slideDirection?.x ?? 0,
    slideDirection?.y ?? 0,
  ) ?? { x: 1, y: 0 }
  state.contactType = null
  return true
}

export function advanceTackleState(state, now, settings) {
  if (state.phase === 'startup' && now >= state.phaseUntil) {
    state.phase = 'active'
    state.phaseStartedAt = state.phaseUntil
    state.phaseUntil += settings.activeDuration
  }
  if (state.phase === 'active' && now >= state.phaseUntil) {
    finishTackle(state, now, settings)
  }
  if (
    state.phase === 'recovery'
    && now >= state.phaseUntil
    && now >= state.stunnedUntil
  ) {
    state.phase = 'idle'
    state.phaseStartedAt = now
    state.phaseUntil = now
    state.contactResolved = false
    state.contactType = null
  }
  return state
}

export function finishTackle(
  state,
  now,
  settings,
  stunDuration = 0,
) {
  state.phase = 'recovery'
  state.phaseStartedAt = now
  state.phaseUntil = now + Math.max(settings.recoveryDuration, stunDuration)
  state.stunnedUntil = Math.max(state.stunnedUntil, now + stunDuration)
  state.contactResolved = true
}

export function getTackleMovementScale(state, now, settings) {
  if (now < state.stunnedUntil) return settings.foulMovementScale
  if (state.phase === 'recovery') return settings.recoveryMovementScale
  return 1
}

export function getCommittedTackleDirection(
  inputDirection,
  challenger,
  challengerFacing,
  target,
  minimumSpeed,
) {
  const input = normalizeDirection(
    inputDirection?.x ?? 0,
    inputDirection?.y ?? 0,
  )
  if (input) return input

  const velocity = getVelocity(challenger)
  if (Math.hypot(velocity.x, velocity.y) >= minimumSpeed) {
    return normalizeDirection(velocity.x, velocity.y)
  }

  const facing = normalizeDirection(
    challengerFacing?.x ?? 0,
    challengerFacing?.y ?? 0,
  )
  if (facing) return facing

  return normalizeDirection(
    target.x - challenger.x,
    target.y - challenger.y,
  ) ?? { x: 1, y: 0 }
}

export function getSlideMovementDirection(state, inputDirection, settings) {
  const committed = normalizeDirection(
    state.slideDirection.x,
    state.slideDirection.y,
  ) ?? { x: 1, y: 0 }
  const input = normalizeDirection(
    inputDirection?.x ?? 0,
    inputDirection?.y ?? 0,
  )
  if (!input) return committed

  return normalizeDirection(
    committed.x + input.x * settings.slideSteeringInfluence,
    committed.y + input.y * settings.slideSteeringInfluence,
  ) ?? committed
}

export function classifyTackleContact({
  challenger,
  carrier,
  ball,
  settings,
}) {
  const ballDistance = Math.hypot(
    challenger.x - ball.x,
    challenger.y - ball.y,
  )
  const bodyDistance = Math.hypot(
    challenger.x - carrier.x,
    challenger.y - carrier.y,
  )
  const ballClearance = ballDistance
    - getCollisionRadius(challenger)
    - getCollisionRadius(ball)
  const bodyClearance = bodyDistance
    - getCollisionRadius(challenger)
    - getCollisionRadius(carrier)
  const ballInRange = ballDistance <= settings.tackleRange
  const bodyInRange = bodyDistance <= settings.tackleRange
  const rearGeometry = getBehindTackleGeometry(
    challenger,
    carrier,
    ball,
    settings,
  )

  if (!ballInRange && !bodyInRange) return null
  if (ballInRange && !bodyInRange) return 'ball-first'
  if (!ballInRange && bodyInRange && rearGeometry.reachesExtendedBallSide) {
    return 'simultaneous'
  }
  if (bodyInRange && !ballInRange) return 'body-first'
  if (ballClearance < bodyClearance - settings.ballFirstTolerance) {
    return 'ball-first'
  }
  if (bodyClearance < ballClearance - settings.ballFirstTolerance) {
    return 'body-first'
  }
  return 'simultaneous'
}

export function getTackleActiveProgress(state, now, settings) {
  if (state.phase !== 'active') return 0
  return clamp(
    (now - state.phaseStartedAt) / settings.activeDuration,
    0,
    1,
  )
}

export function shouldAiStartTackle(sequence, settings) {
  return seededUnit(settings.outcomeSeed, sequence, 0x51f2a)
    <= settings.aiAttemptProbability
}

export function getAiTackleOpportunity({
  carrier,
  defendingGoal,
  field,
  settings,
}) {
  const distanceFromGoal = Math.abs(carrier.x - defendingGoal.lineX)
  const maximumGoalDistance = field.width
    * settings.aiDefensiveGoalZoneFraction
  if (distanceFromGoal > maximumGoalDistance) {
    return {
      eligible: false,
      reason: 'outside-defensive-goal-zone',
      distanceFromGoal,
      approachAlignment: -1,
      emergency: false,
      attemptProbability: 0,
    }
  }
  const velocity = getVelocity(carrier)
  const speed = Math.hypot(velocity.x, velocity.y)
  const approach = speed > settings.minimumChallengerSpeed
    ? normalizeDirection(velocity.x, velocity.y)
    : normalizeDirection(carrier.facing?.x ?? 0, carrier.facing?.y ?? 0)
  const goalDirection = normalizeDirection(
    defendingGoal.lineX - carrier.x,
    (defendingGoal.top + defendingGoal.bottom) / 2 - carrier.y,
  )
  const approachAlignment = approach && goalDirection
    ? approach.x * goalDirection.x + approach.y * goalDirection.y
    : -1
  const eligible = approachAlignment
    >= settings.aiMinimumGoalApproachAlignment
  const emergency = eligible && distanceFromGoal
    <= field.width * settings.aiEmergencyGoalZoneFraction
  return {
    eligible,
    reason: eligible ? 'goal-danger' : 'not-approaching-goal',
    distanceFromGoal,
    approachAlignment,
    emergency,
    attemptProbability: emergency
      ? settings.aiEmergencyAttemptProbability
      : settings.aiAttemptProbability,
  }
}

export function evaluateTackle({
  carrier,
  challenger,
  ball,
  carrierFacing,
  activeProgress,
  attemptId,
  contactType,
  possessionProtected = false,
  settings,
}) {
  const carrierToChallenger = normalizeDirection(
    challenger.x - carrier.x,
    challenger.y - carrier.y,
  ) ?? { x: -carrierFacing.x, y: -carrierFacing.y }
  const challengerToCarrier = {
    x: -carrierToChallenger.x,
    y: -carrierToChallenger.y,
  }
  const distance = Math.hypot(
    challenger.x - carrier.x,
    challenger.y - carrier.y,
  )
  const challengerVelocity = getVelocity(challenger)
  const carrierVelocity = getVelocity(carrier)
  const challengerSpeed = Math.hypot(
    challengerVelocity.x,
    challengerVelocity.y,
  )
  const relativeVelocity = {
    x: challengerVelocity.x - carrierVelocity.x,
    y: challengerVelocity.y - carrierVelocity.y,
  }
  const movementDirection = normalizeDirection(
    challengerVelocity.x,
    challengerVelocity.y,
  ) ?? challengerToCarrier
  const approachAlignment = clamp(
    movementDirection.x * challengerToCarrier.x
      + movementDirection.y * challengerToCarrier.y,
    -1,
    1,
  )
  const relativeClosingSpeed = relativeVelocity.x * challengerToCarrier.x
    + relativeVelocity.y * challengerToCarrier.y
  const rearGeometry = getBehindTackleGeometry(
    challenger,
    carrier,
    ball,
    settings,
    carrierFacing,
  )
  const { contactDot, isBehind } = rearGeometry
  const challengerBallDistance = Math.hypot(
    challenger.x - ball.x,
    challenger.y - ball.y,
  )
  const carrierBallDistance = Math.hypot(
    carrier.x - ball.x,
    carrier.y - ball.y,
  )
  const reachesBallSide = challengerBallDistance
    <= carrierBallDistance + settings.ballSideDistanceTolerance
    || rearGeometry.reachesExtendedBallSide
  const speedFactor = clamp(
    challengerSpeed / settings.highSpeedFoulThreshold,
    0,
    1.4,
  )
  const lowSpeedFactor = clamp(
    challengerSpeed / settings.minimumChallengerSpeed,
    0,
    1,
  )
  const timingQuality = 1 - Math.abs(
    activeProgress - settings.idealContactTiming,
  ) / Math.max(
    settings.idealContactTiming,
    1 - settings.idealContactTiming,
  )
  const lateFactor = clamp(
    (activeProgress - settings.lateWindowThreshold)
      / (1 - settings.lateWindowThreshold),
    0,
    1,
  )
  const influence = settings.outcomeInfluence

  let successProbability = isBehind
    ? settings.behindTackleCleanSuccessWeight
    : settings.frontSideSuccessWeight
  successProbability += reachesBallSide
    ? influence.ballSideSuccessBonus
    : -influence.missedBallSuccessPenalty
  successProbability += settings.speedInfluence * speedFactor
  successProbability += Math.max(approachAlignment, 0)
    * influence.approachSuccessBonus
  successProbability += Math.max(timingQuality, 0)
    * influence.timingSuccessBonus
  successProbability -= (1 - lowSpeedFactor) * (isBehind
    ? influence.lowSpeedBehindPenalty
    : influence.lowSpeedFrontPenalty)
  if (relativeClosingSpeed < 0) {
    successProbability -= influence.recedingSuccessPenalty
  }
  if (contactType === 'ball-first') {
    successProbability += influence.ballFirstSuccessBonus
  } else if (contactType === 'body-first') {
    successProbability -= influence.bodyFirstSuccessPenalty
  } else {
    successProbability += influence.simultaneousSuccessBonus
  }
  successProbability = clamp(
    successProbability,
    influence.minimumSuccessProbability,
    influence.maximumSuccessProbability,
  )

  const poorRearAngle = isBehind ? clamp(-contactDot, 0, 1) : 0
  const excessiveSpeed = clamp(
    (challengerSpeed - settings.highSpeedFoulThreshold)
      / settings.highSpeedFoulThreshold,
    0,
    1,
  )
  let foulProbability = isBehind
    ? influence.behindFoulBase
    : influence.frontFoulBase
  foulProbability += poorRearAngle * influence.rearAngleFoulInfluence
  foulProbability += excessiveSpeed * influence.excessiveSpeedFoulInfluence
  foulProbability += reachesBallSide ? 0 : influence.missedBallFoulInfluence
  foulProbability += lateFactor * influence.lateFoulInfluence
  foulProbability += isBehind
    && lowSpeedFactor < settings.lowSpeedBehindFoulThreshold
    ? influence.lowSpeedBehindFoulInfluence
    : 0
  if (contactType === 'ball-first') {
    foulProbability -= influence.ballFirstFoulReduction
  } else if (contactType === 'body-first') {
    foulProbability += influence.bodyFirstFoulInfluence
  } else {
    foulProbability += influence.simultaneousFoulInfluence
  }
  if (possessionProtected) {
    foulProbability += influence.possessionProtectionFoulInfluence
  }
  foulProbability = clamp(
    foulProbability * settings.foulWeighting
      * (isBehind ? settings.behindTackleFoulWeight : 1),
    0,
    influence.maximumFoulProbability,
  )

  const foulRoll = seededUnit(settings.outcomeSeed, attemptId, 0xf0a1)
  const successRoll = seededUnit(settings.outcomeSeed, attemptId, 0x5acc)
  const outcome = foulRoll < foulProbability
    ? 'foul'
    : successRoll < successProbability
      ? 'success'
      : 'failed'

  const severity = settings.foulSeverity
  const severityScore = clamp(
    (contactType === 'body-first' ? severity.bodyFirst : 0)
      + (contactType === 'simultaneous' ? severity.simultaneous : 0)
      + (isBehind ? severity.behind : 0)
      + excessiveSpeed * severity.excessiveSpeed
      + lateFactor * severity.late
      + (reachesBallSide ? 0 : severity.missedBall)
      + (possessionProtected ? severity.possessionProtection : 0),
    0,
    1,
  )

  return {
    withinRadius: distance <= settings.tackleRange
      || contactType === 'ball-first',
    outcome,
    contactType,
    isBehind,
    reachesBallSide,
    challengerSpeed,
    relativeClosingSpeed,
    contactDot,
    alignedWithBallSide: rearGeometry.alignedWithBallSide,
    directThroughBack: rearGeometry.directThroughBack,
    successProbability,
    foulProbability,
    severityScore,
  }
}

export function getTacklePopDirection(
  committedDirection,
  challenger,
  carrier,
  challengerFacing,
  minimumChallengerSpeed,
) {
  const slideDirection = normalizeDirection(
    committedDirection?.x ?? 0,
    committedDirection?.y ?? 0,
  )
  if (slideDirection) return slideDirection

  const velocity = getVelocity(challenger)
  const speed = Math.hypot(velocity.x, velocity.y)
  if (speed >= minimumChallengerSpeed) {
    return normalizeDirection(velocity.x, velocity.y)
  }

  const facingDirection = normalizeDirection(
    challengerFacing?.x ?? 0,
    challengerFacing?.y ?? 0,
  )
  if (facingDirection) return facingDirection

  return normalizeDirection(
    carrier.x - challenger.x,
    carrier.y - challenger.y,
  ) ?? { x: 1, y: 0 }
}

export function getTackleBallPlacement(
  challenger,
  carrier,
  collisionPoint,
  direction,
  placementDistance,
  ballRadius,
) {
  const clearancePadding = 2
  const requiredDistanceFor = (entity) => {
    const projectedCenterDistance = (entity.x - collisionPoint.x) * direction.x
      + (entity.y - collisionPoint.y) * direction.y
    return projectedCenterDistance
      + getCollisionRadius(entity)
      + ballRadius
      + clearancePadding
  }
  const distance = Math.max(
    placementDistance,
    requiredDistanceFor(challenger),
    requiredDistanceFor(carrier),
  )

  return {
    x: collisionPoint.x + direction.x * distance,
    y: collisionPoint.y + direction.y * distance,
  }
}
