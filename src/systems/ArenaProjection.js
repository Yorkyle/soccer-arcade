import { FIELD_BOUNDS, PROJECTION, STADIUM_SETTINGS } from '../data/gameConfig.js'

const clamp = (value, minimum, maximum) => Math.min(Math.max(value, minimum), maximum)

export class ArenaProjection {
  constructor(field = FIELD_BOUNDS, settings = PROJECTION) {
    this.field = field
    this.settings = settings
  }

  getDepth(logicalY) {
    return clamp(
      (logicalY - this.field.y) / this.field.height,
      0,
      1,
    )
  }

  getLengthScale(logicalY) {
    const depth = this.getDepth(logicalY)
    return this.settings.farSideScale
      + (this.settings.nearSideScale - this.settings.farSideScale) * depth
  }

  getObjectScale(logicalY) {
    const depth = this.getDepth(logicalY)
    return this.settings.farObjectScale
      + (this.settings.nearObjectScale - this.settings.farObjectScale) * depth
  }

  project(logicalX, logicalY) {
    const localX = logicalX - this.field.x
    const depth = this.getDepth(logicalY)

    return {
      x: this.settings.originX
        + localX * this.getLengthScale(logicalY)
        + this.settings.horizontalSkew * depth,
      y: this.settings.originY
        - localX * this.settings.projectionAngle
        + this.settings.verticalCompression * depth,
    }
  }

  getJacobian(logicalX, logicalY) {
    const localX = logicalX - this.field.x
    const scaleDifference = this.settings.nearSideScale
      - this.settings.farSideScale

    return {
      xx: this.getLengthScale(logicalY),
      xy: (localX * scaleDifference + this.settings.horizontalSkew) / this.field.height,
      yx: -this.settings.projectionAngle,
      yy: this.settings.verticalCompression / this.field.height,
    }
  }

  projectVelocity(velocityX, velocityY, logicalX, logicalY) {
    const matrix = this.getJacobian(logicalX, logicalY)
    return {
      x: matrix.xx * velocityX + matrix.xy * velocityY,
      y: matrix.yx * velocityX + matrix.yy * velocityY,
    }
  }

  screenDirectionToLogical(screenDirection, logicalX, logicalY) {
    if (screenDirection.x === 0 && screenDirection.y === 0) return { x: 0, y: 0 }

    const matrix = this.getJacobian(logicalX, logicalY)
    const determinant = matrix.xx * matrix.yy - matrix.xy * matrix.yx
    const logicalXDirection = (
      matrix.yy * screenDirection.x - matrix.xy * screenDirection.y
    ) / determinant
    const logicalYDirection = (
      -matrix.yx * screenDirection.x + matrix.xx * screenDirection.y
    ) / determinant
    const length = Math.hypot(logicalXDirection, logicalYDirection) || 1

    return {
      x: logicalXDirection / length,
      y: logicalYDirection / length,
    }
  }

  getWorldBounds() {
    const corners = [
      this.project(this.field.x, this.field.y),
      this.project(this.field.x + this.field.width, this.field.y),
      this.project(this.field.x, this.field.y + this.field.height),
      this.project(this.field.x + this.field.width, this.field.y + this.field.height),
    ]
    const minimumX = Math.min(...corners.map((corner) => corner.x))
      - STADIUM_SETTINGS.worldPaddingHorizontal
    const maximumX = Math.max(...corners.map((corner) => corner.x))
      + STADIUM_SETTINGS.worldPaddingHorizontal
    const minimumY = Math.min(...corners.map((corner) => corner.y))
      - STADIUM_SETTINGS.worldPaddingTop
    const maximumY = Math.max(...corners.map((corner) => corner.y))
      + STADIUM_SETTINGS.worldPaddingBottom

    return {
      x: minimumX,
      y: minimumY,
      width: maximumX - minimumX,
      height: maximumY - minimumY,
    }
  }
}
