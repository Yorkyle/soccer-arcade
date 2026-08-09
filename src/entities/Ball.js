import Phaser from 'phaser'

export class Ball extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, 'ball')

    scene.add.existing(this)
    scene.physics.add.existing(this)

    this.setCollideWorldBounds(false)
    this.setBounce(0.72)
    this.setDrag(150)
    this.setMaxVelocity(520)
    this.setVisible(false)
    this.body.setCircle(7, 1, 1)

    this.z = 0
    this.verticalVelocity = 0
    this.airborne = false
    this.landingState = 'grounded'
    this.groundBounceCount = 0
    this.targetId = null
    this.predictedLandingPoint = null
    this.flightType = 'ground'

    this.shadow = scene.add.ellipse(0, 3, 18, 7, 0x07110c, 0.4)
    const body = scene.add.circle(0, -5, 8, 0xffffff)
      .setStrokeStyle(2, 0x222222)
    const patch = scene.add.circle(1, -6, 3, 0x222222)
    this.visual = scene.add.container(0, 0, [body, patch])
  }

  launch(verticalVelocity, targetId = null, flightType = 'cross') {
    this.z = 0
    this.verticalVelocity = verticalVelocity
    this.airborne = verticalVelocity > 0
    this.landingState = this.airborne ? 'rising' : 'grounded'
    this.groundBounceCount = 0
    this.targetId = targetId
    this.flightType = flightType
    this.setDrag(0)
  }

  updateElevation(delta, settings) {
    if (!this.airborne && this.z <= 0) return false
    const dt = Math.min(delta, 34) / 1000
    this.z += this.verticalVelocity * dt
    this.verticalVelocity -= settings.gravity * dt
    if (this.z >= settings.maximumElevation) {
      this.z = settings.maximumElevation
      this.verticalVelocity = Math.min(this.verticalVelocity, -20)
    }
    this.landingState = this.verticalVelocity > 0 ? 'rising' : 'descending'
    if (this.z > 0) return false
    this.z = 0
    if (
      this.groundBounceCount === 0
      && Math.abs(this.verticalVelocity) >= settings.landingSettleVelocity
    ) {
      this.groundBounceCount = 1
      this.verticalVelocity = Math.abs(this.verticalVelocity)
        * settings.landingBounceRetention
      this.airborne = true
      this.landingState = 'bouncing'
      this.setDrag(150)
      return true
    }
    this.verticalVelocity = 0
    this.airborne = false
    this.landingState = 'grounded'
    this.targetId = null
    this.predictedLandingPoint = null
    this.flightType = 'ground'
    this.setDrag(150)
    return true
  }

  ground() {
    this.z = 0
    this.verticalVelocity = 0
    this.airborne = false
    this.landingState = 'grounded'
    this.groundBounceCount = 0
    this.targetId = null
    this.predictedLandingPoint = null
    this.flightType = 'ground'
    this.setDrag(150)
  }

  syncVisual(projection, visualSettings, elevationSettings = null) {
    const projected = projection.project(this.x, this.y)
    const scale = projection.getObjectScale(this.y)
    const elevationOffset = this.z * (elevationSettings?.elevationVisualScale ?? 1)
    this.shadow.setPosition(projected.x, projected.y + 3)
    this.shadow.setScale(
      visualSettings.shadowScale * (1 + Math.min(this.z / 140, 0.35)),
      visualSettings.shadowScale,
    )
    this.shadow.setAlpha(0.4 - Math.min(this.z / 400, 0.2))
    this.visual.setPosition(projected.x, projected.y - elevationOffset)
    this.visual.setScale(scale * visualSettings.ballScale)
    this.shadow.setDepth(101 + projected.y)
    this.visual.setDepth(102 + projected.y)
  }

  destroy(fromScene) {
    this.visual?.destroy()
    this.shadow?.destroy()
    super.destroy(fromScene)
  }
}
