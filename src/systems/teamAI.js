const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

const clampTarget = (target, field, padding = 34) => ({
  x: clamp(target.x, field.x + padding, field.x + field.width - padding),
  y: clamp(target.y, field.y + padding, field.y + field.height - padding),
})

const getAttackSign = (team) => (team === 'blue' ? 1 : -1)
const getForwardProgress = (player, team) => player.x * getAttackSign(team)

const orderByDepth = (players, team) => [...players].sort((first, second) => (
  getForwardProgress(first, team) - getForwardProgress(second, team)
  || first.id.localeCompare(second.id)
))

const rolesEqual = (first, second) => (
  first?.strikerId === second?.strikerId
  && first?.forwardId === second?.forwardId
  && first?.supportId === second?.supportId
  && first?.anchorId === second?.anchorId
)

const rolesContainPlayers = (state, players) => {
  const ids = new Set(players.map((player) => player.id))
  return state
    && ids.has(state.strikerId)
    && ids.has(state.forwardId)
    && ids.has(state.supportId)
    && ids.has(state.anchorId)
}

const getPlayerById = (players, id) => players.find((player) => player.id === id)

export function resolveDynamicRoles({
  players,
  team,
  ballOwner,
  previousState,
  now,
  settings,
  force = false,
}) {
  const owner = ballOwner?.team === team ? ballOwner : null
  let desired

  if (owner) {
    const ownerChanged = owner.id !== previousState?.possessionPlayerId
    const remaining = players.filter((player) => player !== owner)
    const depthOrder = orderByDepth(remaining, team)
    let anchor = depthOrder[0]
    const previousAnchor = getPlayerById(remaining, previousState?.anchorId)
    if (previousAnchor && previousAnchor !== anchor) {
      const progressGap = getForwardProgress(previousAnchor, team)
        - getForwardProgress(anchor, team)
      if (progressGap < settings.rolePositionHysteresis) anchor = previousAnchor
    }
    const attackingOptions = remaining.filter((player) => player !== anchor)
    const previousStriker = previousState?.possessionPlayerId
      ? getPlayerById(attackingOptions, previousState.strikerId)
      : null
    const previousForward = getPlayerById(attackingOptions, previousState?.forwardId)
    let support = previousStriker
      ?? getPlayerById(attackingOptions, previousState?.supportId)
    let forward = attackingOptions.find((player) => player !== support)
    if (!support || !forward) {
      const ordered = orderByDepth(attackingOptions, team)
      support = ordered[0]
      forward = ordered[1]
    } else if (
      previousState?.possessionPlayerId === owner.id
      && previousForward
      && previousForward !== support
    ) {
      forward = previousForward
      support = attackingOptions.find((player) => player !== forward)
    }
    desired = {
      strikerId: owner.id,
      forwardId: forward.id,
      supportId: support.id,
      anchorId: anchor.id,
      possessionPlayerId: owner.id,
      previousStrikerId: ownerChanged && previousState?.possessionPlayerId
        ? previousState.strikerId
        : (
        previousState?.previousStrikerId ?? null
      ),
    }
  } else if (rolesContainPlayers(previousState, players)) {
    desired = {
      strikerId: previousState.strikerId,
      forwardId: previousState.forwardId,
      supportId: previousState.supportId,
      anchorId: previousState.anchorId,
      possessionPlayerId: null,
      previousStrikerId: previousState.previousStrikerId ?? null,
    }
  } else {
    const depthOrder = orderByDepth(players, team)
    desired = {
      strikerId: depthOrder[3].id,
      forwardId: depthOrder[2].id,
      supportId: depthOrder[1].id,
      anchorId: depthOrder[0].id,
      possessionPlayerId: null,
      previousStrikerId: null,
    }
  }

  const possessionChanged = desired.possessionPlayerId
    !== (previousState?.possessionPlayerId ?? null)
  const stabilityExpired = now >= (previousState?.lockedUntil ?? 0)
  const currentAnchor = getPlayerById(players, previousState?.anchorId)
  const desiredAnchor = getPlayerById(players, desired.anchorId)
  const anchorMovedMeaningfully = currentAnchor && desiredAnchor
    ? getForwardProgress(currentAnchor, team)
      - getForwardProgress(desiredAnchor, team)
      >= settings.roleMeaningfulAdvanceDistance
    : true
  const shouldChange = force
    || !rolesContainPlayers(previousState, players)
    || possessionChanged
    || (
      !rolesEqual(previousState, desired)
      && stabilityExpired
      && anchorMovedMeaningfully
    )

  if (!shouldChange) return previousState
  return {
    ...desired,
    lastChangedAt: now,
    lockedUntil: now + settings.triangleRoleStabilityDuration,
  }
}

const getPresserScore = (player, target, team, roleState, settings) => {
  const distance = Math.hypot(player.x - target.x, player.y - target.y)
  const attackSign = getAttackSign(team)
  const isGoalSide = (player.x - target.x) * attackSign <= 0
  const goalSidePenalty = isGoalSide ? 0 : settings.presserGoalSidePenalty
  const anchorPenalty = player.id === roleState.anchorId
    ? settings.presserAnchorPenalty
    : 0
  const recoveryPenalty = player.tackleState.phase === 'recovery'
    ? settings.presserRecoveryPenalty
    : 0
  return distance + goalSidePenalty + anchorPenalty + recoveryPenalty
}

export function selectPrimaryPresser({
  players,
  team,
  target,
  roleState,
  previousState,
  now,
  settings,
}) {
  const scores = Object.fromEntries(players.map((player) => [
    player.id,
    getPresserScore(player, target, team, roleState, settings),
  ]))
  const pressurePlayers = players.filter((player) => player.id !== roleState.anchorId)
  const ordered = [...pressurePlayers].sort((first, second) => (
    scores[first.id] - scores[second.id]
    || first.id.localeCompare(second.id)
  ))
  const best = ordered[0]
  const previous = getPlayerById(pressurePlayers, previousState?.playerId)
  if (previous) {
    const locked = now < previousState.lockedUntil
    const improvement = scores[previous.id] - scores[best.id]
    if (locked || improvement < settings.primaryPresserHysteresis) {
      return { ...previousState, player: previous, scores }
    }
  }
  return {
    playerId: best.id,
    player: best,
    scores,
    changedAt: now,
    lockedUntil: now + settings.primaryPresserMinimumDuration,
  }
}

const chooseLaneSign = (player, reference, field, settings) => {
  const upperSpace = reference.y - field.y
  const lowerSpace = field.y + field.height - reference.y
  if (upperSpace < settings.roleLaneWallInset) return 1
  if (lowerSpace < settings.roleLaneWallInset) return -1
  if (Math.abs(player.y - reference.y) > settings.roleLaneHysteresis) {
    return player.y < reference.y ? -1 : 1
  }
  return player.baseRole === 'left' ? -1 : 1
}

const distanceToSegment = (point, start, end) => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared <= 0.001) {
    return Math.hypot(point.x - start.x, point.y - start.y)
  }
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

const getTargetScore = (target, player, owner, opponents, field, settings) => {
  const opponentClearance = opponents.length > 0
    ? Math.min(...opponents.map((opponent) => (
      Math.hypot(opponent.x - target.x, opponent.y - target.y)
    )))
    : field.width
  const laneClearance = opponents.length > 0
    ? Math.min(...opponents.map((opponent) => (
      distanceToSegment(opponent, owner, target)
    )))
    : field.width
  const wallClearance = Math.min(
    target.y - field.y,
    field.y + field.height - target.y,
  )
  const travelDistance = Math.hypot(target.x - player.x, target.y - player.y)
  return opponentClearance * settings.openSpaceWeighting
    + laneClearance * settings.passingLaneWeighting
    + wallClearance * settings.wallAvoidanceWeighting
    - travelDistance * 0.08
}

const getTriangleTargets = ({
  forward,
  support,
  owner,
  opponents,
  team,
  field,
  settings,
  previousStrikerId,
}) => {
  const attackSign = getAttackSign(team)
  const preferredSide = chooseLaneSign(forward, owner, field, settings)
  const forwardDistance = clamp(
    field.width * settings.forwardOptionDistanceFraction,
    settings.attackingTriangleMinimumSpacing,
    settings.attackingTriangleMaximumSpacing,
  )
  const supportDistance = clamp(
    support.id === previousStrikerId
      ? settings.postPassRunDistance
      : field.width * settings.supportOptionDistanceFraction,
    settings.attackingTriangleMinimumSpacing,
    settings.attackingTriangleMaximumSpacing,
  )
  const forwardCandidates = [preferredSide, -preferredSide].map((side) => ({
    side,
    target: clampTarget({
      x: owner.x + attackSign * forwardDistance,
      y: owner.y + side * settings.triangleLateralOffset,
    }, field),
  }))
  const selectedForward = forwardCandidates
    .map((candidate) => ({
      ...candidate,
      score: getTargetScore(
        candidate.target,
        forward,
        owner,
        opponents,
        field,
        settings,
      ),
    }))
    .sort((first, second) => second.score - first.score)[0]
  const supportTarget = clampTarget({
    x: owner.x - attackSign * supportDistance,
    y: owner.y - selectedForward.side * settings.triangleLateralOffset,
  }, field)
  return { forward: selectedForward.target, support: supportTarget }
}

const getDefenderBand = (team, field, defenderSettings) => {
  const attackSign = getAttackSign(team)
  const ownGoalLine = team === 'blue' ? field.x : field.x + field.width
  const nearGoal = ownGoalLine
    + attackSign * field.width * defenderSettings.preferredBandStartFraction
  const forwardEdge = ownGoalLine
    + attackSign * field.width * defenderSettings.preferredBandEndFraction
  return {
    minimum: Math.min(nearGoal, forwardEdge),
    maximum: Math.max(nearGoal, forwardEdge),
  }
}

const clampToDefenderBand = (x, team, field, defenderSettings) => {
  const band = getDefenderBand(team, field, defenderSettings)
  return clamp(x, band.minimum, band.maximum)
}

const setAssignment = (assignments, player, role, duty, target) => {
  assignments.set(player.id, { role, duty, target })
}

const getRole = (player, roleState) => (
  player.id === roleState.strikerId
    ? 'striker'
    : player.id === roleState.forwardId
      ? 'forward'
      : player.id === roleState.supportId
        ? 'support'
        : 'anchor'
)

export function buildTeamAssignments({
  players,
  opponents = [],
  team,
  ball,
  ballOwner,
  field,
  settings,
  defenderSettings,
  attackerSettings,
  defenseSettings,
  opposingGoalkeeper,
  roleState,
  presserState,
  now,
}) {
  const attackSign = getAttackSign(team)
  const ownerIsTeammate = ballOwner?.team === team
  const ownerIsOpponent = ballOwner && ballOwner.team !== team
  const assignments = new Map()
  const striker = getPlayerById(players, roleState.strikerId)
  const forward = getPlayerById(players, roleState.forwardId)
  const support = getPlayerById(players, roleState.supportId)
  const anchor = getPlayerById(players, roleState.anchorId)
  let nextPresserState = presserState
  let primaryPresser = null

  if (ownerIsTeammate) {
    const targets = getTriangleTargets({
      forward,
      support,
      owner: ballOwner,
      opponents,
      team,
      field,
      settings,
      previousStrikerId: roleState.previousStrikerId,
    })
    if (opposingGoalkeeper && attackerSettings) {
      const legalX = opposingGoalkeeper.x
        - attackSign * attackerSettings.goalkeeperLineSafetyBuffer
      for (const target of [targets.forward, targets.support]) {
        target.x = team === 'blue'
          ? Math.min(target.x, legalX, attackerSettings.maximumAttackingDepth)
          : Math.max(
            target.x,
            legalX,
            field.x + field.width - attackerSettings.maximumAttackingDepth,
          )
      }
      const opposingGoalX = team === 'blue'
        ? field.x + field.width
        : field.x
      const nearGoal = Math.abs(opposingGoalX - ballOwner.x)
        <= field.width * 0.32
      if (nearGoal) {
        const goalCenterY = field.y + field.height / 2
        const nearSide = ballOwner.y < goalCenterY ? -1 : 1
        targets.forward.x = legalX - attackSign * 26
        targets.forward.y = goalCenterY
          + nearSide * attackerSettings.nearPostTargetOffset
        targets.support.x = legalX - attackSign * 92
        targets.support.y = goalCenterY
          - nearSide * attackerSettings.farPostTargetOffset
      }
    }
    setAssignment(assignments, striker, 'striker', 'triangle-point', striker)
    setAssignment(assignments, forward, 'forward', 'forward-option', targets.forward)
    setAssignment(assignments, support, 'support', 'support-option', targets.support)
    const laneSign = targets.forward.y < ballOwner.y ? -1 : 1
    const rawAnchorX = ballOwner.x
      - attackSign * settings.anchorPositioning.trailingOffset
    setAssignment(assignments, anchor, 'anchor', 'deep-defender', clampTarget({
      x: clampToDefenderBand(rawAnchorX, team, field, defenderSettings),
      y: ballOwner.y - laneSign * Math.abs(settings.anchorPositioning.laneOffset),
    }, field))
    nextPresserState = null
  } else {
    const pressureTarget = ownerIsOpponent ? ballOwner : ball
    nextPresserState = selectPrimaryPresser({
      players,
      team,
      target: pressureTarget,
      roleState,
      previousState: presserState,
      now,
      settings: !ownerIsOpponent && defenseSettings
        ? {
          ...settings,
          primaryPresserMinimumDuration:
            defenseSettings.recovererStabilityDuration,
        }
        : settings,
    })
    primaryPresser = nextPresserState.player
    const ownGoalX = team === 'blue' ? field.x : field.x + field.width
    const distanceFromOwnGoal = Math.abs(pressureTarget.x - ownGoalX)
    const dangerThreshold = field.width * defenderSettings.dangerEntryFraction
    const looseBallThreshold = field.width
      * defenderSettings.looseBallDangerFraction
    const dangerActive = ownerIsOpponent
      ? distanceFromOwnGoal <= dangerThreshold
      : distanceFromOwnGoal <= looseBallThreshold
    const predictedY = clamp(
      pressureTarget.y + (ball.body?.velocity?.y ?? 0)
        * defenderSettings.shotLanePredictionWeight,
      field.y + settings.roleLaneWallInset,
      field.y + field.height - settings.roleLaneWallInset,
    )
    const normalAnchorX = clampToDefenderBand(
      pressureTarget.x - attackSign * settings.anchorPositioning.trailingOffset,
      team,
      field,
      defenderSettings,
    )
    const confrontationX = pressureTarget.x
      - attackSign * defenderSettings.goalSideSpacing
    const minimumGoalkeeperClearanceX = ownGoalX
      + attackSign * defenderSettings.goalkeeperSeparationDistance
    const activeAnchorX = team === 'blue'
      ? Math.max(confrontationX, minimumGoalkeeperClearanceX)
      : Math.min(confrontationX, minimumGoalkeeperClearanceX)
    const anchorDistanceToTarget = Math.hypot(
      anchor.x - normalAnchorX,
      anchor.y - predictedY,
    )
    const closeEnoughToConfront = Math.hypot(
      anchor.x - pressureTarget.x,
      anchor.y - pressureTarget.y,
    ) <= defenderSettings.confrontDistance
    const anchorDuty = dangerActive
      ? closeEnoughToConfront ? 'deep-challenger' : 'shot-lane-blocker'
      : anchorDistanceToTarget > defenderSettings.returnThreshold
        ? 'deep-defender-return'
        : 'deep-defender'
    setAssignment(
      assignments,
      anchor,
      'anchor',
      anchorDuty,
      clampTarget({
        x: dangerActive ? activeAnchorX : normalAnchorX,
        y: predictedY,
      }, field),
    )
    setAssignment(
      assignments,
      primaryPresser,
      getRole(primaryPresser, roleState),
      ownerIsOpponent ? 'primary-presser' : 'loose-ball-presser',
      clampTarget({
        x: pressureTarget.x
          - attackSign * (defenseSettings?.containmentDistance
            ?? settings.defensivePositioning.presserGoalSideOffset),
        y: pressureTarget.y
          + (pressureTarget.body?.velocity?.y ?? 0)
            * (defenseSettings?.lateralTrackingSeconds ?? 0),
      }, field),
    )
    const remaining = players.filter((player) => (
      player !== anchor && player !== primaryPresser
    ))
    const dangerousReceiver = opponents
      .filter((opponent) => opponent !== ballOwner)
      .sort((first, second) => (
        getForwardProgress(first, team) - getForwardProgress(second, team)
        || first.id.localeCompare(second.id)
      ))[0]
    const laneReference = dangerousReceiver ?? pressureTarget
    const laneWeight = defenseSettings?.laneCutterWeighting ?? 1
    const laneTarget = clampTarget({
      x: (pressureTarget.x + laneReference.x * laneWeight) / (1 + laneWeight)
        - attackSign * settings.defensivePositioning.laneCutterLongitudinalOffset,
      y: (pressureTarget.y + laneReference.y * laneWeight) / (1 + laneWeight),
    }, field)
    const laneCutter = [...remaining].sort((first, second) => (
      Math.hypot(first.x - laneTarget.x, first.y - laneTarget.y)
      - Math.hypot(second.x - laneTarget.x, second.y - laneTarget.y)
      || first.id.localeCompare(second.id)
    ))[0]
    const cover = remaining.find((player) => player !== laneCutter)
    const coverSide = pressureTarget.y < field.y + field.height / 2 ? 1 : -1
    const coverWeight = defenseSettings?.coverPlayerWeighting ?? 1
    setAssignment(
      assignments,
      laneCutter,
      getRole(laneCutter, roleState),
      'lane-cutter',
      laneTarget,
    )
    setAssignment(assignments, cover, getRole(cover, roleState), 'cover-player', clampTarget({
      x: pressureTarget.x
        - attackSign * settings.defensivePositioning.coverLongitudinalOffset,
      y: pressureTarget.y
        + coverSide * settings.defensivePositioning.coverLateralOffset
          * coverWeight,
    }, field))
  }

  return {
    assignments,
    primaryPresser,
    presserState: nextPresserState,
    roleState,
  }
}

export function getAvoidanceVector(player, allPlayers, settings) {
  let x = 0
  let y = 0
  for (const other of allPlayers) {
    if (other === player || other.team !== player.team) continue
    const dx = player.x - other.x
    const dy = player.y - other.y
    const distance = Math.hypot(dx, dy)
    if (distance <= 0.001 || distance >= settings.teammateSpacingDistance) continue
    const strength = (1 - distance / settings.teammateSpacingDistance)
      * settings.playerAvoidanceStrength
    x += dx / distance * strength
    y += dy / distance * strength
  }
  return { x, y }
}
