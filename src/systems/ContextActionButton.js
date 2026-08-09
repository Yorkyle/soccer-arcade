import Phaser from 'phaser'

const COLORS = {
  PASS: { fill: 0x277f58, stroke: 0xbdf9d9 },
  SWITCH: { fill: 0x4b669b, stroke: 0xd0e0ff },
  SHOOT: { fill: 0xa82c3b, stroke: 0xffd36a },
  TACKLE: { fill: 0x9a432d, stroke: 0xffc6a5 },
  DISABLED: { fill: 0x39424d, stroke: 0x8994a1 },
}

export class ContextActionButton {
  constructor(scene, x, y, {
    radius = 48,
    hitRadius = radius,
    prominent = false,
    debounceDuration = 0,
  } = {}) {
    this.scene = scene
    this.radius = radius
    this.hitRadius = hitRadius
    this.prominent = prominent
    this.action = null
    this.enabled = false
    this.wasPressed = false
    this.pendingRelease = null
    this.pressedAt = 0
    this.pointerId = null
    this.cooldownProgress = 0
    this.chargeProgress = 0
    this.chargeThresholdProgress = 0
    this.debounceDuration = debounceDuration
    this.lastAcceptedAt = Number.NEGATIVE_INFINITY

    this.button = scene.add.circle(x, y, radius, COLORS.DISABLED.fill, 0.96)
      .setStrokeStyle(prominent ? 5 : 4, COLORS.DISABLED.stroke, 1)
      .setScrollFactor(0)
      .setDepth(5000)
    this.cooldown = scene.add.graphics()
      .setScrollFactor(0)
      .setDepth(5001)
    this.label = scene.add.text(x, y, '', {
      fontFamily: 'monospace',
      fontSize: prominent ? '18px' : '16px',
      fontStyle: 'bold',
      color: '#fff8e7',
      align: 'center',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5002)
    this.hitArea = scene.add.zone(x, y, this.hitRadius * 2, this.hitRadius * 2)
      .setInteractive(
        new Phaser.Geom.Circle(
          this.hitRadius,
          this.hitRadius,
          this.hitRadius,
        ),
        Phaser.Geom.Circle.Contains,
      )
      .setScrollFactor(0)
      .setDepth(5003)

    this.hitArea.on('pointerdown', (pointer) => {
      if (
        !this.enabled
        || this.pointerId !== null
        || scene.actionButtonPointerId !== undefined
        || scene.time.now - this.lastAcceptedAt < this.debounceDuration
      ) return
      this.pointerId = pointer.id
      scene.actionButtonPointerId = pointer.id
      this.wasPressed = true
      this.pressedAt = scene.time.now
      this.lastAcceptedAt = scene.time.now
      this.button.setScale(0.92)
      this.label.setScale(0.92)
    })
    this.hitArea.on('pointerup', (pointer) => this.release(pointer))
    this.hitArea.on('pointerupoutside', (pointer) => this.release(pointer))
    scene.input.on('pointerup', (pointer) => this.release(pointer))
  }

  release(pointer = null) {
    if (pointer && this.pointerId !== null && pointer.id !== this.pointerId) return
    if (this.pointerId !== null && this.enabled && this.action) {
      this.pendingRelease = {
        action: this.action,
        duration: Math.max(this.scene.time.now - this.pressedAt, 0),
      }
    }
    if (this.scene.actionButtonPointerId === this.pointerId) {
      this.scene.actionButtonPointerId = undefined
    }
    this.pointerId = null
    this.button.setScale(1)
    this.label.setScale(1)
  }

  cancelPress() {
    if (this.scene.actionButtonPointerId === this.pointerId) {
      this.scene.actionButtonPointerId = undefined
    }
    this.pointerId = null
    this.wasPressed = false
    this.pendingRelease = null
    this.button.setScale(1)
    this.label.setScale(1)
  }

  cancelExpiredPress(now, timeout) {
    if (this.pointerId !== null && now - this.pressedAt >= timeout) {
      this.cancelPress()
    }
  }

  configure({
    action,
    label = action,
    enabled = true,
    cooldownProgress = 0,
    chargeProgress = 0,
    chargeThresholdProgress = 0,
  }) {
    this.action = action
    this.enabled = Boolean(enabled)
    this.cooldownProgress = Math.min(Math.max(cooldownProgress, 0), 1)
    this.chargeProgress = Math.min(Math.max(chargeProgress, 0), 1)
    this.chargeThresholdProgress = Math.min(
      Math.max(chargeThresholdProgress, 0),
      1,
    )
    this.label.setText(label ?? '')
    const colors = COLORS[action] ?? COLORS.DISABLED
    this.button
      .setFillStyle(colors.fill, 0.96)
      .setStrokeStyle(this.prominent ? 5 : 4, colors.stroke, 1)
      .setAlpha(this.enabled ? 1 : 0.38)
    this.label.setAlpha(this.enabled ? 1 : 0.48)
    if (!this.enabled) {
      this.wasPressed = false
      this.release()
    }
    this.redrawProgress()
  }

  redrawProgress() {
    this.cooldown.clear()
    if (this.cooldownProgress > 0) {
      this.cooldown.fillStyle(0x071018, 0.58)
      this.cooldown.slice(
        this.button.x,
        this.button.y,
        this.radius - 3,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * this.cooldownProgress,
        false,
      ).fillPath()
    }
  }

  consumePress() {
    if (!this.enabled || !this.wasPressed) return null
    this.wasPressed = false
    return this.action
  }

  consumeRelease() {
    const released = this.pendingRelease
    this.pendingRelease = null
    this.wasPressed = false
    return released
  }

  getHoldDuration(now = this.scene.time.now) {
    return this.pointerId === null ? 0 : Math.max(now - this.pressedAt, 0)
  }

  setPosition(x, y) {
    this.button.setPosition(x, y)
    this.label.setPosition(x, y)
    this.hitArea.setPosition(x, y)
    this.redrawProgress()
  }

  setRadius(radius, hitRadius = radius) {
    this.radius = radius
    this.hitRadius = hitRadius
    this.button.setRadius(radius)
    this.hitArea
      .setSize(hitRadius * 2, hitRadius * 2)
      .setInteractive(
        new Phaser.Geom.Circle(hitRadius, hitRadius, hitRadius),
        Phaser.Geom.Circle.Contains,
      )
    this.redrawProgress()
  }

  getGameObjects() {
    return [this.button, this.cooldown, this.label, this.hitArea]
  }
}
