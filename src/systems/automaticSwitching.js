const getScore = (player, ball, settings) => {
  const predictedBall = {
    x: ball.x + ball.body.velocity.x * settings.looseBallPredictionSeconds,
    y: ball.y + ball.body.velocity.y * settings.looseBallPredictionSeconds,
  }
  const dx = predictedBall.x - player.x
  const dy = predictedBall.y - player.y
  const distance = Math.hypot(dx, dy)
  const approach = distance > 0.001
    ? (player.body.velocity.x * dx + player.body.velocity.y * dy)
      / Math.max(player.body.speed * distance, 1)
    : 1
  const rolePenalty = player.role === 'anchor' ? 62 : 0
  const recoveryPenalty = player.tackleState.phase === 'recovery' ? 90 : 0
  return distance - Math.max(approach, 0) * 24 + rolePenalty + recoveryPenalty
}

export function selectManualControl({
  players,
  current,
  ball,
  ownGoalX,
  primaryPresser,
  settings,
  cycleOffset = 0,
}) {
  const ballVelocity = ball.body.velocity
  const ballSpeed = Math.hypot(ballVelocity.x, ballVelocity.y)
  const ordered = players
    .filter((player) => (
      player !== current
      && player.tackleState.phase !== 'startup'
      && player.tackleState.phase !== 'active'
    ))
    .map((player) => {
      const dx = ball.x - player.x
      const dy = ball.y - player.y
      const distance = Math.hypot(dx, dy)
      const approach = distance > 0.001 && player.body.speed > 1
        ? (player.body.velocity.x * dx + player.body.velocity.y * dy)
          / (player.body.speed * distance)
        : 0
      const goalSide = Math.abs(player.x - ownGoalX)
        <= Math.abs(ball.x - ownGoalX)
      const interceptionAlignment = ballSpeed > 1 && distance > 0.001
        ? Math.abs((ballVelocity.x * dy - ballVelocity.y * dx)
          / (ballSpeed * distance))
        : 1
      const score = distance * settings.candidateDistanceWeight
        - Math.max(approach, 0) * settings.approachAngleWeight
        - (goalSide ? settings.goalSideWeight : 0)
        - (player === primaryPresser ? settings.primaryPresserWeight : 0)
        + (player.role === 'anchor' ? settings.defenderRolePenalty : 0)
        + (player.tackleState.phase === 'recovery' ? settings.recoveryPenalty : 0)
        + interceptionAlignment * 24
      return { player, score }
    })
    .sort((first, second) => first.score - second.score
      || first.player.id.localeCompare(second.player.id))
    .slice(0, settings.cycleCandidateLimit)
  const selected = ordered.length > 0
    ? ordered[cycleOffset % ordered.length]
    : null
  return {
    player: selected?.player ?? current,
    candidates: ordered,
    scores: Object.fromEntries(ordered.map((candidate) => [
      candidate.player.id,
      candidate.score,
    ])),
  }
}

export function selectAutomaticControl({
  players,
  current,
  ball,
  ballOwner,
  now,
  lastSwitchAt,
  settings,
  primaryPresser = null,
}) {
  if (ballOwner?.team === 'blue') {
    return { player: ballOwner, scores: { [ballOwner.id]: 0 } }
  }
  const scores = Object.fromEntries(players.map((player) => [
    player.id,
    getScore(player, ball, settings),
  ]))
  if (
    current?.tackleState.phase === 'startup'
    || current?.tackleState.phase === 'active'
    || now - lastSwitchAt < settings.automaticSwitchMinimumDuration
  ) {
    return { player: current, scores }
  }

  if (ballOwner?.team === 'red' && primaryPresser) {
    return { player: primaryPresser, scores }
  }

  const ordered = [...players].sort((first, second) => (
    scores[first.id] - scores[second.id]
    || first.id.localeCompare(second.id)
  ))
  const best = ordered[0]
  if (!current || best === current) return { player: best, scores }
  return scores[best.id] + settings.automaticSwitchHysteresis < scores[current.id]
    ? { player: best, scores }
    : { player: current, scores }
}
