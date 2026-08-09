import Phaser from 'phaser'
import { MOVEMENT_SETTINGS } from '../data/gameConfig.js'

export class VirtualJoystick {
  constructor(scene, x, y) {
    this.scene = scene
    this.center = new Phaser.Math.Vector2(x, y)
    this.direction = new Phaser.Math.Vector2()
    this.pointerId = null
    this.baseRadius = 73
    this.travelRadius = 60
    this.hitRadius = 90

    this.base = scene.add.circle(x, y, this.baseRadius, 0x101a2d, 0.92)
      .setStrokeStyle(4, 0x87d6a2, 0.9)
      .setScrollFactor(0)
      .setDepth(5000)

    this.knob = scene.add.circle(x, y, 32, 0xd9f2df, 0.95)
      .setScrollFactor(0)
      .setDepth(5001)

    this.hitArea = scene.add.zone(x, y, this.hitRadius * 2, this.hitRadius * 2)
      .setInteractive()
      .setScrollFactor(0)
      .setDepth(5002)

    this.label = scene.add.text(x, y - 91, 'MOVE', {
      fontFamily: 'monospace',
      fontSize: '18px',
      color: '#d9f2df',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5000)

    this.hitArea.on('pointerdown', this.start, this)
    scene.input.on('pointermove', this.move, this)
    scene.input.on('pointerup', this.stop, this)
    scene.input.on('pointerupoutside', this.stop, this)
  }

  start(pointer) {
    if (this.pointerId !== null) return
    this.pointerId = pointer.id
    this.updateFromPointer(pointer)
  }

  move(pointer) {
    if (pointer.id === this.pointerId && pointer.isDown) {
      this.updateFromPointer(pointer)
    }
  }

  stop(pointer) {
    if (pointer.id !== this.pointerId) return
    this.pointerId = null
    this.direction.set(0, 0)
    this.knob.setPosition(this.center.x, this.center.y)
  }

  updateFromPointer(pointer) {
    const offset = new Phaser.Math.Vector2(
      pointer.x - this.center.x,
      pointer.y - this.center.y,
    )

    if (offset.length() > this.travelRadius) offset.setLength(this.travelRadius)

    this.knob.setPosition(this.center.x + offset.x, this.center.y + offset.y)
    this.direction.copy(offset).scale(1 / this.travelRadius)
    if (this.direction.length() < MOVEMENT_SETTINGS.joystickDeadZone) {
      this.direction.set(0, 0)
    }
  }

  getDirection() {
    return this.direction.clone()
  }

  setPosition(x, y) {
    this.center.set(x, y)
    this.direction.set(0, 0)
    this.pointerId = null
    this.base.setPosition(x, y)
    this.knob.setPosition(x, y)
    this.hitArea.setPosition(x, y)
    this.label.setPosition(x, y - 91)
  }

  getGameObjects() {
    return [this.base, this.knob, this.hitArea, this.label]
  }
}
