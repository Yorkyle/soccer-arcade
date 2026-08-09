export class TeamDebugRenderer {
  constructor(scene, projection, players, enabled = false) {
    this.scene = scene
    this.projection = projection
    this.enabled = enabled
    this.graphics = scene.add.graphics().setDepth(4490).setVisible(enabled)
    this.labels = new Map(players.map((player) => [
      player.id,
      scene.add.text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#ffffff',
        backgroundColor: '#101820cc',
      }).setOrigin(0.5, 1).setDepth(4491).setVisible(enabled),
    ]))
  }

  update({
    players,
    controlledPlayer,
    assignments,
    primaryPressers,
    switchScores,
    passDebug,
    roleStates,
    activePass,
    goalkeepers = [],
    goalkeeperDebug = {},
    ordinaryChallengeDebug = null,
    ordinaryChallengeSettings = null,
    deepDefenderDebug = {},
    restartState = null,
    ball = null,
    crossDebug = null,
    crossSettings = null,
    manualSwitchDebug = null,
    field = null,
    goals = null,
    goalkeeperSettings = null,
    attackerSettings = null,
  }) {
    if (!this.enabled) return
    this.graphics.clear()
    if (field && crossSettings) {
      const leftWideEnd = field.y
        + field.height * crossSettings.leftWideChannelEndFraction
      const rightWideStart = field.y
        + field.height * crossSettings.rightWideChannelStartFraction
      const blueStart = field.x + field.width * crossSettings.activationEnterFraction
      const redEnd = field.x + field.width * (1 - crossSettings.activationEnterFraction)
      const zones = [
        [blueStart, field.x + field.width, field.y, leftWideEnd],
        [blueStart, field.x + field.width, rightWideStart, field.y + field.height],
        [field.x, redEnd, field.y, leftWideEnd],
        [field.x, redEnd, rightWideStart, field.y + field.height],
      ]
      this.graphics.lineStyle(2, 0x70f0a0, 0.38)
      for (const [left, right, top, bottom] of zones) {
        const points = [
          this.projection.project(left, top),
          this.projection.project(right, top),
          this.projection.project(right, bottom),
          this.projection.project(left, bottom),
        ]
        for (let index = 0; index < points.length; index += 1) {
          const first = points[index]
          const second = points[(index + 1) % points.length]
          this.graphics.lineBetween(first.x, first.y, second.x, second.y)
        }
      }
    }
    for (const player of players) {
      const projected = this.projection.project(player.x, player.y)
      const assignment = assignments[player.team].get(player.id)
      const target = assignment?.target
      if (target && target !== player) {
        const projectedTarget = this.projection.project(target.x, target.y)
        this.graphics.lineStyle(1, player.team === 'blue' ? 0x5cc8ff : 0xff7668, 0.65)
        this.graphics.lineBetween(
          projected.x,
          projected.y,
          projectedTarget.x,
          projectedTarget.y,
        )
        this.graphics.strokeCircle(projectedTarget.x, projectedTarget.y, 5)
      }
      const duty = assignment?.duty ?? 'shape'
      const roleLock = Math.max(
        (roleStates[player.team]?.lockedUntil ?? 0) - this.scene.time.now,
        0,
      )
      const flags = [
        player === controlledPlayer ? 'CONTROL' : '',
        primaryPressers[player.team] === player ? 'PRESS' : '',
        ordinaryChallengeDebug?.challengerId === player.id
          ? `PRESS ${Math.round(
            (ordinaryChallengeDebug.pressureProgress ?? 0) * 100,
          )}% Q${Math.round(
            (ordinaryChallengeDebug.pressureQuality ?? 0) * 100,
          )}${Number.isFinite(ordinaryChallengeDebug.probability)
            ? ` S${Math.round(ordinaryChallengeDebug.probability * 100)}%`
            : ''}`
          : '',
        player.possessionProtectedUntil > this.scene.time.now
          ? `PROTECT ${(player.possessionProtectedUntil - this.scene.time.now).toFixed(0)}`
          : '',
        player.burstState?.phase !== 'idle'
          ? `${player.burstState.action}:${player.burstState.phase}`
          : '',
        manualSwitchDebug?.selectedPlayerId === player.id ? 'MANUAL' : '',
      ].filter(Boolean).join(' ')
      const score = switchScores[player.id]
      this.labels.get(player.id)
        .setPosition(projected.x, projected.y - 25)
        .setText(`${player.id}\n${player.role}/${duty} ${flags}${Number.isFinite(score) ? ` ${score.toFixed(0)}` : ''} L${roleLock.toFixed(0)}`)
    }

    for (const team of ['blue', 'red']) {
      const roleState = roleStates[team]
      const triangle = [
        roleState?.strikerId,
        roleState?.forwardId,
        roleState?.supportId,
      ].map((id) => players.find((player) => player.id === id)).filter(Boolean)
      if (triangle.length === 3) {
        this.graphics.lineStyle(2, team === 'blue' ? 0x65d8ff : 0xff8878, 0.42)
        for (let index = 0; index < triangle.length; index += 1) {
          const first = this.projection.project(triangle[index].x, triangle[index].y)
          const secondPlayer = triangle[(index + 1) % triangle.length]
          const second = this.projection.project(secondPlayer.x, secondPlayer.y)
          this.graphics.lineBetween(first.x, first.y, second.x, second.y)
        }
      }
      const defender = deepDefenderDebug[team]
      if (defender?.shotLane) {
        const from = this.projection.project(
          defender.shotLane.from.x,
          defender.shotLane.from.y,
        )
        const to = this.projection.project(
          defender.shotLane.to.x,
          defender.shotLane.to.y,
        )
        this.graphics.lineStyle(1, 0xff8c42, 0.5)
        this.graphics.lineBetween(from.x, from.y, to.x, to.y)
      }
    }

    if (ordinaryChallengeDebug && ordinaryChallengeSettings) {
      const challenger = players.find((player) => (
        player.id === ordinaryChallengeDebug.challengerId
      ))
      if (challenger) {
        const center = this.projection.project(challenger.x, challenger.y)
        const edge = this.projection.project(
          challenger.x + ordinaryChallengeSettings.challengeRadius,
          challenger.y,
        )
        const radius = Math.hypot(edge.x - center.x, edge.y - center.y)
        this.graphics.lineStyle(2, 0xffdf64, 0.72)
        this.graphics.strokeCircle(center.x, center.y, radius)
        const end = this.projection.project(
          challenger.x + ordinaryChallengeDebug.direction.x * 85,
          challenger.y + ordinaryChallengeDebug.direction.y * 85,
        )
        this.graphics.lineBetween(center.x, center.y, end.x, end.y)
      }
    }

    if (restartState) {
      const restart = this.projection.project(
        restartState.restartPoint.x,
        restartState.restartPoint.y,
      )
      const exclusionEdge = this.projection.project(
        restartState.restartPoint.x + restartState.opponentExclusionDistance,
        restartState.restartPoint.y,
      )
      this.graphics.lineStyle(2, 0xb285ff, 0.7)
      this.graphics.strokeCircle(
        restart.x,
        restart.y,
        Math.hypot(exclusionEdge.x - restart.x, exclusionEdge.y - restart.y),
      )
      for (const [playerId, target] of restartState.teammateTargets) {
        const player = players.find((candidate) => candidate.id === playerId)
        if (!player) continue
        const from = this.projection.project(player.x, player.y)
        const to = this.projection.project(target.x, target.y)
        this.graphics.lineBetween(from.x, from.y, to.x, to.y)
        this.graphics.strokeCircle(to.x, to.y, 5)
      }
    }

    if (ball?.airborne && ball.predictedLandingPoint) {
      const ground = this.projection.project(ball.x, ball.y)
      const landing = this.projection.project(
        ball.predictedLandingPoint.x,
        ball.predictedLandingPoint.y,
      )
      this.graphics.lineStyle(2, 0xe8b7ff, 0.8)
      this.graphics.lineBetween(ground.x, ground.y, landing.x, landing.y)
      this.graphics.strokeCircle(landing.x, landing.y, 10)
    }
    if (crossDebug && crossSettings) {
      const carrier = players.find((player) => player.id === crossDebug.carrierId)
      if (carrier) {
        const start = this.projection.project(carrier.x, carrier.y)
        const landing = this.projection.project(
          crossDebug.landingPoint.x,
          crossDebug.landingPoint.y,
        )
        this.graphics.lineStyle(2, 0x9dff9d, 0.75)
        this.graphics.lineBetween(start.x, start.y, landing.x, landing.y)
      }
    }

    for (const goalkeeper of goalkeepers) {
      const projected = this.projection.project(goalkeeper.x, goalkeeper.y)
      const debug = goalkeeperDebug[goalkeeper.team]
      if (goals && goalkeeperSettings && field) {
        const goal = goals[goalkeeper.team]
        const sign = goalkeeper.team === 'blue' ? 1 : -1
        for (const [depth, color] of [
          [goalkeeperSettings.homeDepth, 0x80ffb0],
          [goalkeeperSettings.normalMaximumForwardDepth, 0xffdd75],
          [goalkeeperSettings.emergencyMaximumForwardDepth, 0xff6d75],
        ]) {
          const first = this.projection.project(
            goal.lineX + sign * depth,
            goal.top,
          )
          const second = this.projection.project(
            goal.lineX + sign * depth,
            goal.bottom,
          )
          this.graphics.lineStyle(1, color, 0.62)
          this.graphics.lineBetween(first.x, first.y, second.x, second.y)
        }
        if (attackerSettings) {
          const attackerLineX = goalkeeper.x
            + sign * attackerSettings.goalkeeperLineSafetyBuffer
          const first = this.projection.project(attackerLineX, field.y)
          const second = this.projection.project(
            attackerLineX,
            field.y + field.height,
          )
          this.graphics.lineStyle(1, 0x9f7cff, 0.5)
          this.graphics.lineBetween(first.x, first.y, second.x, second.y)
        }
      }
      if (debug?.target) {
        const target = this.projection.project(debug.target.x, debug.target.y)
        this.graphics.lineStyle(2, 0xffe46b, 0.8)
        this.graphics.lineBetween(projected.x, projected.y, target.x, target.y)
        this.graphics.strokeCircle(target.x, target.y, 7)
      }
      if (debug?.predictedPath) {
        const predicted = this.projection.project(
          debug.predictedPath.x,
          debug.predictedPath.y,
        )
        this.graphics.lineStyle(1, 0xff65e7, 0.72)
        this.graphics.lineBetween(projected.x, projected.y, predicted.x, predicted.y)
      }
      this.labels.get(goalkeeper.id)
        ?.setPosition(projected.x, projected.y - 28)
        .setText(`${goalkeeper.id}\nGOALKEEPER/${goalkeeper.aiState.depthState}`)
    }

    if (!passDebug) return
    const passer = players.find((player) => player.id === passDebug.passerId)
    if (!passer) return
    const start = this.projection.project(passer.x, passer.y)
    const end = this.projection.project(
      passer.x + passDebug.direction.x * 180,
      passer.y + passDebug.direction.y * 180,
    )
    this.graphics.lineStyle(3, 0x78ffb0, 0.9)
    this.graphics.lineBetween(start.x, start.y, end.x, end.y)
    const aimAngle = Math.atan2(passDebug.aimDirection.y, passDebug.aimDirection.x)
    const halfCone = passDebug.coneDegrees * Math.PI / 180
    this.graphics.lineStyle(1, 0xfff17a, 0.65)
    for (const sign of [-1, 1]) {
      const angle = aimAngle + halfCone * sign
      const coneEnd = this.projection.project(
        passer.x + Math.cos(angle) * 180,
        passer.y + Math.sin(angle) * 180,
      )
      this.graphics.lineBetween(start.x, start.y, coneEnd.x, coneEnd.y)
    }
    if (passDebug.targetPoint) {
      const targetPoint = this.projection.project(
        passDebug.targetPoint.x,
        passDebug.targetPoint.y,
      )
      this.graphics.lineStyle(3, 0xffffff, 0.9)
      this.graphics.strokeCircle(targetPoint.x, targetPoint.y, 12)
      if (activePass) {
        this.graphics.lineStyle(2, 0xff75f6, 0.9)
        this.graphics.lineBetween(start.x, start.y, targetPoint.x, targetPoint.y)
      }
    }
  }
}
