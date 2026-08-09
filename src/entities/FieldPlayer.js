import Phaser from 'phaser'
import {
  MOVEMENT_SETTINGS,
  PLAYER_SPEED,
} from '../data/gameConfig.js'
import { getResponsiveVelocity } from '../systems/movementRules.js'
import { createTackleState } from '../systems/tackleRules.js'
import { createBurstState } from '../systems/burstRules.js'

const TEAM_COLORS = {
  blue: {
    body: 0x255ee8,
    stroke: 0xffffff,
    highlight: 0x78a5ff,
    streak: 0xbfe8ff,
  },
  red: {
    body: 0xd94a3d,
    stroke: 0xffd4c9,
    highlight: 0xff8b79,
    streak: 0xffc1b8,
  },
}

export class FieldPlayer extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, definition) {
    super(scene, definition.x, definition.y, 'player')

    this.id = definition.id
    this.team = definition.team
    this.startPosition = { x: definition.x, y: definition.y }
    this.baseRole = definition.role
    this.role = definition.role
    this.triangleAssignment = definition.role
    this.controlled = false
    this.hasPossession = false
    this.facing = new Phaser.Math.Vector2(
      this.team === 'blue' ? 1 : -1,
      0,
    )
    this.preciseDirection = this.facing.clone()
    this.tackleState = createTackleState()
    this.burstState = createBurstState()
    this.possessionProtectedUntil = 0
    this.ordinaryChallengeCooldownUntil = 0
    this.possessionReleaseAt = 0
    this.yellowCards = 0
    this.seriousFouls = 0
    this.aiState = {
      role: definition.role,
      duty: 'shape',
      target: { x: definition.x, y: definition.y },
      score: 0,
    }

    scene.add.existing(this)
    scene.physics.add.existing(this)
    this.setCollideWorldBounds(true)
    this.setVisible(false)
    this.body.setCircle(12, 4, 4)

    const colors = TEAM_COLORS[this.team]
    this.shadow = scene.add.ellipse(0, 5, 31, 11, 0x07110c, 0.42)
    this.bodyVisual = scene.add.circle(0, -8, 14, colors.body)
      .setStrokeStyle(3, colors.stroke)
    this.highlight = scene.add.circle(-4, -12, 4, colors.highlight, 0.85)
    this.slideStreak = scene.add.ellipse(-18, -7, 38, 7, colors.streak, 0.32)
      .setVisible(false)
    this.burstRing = scene.add.circle(0, -7, 19, colors.highlight, 0.12)
      .setStrokeStyle(3, colors.highlight, 0.72)
      .setVisible(false)
    this.controlMarker = scene.add.triangle(
      0,
      -39,
      0,
      0,
      14,
      0,
      7,
      9,
      0xffe067,
    ).setOrigin(0.5).setVisible(false)
    this.visual = scene.add.container(0, 0, [
      this.shadow,
      this.slideStreak,
      this.burstRing,
      this.bodyVisual,
      this.highlight,
      this.controlMarker,
    ])
  }

  setControlled(controlled) {
    this.controlled = controlled
    this.controlMarker.setVisible(controlled)
  }

  moveHuman(direction, delta, maximumSpeed = PLAYER_SPEED) {
    const inputMagnitude = Math.hypot(direction.x, direction.y)
    if (inputMagnitude > 0.001) {
      this.preciseDirection.set(direction.x, direction.y).normalize()
      this.facing.copy(this.preciseDirection)
    }
    const velocity = getResponsiveVelocity(
      this.body.velocity,
      direction,
      delta,
      MOVEMENT_SETTINGS,
      maximumSpeed,
    )
    this.setVelocity(velocity.x, velocity.y)
  }

  moveAI(target, delta, maximumSpeed, movementScale = 1, avoidance = null) {
    this.aiState.target = { x: target.x, y: target.y }
    const dx = target.x - this.x
    const dy = target.y - this.y
    const distance = Math.hypot(dx, dy)
    let directionX = distance > 7 ? dx / distance : 0
    let directionY = distance > 7 ? dy / distance : 0
    if (avoidance) {
      directionX += avoidance.x
      directionY += avoidance.y
    }
    const directionLength = Math.hypot(directionX, directionY)
    if (directionLength > 1) {
      directionX /= directionLength
      directionY /= directionLength
    }
    const targetVelocityX = directionX * maximumSpeed * movementScale
    const targetVelocityY = directionY * maximumSpeed * movementScale
    const smoothing = 1 - Math.pow(0.001, Math.min(delta, 50) / 1000)
    this.setVelocity(
      Phaser.Math.Linear(this.body.velocity.x, targetVelocityX, smoothing),
      Phaser.Math.Linear(this.body.velocity.y, targetVelocityY, smoothing),
    )
    if (this.body.speed > 1) {
      this.facing.set(this.body.velocity.x, this.body.velocity.y).normalize()
      this.preciseDirection.copy(this.facing)
    }
  }

  syncVisual(projection, visualSettings, tackleSettings) {
    const projected = projection.project(this.x, this.y)
    const scale = projection.getObjectScale(this.y)
    const teamScale = this.team === 'blue'
      ? visualSettings.playerScale
      : visualSettings.defenderScale
    this.visual.setPosition(projected.x, projected.y)
    this.visual.setScale(scale * teamScale)
    this.shadow.setScale(visualSettings.shadowScale)
    this.controlMarker.setScale(visualSettings.controlledPlayerMarkerScale)
    this.syncTackleVisual(projection, tackleSettings)
    const bursting = this.burstState.phase === 'active'
    this.burstRing
      .setVisible(bursting)
      .setAlpha(this.burstState.action === 'dribble' ? 0.85 : 0.5)
    this.visual.setDepth(100 + projected.y)
  }

  syncTackleVisual(projection, tackleSettings) {
    const isSliding = this.tackleState.phase === 'active'
    this.slideStreak.setVisible(isSliding)
    this.highlight.setVisible(!isSliding)
    this.controlMarker.setY(isSliding ? -31 : -39)
    if (!isSliding) {
      this.bodyVisual.setScale(1).setRotation(0).setY(-8)
      this.shadow.setRotation(0)
      this.slideStreak.setRotation(0)
      return
    }
    const projectedDirection = projection.projectVelocity(
      this.tackleState.slideDirection.x,
      this.tackleState.slideDirection.y,
      this.x,
      this.y,
    )
    const angle = Math.atan2(projectedDirection.y, projectedDirection.x)
    const visual = tackleSettings.slideVisual
    this.bodyVisual
      .setScale(visual.lengthScale, visual.heightScale)
      .setRotation(angle)
      .setY(-5)
    this.shadow
      .setScale(visual.shadowLengthScale, 0.8)
      .setRotation(angle)
    this.slideStreak.setRotation(angle)
  }

  resetForKickoff(position) {
    this.setPosition(position.x, position.y)
    this.setVelocity(0, 0)
    this.hasPossession = false
    this.possessionProtectedUntil = 0
    this.ordinaryChallengeCooldownUntil = 0
    this.possessionReleaseAt = 0
    this.tackleState = createTackleState()
    this.burstState = createBurstState()
    this.role = position.role
    this.triangleAssignment = position.role
    this.aiState.role = position.role
    this.aiState.duty = 'shape'
    this.aiState.target = { x: position.x, y: position.y }
    this.facing.set(this.team === 'blue' ? 1 : -1, 0)
    this.preciseDirection.copy(this.facing)
  }

  serialize() {
    return {
      id: this.id,
      team: this.team,
      x: this.x,
      y: this.y,
      velocity: {
        x: this.body.velocity.x,
        y: this.body.velocity.y,
      },
      facing: { x: this.facing.x, y: this.facing.y },
      hasPossession: this.hasPossession,
      controlled: this.controlled,
      role: this.role,
      triangleAssignment: this.triangleAssignment,
      tackle: {
        phase: this.tackleState.phase,
        phaseStartedAt: this.tackleState.phaseStartedAt,
        phaseUntil: this.tackleState.phaseUntil,
        cooldownUntil: this.tackleState.cooldownUntil,
        stunnedUntil: this.tackleState.stunnedUntil,
        attemptId: this.tackleState.attemptId,
        slideDirection: { ...this.tackleState.slideDirection },
      },
      burst: {
        action: this.burstState.action,
        phase: this.burstState.phase,
        direction: { ...this.burstState.direction },
        phaseStartedAt: this.burstState.phaseStartedAt,
        phaseUntil: this.burstState.phaseUntil,
        cooldownUntil: this.burstState.cooldownUntil,
        protectionActive: this.burstState.protectionActive,
        protectedContacts: this.burstState.protectedContacts,
      },
      yellowCards: this.yellowCards,
      seriousFouls: this.seriousFouls,
      possessionProtectedUntil: this.possessionProtectedUntil,
      ordinaryChallengeCooldownUntil: this.ordinaryChallengeCooldownUntil,
      aiState: {
        role: this.aiState.role,
        duty: this.aiState.duty,
        target: { ...this.aiState.target },
      },
    }
  }

  destroy(fromScene) {
    this.visual?.destroy()
    super.destroy(fromScene)
  }
}
