import Phaser from 'phaser'

const COLORS = {
  blue: { body: 0x46c6ff, stroke: 0xe8fbff, glove: 0xffe26b },
  red: { body: 0xff765f, stroke: 0xffeee9, glove: 0xffe26b },
}

export class Goalkeeper extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, definition) {
    super(scene, definition.x, definition.y, 'player')

    this.id = definition.id
    this.team = definition.team
    this.role = 'goalkeeper'
    this.triangleAssignment = 'goalkeeper'
    this.isGoalkeeper = true
    this.controlled = false
    this.startPosition = { x: definition.x, y: definition.y }
    this.hasPossession = false
    this.tackleState = null
    this.yellowCards = 0
    this.seriousFouls = 0
    this.facing = new Phaser.Math.Vector2(
      this.team === 'blue' ? 1 : -1,
      0,
    )
    this.aiState = {
      role: 'goalkeeper',
      duty: 'guard-goal',
      target: { x: definition.x, y: definition.y },
      homePosition: { x: definition.x, y: definition.y },
      depthState: 'home',
      nextReactionAt: 0,
      saveCooldownUntil: 0,
      viewBlocked: false,
    }

    scene.add.existing(this)
    scene.physics.add.existing(this)
    this.setCollideWorldBounds(false)
    this.setVisible(false)
    this.body.setCircle(14, 2, 2)

    const colors = COLORS[this.team]
    this.shadow = scene.add.ellipse(0, 6, 35, 12, 0x07110c, 0.44)
    this.bodyVisual = scene.add.rectangle(0, -9, 27, 31, colors.body)
      .setStrokeStyle(3, colors.stroke)
    this.gloveLeft = scene.add.circle(-17, -8, 5, colors.glove)
      .setStrokeStyle(2, 0x6b5615)
    this.gloveRight = scene.add.circle(17, -8, 5, colors.glove)
      .setStrokeStyle(2, 0x6b5615)
    this.visual = scene.add.container(0, 0, [
      this.shadow,
      this.bodyVisual,
      this.gloveLeft,
      this.gloveRight,
    ])
  }

  moveToward(target, delta, maximumSpeed) {
    this.aiState.target = { ...target }
    this.aiState.depthState = target.depthState ?? this.aiState.depthState
    if (target.homePosition) this.aiState.homePosition = { ...target.homePosition }
    const dx = target.x - this.x
    const dy = target.y - this.y
    const distance = Math.hypot(dx, dy)
    const targetVelocity = distance > 3
      ? { x: dx / distance * maximumSpeed, y: dy / distance * maximumSpeed }
      : { x: 0, y: 0 }
    const smoothing = 1 - Math.pow(0.002, Math.min(delta, 50) / 1000)
    this.setVelocity(
      Phaser.Math.Linear(this.body.velocity.x, targetVelocity.x, smoothing),
      Phaser.Math.Linear(this.body.velocity.y, targetVelocity.y, smoothing),
    )
    if (this.body.speed > 1) this.facing.set(dx, dy).normalize()
  }

  syncVisual(projection, visualSettings) {
    const projected = projection.project(this.x, this.y)
    const scale = projection.getObjectScale(this.y)
    this.visual.setPosition(projected.x, projected.y)
    this.visual.setScale(scale * visualSettings.defenderScale)
    this.shadow.setScale(visualSettings.shadowScale)
    this.visual.setDepth(101 + projected.y)
  }

  resetForKickoff(position = this.startPosition) {
    this.setPosition(position.x, position.y)
    this.setVelocity(0, 0)
    this.hasPossession = false
    this.facing.set(this.team === 'blue' ? 1 : -1, 0)
    this.aiState.target = { x: position.x, y: position.y }
    this.aiState.homePosition = { x: position.x, y: position.y }
    this.aiState.depthState = 'home'
    this.aiState.nextReactionAt = 0
    this.aiState.saveCooldownUntil = 0
    this.aiState.viewBlocked = false
  }

  serialize() {
    return {
      id: this.id,
      team: this.team,
      role: this.role,
      triangleAssignment: this.triangleAssignment,
      isGoalkeeper: true,
      controlled: false,
      x: this.x,
      y: this.y,
      velocity: {
        x: this.body.velocity.x,
        y: this.body.velocity.y,
      },
      facing: { x: this.facing.x, y: this.facing.y },
      hasPossession: this.hasPossession,
      tackleState: null,
      yellowCards: this.yellowCards,
      seriousFouls: this.seriousFouls,
      aiState: {
        role: this.aiState.role,
        duty: this.aiState.duty,
        target: { ...this.aiState.target },
        homePosition: { ...this.aiState.homePosition },
        depthState: this.aiState.depthState,
        nextReactionAt: this.aiState.nextReactionAt,
        saveCooldownUntil: this.aiState.saveCooldownUntil,
        viewBlocked: this.aiState.viewBlocked,
      },
    }
  }

  destroy(fromScene) {
    this.visual?.destroy()
    super.destroy(fromScene)
  }
}
