const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

const normalize = (vector, fallback = { x: 1, y: 0 }) => {
  const length = Math.hypot(vector.x, vector.y)
  return length > 0.0001
    ? { x: vector.x / length, y: vector.y / length }
    : { ...fallback }
}

const getVelocity = (player) => (
  player.body?.velocity ?? player.velocity ?? { x: 0, y: 0 }
)

const seededUnit = (seed, sequence, salt) => {
  let value = (seed ^ Math.imul(sequence + 1, 0x9e3779b1) ^ salt) >>> 0
  value ^= value >>> 16
  value = Math.imul(value, 0x7feb352d)
  value ^= value >>> 15
  value = Math.imul(value, 0x846ca68b)
  value ^= value >>> 16
  return (value >>> 0) / 0x100000000
}

export function getOrdinaryChallengeDirection(challenger, carrier, settings) {
  const velocity = getVelocity(challenger)
  if (Math.hypot(velocity.x, velocity.y) >= settings.minimumDirectionSpeed) {
    return normalize(velocity)
  }
  if (Math.hypot(challenger.facing?.x ?? 0, challenger.facing?.y ?? 0) > 0.1) {
    return normalize(challenger.facing)
  }
  return normalize({
    x: carrier.x - challenger.x,
    y: carrier.y - challenger.y,
  })
}

export function assessOrdinaryPressure({
  challenger,
  carrier,
  ball,
  field,
  settings,
}) {
  const toCarrier = normalize({
    x: carrier.x - challenger.x,
    y: carrier.y - challenger.y,
  })
  const carrierToChallenger = { x: -toCarrier.x, y: -toCarrier.y }
  const velocity = getVelocity(challenger)
  const carrierVelocity = getVelocity(carrier)
  const speed = Math.hypot(velocity.x, velocity.y)
  const carrierSpeed = Math.hypot(carrierVelocity.x, carrierVelocity.y)
  const relativeVelocity = {
    x: velocity.x - carrierVelocity.x,
    y: velocity.y - carrierVelocity.y,
  }
  const distance = Math.hypot(carrier.x - challenger.x, carrier.y - challenger.y)
  const approachSpeed = velocity.x * toCarrier.x + velocity.y * toCarrier.y
  const relativeClosingSpeed = relativeVelocity.x * toCarrier.x
    + relativeVelocity.y * toCarrier.y
  const facing = normalize(challenger.facing ?? velocity)
  const facingAlignment = facing.x * toCarrier.x + facing.y * toCarrier.y
  const carrierFacing = normalize(carrier.facing ?? carrierVelocity)
  const contactDot = carrierFacing.x * carrierToChallenger.x
    + carrierFacing.y * carrierToChallenger.y
  const contactType = contactDot > 0.35
    ? 'front'
    : contactDot < -0.55
      ? 'behind'
      : 'side'
  const ballDistance = Math.hypot(ball.x - challenger.x, ball.y - challenger.y)
  const ballSideAdvantage = clamp(
    (distance + settings.ballSideTolerance - ballDistance)
      / Math.max(settings.ballSideTolerance * 2, 1),
    0,
    1,
  )
  const carrierTurningIntoDefender = carrierVelocity.x * carrierToChallenger.x
    + carrierVelocity.y * carrierToChallenger.y > settings.approachSpeedThreshold
  const validBehindContact = contactType !== 'behind'
    || carrierSpeed <= settings.behindCarrierSlowSpeed
    || carrierTurningIntoDefender
    || ballSideAdvantage >= 0.55
  const distanceQuality = clamp(
    1 - distance / Math.max(settings.challengeRadius, 1),
    0,
    1,
  )
  const approachQuality = clamp(
    approachSpeed / Math.max(settings.approachSpeedThreshold * 3, 1),
    0,
    1,
  )
  const facingQuality = clamp((facingAlignment + 0.2) / 1.2, 0, 1)
  const escapeSpeed = Math.max(
    carrierVelocity.x * toCarrier.x + carrierVelocity.y * toCarrier.y,
    0,
  )
  const escapeFactor = clamp(escapeSpeed / 120, 0, 1)
  const nearWall = Math.min(
    challenger.x - field.x,
    field.x + field.width - challenger.x,
    challenger.y - field.y,
    field.y + field.height - challenger.y,
  ) <= settings.wallDetectionDistance
  const withinContact = distance <= settings.contactDistance
  const movingIntoContest = approachSpeed >= settings.approachSpeedThreshold
    && relativeClosingSpeed >= -settings.approachSpeedThreshold * 0.5
  const meaningfulContact = withinContact
    && movingIntoContest
    && speed >= settings.approachSpeedThreshold
    && facingAlignment >= settings.facingAlignmentThreshold
    && validBehindContact
  const quality = clamp(
    distanceQuality * 0.28
      + approachQuality * 0.25
      + facingQuality * 0.17
      + ballSideAdvantage * 0.24
      + (contactType === 'front' ? 0.1 : contactType === 'side' ? 0.05 : -0.12)
      - escapeFactor * 0.16,
    0,
    1,
  )

  return {
    withinContact,
    meaningfulContact,
    quality,
    contactType,
    distance,
    approachSpeed,
    relativeClosingSpeed,
    facingAlignment,
    ballSideAdvantage,
    carrierEscapeFactor: escapeFactor,
    nearWall,
    direction: getOrdinaryChallengeDirection(challenger, carrier, settings),
  }
}

export function advanceOrdinaryPressure({
  previous,
  assessment,
  challengerId,
  carrierId,
  now,
  multipleDefenders,
  settings,
}) {
  const state = previous ?? {
    challengerId,
    carrierId,
    engagedSince: now,
    lastValidAt: 0,
    lastUpdatedAt: now,
    accumulatedPressure: 0,
    pressureQuality: 0,
    decayStartedAt: null,
  }
  const elapsed = clamp(now - state.lastUpdatedAt, 0, 50)
  state.lastUpdatedAt = now

  if (assessment.meaningfulContact) {
    if (
      state.lastValidAt > 0
      && now - state.lastValidAt > settings.pressureDecayDelay
    ) state.engagedSince = now
    state.lastValidAt = now
    state.decayStartedAt = null
    state.pressureQuality = state.accumulatedPressure <= 0
      ? assessment.quality
      : state.pressureQuality * 0.82 + assessment.quality * 0.18
    if (now - state.engagedSince >= settings.pressureStartDelay) {
      const qualityRate = settings.pressureQualityMinimumRate
        + (settings.pressureQualityMaximumRate - settings.pressureQualityMinimumRate)
          * assessment.quality
      const groupRate = multipleDefenders
        ? settings.multipleDefenderPressureMultiplier
        : 1
      state.accumulatedPressure = Math.min(
        state.accumulatedPressure + elapsed * qualityRate * groupRate,
        settings.maximumPressureDuration,
      )
    }
  } else if (
    state.lastValidAt > 0
    && now - state.lastValidAt >= settings.pressureDecayDelay
  ) {
    state.decayStartedAt ??= now
    const decayPerMillisecond = settings.maximumPressureDuration
      / Math.max(settings.pressureDecayDuration, 1)
    state.accumulatedPressure = Math.max(
      state.accumulatedPressure - elapsed * decayPerMillisecond,
      0,
    )
    state.pressureQuality *= Math.max(1 - elapsed / settings.pressureDecayDuration, 0)
  }

  return {
    ...state,
    progress: clamp(
      state.accumulatedPressure / settings.standingStealThreshold,
      0,
      1,
    ),
    assessment,
  }
}

export function evaluateStandingSteal({
  pressure,
  possessionProtected,
  attemptId,
  multipleDefenders,
  settings,
}) {
  const assessment = pressure.assessment
  let probability = settings.baseSuccessProbability
    + clamp(
      assessment.approachSpeed / Math.max(settings.approachSpeedThreshold * 4, 1),
      0,
      1,
    )
      * settings.approachSuccessWeight
    + (assessment.quality - 0.5) * settings.distanceSuccessWeight
    + (assessment.ballSideAdvantage - 0.5) * settings.ballSideSuccessWeight
    - assessment.carrierEscapeFactor * settings.carrierEscapePenalty
  probability += assessment.contactType === 'front'
    ? settings.frontContactWeight
    : assessment.contactType === 'side'
      ? settings.sideContactWeight
      : settings.behindContactWeight
  if (multipleDefenders) probability += settings.multipleDefenderSuccessWeight
  if (assessment.nearWall) probability += settings.wallContactWeight
  if (possessionProtected) probability += settings.possessionProtectionWeight
  probability = clamp(
    probability,
    settings.minimumSuccessProbability,
    settings.maximumSuccessProbability,
  )
  const roll = seededUnit(settings.outcomeSeed, attemptId, 0x0c07ac7)
  const thresholdReached = pressure.accumulatedPressure
    >= settings.standingStealThreshold
  return {
    ...assessment,
    pressure: pressure.accumulatedPressure,
    pressureProgress: pressure.progress,
    pressureQuality: pressure.pressureQuality,
    thresholdReached,
    probability,
    roll,
    success: thresholdReached
      && assessment.meaningfulContact
      && !possessionProtected
      && roll < probability,
  }
}
