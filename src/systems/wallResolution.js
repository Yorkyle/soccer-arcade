const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

const normalize = (x, y, fallback = { x: 1, y: 0 }) => {
  const length = Math.hypot(x, y)
  return length > 0.0001
    ? { x: x / length, y: y / length }
    : { ...fallback }
}

export const getBodyRadius = (entity, fallback = 12) => (
  entity.body?.radius ?? entity.body?.halfWidth ?? fallback
)

export function clampPointInsideField(point, field, radius) {
  return {
    x: clamp(point.x, field.x + radius, field.x + field.width - radius),
    y: clamp(point.y, field.y + radius, field.y + field.height - radius),
  }
}

export function constrainEntityInsideField(entity, field) {
  return clampPointInsideField(entity, field, getBodyRadius(entity))
}

export function getNearbyWallVectors(
  point,
  field,
  insetRadius,
  detectionDistance,
) {
  const boundaries = [
    {
      distance: point.x - (field.x + insetRadius),
      inward: { x: 1, y: 0 },
      tangent: { x: 0, y: 1 },
      side: 'left',
    },
    {
      distance: field.x + field.width - insetRadius - point.x,
      inward: { x: -1, y: 0 },
      tangent: { x: 0, y: 1 },
      side: 'right',
    },
    {
      distance: point.y - (field.y + insetRadius),
      inward: { x: 0, y: 1 },
      tangent: { x: 1, y: 0 },
      side: 'top',
    },
    {
      distance: field.y + field.height - insetRadius - point.y,
      inward: { x: 0, y: -1 },
      tangent: { x: 1, y: 0 },
      side: 'bottom',
    },
  ]
  const nearby = boundaries
    .filter((wall) => wall.distance <= detectionDistance)
    .sort((first, second) => first.distance - second.distance)

  if (nearby.length === 0) return null

  return {
    ...nearby[0],
    nearby,
  }
}

function moveAndClamp(point, direction, distance, field, radius) {
  return clampPointInsideField({
    x: point.x + direction.x * distance,
    y: point.y + direction.y * distance,
  }, field, radius)
}

export function resolveWallAwarePlayerSeparation(
  first,
  second,
  field,
  separationDistance,
  wallDetectionDistance,
  inwardShift,
) {
  const firstRadius = getBodyRadius(first)
  const secondRadius = getBodyRadius(second)
  let firstPosition = clampPointInsideField(first, field, firstRadius)
  let secondPosition = clampPointInsideField(second, field, secondRadius)
  let dx = secondPosition.x - firstPosition.x
  let dy = secondPosition.y - firstPosition.y
  let distance = Math.hypot(dx, dy)
  const midpoint = {
    x: (firstPosition.x + secondPosition.x) / 2,
    y: (firstPosition.y + secondPosition.y) / 2,
  }
  const wall = getNearbyWallVectors(
    midpoint,
    field,
    Math.max(firstRadius, secondRadius),
    wallDetectionDistance,
  )

  if (distance >= separationDistance) {
    return {
      first: firstPosition,
      second: secondPosition,
      normal: normalize(dx, dy),
      wall,
      separated: false,
    }
  }

  let direction = normalize(dx, dy)
  if (wall) {
    firstPosition = moveAndClamp(
      firstPosition,
      wall.inward,
      inwardShift,
      field,
      firstRadius,
    )
    secondPosition = moveAndClamp(
      secondPosition,
      wall.inward,
      inwardShift,
      field,
      secondRadius,
    )
    const tangentSign = dx * wall.tangent.x + dy * wall.tangent.y < 0
      ? -1
      : 1
    direction = {
      x: wall.tangent.x * tangentSign,
      y: wall.tangent.y * tangentSign,
    }
  }

  const currentAlongDirection = (
    (secondPosition.x - firstPosition.x) * direction.x
    + (secondPosition.y - firstPosition.y) * direction.y
  )
  let remaining = Math.max(
    separationDistance - currentAlongDirection,
    0,
  )
  const half = remaining / 2
  firstPosition = moveAndClamp(
    firstPosition,
    direction,
    -half,
    field,
    firstRadius,
  )
  secondPosition = moveAndClamp(
    secondPosition,
    direction,
    half,
    field,
    secondRadius,
  )

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const achieved = (
      (secondPosition.x - firstPosition.x) * direction.x
      + (secondPosition.y - firstPosition.y) * direction.y
    )
    remaining = Math.max(separationDistance - achieved, 0)
    if (remaining <= 0.001) break
    if (attempt === 0) {
      secondPosition = moveAndClamp(
        secondPosition,
        direction,
        remaining,
        field,
        secondRadius,
      )
    } else {
      firstPosition = moveAndClamp(
        firstPosition,
        direction,
        -remaining,
        field,
        firstRadius,
      )
    }
  }

  dx = secondPosition.x - firstPosition.x
  dy = secondPosition.y - firstPosition.y
  distance = Math.hypot(dx, dy)

  return {
    first: firstPosition,
    second: secondPosition,
    normal: normalize(dx, dy, direction),
    wall,
    separated: distance > 0,
  }
}

export function getWallSafeDirection(
  origin,
  direction,
  field,
  insetRadius,
  travelDistance,
  inwardBias,
) {
  let corrected = normalize(direction.x, direction.y)
  const predicted = {
    x: origin.x + corrected.x * travelDistance,
    y: origin.y + corrected.y * travelDistance,
  }
  const walls = []
  const minimumX = field.x + insetRadius
  const maximumX = field.x + field.width - insetRadius
  const minimumY = field.y + insetRadius
  const maximumY = field.y + field.height - insetRadius

  if (predicted.x < minimumX) walls.push({ x: 1, y: 0 })
  if (predicted.x > maximumX) walls.push({ x: -1, y: 0 })
  if (predicted.y < minimumY) walls.push({ x: 0, y: 1 })
  if (predicted.y > maximumY) walls.push({ x: 0, y: -1 })
  if (walls.length === 0) return corrected

  for (const inward of walls) {
    const inwardComponent = corrected.x * inward.x + corrected.y * inward.y
    if (inwardComponent < 0) {
      corrected = {
        x: corrected.x - inward.x * inwardComponent,
        y: corrected.y - inward.y * inwardComponent,
      }
    }
    corrected.x += inward.x * inwardBias
    corrected.y += inward.y * inwardBias
  }

  return normalize(corrected.x, corrected.y, walls[0])
}

export function findSafeBallPosition(
  desiredPosition,
  direction,
  players,
  field,
  ballRadius,
) {
  const insetRadius = ballRadius + 1
  let position = clampPointInsideField(
    desiredPosition,
    field,
    insetRadius,
  )

  for (let attempt = 0; attempt < players.length * 3; attempt += 1) {
    const overlappingPlayer = players.find((player) => {
      const clearance = getBodyRadius(player) + ballRadius + 2
      return Math.hypot(
        position.x - player.x,
        position.y - player.y,
      ) < clearance
    })
    if (!overlappingPlayer) return position

    const clearance = getBodyRadius(overlappingPlayer) + ballRadius + 2
    const away = normalize(
      position.x - overlappingPlayer.x,
      position.y - overlappingPlayer.y,
      direction,
    )
    position = clampPointInsideField({
      x: overlappingPlayer.x + away.x * clearance,
      y: overlappingPlayer.y + away.y * clearance,
    }, field, insetRadius)
  }

  const tangent = { x: -direction.y, y: direction.x }
  const clearance = Math.max(
    ...players.map((player) => getBodyRadius(player) + ballRadius + 2),
  )
  const candidates = [1, -1, 2, -2].map((multiplier) => (
    clampPointInsideField({
      x: position.x + tangent.x * clearance * multiplier,
      y: position.y + tangent.y * clearance * multiplier,
    }, field, insetRadius)
  ))
  return candidates.find((candidate) => players.every((player) => (
    Math.hypot(candidate.x - player.x, candidate.y - player.y)
      >= getBodyRadius(player) + ballRadius + 2
  ))) ?? position
}
