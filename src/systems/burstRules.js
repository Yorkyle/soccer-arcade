const normalize = (direction, fallback = { x: 1, y: 0 }) => {
  const length = Math.hypot(direction?.x ?? 0, direction?.y ?? 0)
  return length > 0.001
    ? { x: direction.x / length, y: direction.y / length }
    : { ...fallback }
}

export const createBurstState = () => ({
  action: null,
  phase: 'idle',
  direction: { x: 0, y: 0 },
  phaseStartedAt: 0,
  phaseUntil: 0,
  cooldownUntil: 0,
  protectionActive: false,
  protectedContacts: 0,
})

export function startBurst(state, action, direction, now, settings) {
  if (state.phase !== 'idle' || now < state.cooldownUntil) return false
  state.action = action
  state.phase = action === 'dribble' ? 'startup' : 'active'
  state.direction = normalize(direction)
  state.phaseStartedAt = now
  state.phaseUntil = now + (
    action === 'dribble' ? settings.startupDuration : settings.activeDuration
  )
  state.cooldownUntil = now + settings.cooldown
  state.protectionActive = false
  state.protectedContacts = 0
  return true
}

export function advanceBurstState(state, now, settingsByAction) {
  if (state.phase === 'idle' || now < state.phaseUntil) return
  const settings = settingsByAction[state.action]
  if (state.phase === 'startup') {
    state.phase = 'active'
    state.phaseStartedAt = now
    state.phaseUntil = now + settings.activeDuration
    state.protectionActive = Boolean(settings.ordinaryChallengeProtection)
  } else if (state.phase === 'active') {
    state.phase = 'recovery'
    state.phaseStartedAt = now
    state.phaseUntil = now + settings.recoveryDuration
    state.protectionActive = false
  } else {
    state.action = null
    state.phase = 'idle'
    state.phaseStartedAt = now
    state.phaseUntil = 0
    state.protectionActive = false
  }
}

export function getBurstDirection(state, liveDirection, settings) {
  if (state.phase !== 'active') return normalize(liveDirection, state.direction)
  const live = normalize(liveDirection, state.direction)
  if (state.action === 'chase') {
    const dot = state.direction.x * live.x + state.direction.y * live.y
    const allowed = dot < settings.reversalLimit
      ? normalize({
        x: live.x - state.direction.x * dot,
        y: live.y - state.direction.y * dot,
      }, state.direction)
      : live
    state.direction = normalize({
      x: state.direction.x * (1 - settings.steeringStrength)
        + allowed.x * settings.steeringStrength,
      y: state.direction.y * (1 - settings.steeringStrength)
        + allowed.y * settings.steeringStrength,
    }, state.direction)
  } else {
    state.direction = normalize({
      x: state.direction.x * (1 - settings.steeringStrength)
        + live.x * settings.steeringStrength,
      y: state.direction.y * (1 - settings.steeringStrength)
        + live.y * settings.steeringStrength,
    }, state.direction)
  }
  return { ...state.direction }
}

export function getBurstSpeedMultiplier(state, settingsByAction) {
  if (state.phase !== 'active') return 1
  return settingsByAction[state.action].speedMultiplier
}

export function canUseBurstBallAction(state, action, now, settings) {
  if (state.action !== 'dribble' || state.phase === 'idle') return true
  if (state.phase === 'recovery') return true
  if (state.phase !== 'active') return false
  const progress = 1 - Math.max(state.phaseUntil - now, 0) / settings.activeDuration
  return progress >= (
    action === 'shoot' ? settings.shootEnableProgress : settings.passEnableProgress
  )
}
