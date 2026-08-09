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

const clampPoint = (point, field, inset) => ({
  x: clamp(point.x, field.x + inset, field.x + field.width - inset),
  y: clamp(point.y, field.y + inset, field.y + field.height - inset),
})

const stableSide = (id) => [...id].reduce((total, character) => (
  total + character.charCodeAt(0)
), 0) % 2 === 0 ? 1 : -1

export function getLiveRestartAim(inputDirection, fallbackDirection) {
  return Math.hypot(inputDirection.x, inputDirection.y) > 0.08
    ? normalize(inputDirection)
    : normalize(fallbackDirection)
}

export function createFreeKickPlan({
  team,
  taker,
  teammates,
  opponents,
  foulLocation,
  field,
  ballRadius,
  settings,
  getRadius,
}) {
  const attackSign = team === 'blue' ? 1 : -1
  const fallbackAim = { x: attackSign, y: 0 }
  const restartPoint = clampPoint(
    foulLocation,
    field,
    ballRadius + settings.wallInsetDistance,
  )
  const takerDistance = getRadius(taker) + ballRadius + settings.takerBehindDistance
  const takerTarget = clampPoint({
    x: restartPoint.x - fallbackAim.x * takerDistance,
    y: restartPoint.y,
  }, field, getRadius(taker))
  const spaceAbove = restartPoint.y - field.y
  const spaceBelow = field.y + field.height - restartPoint.y
  const openSide = spaceAbove > spaceBelow ? -1 : 1
  const otherTeammates = teammates.filter((player) => player !== taker)
  const anchor = otherTeammates.find((player) => player.role === 'anchor')
    ?? [...otherTeammates].sort((first, second) => (
      (first.x - second.x) * attackSign || first.id.localeCompare(second.id)
    ))[0]
  const options = otherTeammates.filter((player) => player !== anchor)
  const targets = new Map([[taker.id, takerTarget]])
  const targetTemplates = [
    {
      x: restartPoint.x + attackSign * settings.teammateForwardOffset,
      y: restartPoint.y + openSide * settings.teammateSupportOffset,
    },
    {
      x: restartPoint.x + attackSign * settings.teammateForwardOffset * 0.58,
      y: restartPoint.y - openSide * settings.teammateSupportOffset,
    },
    {
      x: restartPoint.x + attackSign * settings.teammateForwardOffset * 0.24,
      y: restartPoint.y + openSide * settings.teammateSupportOffset * 1.55,
    },
  ]
  const placedTeammateTargets = [takerTarget]
  options
    .sort((first, second) => first.id.localeCompare(second.id))
    .forEach((player, index) => {
      const template = targetTemplates[index % targetTemplates.length]
      const mirrored = {
        x: template.x,
        y: restartPoint.y - (template.y - restartPoint.y),
      }
      const selected = [template, mirrored]
        .map((candidate) => clampPoint(candidate, field, getRadius(player) + 12))
        .map((candidate, candidateIndex) => {
          const opponentClearance = opponents.length > 0
            ? Math.min(...opponents.map((opponent) => (
              Math.hypot(candidate.x - opponent.x, candidate.y - opponent.y)
            )))
            : field.width
          const teammateClearance = Math.min(...placedTeammateTargets.map((placed) => (
            Math.hypot(candidate.x - placed.x, candidate.y - placed.y)
          )))
          return {
            candidate,
            score: opponentClearance + teammateClearance * 0.5
              - candidateIndex * 0.001,
          }
        })
        .sort((first, second) => second.score - first.score)[0].candidate
      targets.set(player.id, selected)
      placedTeammateTargets.push(selected)
    })
  if (anchor) {
    targets.set(anchor.id, clampPoint({
      x: restartPoint.x - attackSign * settings.defenderRestartOffset,
      y: restartPoint.y - openSide * settings.teammateSupportOffset * 0.42,
    }, field, getRadius(anchor) + 12))
  }

  const opponentTargets = new Map()
  const placedOpponentTargets = []
  for (const opponent of opponents) {
    const dx = opponent.x - restartPoint.x
    const dy = opponent.y - restartPoint.y
    const distance = Math.hypot(dx, dy)
    if (distance >= settings.opponentMinimumDistance) {
      opponentTargets.set(opponent.id, { x: opponent.x, y: opponent.y })
      continue
    }
    const away = normalize(
      { x: dx, y: dy },
      { x: -attackSign * 0.6, y: stableSide(opponent.id) * 0.8 },
    )
    const diagonal = Math.SQRT1_2
    const directions = [
      away,
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
      { x: diagonal, y: diagonal },
      { x: diagonal, y: -diagonal },
      { x: -diagonal, y: diagonal },
      { x: -diagonal, y: -diagonal },
    ]
    const target = directions
      .map((direction) => clampPoint({
        x: restartPoint.x + direction.x * settings.opponentMinimumDistance,
        y: restartPoint.y + direction.y * settings.opponentMinimumDistance,
      }, field, getRadius(opponent) + 12))
      .map((candidate, index) => {
        const restartClearance = Math.hypot(
          candidate.x - restartPoint.x,
          candidate.y - restartPoint.y,
        )
        const playerClearance = placedOpponentTargets.length > 0
          ? Math.min(...placedOpponentTargets.map((placed) => (
            Math.hypot(candidate.x - placed.x, candidate.y - placed.y)
          )))
          : settings.opponentMinimumDistance
        return {
          candidate,
          score: restartClearance * 10 + playerClearance - index * 0.001,
        }
      })
      .sort((first, second) => second.score - first.score)[0].candidate
    opponentTargets.set(opponent.id, target)
    placedOpponentTargets.push(target)
  }

  return {
    team,
    restartPoint,
    foulLocation: { ...foulLocation },
    takerId: taker.id,
    fallbackAim,
    aimDirection: { ...fallbackAim },
    teammateTargets: targets,
    opponentTargets,
    opponentExclusionDistance: settings.opponentMinimumDistance,
  }
}

export function chooseAiFreeKickAction({ taker, targetGoal, teammates, opponents, settings }) {
  const goalDistance = Math.hypot(targetGoal.x - taker.x, targetGoal.y - taker.y)
  const direction = normalize({ x: targetGoal.x - taker.x, y: targetGoal.y - taker.y })
  if (goalDistance <= settings.aiShootDistance) {
    return { action: 'shoot', direction, target: null }
  }
  const candidates = teammates
    .filter((player) => player !== taker)
    .map((player) => {
      const nearestOpponent = Math.min(...opponents.map((opponent) => (
        Math.hypot(player.x - opponent.x, player.y - opponent.y)
      )), 9999)
      const forwardProgress = taker.team === 'blue'
        ? player.x - taker.x
        : taker.x - player.x
      return { player, score: forwardProgress + nearestOpponent * 0.45 }
    })
    .sort((first, second) => second.score - first.score || first.player.id.localeCompare(second.player.id))
  const target = candidates[0]?.player ?? null
  return target
    ? {
      action: 'pass',
      direction: normalize({ x: target.x - taker.x, y: target.y - taker.y }),
      target,
    }
    : { action: 'shoot', direction, target: null }
}
