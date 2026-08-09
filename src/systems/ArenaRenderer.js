import { FIELD_BOUNDS, GOALS, STADIUM_SETTINGS } from '../data/gameConfig.js'

export function getNearCageAlpha(playerY, ballY) {
  const fadeDistance = 82
  const nearEdge = FIELD_BOUNDS.y + FIELD_BOUNDS.height
  const overlapsAction = playerY > nearEdge - fadeDistance
    || ballY > nearEdge - fadeDistance
  return overlapsAction ? 0.1 : 0.32
}

export class ArenaRenderer {
  constructor(scene, projection) {
    this.scene = scene
    this.projection = projection
    this.stadiumGraphics = scene.add.graphics().setDepth(-100)
    this.arenaTrim = scene.add.graphics().setDepth(-10)
    this.fieldGraphics = scene.add.graphics().setDepth(0)
    this.farCage = scene.add.graphics().setDepth(40)
    this.goalGraphics = scene.add.graphics().setDepth(60)
    this.nearCage = scene.add.graphics().setDepth(2000)

    this.drawStadium()
    this.drawField()
    this.drawCage()
    this.drawGoal(GOALS.blue)
    this.drawGoal(GOALS.red)
  }

  point(x, y) {
    return this.projection.project(x, y)
  }

  drawPolygon(graphics, points, fillColor, fillAlpha, lineColor, lineAlpha = 1) {
    graphics.fillStyle(fillColor, fillAlpha)
    graphics.lineStyle(3, lineColor, lineAlpha)
    graphics.beginPath()
    graphics.moveTo(points[0].x, points[0].y)
    for (let index = 1; index < points.length; index += 1) {
      graphics.lineTo(points[index].x, points[index].y)
    }
    graphics.closePath()
    graphics.fillPath()
    graphics.strokePath()
  }

  drawLine(graphics, startX, startY, endX, endY) {
    const start = this.point(startX, startY)
    const end = this.point(endX, endY)
    graphics.lineBetween(start.x, start.y, end.x, end.y)
  }

  drawStadium() {
    const left = FIELD_BOUNDS.x
    const right = FIELD_BOUNDS.x + FIELD_BOUNDS.width
    const top = FIELD_BOUNDS.y
    const bottom = FIELD_BOUNDS.y + FIELD_BOUNDS.height
    const worldBounds = this.projection.getWorldBounds()
    const farLeft = this.point(left, top)
    const farRight = this.point(right, top)
    const nearLeft = this.point(left, bottom)
    const nearRight = this.point(right, bottom)

    this.stadiumGraphics.fillStyle(0x111827)
    this.stadiumGraphics.fillRect(
      worldBounds.x,
      worldBounds.y,
      worldBounds.width,
      worldBounds.height,
    )

    this.drawPolygon(this.stadiumGraphics, [
      { x: farLeft.x, y: farLeft.y - STADIUM_SETTINGS.stadiumBackdropHeight },
      { x: farRight.x, y: farRight.y - STADIUM_SETTINGS.stadiumBackdropHeight },
      farRight,
      farLeft,
    ], 0x263149, 1, 0x53647d, 0.8)

    const leftStandStart = left - GOALS.blue.depth - 12
    const leftStandOuterTop = this.point(
      leftStandStart - STADIUM_SETTINGS.endStandDepth,
      top,
    )
    const leftStandOuterBottom = this.point(
      leftStandStart - STADIUM_SETTINGS.endStandDepth,
      bottom,
    )
    const leftStandInnerTop = this.point(leftStandStart, top)
    const leftStandInnerBottom = this.point(leftStandStart, bottom)
    const rightStandStart = right + GOALS.red.depth + 12
    const rightStandOuterTop = this.point(
      rightStandStart + STADIUM_SETTINGS.endStandDepth,
      top,
    )
    const rightStandOuterBottom = this.point(
      rightStandStart + STADIUM_SETTINGS.endStandDepth,
      bottom,
    )
    const rightStandInnerTop = this.point(rightStandStart, top)
    const rightStandInnerBottom = this.point(rightStandStart, bottom)

    this.drawPolygon(this.stadiumGraphics, [
      leftStandOuterTop,
      leftStandInnerTop,
      leftStandInnerBottom,
      leftStandOuterBottom,
    ], 0x263149, 1, 0x53647d, 0.75)
    this.drawPolygon(this.stadiumGraphics, [
      rightStandInnerTop,
      rightStandOuterTop,
      rightStandOuterBottom,
      rightStandInnerBottom,
    ], 0x263149, 1, 0x53647d, 0.75)

    this.stadiumGraphics.lineStyle(5, 0x91a4b7, 0.9)
    this.stadiumGraphics.lineBetween(farLeft.x, farLeft.y - 8, farRight.x, farRight.y - 8)

    const crowdColors = [0xf2c14e, 0xe76f51, 0x66c2a5, 0xd6d9e0, 0x6c8cd5]
    const crowdRows = Math.max(2, Math.floor(STADIUM_SETTINGS.crowdHeight / 24))
    let crowdIndex = 0
    for (let x = left + 18; x < right; x += STADIUM_SETTINGS.crowdSpacing) {
      const anchor = this.point(x, top)
      for (let row = 0; row < crowdRows; row += 1) {
        const color = crowdColors[crowdIndex % crowdColors.length]
        this.stadiumGraphics.fillStyle(color, 0.86)
        this.stadiumGraphics.fillCircle(
          anchor.x + (row % 2) * 7,
          anchor.y - 22 - row * 18,
          row === 0 ? 3 : 2,
        )
        crowdIndex += 1
      }
    }

    const drawEndCrowd = (logicalX, startIndex) => {
      let index = startIndex
      for (let y = top + 30; y < bottom - 18; y += 30) {
        const anchor = this.point(logicalX, y)
        for (let column = 0; column < 2; column += 1) {
          this.stadiumGraphics.fillStyle(
            crowdColors[index % crowdColors.length],
            0.82,
          )
          this.stadiumGraphics.fillCircle(
            anchor.x + column * 15,
            anchor.y - column * 5,
            2.5,
          )
          index += 1
        }
      }
      return index
    }

    crowdIndex = drawEndCrowd(
      leftStandStart - STADIUM_SETTINGS.endStandDepth * 0.55,
      crowdIndex,
    )
    crowdIndex = drawEndCrowd(
      rightStandStart + STADIUM_SETTINGS.endStandDepth * 0.42,
      crowdIndex,
    )

    for (let x = left + 24; x < right; x += STADIUM_SETTINGS.crowdSpacing * 1.2) {
      const anchor = this.point(x, bottom)
      this.stadiumGraphics.fillStyle(
        crowdColors[crowdIndex % crowdColors.length],
        0.76,
      )
      this.stadiumGraphics.fillCircle(
        anchor.x,
        anchor.y + STADIUM_SETTINGS.nearCrowdOffset,
        2.5,
      )
      crowdIndex += 1
    }

    const bannerColors = [0xb52f47, 0x275dad, 0xd18b24, 0x25836f]
    let bannerIndex = 0
    for (let x = left + 55; x < right - 80; x += STADIUM_SETTINGS.bannerSpacing) {
      const start = this.point(x, top)
      const end = this.point(x + 112, top)
      this.stadiumGraphics.fillStyle(bannerColors[bannerIndex % bannerColors.length], 0.9)
      this.stadiumGraphics.fillRect(start.x, start.y - 18, Math.max(54, end.x - start.x), 12)
      bannerIndex += 1
    }

    const scoreboard = this.point(left + FIELD_BOUNDS.width / 2, top)
    this.stadiumGraphics.fillStyle(0x080d18, 0.96)
    this.stadiumGraphics.fillRoundedRect(scoreboard.x - 58, scoreboard.y - 88, 116, 42, 5)
    this.stadiumGraphics.lineStyle(3, 0x7f92a8, 0.9)
    this.stadiumGraphics.strokeRoundedRect(scoreboard.x - 58, scoreboard.y - 88, 116, 42, 5)
    this.stadiumGraphics.fillStyle(0xffd85c, 0.9)
    this.stadiumGraphics.fillRect(scoreboard.x - 30, scoreboard.y - 70, 60, 5)

    this.drawPolygon(this.arenaTrim, [
      nearLeft,
      nearRight,
      { x: nearRight.x, y: nearRight.y + STADIUM_SETTINGS.nearSideTransitionHeight },
      { x: nearLeft.x, y: nearLeft.y + STADIUM_SETTINGS.nearSideTransitionHeight },
    ], 0x283342, 1, 0x607184, 0.9)
    this.arenaTrim.lineStyle(6, 0xd19a36, 0.82)
    this.arenaTrim.lineBetween(
      nearLeft.x,
      nearLeft.y + 14,
      nearRight.x,
      nearRight.y + 14,
    )
    this.arenaTrim.lineStyle(3, 0x7b8b9c, 0.8)
    this.arenaTrim.lineBetween(
      nearLeft.x,
      nearLeft.y + 40,
      nearRight.x,
      nearRight.y + 40,
    )
  }

  drawField() {
    const left = FIELD_BOUNDS.x
    const right = FIELD_BOUNDS.x + FIELD_BOUNDS.width
    const top = FIELD_BOUNDS.y
    const bottom = FIELD_BOUNDS.y + FIELD_BOUNDS.height
    const corners = [
      this.point(left, top),
      this.point(right, top),
      this.point(right, bottom),
      this.point(left, bottom),
    ]

    this.drawPolygon(this.fieldGraphics, corners, 0x17613a, 1, 0xd5e8bd)
    this.fieldGraphics.lineStyle(3, 0xd5e8bd, 0.8)
    this.drawLine(
      this.fieldGraphics,
      left + FIELD_BOUNDS.width / 2,
      top,
      left + FIELD_BOUNDS.width / 2,
      bottom,
    )

    const center = this.point(left + FIELD_BOUNDS.width / 2, top + FIELD_BOUNDS.height / 2)
    this.fieldGraphics.strokeEllipse(center.x, center.y, 105, 72)

    const areaTop = GOALS.red.top - 48
    const areaBottom = GOALS.red.bottom + 48
    const leftAreaRight = left + 170
    this.drawPolygon(this.fieldGraphics, [
      this.point(left, areaTop),
      this.point(leftAreaRight, areaTop),
      this.point(leftAreaRight, areaBottom),
      this.point(left, areaBottom),
    ], 0x17613a, 0, 0xd5e8bd, 0.72)
    const areaLeft = right - 170
    this.drawPolygon(this.fieldGraphics, [
      this.point(areaLeft, areaTop),
      this.point(right, areaTop),
      this.point(right, areaBottom),
      this.point(areaLeft, areaBottom),
    ], 0x17613a, 0, 0xd5e8bd, 0.72)
  }

  drawCage() {
    const left = FIELD_BOUNDS.x
    const right = FIELD_BOUNDS.x + FIELD_BOUNDS.width
    const top = FIELD_BOUNDS.y
    const bottom = FIELD_BOUNDS.y + FIELD_BOUNDS.height

    this.farCage.lineStyle(4, 0xa9c7cf, 0.62)
    this.drawLine(this.farCage, left, top, right, top)
    this.drawLine(this.farCage, left, top, left, GOALS.blue.top)
    this.drawLine(this.farCage, left, GOALS.blue.bottom, left, bottom)
    this.drawLine(this.farCage, right, top, right, GOALS.red.top)
    this.drawLine(this.farCage, right, GOALS.red.bottom, right, bottom)

    for (let x = left; x <= right; x += 150) {
      const point = this.point(x, top)
      this.farCage.lineBetween(point.x, point.y, point.x, point.y - 28)
    }

    this.nearCage.lineStyle(5, 0xc4dce2, 0.9)
    this.drawLine(this.nearCage, left, bottom, right, bottom)
    for (let x = left; x <= right; x += 150) {
      const point = this.point(x, bottom)
      this.nearCage.lineBetween(point.x, point.y, point.x, point.y - 34)
    }
    this.nearCage.setAlpha(0.32)
  }

  drawGoal(goal) {
    const depthDirection = goal.side === 'right' ? 1 : -1
    const backX = goal.lineX + depthDirection * goal.depth
    const frontTop = this.point(goal.lineX, goal.top)
    const frontBottom = this.point(goal.lineX, goal.bottom)
    const backTop = this.point(backX, goal.top)
    const backBottom = this.point(backX, goal.bottom)

    this.drawPolygon(
      this.goalGraphics,
      [frontTop, backTop, backBottom, frontBottom],
      0xbad8e6,
      0.13,
      0xf5f1d2,
      0.86,
    )
    this.goalGraphics.lineStyle(5, 0xf5f1d2, 0.92)
    this.goalGraphics.lineBetween(frontTop.x, frontTop.y, backTop.x, backTop.y)
    this.goalGraphics.lineBetween(frontBottom.x, frontBottom.y, backBottom.x, backBottom.y)
    this.goalGraphics.lineBetween(backTop.x, backTop.y, backBottom.x, backBottom.y)
  }

  updateNearCageFade(player, ball) {
    this.nearCage.setAlpha(getNearCageAlpha(player.y, ball.y))
  }
}
