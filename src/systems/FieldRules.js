import {
  BALL_RADIUS,
  CROSS_SETTINGS,
  FIELD_BOUNDS,
  GOALS,
} from '../data/gameConfig.js'

export class FieldRules {
  isInsideGoalOpening(ball, goal = GOALS.red) {
    return ball.y - BALL_RADIUS >= goal.top
      && ball.y + BALL_RADIUS <= goal.bottom
  }

  getScoringTeam(ball) {
    if ((ball.z ?? 0) > CROSS_SETTINGS.goalScoringHeight) return null
    const crossedBlueGoal = ball.x + BALL_RADIUS < GOALS.blue.lineX
      && this.isInsideGoalOpening(ball, GOALS.blue)
    if (crossedBlueGoal) return 'red'
    const crossedRedGoal = ball.x - BALL_RADIUS > GOALS.red.lineX
      && this.isInsideGoalOpening(ball, GOALS.red)
    return crossedRedGoal ? 'blue' : null
  }

  isGoal(ball) {
    return this.getScoringTeam(ball) !== null
  }

  bounceOffWalls(ball) {
    const left = FIELD_BOUNDS.x
    const right = FIELD_BOUNDS.x + FIELD_BOUNDS.width
    const top = FIELD_BOUNDS.y
    const bottom = FIELD_BOUNDS.y + FIELD_BOUNDS.height
    const bounce = ball.body.bounce.x

    let x = ball.x
    let y = ball.y
    let velocityX = ball.body.velocity.x
    let velocityY = ball.body.velocity.y
    let collided = false

    if (
      x - BALL_RADIUS < left
      && (
        !this.isInsideGoalOpening(ball, GOALS.blue)
        || (ball.z ?? 0) > CROSS_SETTINGS.goalScoringHeight
      )
    ) {
      x = left + BALL_RADIUS
      if (velocityX < 0) {
        velocityX = -velocityX * bounce
        if (ball.airborne) velocityX = Math.max(
          velocityX,
          Math.abs(velocityY) * CROSS_SETTINGS.wallInwardCorrection,
        )
      }
      collided = true
    } else if (
      x + BALL_RADIUS > right
      && (
        !this.isInsideGoalOpening(ball, GOALS.red)
        || (ball.z ?? 0) > CROSS_SETTINGS.goalScoringHeight
      )
    ) {
      x = right - BALL_RADIUS
      if (velocityX > 0) {
        velocityX = -velocityX * bounce
        if (ball.airborne) velocityX = Math.min(
          velocityX,
          -Math.abs(velocityY) * CROSS_SETTINGS.wallInwardCorrection,
        )
      }
      collided = true
    }

    if (y - BALL_RADIUS < top) {
      y = top + BALL_RADIUS
      if (velocityY < 0) {
        velocityY = -velocityY * bounce
        if (ball.airborne) velocityY = Math.max(
          velocityY,
          Math.abs(velocityX) * CROSS_SETTINGS.wallInwardCorrection,
        )
      }
      collided = true
    } else if (y + BALL_RADIUS > bottom) {
      y = bottom - BALL_RADIUS
      if (velocityY > 0) {
        velocityY = -velocityY * bounce
        if (ball.airborne) velocityY = Math.min(
          velocityY,
          -Math.abs(velocityX) * CROSS_SETTINGS.wallInwardCorrection,
        )
      }
      collided = true
    }

    if (collided) {
      ball.setPosition(x, y)
      ball.setVelocity(velocityX, velocityY)
    }

    return collided
  }

  isOutOfBounds(ball) {
    const leftLimit = GOALS.blue.lineX - GOALS.blue.depth
    const rightLimit = GOALS.red.lineX + GOALS.red.depth
    const top = FIELD_BOUNDS.y
    const bottom = FIELD_BOUNDS.y + FIELD_BOUNDS.height

    return ball.x + BALL_RADIUS < leftLimit
      || ball.x - BALL_RADIUS > rightLimit
      || ball.y + BALL_RADIUS < top
      || ball.y - BALL_RADIUS > bottom
  }
}
