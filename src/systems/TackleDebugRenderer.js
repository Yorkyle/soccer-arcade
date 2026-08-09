export class TackleDebugRenderer {
  constructor(scene, projection, enabled = false) {
    this.projection = projection
    this.enabled = enabled
    this.graphics = scene.add.graphics()
      .setDepth(4500)
      .setVisible(enabled)
  }

  drawLogicalCircle(entity, radius, color) {
    const segments = 24
    this.graphics.lineStyle(2, color, 0.9)
    this.graphics.beginPath()
    for (let index = 0; index <= segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2
      const point = this.projection.project(
        entity.x + Math.cos(angle) * radius,
        entity.y + Math.sin(angle) * radius,
      )
      if (index === 0) this.graphics.moveTo(point.x, point.y)
      else this.graphics.lineTo(point.x, point.y)
    }
    this.graphics.strokePath()
  }

  drawLogicalVector(origin, direction, length, color) {
    const start = this.projection.project(origin.x, origin.y)
    const end = this.projection.project(
      origin.x + direction.x * length,
      origin.y + direction.y * length,
    )
    this.graphics.lineStyle(3, color, 0.95)
    this.graphics.lineBetween(start.x, start.y, end.x, end.y)
  }

  update({
    field,
    player,
    defender,
    ball,
    playerTackle,
    defenderTackle,
    challengeRadius,
    wallContact,
    popDirection,
  }) {
    if (!this.enabled) return
    this.graphics.clear()

    const corners = [
      this.projection.project(field.x, field.y),
      this.projection.project(field.x + field.width, field.y),
      this.projection.project(
        field.x + field.width,
        field.y + field.height,
      ),
      this.projection.project(field.x, field.y + field.height),
    ]
    this.graphics.lineStyle(2, 0x35f2ff, 0.8)
    this.graphics.beginPath()
    this.graphics.moveTo(corners[0].x, corners[0].y)
    for (let index = 1; index < corners.length; index += 1) {
      this.graphics.lineTo(corners[index].x, corners[index].y)
    }
    this.graphics.closePath().strokePath()

    this.drawLogicalCircle(player, player.body.radius, 0x57a7ff)
    this.drawLogicalCircle(defender, defender.body.radius, 0xff675c)
    this.drawLogicalCircle(ball, ball.body.radius, 0xffffff)

    if (playerTackle.phase === 'active') {
      this.drawLogicalCircle(player, challengeRadius, 0xffdd54)
    }
    if (defenderTackle.phase === 'active') {
      this.drawLogicalCircle(defender, challengeRadius, 0xff9f43)
    }
    if (wallContact) {
      this.drawLogicalVector(
        wallContact.point,
        wallContact.inward,
        42,
        0x53ff82,
      )
      this.drawLogicalVector(
        wallContact.point,
        wallContact.tangent,
        42,
        0xff56e8,
      )
    }
    if (popDirection) {
      this.drawLogicalVector(ball, popDirection, 70, 0xffe45e)
    }
  }
}
