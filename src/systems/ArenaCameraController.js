import { CAMERA_SETTINGS } from '../data/gameConfig.js'

const clamp = (value, minimum, maximum) => Math.min(Math.max(value, minimum), maximum)

export class ArenaCameraController {
  constructor(camera, projection, settings = CAMERA_SETTINGS) {
    this.camera = camera
    this.projection = projection
    this.baseSettings = settings
    this.settings = { ...settings }
    this.refreshBounds()
  }

  setPresentation(cameraSettings) {
    this.settings = { ...this.baseSettings, ...cameraSettings }
  }

  snapTo(ball, player = ball) {
    const focus = this.getFocus(ball, player)
    const scroll = this.keepNearbyPlayerVisible(
      this.getClampedScroll(focus.x, focus.y),
      ball,
      player,
    )
    this.camera.scrollX = scroll.x
    this.camera.scrollY = scroll.y
  }

  update(ball, player, delta) {
    const projected = this.projection.project(ball.x, ball.y)
    const focus = this.getFocus(ball, player)
    const projectedVelocity = this.projection.projectVelocity(
      ball.body.velocity.x,
      ball.body.velocity.y,
      ball.x,
      ball.y,
    )
    const lookAheadX = clamp(
      projectedVelocity.x * this.settings.ballLookAhead,
      -this.settings.maximumCameraOffset,
      this.settings.maximumCameraOffset,
    )
    const lookAheadY = clamp(
      projectedVelocity.y * this.settings.ballLookAhead,
      -this.settings.maximumCameraOffset,
      this.settings.maximumCameraOffset,
    )
    const targetScroll = this.keepNearbyPlayerVisible(
      this.getClampedScroll(
        focus.x + lookAheadX,
        focus.y + lookAheadY,
      ),
      ball,
      player,
    )
    const smoothing = 1 - Math.exp(-this.settings.followSmoothing * delta / 1000)

    this.camera.scrollX += (targetScroll.x - this.camera.scrollX) * smoothing
    this.camera.scrollY += (targetScroll.y - this.camera.scrollY) * smoothing
    this.camera.scrollX = this.getBoundedScrollX(this.camera.scrollX)
    this.camera.scrollY = this.getBoundedScrollY(this.camera.scrollY)
  }

  getFocus(ball, player) {
    const projectedBall = this.projection.project(ball.x, ball.y)
    const projectedPlayer = this.projection.project(player.x, player.y)
    const logicalDistance = Math.hypot(ball.x - player.x, ball.y - player.y)
    const proximity = 1 - clamp(
      logicalDistance / this.settings.playerBiasDistance,
      0,
      1,
    )
    const bias = proximity * this.settings.controlledPlayerBias

    return {
      x: projectedBall.x + (projectedPlayer.x - projectedBall.x) * bias,
      y: projectedBall.y + (projectedPlayer.y - projectedBall.y) * bias,
    }
  }

  getClampedScroll(targetX, targetY) {
    const halfWidth = this.camera.width / 2
    const halfHeight = this.camera.height / 2
    const gameplayCenterX = halfWidth
      + this.camera.width * this.settings.horizontalFramingOffset
    const gameplayTop = this.camera.height * this.settings.gameplayViewportTop
    const gameplayBottom = this.camera.height * this.settings.gameplayViewportBottom
    const gameplayCenter = (gameplayTop + gameplayBottom) / 2
      + this.camera.height * this.settings.verticalFramingOffset
    return {
      x: this.getBoundedScrollX(
        targetX
          - halfWidth
          + (halfWidth - gameplayCenterX) / this.camera.zoom,
      ),
      y: this.getBoundedScrollY(
        targetY
          - halfHeight
          + (halfHeight - gameplayCenter) / this.camera.zoom,
      ),
    }
  }

  keepNearbyPlayerVisible(scroll, ball, player) {
    if (
      this.settings.maximumPlayerFramingCorrection <= 0
      || Math.hypot(ball.x - player.x, ball.y - player.y)
        > this.settings.controlledPlayerSafeDistance
    ) {
      return scroll
    }

    const projectedPlayer = this.projection.project(player.x, player.y)
    const objectScale = this.projection.getObjectScale(player.y)
    const visualRadius = 18
      * objectScale
      * this.settings.controlledPlayerVisualScale
      * this.camera.zoom
    const halfWidth = this.camera.width / 2
    const playerScreenX = (
      projectedPlayer.x - scroll.x - halfWidth
    ) * this.camera.zoom + halfWidth
    const safeLeft = this.settings.controlledPlayerSafeMargin + visualRadius
    const safeRight = this.camera.width
      - this.settings.controlledPlayerSafeMargin
      - visualRadius
    let correction = 0

    if (playerScreenX < safeLeft) {
      correction = -(safeLeft - playerScreenX) / this.camera.zoom
    } else if (playerScreenX > safeRight) {
      correction = (playerScreenX - safeRight) / this.camera.zoom
    }

    correction = clamp(
      correction,
      -this.settings.maximumPlayerFramingCorrection,
      this.settings.maximumPlayerFramingCorrection,
    )

    return {
      x: this.getBoundedScrollX(scroll.x + correction),
      y: scroll.y,
    }
  }

  refreshBounds() {
    this.bounds = this.projection.getWorldBounds()
    this.camera.setZoom(this.settings.normalZoom)
    this.camera.setBounds(
      this.bounds.x,
      this.bounds.y,
      this.bounds.width,
      this.bounds.height,
    )
  }

  refresh(ball, player) {
    this.refreshBounds()
    this.snapTo(ball, player)
  }

  getBoundedScrollX(scrollX) {
    const halfWidth = this.camera.width / 2
    const visibleHalfWidth = halfWidth / this.camera.zoom
    const minimum = this.bounds.x - halfWidth + visibleHalfWidth
    const maximum = this.bounds.x + this.bounds.width - halfWidth - visibleHalfWidth
    return Math.min(Math.max(scrollX, minimum), maximum)
  }

  getBoundedScrollY(scrollY) {
    const halfHeight = this.camera.height / 2
    const visibleHalfHeight = halfHeight / this.camera.zoom
    const minimum = this.bounds.y - halfHeight + visibleHalfHeight
    const maximum = this.bounds.y + this.bounds.height - halfHeight - visibleHalfHeight
    return Math.min(Math.max(scrollY, minimum), maximum)
  }
}
