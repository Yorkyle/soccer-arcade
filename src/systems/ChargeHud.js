export class ChargeHud {
  constructor(scene, x, y = 48, width = 250, height = 13) {
    this.scene = scene
    this.x = x
    this.y = y
    this.width = width
    this.height = height
    this.state = null
    this.graphics = scene.add.graphics()
      .setScrollFactor(0)
      .setDepth(5120)
      .setVisible(false)
    this.label = scene.add.text(x, y - 12, '', {
      fontFamily: 'monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#fff8dc',
      stroke: '#071018',
      strokeThickness: 3,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5121).setVisible(false)
  }

  update(state) {
    this.state = state
    if (!state) {
      this.graphics.clear().setVisible(false)
      this.label.setVisible(false)
      return
    }
    const progress = Math.min(Math.max(state.progress, 0), 1)
    const threshold = Math.min(Math.max(state.thresholdProgress, 0), 1)
    const maximum = progress >= 1
    const crossed = progress >= threshold
    const left = this.x - this.width / 2
    const top = this.y
    const fillColor = maximum
      ? 0xffe067
      : crossed
        ? 0xffa54d
        : state.action === 'pass'
          ? 0x50d89a
          : 0xff6476
    this.graphics.clear().setVisible(true)
    this.graphics.fillStyle(0x071018, 0.88)
    this.graphics.fillRoundedRect(left - 4, top - 4, this.width + 8, this.height + 8, 5)
    this.graphics.lineStyle(2, 0xf6f0cf, 0.9)
    this.graphics.strokeRoundedRect(left, top, this.width, this.height, 3)
    this.graphics.fillStyle(fillColor, 0.96)
    this.graphics.fillRect(
      left + 2,
      top + 2,
      Math.max((this.width - 4) * progress, 0),
      this.height - 4,
    )
    const markerX = left + this.width * threshold
    this.graphics.lineStyle(2, 0xffffff, 0.92)
    this.graphics.lineBetween(markerX, top - 2, markerX, top + this.height + 2)
    this.label
      .setPosition(this.x, top - 12)
      .setText(`${state.label}  ${Math.round(progress * 100)}%`)
      .setVisible(true)
  }

  setCenterX(x) {
    this.x = x
    if (this.state) this.update(this.state)
  }

  getGameObjects() {
    return [this.graphics, this.label]
  }
}
