import Phaser from 'phaser'
import { Ball } from '../entities/Ball.js'
import { FieldPlayer } from '../entities/FieldPlayer.js'
import { Goalkeeper } from '../entities/Goalkeeper.js'
import {
  ACTION_CONTROL_SETTINGS,
  BALL_RADIUS,
  ATTACKER_POSITIONING_SETTINGS,
  CHASE_BURST_SETTINGS,
  CROSS_SETTINGS,
  DEBUG_SETTINGS,
  DEEP_DEFENDER_SETTINGS,
  DEFENSIVE_AI_SETTINGS,
  DEFENDER_SPEED,
  DRIBBLE_BURST_SETTINGS,
  FIELD_BOUNDS,
  FREE_KICK_SETTINGS,
  GAME_HEIGHT,
  GAME_WIDTH,
  GOALS,
  GOALKEEPER_SETTINGS,
  GOALKEEPER_START_POSITIONS,
  MANUAL_SWITCH_SETTINGS,
  ORDINARY_CHALLENGE_SETTINGS,
  PLAYER_SPEED,
  POSSESSION_SETTINGS,
  POWER_SHOT_SETTINGS,
  START_POSITIONS,
  TACKLE_SETTINGS,
  TEAM_SETTINGS,
  TEAM_START_POSITIONS,
} from '../data/gameConfig.js'
import { ArenaCameraController } from '../systems/ArenaCameraController.js'
import { ArenaProjection } from '../systems/ArenaProjection.js'
import { ArenaRenderer } from '../systems/ArenaRenderer.js'
import { FieldRules } from '../systems/FieldRules.js'
import { InputController } from '../systems/InputController.js'
import { ChargeHud } from '../systems/ChargeHud.js'
import {
  advanceBurstState,
  canUseBurstBallAction,
  getBurstDirection,
  getBurstSpeedMultiplier,
  startBurst,
} from '../systems/burstRules.js'
import {
  getCrossFlightTime,
  isCrossEligible,
  predictBallLanding,
  selectCrossTarget,
} from '../systems/crossRules.js'
import {
  chooseAiFreeKickAction,
  createFreeKickPlan,
  getLiveRestartAim,
} from '../systems/freeKickRules.js'
import {
  advanceOrdinaryPressure,
  assessOrdinaryPressure,
  evaluateStandingSteal,
} from '../systems/ordinaryChallengeRules.js'
import {
  clampGoalkeeperToArea,
  classifyGoalkeeperContact,
  getGoalkeeperDeflection,
  getGoalkeeperTarget,
  isGoalkeeperViewBlocked,
  selectGoalkeeperDistribution,
} from '../systems/goalkeeperAI.js'
import { TackleDebugRenderer } from '../systems/TackleDebugRenderer.js'
import { TeamDebugRenderer } from '../systems/TeamDebugRenderer.js'
import {
  selectAutomaticControl,
  selectManualControl,
} from '../systems/automaticSwitching.js'
import {
  isPassLaneBlocked,
  getLimitedSteeringDirection,
  normalizeDirection,
  selectAiPass,
  selectAssistedPass,
} from '../systems/passRules.js'
import {
  canRecoverPossession,
  getDribbleTarget,
  isKickRecoveryUnlocked,
  isWithinMovingBallContact,
} from '../systems/possessionRules.js'
import {
  getPresentationMetrics,
  getResponsiveGameSize,
  resolvePresentationProfile,
} from '../systems/presentationProfile.js'
import {
  advanceTackleState,
  classifyTackleContact,
  evaluateTackle,
  finishTackle,
  getAiTackleOpportunity,
  getCommittedTackleDirection,
  getSlideMovementDirection,
  getTackleActiveProgress,
  getTackleBallPlacement,
  getTackleMovementScale,
  getTacklePopDirection,
  shouldAiStartTackle,
  startTackle,
} from '../systems/tackleRules.js'
import {
  buildTeamAssignments,
  getAvoidanceVector,
  resolveDynamicRoles,
} from '../systems/teamAI.js'
import {
  clampPointInsideField,
  findSafeBallPosition,
  getBodyRadius,
  getWallSafeDirection,
  resolveWallAwarePlayerSeparation,
} from '../systems/wallResolution.js'

const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

export class MatchScene extends Phaser.Scene {
  constructor() {
    super('MatchScene')
    this.score = { blue: 0, red: 0 }
    this.isResetting = false
    this.ballOwner = null
    this.goalkeeperPossession = null
    this.controlledPlayer = null
    this.possessionTrap = null
    this.possessionAvailableAt = 0
    this.neutralRecoveryUntil = 0
    this.releaseRecovery = null
    this.restartState = null
    this.tackleSequence = 0
    this.ordinaryChallengeSequence = 0
    this.ordinaryChallengePairCooldowns = new Map()
    this.ordinaryPressurePairs = new Map()
    this.ordinaryChallengeDebug = null
    this.aiDecisionSequence = 0
    this.lastSwitchAt = 0
    this.nextSwitchEvaluationAt = 0
    this.nextRoleEvaluationAt = 0
    this.teamAssignments = { blue: new Map(), red: new Map() }
    this.teamRoleStates = { blue: null, red: null }
    this.presserStates = { blue: null, red: null }
    this.primaryPressers = { blue: null, red: null }
    this.switchScores = {}
    this.passDebug = null
    this.activePass = null
    this.activeCross = null
    this.activeReception = null
    this.powerShotState = null
    this.automaticFinishState = null
    this.looseBallSince = 0
    this.crossDebug = null
    this.crossEligible = false
    this.crossEligibilityCarrierId = null
    this.aiPassSequence = 0
    this.aiBurstSequence = 0
    this.aiPassCooldownUntil = 0
    this.goalkeeperDebug = { blue: null, red: null }
    this.lastTacklePopDirection = null
    this.manualControlPriorityUntil = 0
    this.manualSwitchCooldownUntil = 0
    this.manualSwitchCycle = 0
    this.manualSwitchDebug = null
    this.lastWallContact = null
    this.deepDefenderDebug = { blue: null, red: null }
    this.ballContactLockUntil = 0
    this.isRefreshingLayout = false
    this.statusMessageCall = null
    this.yellowCardCall = null
    this.actionContextState = 'loose'
    this.actionContextCandidate = null
    this.actionContextCandidateSince = 0
  }

  create() {
    this.createTextures()
    this.projection = new ArenaProjection()
    this.arenaRenderer = new ArenaRenderer(this, this.projection)
    this.physics.world.setBounds(
      FIELD_BOUNDS.x,
      FIELD_BOUNDS.y,
      FIELD_BOUNDS.width,
      FIELD_BOUNDS.height,
    )

    this.bluePlayers = this.createTeam('blue')
    this.redPlayers = this.createTeam('red')
    this.players = [...this.bluePlayers, ...this.redPlayers]
    this.goalkeepers = [
      this.createGoalkeeper('blue'),
      this.createGoalkeeper('red'),
    ]
    this.allPlayers = [...this.players, ...this.goalkeepers]
    this.ball = new Ball(this, START_POSITIONS.ball.x, START_POSITIONS.ball.y)
    this.controls = new InputController(this)
    this.fieldRules = new FieldRules()
    this.cameraController = new ArenaCameraController(
      this.cameras.main,
      this.projection,
    )
    this.tackleDebugRenderer = new TackleDebugRenderer(
      this,
      this.projection,
      DEBUG_SETTINGS.tackleDebug,
    )
    this.teamDebugRenderer = new TeamDebugRenderer(
      this,
      this.projection,
      this.allPlayers,
      DEBUG_SETTINGS.teamDebug,
    )
    this.restartAimGraphic = this.add.graphics().setDepth(4485).setVisible(false)
    this.createHud()
    this.setControlledPlayer(this.bluePlayers[0], 0, true)
    this.initializeTeamRoles(0)
    this.updateActionStates(true)
    this.input.mouse?.disableContextMenu()
    this.setupHudCamera()

    this.scale.on('resize', this.handleViewportResize, this)
    this.handleViewportResize()
    this.time.delayedCall(100, () => this.handleViewportResize())
    this.time.delayedCall(500, () => this.handleViewportResize())
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.handleViewportResize, this)
    })
  }

  createTeam(team) {
    return TEAM_START_POSITIONS[team].map((position) => new FieldPlayer(this, {
      ...position,
      team,
    }))
  }

  createGoalkeeper(team) {
    return new Goalkeeper(this, {
      ...GOALKEEPER_START_POSITIONS[team],
      team,
    })
  }

  createHud() {
    this.titleText = this.add.text(180, 18, 'GOAT CUP ARCADE', {
      fontFamily: 'monospace',
      fontSize: '16px',
      color: '#f5f1d2',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5000)
    this.scoreText = this.add.text(480, 18, 'BLUE  0  -  0  RED', {
      fontFamily: 'monospace',
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffe067',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5000)
    this.chargeHud = new ChargeHud(this, 480)
    this.goalText = this.add.text(480, 207, 'GOAL!', {
      fontFamily: 'monospace',
      fontSize: '64px',
      fontStyle: 'bold',
      color: '#ffe067',
      stroke: '#132118',
      strokeThickness: 8,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5100).setVisible(false)
    this.statusText = this.add.text(480, 154, '', {
      fontFamily: 'monospace',
      fontSize: '48px',
      fontStyle: 'bold',
      color: '#ffb36e',
      stroke: '#34140b',
      strokeThickness: 7,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5100).setVisible(false)
    this.yellowCardGraphic = this.add.rectangle(480, 76, 25, 38, 0xffdf3f)
      .setStrokeStyle(3, 0x4a3500).setScrollFactor(0).setDepth(5110)
      .setVisible(false)
    this.yellowCardText = this.add.text(480, 105, 'YELLOW CARD', {
      fontFamily: 'monospace',
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#fff4a3',
      stroke: '#261c00',
      strokeThickness: 4,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(5110).setVisible(false)
    this.instructionsText = this.add.text(
      480,
      374,
      'ARROWS / WASD | Z PASS/CROSS | SPACE SHOOT | V SWITCH | SHIFT/X TACKLE',
      {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#8ba0b8',
      },
    ).setOrigin(0.5).setScrollFactor(0).setDepth(5000)
  }

  update(_time, delta) {
    if (this.isResetting) {
      this.consumeActionInputs()
      this.updateActionStates(false)
      this.syncWorldVisuals()
      return
    }

    const now = this.time.now
    this.players.forEach((player) => (
      advanceTackleState(player.tackleState, now, TACKLE_SETTINGS)
    ))
    this.players.forEach((player) => advanceBurstState(
      player.burstState,
      now,
      {
        dribble: DRIBBLE_BURST_SETTINGS,
        chase: CHASE_BURST_SETTINGS,
      },
    ))
    const elevationSettings = this.ball.flightType === 'power-shot'
      || this.ball.flightType === 'auto-finish'
      ? {
        ...CROSS_SETTINGS,
        ...POWER_SHOT_SETTINGS,
        maximumElevation: POWER_SHOT_SETTINGS.peakElevation,
      }
      : CROSS_SETTINGS
    const landed = this.ball.updateElevation(delta, elevationSettings)
    if (landed && !this.ball.airborne) {
      this.powerShotState = null
      this.automaticFinishState = null
    }
    this.ball.predictedLandingPoint = this.ball.airborne
      ? predictBallLanding(this.ball, elevationSettings.gravity)
      : null
    const actions = this.consumeActionInputs()
    const screenMovement = this.controls.getMovement()
    if (this.restartState) {
      this.updateQuickFreeKick(now, actions)
      this.syncGameplayPresentation(delta)
      return
    }

    this.updateTeamAssignments(now)
    this.updateAutomaticControl(now)
    const movement = this.projection.screenDirectionToLogical(
      screenMovement,
      this.controlledPlayer.x,
      this.controlledPlayer.y,
    )
    if (actions.switch) this.tryManualSwitch(now)
    if (actions.tackle) this.tryStartControlledTackle(now, movement)
    this.updateAiBurstIntent(now)
    this.moveAllPlayers(movement, delta, now)
    this.updateGoalkeepers(now, delta)
    this.constrainPlayersInsideField()
    this.constrainOffBallAttackersAheadOfGoalkeeper()
    this.updatePossession(delta)
    this.updateAiTackleIntent(now)
    this.resolveActiveTackles(now)
    if (this.restartState) {
      this.syncGameplayPresentation(delta)
      return
    }
    this.resolveOrdinaryChallenges(now)
    this.separateAllPlayers(TACKLE_SETTINGS.playerSeparationDistance)
    this.constrainGoalkeepersToAreas()
    if (this.ballOwner && !this.possessionTrap) this.dribbleBall()
    this.resolveGoalkeeperBallInteraction(now)
    this.resolveAutomaticCrossFinish(now)
    this.resolveLooseBallRecovery(now)
    this.updateRedCarrierDecision(now)

    if (
      actions.pass
      && this.crossEligible
      && actions.passHoldDuration >= CROSS_SETTINGS.holdThreshold
    ) this.crossBall(now, actions.passHoldDuration)
    else if (actions.pass) this.passBall(now, actions.passHoldDuration)
    if (actions.shoot) this.shootBall(now, actions.shootHoldDuration)
    this.updatePassSteering(now, delta)
    this.updateCrossSteering(now, delta)
    this.resolveHighSpeedDeflection(now)
    this.updateActionStates(true)
    this.checkBallState()
    this.syncGameplayPresentation(delta)
    this.updateDebugDisplay()
  }

  consumeActionInputs() {
    return this.controls.consumeActions()
  }

  updateActionStates(allowActions) {
    const now = this.time.now
    const cooldownProgress = (state, duration) => clamp(
      (state.cooldownUntil - now) / duration,
      0,
      1,
    )
    if (this.restartState) {
      const ready = allowActions
        && this.restartState.isReady
        && this.restartState.team === 'blue'
      this.controls.setActionContext('free-kick', {
        lowerLeft: {
          action: 'PASS',
          label: 'PASS',
          enabled: ready,
          chargeProgress: this.controls.getPassHoldDuration()
            / ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
          chargeThresholdProgress: 1,
        },
        upperRight: {
          action: 'SHOOT',
          label: 'SHOOT',
          enabled: ready,
          chargeProgress: this.controls.getShootHoldDuration()
            / ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
          chargeThresholdProgress:
            ACTION_CONTROL_SETTINGS.shoot.powerShotThreshold
              / ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
        },
      })
      this.syncChargeHud(ready, 'free-kick')
      return
    }
    const desiredContext = this.ballOwner?.team === 'blue'
      ? 'offense'
      : this.ballOwner?.team === 'red'
        ? 'defense'
        : 'loose'
    const context = this.resolveActionContext(desiredContext, now)
    const ownsBall = allowActions
      && context === 'offense'
      && this.ballOwner === this.controlledPlayer
      && this.controlledPlayer.team === 'blue'
    if (context === 'offense') {
      const teammates = this.bluePlayers
      const sameCarrier = this.crossEligibilityCarrierId
        === this.controlledPlayer.id
      this.crossEligible = isCrossEligible({
        carrier: this.controlledPlayer,
        teammates,
        field: FIELD_BOUNDS,
        previous: sameCarrier && this.crossEligible,
        settings: CROSS_SETTINGS,
      })
      this.crossEligibilityCarrierId = this.controlledPlayer.id
      const canPass = canUseBurstBallAction(
        this.controlledPlayer.burstState,
        'pass',
        now,
        DRIBBLE_BURST_SETTINGS,
      )
      const canShoot = canUseBurstBallAction(
        this.controlledPlayer.burstState,
        'shoot',
        now,
        DRIBBLE_BURST_SETTINGS,
      )
      this.controls.setActionContext('offense', {
        lowerLeft: {
          action: 'PASS',
          label: 'PASS',
          enabled: ownsBall && canPass,
          chargeProgress: this.controls.getPassHoldDuration()
            / ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
          chargeThresholdProgress:
            ACTION_CONTROL_SETTINGS.pass.crossHoldThreshold
              / ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
        },
        upperRight: {
          action: 'SHOOT',
          label: 'SHOOT',
          enabled: ownsBall && canShoot,
          chargeProgress: this.controls.getShootHoldDuration()
            / ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
          chargeThresholdProgress:
            ACTION_CONTROL_SETTINGS.shoot.powerShotThreshold
              / ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
        },
      })
      this.syncChargeHud(ownsBall, 'offense')
      return
    }
    this.crossEligible = false
    this.crossEligibilityCarrierId = null
    const tackleReady = allowActions
      && this.controlledPlayer.tackleState.phase === 'idle'
      && now >= this.controlledPlayer.tackleState.cooldownUntil
    const switchReady = allowActions
      && now >= this.manualSwitchCooldownUntil
      && this.controlledPlayer.tackleState.phase === 'idle'
      && !this.goalkeeperPossession
    this.controls.setActionContext(context, {
      lowerLeft: { action: 'SWITCH', label: 'SWITCH', enabled: switchReady },
      upperRight: {
        action: 'TACKLE',
        label: 'TACKLE',
        enabled: tackleReady,
        cooldownProgress: cooldownProgress(
          this.controlledPlayer.tackleState,
          TACKLE_SETTINGS.cooldown,
        ),
      },
    })
    this.syncChargeHud(false, context)
  }

  syncChargeHud(enabled, context) {
    const charge = enabled ? this.controls.getActiveChargeState() : null
    if (!charge) {
      this.chargeHud.update(null)
      return
    }
    const progress = clamp(charge.duration / Math.max(charge.maximum, 1), 0, 1)
    const thresholdProgress = clamp(
      charge.threshold / Math.max(charge.maximum, 1),
      0,
      1,
    )
    const reachedThreshold = progress >= thresholdProgress
    const label = charge.action === 'pass'
      ? context === 'free-kick'
        ? 'PASS'
        : reachedThreshold && this.crossEligible
          ? 'CROSS'
          : 'PASS → CROSS'
      : reachedThreshold
        ? 'POWER'
        : 'SHOT → POWER'
    this.chargeHud.update({
      action: charge.action,
      progress,
      thresholdProgress,
      label,
    })
  }

  resolveActionContext(desiredContext, now) {
    if (desiredContext !== 'loose') {
      this.actionContextState = desiredContext
      this.actionContextCandidate = null
      this.actionContextCandidateSince = 0
      return this.actionContextState
    }
    if (this.actionContextState === 'loose') return this.actionContextState
    if (this.actionContextCandidate !== desiredContext) {
      this.actionContextCandidate = desiredContext
      this.actionContextCandidateSince = now
      return this.actionContextState
    }
    if (
      now - this.actionContextCandidateSince
      >= ACTION_CONTROL_SETTINGS.input.possessionStateHysteresis
    ) {
      this.actionContextState = desiredContext
      this.actionContextCandidate = null
      this.actionContextCandidateSince = 0
    }
    return this.actionContextState
  }

  setControlledPlayer(player, now, force = false) {
    if (!player || player === this.controlledPlayer) return
    if (!force && now - this.lastSwitchAt < TEAM_SETTINGS.automaticSwitchMinimumDuration) {
      return
    }
    this.controlledPlayer?.setControlled(false)
    this.controlledPlayer = player
    player.setControlled(true)
    this.lastSwitchAt = now
  }

  updateAutomaticControl(now) {
    if (this.isBlueReceptionCommitted(now)) return
    if (
      now < this.manualControlPriorityUntil
      && this.ballOwner?.team !== 'blue'
    ) return
    if (now < this.nextSwitchEvaluationAt) return
    this.nextSwitchEvaluationAt = now
      + TEAM_SETTINGS.automaticSwitchEvaluationInterval
    const selection = selectAutomaticControl({
      players: this.bluePlayers,
      current: this.controlledPlayer,
      ball: this.ball,
      ballOwner: this.ballOwner,
      now,
      lastSwitchAt: this.lastSwitchAt,
      settings: TEAM_SETTINGS,
      primaryPresser: this.primaryPressers.blue,
    })
    this.switchScores = selection.scores
    if (selection.player !== this.controlledPlayer) {
      this.setControlledPlayer(selection.player, now)
    }
  }

  tryManualSwitch(now) {
    if (
      now < this.manualSwitchCooldownUntil
      || this.isBlueReceptionCommitted(now)
      || this.ballOwner?.team === 'blue'
      || this.goalkeeperPossession
      || this.controlledPlayer.tackleState.phase !== 'idle'
    ) return false
    const result = selectManualControl({
      players: this.bluePlayers,
      current: this.controlledPlayer,
      ball: this.ball,
      ownGoalX: GOALS.blue.lineX,
      primaryPresser: this.primaryPressers.blue,
      settings: MANUAL_SWITCH_SETTINGS,
      cycleOffset: this.manualSwitchCycle,
    })
    if (!result.player || result.player === this.controlledPlayer) return false
    this.manualSwitchCycle = (this.manualSwitchCycle + 1)
      % MANUAL_SWITCH_SETTINGS.cycleCandidateLimit
    this.manualSwitchCooldownUntil = now + MANUAL_SWITCH_SETTINGS.switchCooldown
    this.manualControlPriorityUntil = now
      + MANUAL_SWITCH_SETTINGS.manualControlPriorityDuration
    this.manualSwitchDebug = {
      selectedPlayerId: result.player.id,
      scores: result.scores,
      priorityUntil: this.manualControlPriorityUntil,
    }
    this.setControlledPlayer(result.player, now, true)
    return true
  }

  initializeTeamRoles(now) {
    for (const team of ['blue', 'red']) {
      const players = team === 'blue' ? this.bluePlayers : this.redPlayers
      this.teamRoleStates[team] = resolveDynamicRoles({
        players,
        team,
        ballOwner: this.ballOwner,
        previousState: null,
        now,
        settings: TEAM_SETTINGS,
        force: true,
      })
      for (const player of players) {
        player.role = player.id === this.teamRoleStates[team].strikerId
          ? 'striker'
          : player.id === this.teamRoleStates[team].forwardId
            ? 'forward'
          : player.id === this.teamRoleStates[team].supportId
            ? 'support'
            : 'anchor'
        player.triangleAssignment = player.role
        player.aiState.role = player.role
      }
      this.presserStates[team] = null
      this.primaryPressers[team] = null
    }
    this.nextRoleEvaluationAt = 0
  }

  updateTeamAssignments(now) {
    if (now < this.nextRoleEvaluationAt) return
    this.nextRoleEvaluationAt = now + TEAM_SETTINGS.roleDecisionInterval
    const tacticalBall = this.ball.airborne && this.ball.predictedLandingPoint
      ? {
        x: this.ball.predictedLandingPoint.x,
        y: this.ball.predictedLandingPoint.y,
        body: this.ball.body,
      }
      : this.ball
    for (const team of ['blue', 'red']) {
      const teammates = team === 'blue' ? this.bluePlayers : this.redPlayers
      const opponents = team === 'blue' ? this.redPlayers : this.bluePlayers
      this.teamRoleStates[team] = resolveDynamicRoles({
        players: teammates,
        team,
        ballOwner: this.ballOwner,
        previousState: this.teamRoleStates[team],
        now,
        settings: TEAM_SETTINGS,
      })
      const result = buildTeamAssignments({
        players: teammates,
        opponents,
        team,
        ball: tacticalBall,
        ballOwner: this.ballOwner,
        field: FIELD_BOUNDS,
        settings: TEAM_SETTINGS,
        defenderSettings: DEEP_DEFENDER_SETTINGS,
        attackerSettings: ATTACKER_POSITIONING_SETTINGS,
        defenseSettings: DEFENSIVE_AI_SETTINGS,
        opposingGoalkeeper: this.goalkeepers.find((goalkeeper) => (
          goalkeeper.team !== team
        )),
        roleState: this.teamRoleStates[team],
        presserState: this.presserStates[team],
        now,
      })
      this.teamAssignments[team] = result.assignments
      this.primaryPressers[team] = result.primaryPresser
      this.presserStates[team] = result.presserState
      const anchor = teammates.find((player) => (
        player.id === this.teamRoleStates[team].anchorId
      ))
      const anchorAssignment = anchor
        ? result.assignments.get(anchor.id)
        : null
      this.deepDefenderDebug[team] = anchor && anchorAssignment ? {
        playerId: anchor.id,
        target: { ...anchorAssignment.target },
        duty: anchorAssignment.duty,
        shotLane: {
          from: { x: this.ball.x, y: this.ball.y },
          to: {
            x: GOALS[team].lineX,
            y: (GOALS[team].top + GOALS[team].bottom) / 2,
          },
        },
      } : null
      for (const player of teammates) {
        const assignment = result.assignments.get(player.id)
        if (assignment) {
          player.role = assignment.role
          player.triangleAssignment = assignment.duty
          player.aiState.role = assignment.role
          player.aiState.duty = assignment.duty
        }
      }
    }
  }

  updateAiBurstIntent(now) {
    const carrier = this.ballOwner
    if (carrier?.team === 'red' && carrier.burstState.phase === 'idle') {
      const pressure = Math.min(...this.bluePlayers.map((player) => (
        Math.hypot(player.x - carrier.x, player.y - carrier.y)
      )))
      if (
        pressure <= DRIBBLE_BURST_SETTINGS.aiDecisionThreshold
        && now >= carrier.burstState.cooldownUntil
      ) {
        this.aiBurstSequence += 1
        const roll = ((Math.imul(this.aiBurstSequence, 1664525) + 1013904223) >>> 0)
          / 0x100000000
        if (roll < 0.42) {
          if (startBurst(
            carrier.burstState,
            'dribble',
            carrier.facing,
            now,
            DRIBBLE_BURST_SETTINGS,
          )) carrier.burstState.cooldownUntil = now
            + DRIBBLE_BURST_SETTINGS.aiCooldown
        } else {
          carrier.burstState.cooldownUntil = now
            + DRIBBLE_BURST_SETTINGS.aiCooldown
        }
      }
    }
    const defendingTeam = carrier?.team === 'blue' ? 'red'
      : carrier?.team === 'red' ? 'blue' : null
    if (!defendingTeam && this.ballOwner) return
    if (carrier && !DEFENSIVE_AI_SETTINGS.useChaseBurstAgainstCarrier) return
    const chaser = defendingTeam
      ? this.primaryPressers[defendingTeam]
      : this.primaryPressers.red
    if (
      !chaser
      || chaser === this.controlledPlayer
      || chaser.burstState.phase !== 'idle'
      || now < chaser.burstState.cooldownUntil
      || (
        !carrier
        && this.looseBallSince > 0
        && now - this.looseBallSince
          < DEFENSIVE_AI_SETTINGS.looseBallReactionDelay * (
            Math.abs(this.ball.x - GOALS[chaser.team].lineX)
              <= GOALKEEPER_SETTINGS.emergencyMaximumForwardDepth
              ? DEFENSIVE_AI_SETTINGS.dangerZoneUrgencyMultiplier
              : 1
          )
      )
    ) return
    const target = carrier ?? this.ball
    const distance = Math.hypot(chaser.x - target.x, chaser.y - target.y)
    if (
      distance < CHASE_BURST_SETTINGS.aiDecisionMinimumDistance
      || distance > CHASE_BURST_SETTINGS.aiDecisionMaximumDistance
    ) return
    if (startBurst(
      chaser.burstState,
      'chase',
      { x: target.x - chaser.x, y: target.y - chaser.y },
      now,
      CHASE_BURST_SETTINGS,
    )) chaser.burstState.cooldownUntil = now + CHASE_BURST_SETTINGS.aiCooldown
  }

  isBlueReceptionCommitted(now) {
    if (!this.activeReception || this.activeReception.team !== 'blue') return false
    if (this.ballOwner || now >= this.activeReception.expiresAt) {
      this.activeReception = null
      return false
    }
    return true
  }

  beginReceptionCommitment(passer, target, targetPoint, now, type = 'pass') {
    if (!target || !targetPoint) {
      this.activeReception = null
      return
    }
    this.activeReception = {
      team: passer.team,
      passerId: passer.id,
      targetId: target.id,
      type,
      targetPoint: { ...targetPoint },
      startedAt: now,
      expiresAt: now + TEAM_SETTINGS.receiverCommitmentDuration,
    }
  }

  getReceptionTarget(player, now) {
    const reception = this.activeReception
    if (
      !reception
      || reception.targetId !== player.id
      || this.ballOwner
      || now >= reception.expiresAt
    ) return null
    let target = reception.targetPoint
    if (reception.type === 'cross') {
      target = this.ball.predictedLandingPoint
        ?? this.activeCross?.landingPoint
        ?? target
    } else if (this.activePass?.targetPoint) {
      target = this.activePass.targetPoint
    } else {
      const speed = Math.max(this.ball.body.speed, 1)
      const distance = Math.hypot(player.x - this.ball.x, player.y - this.ball.y)
      const predictionTime = Math.min(
        TEAM_SETTINGS.receiverPredictionSeconds,
        distance / speed,
      )
      target = {
        x: this.ball.x + this.ball.body.velocity.x * predictionTime,
        y: this.ball.y + this.ball.body.velocity.y * predictionTime,
      }
    }
    const clamped = clampPointInsideField(target, FIELD_BOUNDS, 28)
    reception.targetPoint = { ...clamped }
    if (
      Math.hypot(player.x - clamped.x, player.y - clamped.y)
      <= TEAM_SETTINGS.receiverArrivalRadius
    ) return { x: player.x, y: player.y }
    return clamped
  }

  moveAllPlayers(movement, delta, now) {
    for (const player of this.players) {
      const isControlled = player === this.controlledPlayer
      const committed = this.applyCommittedTackleMotion(
        player,
        player.tackleState,
        isControlled ? movement : null,
        isControlled ? PLAYER_SPEED : DEFENDER_SPEED,
        now,
      )
      if (committed) continue

      const movementScale = getTackleMovementScale(
        player.tackleState,
        now,
        TACKLE_SETTINGS,
      )
      const burstSettings = player.burstState.action === 'dribble'
        ? DRIBBLE_BURST_SETTINGS
        : CHASE_BURST_SETTINGS
      const burstMultiplier = getBurstSpeedMultiplier(
        player.burstState,
        {
          dribble: DRIBBLE_BURST_SETTINGS,
          chase: CHASE_BURST_SETTINGS,
        },
      )
      if (isControlled) {
        const burstDirection = player.burstState.phase === 'idle'
          ? movement
          : player.burstState.phase === 'startup'
            ? player.burstState.direction
            : getBurstDirection(player.burstState, movement, burstSettings)
        player.moveHuman({
          x: burstDirection.x * movementScale,
          y: burstDirection.y * movementScale,
        }, delta, PLAYER_SPEED * burstMultiplier)
        continue
      }

      const assignment = this.teamAssignments[player.team].get(player.id)
      let target = assignment?.target ?? player.startPosition
      const receptionTarget = this.getReceptionTarget(player, now)
      if (receptionTarget) target = receptionTarget
      if (
        assignment?.duty === 'loose-ball-presser'
        && this.looseBallSince > 0
        && now - this.looseBallSince < DEFENSIVE_AI_SETTINGS.looseBallReactionDelay * (
          Math.abs(this.ball.x - GOALS[player.team].lineX)
            <= GOALKEEPER_SETTINGS.emergencyMaximumForwardDepth
            ? DEFENSIVE_AI_SETTINGS.dangerZoneUrgencyMultiplier
            : 1
        )
        && Math.hypot(player.x - this.ball.x, player.y - this.ball.y)
          > DEFENSIVE_AI_SETTINGS.closeLooseBallUrgencyDistance
      ) target = { x: player.x, y: player.y }
      if (player === this.ballOwner && player.team === 'red') {
        target = {
          x: player.x - TEAM_SETTINGS.strikerPositioning.forwardOffset,
          y: Phaser.Math.Linear(player.y, FIELD_BOUNDS.height / 2, 0.25),
        }
      }
      if (player.burstState.phase === 'active') {
        const liveDirection = {
          x: target.x - player.x,
          y: target.y - player.y,
        }
        const burstDirection = getBurstDirection(
          player.burstState,
          liveDirection,
          burstSettings,
        )
        target = {
          x: player.x + burstDirection.x * 120,
          y: player.y + burstDirection.y * 120,
        }
      }
      const avoidance = getAvoidanceVector(player, this.players, TEAM_SETTINGS)
      const isForwardSupportRun = assignment?.duty === 'forward-option'
      const isCommittedReceiver = Boolean(receptionTarget)
      const isPressingOrCarrying = assignment?.duty === 'primary-presser'
        || assignment?.duty === 'loose-ball-presser'
        || assignment?.duty === 'deep-challenger'
        || assignment?.duty === 'shot-lane-blocker'
        || isForwardSupportRun
        || isCommittedReceiver
        || player === this.ballOwner
      const formationScale = isPressingOrCarrying
        ? 1
        : assignment?.duty === 'deep-defender-return'
          ? DEEP_DEFENDER_SETTINGS.returnStrength
          : TEAM_SETTINGS.aiFormationRecoveryStrength
      const pressureDistance = Math.hypot(
        player.x - this.ball.x,
        player.y - this.ball.y,
      )
      const baseMaximumSpeed = assignment?.duty === 'primary-presser'
        ? pressureDistance > DEFENSIVE_AI_SETTINGS.commitmentThreshold
          ? DEFENDER_SPEED * DEFENSIVE_AI_SETTINGS.presserApproachSpeedScale
          : DEFENDER_SPEED * DEFENSIVE_AI_SETTINGS.presserContactSpeedScale
        : DEFENDER_SPEED
      const maximumSpeed = (isCommittedReceiver
        ? PLAYER_SPEED * TEAM_SETTINGS.receiverMaximumSpeedRatio
        : isForwardSupportRun
        ? Math.min(
          baseMaximumSpeed
            * TEAM_SETTINGS.supportPositioning.forwardRunSpeedMultiplier,
          PLAYER_SPEED
            * TEAM_SETTINGS.supportPositioning.forwardRunMaximumHumanSpeedRatio,
        )
        : baseMaximumSpeed) * burstMultiplier
      player.moveAI(
        target,
        delta,
        maximumSpeed,
        movementScale * formationScale,
        avoidance,
      )
    }
  }

  updateGoalkeepers(now, delta) {
    for (const goalkeeper of this.goalkeepers) {
      const goal = GOALS[goalkeeper.team]
      if (now >= goalkeeper.aiState.nextReactionAt) {
        const viewBlocked = isGoalkeeperViewBlocked(
          goalkeeper,
          this.ball,
          this.players,
          GOALKEEPER_SETTINGS.viewBlockTolerance,
        )
        goalkeeper.aiState.target = getGoalkeeperTarget({
          goalkeeper,
          ball: this.ball,
          ballOwner: this.ballOwner,
          goal,
          field: FIELD_BOUNDS,
          settings: GOALKEEPER_SETTINGS,
        })
        goalkeeper.aiState.nextReactionAt = now
          + GOALKEEPER_SETTINGS.reactionDelay
            * (viewBlocked
              ? GOALKEEPER_SETTINGS.blockedViewReactionMultiplier
              : 1)
        goalkeeper.aiState.viewBlocked = viewBlocked
      }
      goalkeeper.moveToward(
        goalkeeper.aiState.target,
        delta,
        GOALKEEPER_SETTINGS.movementSpeed,
      )
      const projectedBallY = this.ball.airborne && this.ball.predictedLandingPoint
        ? this.ball.predictedLandingPoint.y
        : this.ball.y
          + this.ball.body.velocity.y * GOALKEEPER_SETTINGS.predictionSeconds
      this.goalkeeperDebug[goalkeeper.team] = {
        target: { ...goalkeeper.aiState.target },
        predictedPath: {
          x: goal.lineX,
          y: clamp(projectedBallY, goal.top, goal.bottom),
        },
        viewBlocked: goalkeeper.aiState.viewBlocked,
      }
    }

    if (this.goalkeeperPossession) {
      const { goalkeeper, releaseAt } = this.goalkeeperPossession
      const direction = goalkeeper.team === 'blue' ? 1 : -1
      this.ball.setPosition(
        goalkeeper.x + direction * GOALKEEPER_SETTINGS.collectionHoldOffset,
        goalkeeper.y,
      )
      this.ball.setVelocity(0, 0)
      if (now >= releaseAt) this.distributeGoalkeeperBall(goalkeeper, now)
    }
  }

  constrainGoalkeepersToAreas() {
    for (const goalkeeper of this.goalkeepers) {
      const position = clampGoalkeeperToArea(
        goalkeeper,
        GOALS[goalkeeper.team],
        FIELD_BOUNDS,
        GOALKEEPER_SETTINGS,
      )
      goalkeeper.setPosition(position.x, position.y)
    }
  }

  resolveGoalkeeperBallInteraction(now) {
    if (this.goalkeeperPossession) return
    for (const goalkeeper of this.goalkeepers) {
      if (now < goalkeeper.aiState.saveCooldownUntil) continue
      const contact = classifyGoalkeeperContact(
        goalkeeper,
        this.ball,
        GOALKEEPER_SETTINGS,
        this.ball.flightType === 'power-shot'
          || this.ball.flightType === 'auto-finish'
          ? POWER_SHOT_SETTINGS.goalkeeperInterceptionHeight
          : CROSS_SETTINGS.goalkeeperInterceptionHeight,
        this.ball.flightType === 'power-shot'
          || this.ball.flightType === 'auto-finish',
      )
      if (!contact) continue
      goalkeeper.aiState.saveCooldownUntil = now
        + GOALKEEPER_SETTINGS.saveCooldown
      this.stopPassSteering()
      if (contact === 'catch') {
        this.collectGoalkeeperBall(goalkeeper, now)
      } else {
        this.clearPossession()
        const velocity = getGoalkeeperDeflection(
          goalkeeper,
          this.ball,
          GOALKEEPER_SETTINGS,
        )
        const direction = normalizeDirection(velocity)
        this.ball.setPosition(
          goalkeeper.x + direction.x * (GOALKEEPER_SETTINGS.saveReach + 2),
          goalkeeper.y + direction.y * (GOALKEEPER_SETTINGS.saveReach + 2),
        )
        this.ball.setVelocity(velocity.x, velocity.y)
        this.neutralRecoveryUntil = now
          + GOALKEEPER_SETTINGS.distributionRecoveryDelay
        this.possessionAvailableAt = this.neutralRecoveryUntil
      }
      break
    }
  }

  collectGoalkeeperBall(goalkeeper, now) {
    this.clearPossession()
    this.activeCross = null
    this.activeReception = null
    this.powerShotState = null
    this.automaticFinishState = null
    this.goalkeepers.forEach((candidate) => { candidate.hasPossession = false })
    goalkeeper.hasPossession = true
    this.goalkeeperPossession = {
      goalkeeper,
      collectedAt: now,
      releaseAt: now + GOALKEEPER_SETTINGS.distributionDelay,
    }
    this.ball.setVelocity(0, 0)
    this.ball.ground()
    this.releaseRecovery = null
    this.passDebug = null
  }

  distributeGoalkeeperBall(goalkeeper, now) {
    const teammates = goalkeeper.team === 'blue'
      ? this.bluePlayers
      : this.redPlayers
    const opponents = goalkeeper.team === 'blue'
      ? this.redPlayers
      : this.bluePlayers
    const receiver = selectGoalkeeperDistribution({
      goalkeeper,
      teammates,
      opponents,
      laneTolerance: TEAM_SETTINGS.passLaneObstructionTolerance,
    })
    const fallback = { x: goalkeeper.team === 'blue' ? 1 : -1, y: 0 }
    const direction = receiver
      ? normalizeDirection({
        x: receiver.x - goalkeeper.x,
        y: receiver.y - goalkeeper.y,
      }, fallback)
      : fallback
    goalkeeper.hasPossession = false
    this.goalkeeperPossession = null
    const position = findSafeBallPosition({
      x: goalkeeper.x
        + direction.x * GOALKEEPER_SETTINGS.distributionReleaseDistance,
      y: goalkeeper.y
        + direction.y * GOALKEEPER_SETTINGS.distributionReleaseDistance,
    }, direction, this.allPlayers, FIELD_BOUNDS, BALL_RADIUS)
    this.ball.setPosition(position.x, position.y)
    this.ball.setVelocity(
      direction.x * GOALKEEPER_SETTINGS.distributionPassSpeed,
      direction.y * GOALKEEPER_SETTINGS.distributionPassSpeed,
    )
    if (goalkeeper.team === 'blue' && receiver) {
      this.setControlledPlayer(receiver, now, true)
    }
    this.neutralRecoveryUntil = now
      + GOALKEEPER_SETTINGS.distributionRecoveryDelay
    this.possessionAvailableAt = this.neutralRecoveryUntil
    this.releaseRecovery = null
  }

  applyCommittedTackleMotion(player, tackleState, input, normalSpeed, now) {
    const recoveryElapsed = now - tackleState.phaseStartedAt
    const locked = tackleState.phase === 'startup'
      || tackleState.phase === 'active'
      || (
        tackleState.phase === 'recovery'
        && recoveryElapsed < TACKLE_SETTINGS.recoveryDirectionLockDuration
      )
    if (!locked) return false
    const direction = getSlideMovementDirection(tackleState, input, TACKLE_SETTINGS)
    const configuredPlayerDistance = PLAYER_SPEED
      * TACKLE_SETTINGS.slideSpeedMultiplier
      * (TACKLE_SETTINGS.activeDuration / 1000)
    const distanceScale = TACKLE_SETTINGS.slideDistance / configuredPlayerDistance
    const speed = tackleState.phase === 'active'
      ? normalSpeed * TACKLE_SETTINGS.slideSpeedMultiplier * distanceScale
      : normalSpeed * (tackleState.phase === 'recovery'
        ? TACKLE_SETTINGS.recoveryMovementScale
        : 1)
    player.setVelocity(direction.x * speed, direction.y * speed)
    player.facing.set(direction.x, direction.y)
    player.preciseDirection.copy(player.facing)
    return true
  }

  updatePossession(delta) {
    if (!this.ballOwner) return
    if (this.possessionTrap) this.updatePossessionTrap(delta)
    else this.dribbleBall()
  }

  getDribbleTargetFor(player) {
    const goal = player.team === 'blue' ? GOALS.red : GOALS.blue
    const desiredY = player.y + player.facing.y * 25
    const inGoalLane = desiredY - BALL_RADIUS >= goal.top
      && desiredY + BALL_RADIUS <= goal.bottom
    const movingTowardGoal = goal.side === 'right'
      ? player.facing.x > 0
      : player.facing.x < 0
    let dribbleField = FIELD_BOUNDS
    if (movingTowardGoal && inGoalLane) {
      dribbleField = goal.side === 'right'
        ? { ...FIELD_BOUNDS, width: FIELD_BOUNDS.width + goal.depth }
        : {
          ...FIELD_BOUNDS,
          x: FIELD_BOUNDS.x - goal.depth,
          width: FIELD_BOUNDS.width + goal.depth,
        }
    }
    const direction = getWallSafeDirection(
      player,
      player.facing,
      dribbleField,
      BALL_RADIUS + 1,
      25 + BALL_RADIUS,
      TACKLE_SETTINGS.wallInwardBiasStrength,
    )
    return getDribbleTarget(
      player,
      direction,
      FIELD_BOUNDS,
      goal,
      BALL_RADIUS,
      25,
    )
  }

  dribbleBall() {
    if (!this.ballOwner) return
    const target = this.getDribbleTargetFor(this.ballOwner)
    this.ball.setPosition(target.x, target.y)
    this.ball.setVelocity(
      this.ballOwner.body.velocity.x,
      this.ballOwner.body.velocity.y,
    )
  }

  updatePossessionTrap(delta) {
    const trap = this.possessionTrap
    if (!trap || trap.player !== this.ballOwner) {
      this.possessionTrap = null
      return
    }
    trap.elapsed += delta
    const progress = Math.min(trap.elapsed / POSSESSION_SETTINGS.trapDuration, 1)
    const eased = 1 - Math.pow(1 - progress, 2)
    const target = this.getDribbleTargetFor(trap.player)
    this.ball.setPosition(
      Phaser.Math.Linear(trap.startX, target.x, eased),
      Phaser.Math.Linear(trap.startY, target.y, eased),
    )
    this.ball.setVelocity(
      trap.player.body.velocity.x * progress,
      trap.player.body.velocity.y * progress,
    )
    if (progress >= 1) {
      this.possessionTrap = null
      this.dribbleBall()
    }
  }

  setBallOwner(player, now, trap = true) {
    this.activePass = null
    this.activeCross = null
    this.activeReception = null
    this.clearOrdinaryPressure()
    this.powerShotState = null
    this.automaticFinishState = null
    if (this.passDebug) this.passDebug.steering = false
    if (this.goalkeeperPossession) {
      this.goalkeeperPossession.goalkeeper.hasPossession = false
      this.goalkeeperPossession = null
    }
    this.players.forEach((candidate) => { candidate.hasPossession = false })
    this.ballOwner = player
    this.looseBallSince = 0
    player.hasPossession = true
    player.possessionProtectedUntil = now
      + ORDINARY_CHALLENGE_SETTINGS.possessionProtectionDuration
    this.releaseRecovery = null
    this.possessionTrap = trap ? {
      player,
      elapsed: 0,
      startX: this.ball.x,
      startY: this.ball.y,
    } : null
    this.ball.setVelocity(
      this.ball.body.velocity.x * POSSESSION_SETTINGS.trapVelocityRetention,
      this.ball.body.velocity.y * POSSESSION_SETTINGS.trapVelocityRetention,
    )
    this.ball.ground()
    if (player.team === 'blue') {
      this.setControlledPlayer(player, now, true)
    } else {
      player.possessionReleaseAt = now + TEAM_SETTINGS.aiPassDecisionInterval
    }
  }

  clearPossession() {
    const wasPossessed = Boolean(this.ballOwner)
    this.players.forEach((player) => { player.hasPossession = false })
    this.ballOwner = null
    this.possessionTrap = null
    if (wasPossessed) {
      this.looseBallSince = this.time?.now ?? 0
      this.clearOrdinaryPressure()
    }
  }

  clearOrdinaryPressure() {
    this.ordinaryPressurePairs.clear()
    this.ordinaryChallengeDebug = null
  }

  canPlayerRecover(player, now) {
    if (
      this.ballOwner
      || this.goalkeeperPossession
      || now < this.possessionAvailableAt
      || now < this.neutralRecoveryUntil
    ) {
      return false
    }
    if (
      player.tackleState.phase === 'recovery'
      || now < player.tackleState.stunnedUntil
    ) return false
    if ((this.ball.z ?? 0) > CROSS_SETTINGS.playerInterceptionHeight) return false
    if (this.ball.airborne && this.ball.verticalVelocity > 0) return false
    const movingBallRequiresContact = (
      this.releaseRecovery || this.ball.airborne
    ) && this.ball.body.speed > POSSESSION_SETTINGS.movingBallContactSpeedThreshold
    if (
      movingBallRequiresContact
      && !isWithinMovingBallContact(
        player,
        this.ball,
        BALL_RADIUS,
        POSSESSION_SETTINGS,
      )
    ) return false
    if (
      this.releaseRecovery?.playerId === player.id
      && !isKickRecoveryUnlocked(
        this.releaseRecovery,
        this.ball,
        now,
        POSSESSION_SETTINGS,
      )
    ) return false
    return canRecoverPossession(
      player,
      this.ball,
      {
        ...POSSESSION_SETTINGS,
        maximumRecoverableBallSpeed: TEAM_SETTINGS.passPickupThreshold,
      },
      Boolean(this.releaseRecovery?.hasRebounded),
    )
  }

  resolveLooseBallRecovery(now) {
    if (this.ballOwner) return
    const candidates = this.players
      .filter((player) => this.canPlayerRecover(player, now))
      .sort((first, second) => {
        const firstDistance = Math.hypot(first.x - this.ball.x, first.y - this.ball.y)
        const secondDistance = Math.hypot(second.x - this.ball.x, second.y - this.ball.y)
        return firstDistance - secondDistance || first.id.localeCompare(second.id)
      })
    if (candidates[0]) this.setBallOwner(candidates[0], now)
  }

  getCurrentAimDirection() {
    const screenMovement = this.controls.preciseMovement
    const logical = this.projection.screenDirectionToLogical(
      screenMovement,
      this.controlledPlayer.x,
      this.controlledPlayer.y,
    )
    return Math.hypot(logical.x, logical.y) > 0.01
      ? logical
      : this.controlledPlayer.facing
  }

  passBall(now, holdDuration = 0) {
    const passer = this.controlledPlayer
    if (this.ballOwner !== passer || passer.team !== 'blue') return false
    if (!canUseBurstBallAction(
      passer.burstState,
      'pass',
      now,
      DRIBBLE_BURST_SETTINGS,
    )) return false
    const aimDirection = this.getCurrentAimDirection()
    const pass = selectAssistedPass({
      passer,
      teammates: this.bluePlayers,
      opponents: this.redPlayers,
      aimDirection,
      settings: TEAM_SETTINGS,
      field: FIELD_BOUNDS,
    })
    const holdProgress = clamp(
      holdDuration / Math.max(CROSS_SETTINGS.maximumHoldTime, 1),
      0,
      1,
    )
    const passSpeed = TEAM_SETTINGS.passSpeed * (
      1 + (CROSS_SETTINGS.groundHoldSpeedMultiplier - 1) * holdProgress
    )
    this.releaseBall(
      passer,
      pass.direction,
      passSpeed,
      now,
    )
    this.startPassTracking(passer, pass, now)
    this.passDebug = {
      passerId: passer.id,
      aimDirection,
      direction: pass.direction,
      targetId: pass.target?.id ?? null,
      targetPoint: pass.targetPoint,
      candidates: pass.candidates,
      coneDegrees: TEAM_SETTINGS.passTargetingConeDegrees,
      steering: Boolean(pass.target),
    }
    return true
  }

  crossBall(now, holdDuration = CROSS_SETTINGS.holdThreshold) {
    const carrier = this.controlledPlayer
    if (
      this.ballOwner !== carrier
      || carrier.team !== 'blue'
      || !this.crossEligible
      || !canUseBurstBallAction(
        carrier.burstState,
        'pass',
        now,
        DRIBBLE_BURST_SETTINGS,
      )
    ) return false
    const aimDirection = this.getCurrentAimDirection()
    const cross = selectCrossTarget({
      carrier,
      teammates: this.bluePlayers,
      opponents: this.redPlayers,
      aimDirection,
      field: FIELD_BOUNDS,
      settings: CROSS_SETTINGS,
      holdDuration,
      opposingGoalkeeper: this.goalkeepers.find((goalkeeper) => (
        goalkeeper.team !== carrier.team
      )),
      attackerSettings: ATTACKER_POSITIONING_SETTINGS,
    })
    const position = findSafeBallPosition({
      x: carrier.x + cross.direction.x * TEAM_SETTINGS.passReleaseDistance,
      y: carrier.y + cross.direction.y * TEAM_SETTINGS.passReleaseDistance,
    }, cross.direction, this.allPlayers, FIELD_BOUNDS, BALL_RADIUS)
    this.clearPossession()
    this.stopPassSteering()
    this.ball.setPosition(position.x, position.y)
    const crossDistance = Math.hypot(
      cross.landingPoint.x - this.ball.x,
      cross.landingPoint.y - this.ball.y,
    )
    const flightTime = getCrossFlightTime(
      CROSS_SETTINGS.verticalLaunchSpeed,
      CROSS_SETTINGS.gravity,
    )
    const horizontalSpeed = Math.min(
      CROSS_SETTINGS.horizontalSpeed,
      crossDistance / Math.max(flightTime, 0.001),
    )
    this.ball.setVelocity(
      cross.direction.x * horizontalSpeed,
      cross.direction.y * horizontalSpeed,
    )
    this.ball.launch(
      CROSS_SETTINGS.verticalLaunchSpeed,
      cross.target?.id ?? null,
      'cross',
    )
    this.ball.predictedLandingPoint = predictBallLanding(
      this.ball,
      CROSS_SETTINGS.gravity,
    )
    this.releaseRecovery = {
      playerId: carrier.id,
      startedAt: now,
      originX: this.ball.x,
      originY: this.ball.y,
      hasRebounded: false,
    }
    this.activeCross = {
      targetId: cross.target?.id ?? null,
      landingPoint: { ...cross.landingPoint },
      startedAt: now,
      steeringUntil: now + CROSS_SETTINGS.steeringDuration,
      team: carrier.team,
      holdDuration: clamp(holdDuration, 0, CROSS_SETTINGS.maximumHoldTime),
    }
    this.beginReceptionCommitment(
      carrier,
      cross.target,
      cross.landingPoint,
      now,
      'cross',
    )
    this.powerShotState = null
    this.automaticFinishState = null
    this.crossDebug = {
      carrierId: carrier.id,
      aimDirection,
      targetId: cross.target?.id ?? null,
      landingPoint: { ...cross.landingPoint },
      candidates: cross.candidates,
    }
    return true
  }

  shootBall(now, holdDuration = 0) {
    const shooter = this.controlledPlayer
    if (this.ballOwner !== shooter || shooter.team !== 'blue') return false
    if (!canUseBurstBallAction(
      shooter.burstState,
      'shoot',
      now,
      DRIBBLE_BURST_SETTINGS,
    )) return false
    this.activePass = null
    this.activeCross = null
    this.activeReception = null
    this.passDebug = null
    const chargeDuration = clamp(
      holdDuration,
      0,
      ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
    )
    if (chargeDuration < ACTION_CONTROL_SETTINGS.shoot.powerShotThreshold) {
      this.releaseBall(
        shooter,
        this.getCurrentAimDirection(),
        ACTION_CONTROL_SETTINGS.shoot.normalShotSpeed,
        now,
      )
      return true
    }
    const powerProgress = clamp(
      (chargeDuration - ACTION_CONTROL_SETTINGS.shoot.mediumPowerDuration)
        / (
          ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration
          - ACTION_CONTROL_SETTINGS.shoot.mediumPowerDuration
        ),
      0,
      1,
    )
    const speed = Phaser.Math.Linear(
      ACTION_CONTROL_SETTINGS.shoot.mediumPowerSpeed,
      ACTION_CONTROL_SETTINGS.shoot.maximumPowerSpeed,
      powerProgress,
    )
    const verticalVelocity = Phaser.Math.Linear(
      ACTION_CONTROL_SETTINGS.shoot.mediumPowerElevation,
      ACTION_CONTROL_SETTINGS.shoot.maximumPowerElevation,
      powerProgress,
    )
    this.launchPowerShot(
      shooter,
      this.getCurrentAimDirection(),
      now,
      'power-shot',
      { speed, verticalVelocity, chargeDuration },
    )
    return true
  }

  launchPowerShot(
    shooter,
    desiredDirection,
    now,
    flightType = 'power-shot',
    {
      speed = ACTION_CONTROL_SETTINGS.shoot.mediumPowerSpeed,
      verticalVelocity = POWER_SHOT_SETTINGS.verticalLaunchSpeed,
      chargeDuration = ACTION_CONTROL_SETTINGS.shoot.powerShotThreshold,
    } = {},
  ) {
    const direction = getWallSafeDirection(
      shooter,
      desiredDirection,
      FIELD_BOUNDS,
      BALL_RADIUS + 1,
      TEAM_SETTINGS.passReleaseDistance + BALL_RADIUS,
      TACKLE_SETTINGS.wallInwardBiasStrength,
    )
    const position = findSafeBallPosition({
      x: shooter.x + direction.x * TEAM_SETTINGS.passReleaseDistance,
      y: shooter.y + direction.y * TEAM_SETTINGS.passReleaseDistance,
    }, direction, this.allPlayers, FIELD_BOUNDS, BALL_RADIUS)
    this.clearPossession()
    this.stopPassSteering()
    this.activeCross = null
    this.ball.setPosition(position.x, position.y)
    this.ball.setVelocity(
      direction.x * speed,
      direction.y * speed,
    )
    this.ball.launch(
      verticalVelocity,
      null,
      flightType,
    )
    this.powerShotState = {
      shooterId: shooter.id,
      startedAt: now,
      direction: { ...direction },
      flightType,
      chargeDuration,
      speed,
      verticalVelocity,
    }
    this.automaticFinishState = flightType === 'auto-finish'
      ? this.automaticFinishState
      : null
    this.releaseRecovery = {
      playerId: shooter.id,
      startedAt: now,
      originX: this.ball.x,
      originY: this.ball.y,
      hasRebounded: false,
    }
  }

  startPassTracking(passer, pass, now) {
    if (!pass.target || !pass.targetPoint) {
      this.activePass = null
      this.activeReception = null
      return
    }
    this.activePass = {
      team: passer.team,
      passerId: passer.id,
      targetId: pass.target.id,
      targetPoint: { ...pass.targetPoint },
      startedAt: now,
      steeringUntil: now + TEAM_SETTINGS.passSteeringDuration,
      origin: { x: this.ball.x, y: this.ball.y },
      initialDistance: Math.max(Math.hypot(
        pass.targetPoint.x - this.ball.x,
        pass.targetPoint.y - this.ball.y,
      ), 1),
    }
    this.beginReceptionCommitment(
      passer,
      pass.target,
      pass.targetPoint,
      now,
      'pass',
    )
  }

  releaseBall(player, desiredDirection, speed, now) {
    const direction = getWallSafeDirection(
      player,
      desiredDirection,
      FIELD_BOUNDS,
      BALL_RADIUS + 1,
      TEAM_SETTINGS.passReleaseDistance + BALL_RADIUS,
      TACKLE_SETTINGS.wallInwardBiasStrength,
    )
    const position = findSafeBallPosition({
      x: player.x + direction.x * TEAM_SETTINGS.passReleaseDistance,
      y: player.y + direction.y * TEAM_SETTINGS.passReleaseDistance,
    }, direction, this.allPlayers, FIELD_BOUNDS, BALL_RADIUS)
    this.clearPossession()
    this.ball.ground()
    this.powerShotState = null
    this.automaticFinishState = null
    this.activeCross = null
    this.ball.setPosition(position.x, position.y)
    this.ball.setVelocity(direction.x * speed, direction.y * speed)
    this.releaseRecovery = {
      playerId: player.id,
      startedAt: now,
      originX: this.ball.x,
      originY: this.ball.y,
      hasRebounded: false,
    }
    for (const opponent of this.getOpponents(player)) {
      if (
        opponent.tackleState.phase === 'startup'
        || opponent.tackleState.phase === 'active'
      ) finishTackle(opponent.tackleState, now, TACKLE_SETTINGS)
    }
  }

  updateRedCarrierDecision(now) {
    const carrier = this.ballOwner
    if (!carrier || carrier.team !== 'red' || now < carrier.possessionReleaseAt) return
    if (!canUseBurstBallAction(
      carrier.burstState,
      'pass',
      now,
      DRIBBLE_BURST_SETTINGS,
    )) {
      carrier.possessionReleaseAt = now + TEAM_SETTINGS.roleDecisionInterval
      return
    }
    const blueGoalTarget = {
      x: GOALS.blue.lineX,
      y: clamp(
        carrier.y,
        GOALS.blue.top + BALL_RADIUS,
        GOALS.blue.bottom - BALL_RADIUS,
      ),
    }
    const canShoot = carrier.x - GOALS.blue.lineX <= TEAM_SETTINGS.aiShotDistance
      && !isPassLaneBlocked(
        carrier,
        blueGoalTarget,
        this.bluePlayers,
        TEAM_SETTINGS.aiShotLaneTolerance,
      )
    if (canShoot) {
      this.activePass = null
      this.passDebug = null
      this.launchPowerShot(carrier, normalizeDirection({
        x: blueGoalTarget.x - carrier.x,
        y: blueGoalTarget.y - carrier.y,
      }), now)
      return
    }
    const nearestBlueDistance = Math.min(...this.bluePlayers.map((player) => (
      Math.hypot(player.x - carrier.x, player.y - carrier.y)
    )))
    const nearWall = carrier.x - FIELD_BOUNDS.x < TEAM_SETTINGS.aiPassWallDistance
      || carrier.y - FIELD_BOUNDS.y < TEAM_SETTINGS.aiPassWallDistance
      || FIELD_BOUNDS.y + FIELD_BOUNDS.height - carrier.y
        < TEAM_SETTINGS.aiPassWallDistance
    const pass = selectAiPass({
      passer: carrier,
      teammates: this.redPlayers,
      opponents: this.bluePlayers,
      settings: TEAM_SETTINGS,
      field: FIELD_BOUNDS,
    })
    this.aiPassSequence += 1
    const roll = ((Math.imul(this.aiPassSequence, 1103515245) + 12345) >>> 0)
      / 0x100000000
    const pressured = nearestBlueDistance <= TEAM_SETTINGS.aiPassPressureThreshold
    const createsAttack = pass?.candidates[0]?.score
      >= TEAM_SETTINGS.aiPassMinimumScore
        + TEAM_SETTINGS.aiPassAttackingScoreMargin
    const shouldPass = now >= this.aiPassCooldownUntil
      && pass
      && (pressured || nearWall || createsAttack)
      && roll <= TEAM_SETTINGS.aiPassAttemptProbability

    if (shouldPass) {
      this.releaseBall(carrier, pass.direction, TEAM_SETTINGS.passSpeed, now)
      this.startPassTracking(carrier, pass, now)
      this.passDebug = {
        passerId: carrier.id,
        aimDirection: pass.direction,
        direction: pass.direction,
        targetId: pass.target.id,
        targetPoint: pass.targetPoint,
        candidates: pass.candidates,
        coneDegrees: TEAM_SETTINGS.passTargetingConeDegrees,
        steering: true,
      }
      this.aiPassCooldownUntil = now + TEAM_SETTINGS.aiPassCooldown
      return
    }

    if (nearWall && !pass) {
      const direction = getWallSafeDirection(
        carrier,
        { x: -1, y: 0 },
        FIELD_BOUNDS,
        BALL_RADIUS + 1,
        TEAM_SETTINGS.passReleaseDistance + BALL_RADIUS,
        TACKLE_SETTINGS.wallInwardBiasStrength,
      )
      this.activePass = null
      this.releaseBall(carrier, direction, TACKLE_SETTINGS.aiLooseBallClearSpeed, now)
      this.neutralRecoveryUntil = now + TACKLE_SETTINGS.looseBallRecoveryDelay
      this.possessionAvailableAt = this.neutralRecoveryUntil
      return
    }

    carrier.possessionReleaseAt = now + TEAM_SETTINGS.aiPassDecisionInterval
  }

  updatePassSteering(now, delta) {
    const pass = this.activePass
    if (!pass || this.ballOwner) {
      this.activePass = null
      return
    }
    if (now >= pass.steeringUntil || this.releaseRecovery?.hasRebounded) {
      this.stopPassSteering()
      return
    }
    const travelled = Math.hypot(
      this.ball.x - pass.origin.x,
      this.ball.y - pass.origin.y,
    )
    if (travelled / pass.initialDistance >= TEAM_SETTINGS.passSteeringDistanceFraction) {
      this.stopPassSteering()
      return
    }

    const receiver = this.players.find((player) => player.id === pass.targetId)
    if (!receiver || this.ball.body.speed <= 1) {
      this.stopPassSteering()
      return
    }
    const opponents = pass.team === 'blue' ? this.redPlayers : this.bluePlayers
    const speed = this.ball.body.speed
    const remainingTime = Math.hypot(
      receiver.x - this.ball.x,
      receiver.y - this.ball.y,
    ) / speed
    const targetPoint = clampPointInsideField({
      x: receiver.x + receiver.body.velocity.x
        * remainingTime * TEAM_SETTINGS.receiverLeadAmount
        * TEAM_SETTINGS.passSteeringReceiverLeadScale,
      y: receiver.y + receiver.body.velocity.y
        * remainingTime * TEAM_SETTINGS.receiverLeadAmount
        * TEAM_SETTINGS.passSteeringReceiverLeadScale,
    }, FIELD_BOUNDS, 28)
    const defenderNearBall = opponents.some((opponent) => (
      Math.hypot(opponent.x - this.ball.x, opponent.y - this.ball.y)
      < TEAM_SETTINGS.passLaneObstructionTolerance
    ))
    if (
      defenderNearBall
      || isPassLaneBlocked(
        this.ball,
        targetPoint,
        opponents,
        TEAM_SETTINGS.passLaneObstructionTolerance,
      )
    ) {
      this.stopPassSteering()
      return
    }

    const current = normalizeDirection(this.ball.body.velocity)
    const desired = normalizeDirection({
      x: targetPoint.x - this.ball.x,
      y: targetPoint.y - this.ball.y,
    })
    if (current.x * desired.x + current.y * desired.y <= 0) {
      this.stopPassSteering()
      return
    }
    const steered = getLimitedSteeringDirection(
      current,
      desired,
      TEAM_SETTINGS.maximumPassTurningRate,
      delta,
    )
    this.ball.setVelocity(steered.x * speed, steered.y * speed)
    pass.targetPoint = targetPoint
    if (this.passDebug) {
      this.passDebug.direction = steered
      this.passDebug.targetPoint = targetPoint
      this.passDebug.steering = true
    }
  }

  updateCrossSteering(now, delta) {
    const cross = this.activeCross
    if (
      !cross
      || !this.ball.airborne
      || this.releaseRecovery?.hasRebounded
    ) {
      this.activeCross = null
      return
    }
    if (now >= cross.steeringUntil) return
    const target = this.players.find((player) => player.id === cross.targetId)
    if (!target) return
    const speed = this.ball.body.speed
    if (speed <= 1) return
    const current = normalizeDirection(this.ball.body.velocity)
    const desired = normalizeDirection({
      x: target.x - this.ball.x,
      y: target.y - this.ball.y,
    })
    if (current.x * desired.x + current.y * desired.y <= 0) {
      this.activeCross = null
      return
    }
    const steered = getLimitedSteeringDirection(
      current,
      desired,
      CROSS_SETTINGS.maximumTurnRate,
      delta,
    )
    this.ball.setVelocity(steered.x * speed, steered.y * speed)
    this.ball.predictedLandingPoint = predictBallLanding(
      this.ball,
      CROSS_SETTINGS.gravity,
    )
    cross.landingPoint = { ...this.ball.predictedLandingPoint }
  }

  resolveAutomaticCrossFinish(now) {
    const cross = this.activeCross
    if (
      !cross
      || this.ball.flightType !== 'cross'
      || !this.ball.airborne
      || this.ball.verticalVelocity > 0
      || this.ball.z < CROSS_SETTINGS.finishMinimumHeight
      || this.ball.z > CROSS_SETTINGS.finishMaximumHeight
      || this.ball.body.speed > CROSS_SETTINGS.finishMaximumSpeed
    ) return false
    const receiver = this.players.find((player) => player.id === cross.targetId)
    if (!receiver || receiver.team !== cross.team) return false
    if (
      receiver.tackleState.phase !== 'idle'
      || now < receiver.tackleState.stunnedUntil
      || receiver.burstState.phase === 'recovery'
    ) return false
    const opposingGoal = GOALS[receiver.team === 'blue' ? 'red' : 'blue']
    if (
      Math.abs(receiver.x - opposingGoal.lineX)
        > CROSS_SETTINGS.automaticFinishDepth
      || receiver.y < opposingGoal.top - CROSS_SETTINGS.automaticFinishLateralPadding
      || receiver.y > opposingGoal.bottom + CROSS_SETTINGS.automaticFinishLateralPadding
      || Math.hypot(receiver.x - this.ball.x, receiver.y - this.ball.y)
        > CROSS_SETTINGS.receiverRadius
    ) return false
    const goalkeeper = this.goalkeepers.find((candidate) => (
      candidate.team !== receiver.team
    ))
    const legalX = goalkeeper.x
      + (receiver.team === 'blue' ? -1 : 1)
        * ATTACKER_POSITIONING_SETTINGS.goalkeeperLineSafetyBuffer
    if (
      (receiver.team === 'blue' && receiver.x > legalX)
      || (receiver.team === 'red' && receiver.x < legalX)
    ) return false
    const blockers = this.getOpponents(receiver).filter((opponent) => (
      Math.hypot(opponent.x - this.ball.x, opponent.y - this.ball.y)
        <= getBodyRadius(opponent) + BALL_RADIUS + 2
    ))
    if (blockers.length > 0) return false
    const goalCenterY = (opposingGoal.top + opposingGoal.bottom) / 2
    const targetY = goalkeeper.y < goalCenterY
      ? opposingGoal.bottom - BALL_RADIUS * 2
      : opposingGoal.top + BALL_RADIUS * 2
    const direction = normalizeDirection({
      x: opposingGoal.lineX - receiver.x,
      y: targetY - receiver.y,
    }, receiver.facing)
    this.activeCross = null
    this.stopPassSteering()
    this.ball.setPosition(
      receiver.x + direction.x * (getBodyRadius(receiver) + BALL_RADIUS + 3),
      receiver.y + direction.y * (getBodyRadius(receiver) + BALL_RADIUS + 3),
    )
    this.ball.setVelocity(
      direction.x * POWER_SHOT_SETTINGS.horizontalSpeed,
      direction.y * POWER_SHOT_SETTINGS.horizontalSpeed,
    )
    const finishAction = this.ball.z <= 10
      ? 'first-time-kick'
      : 'aerial-finish'
    this.ball.launch(
      Math.max(POWER_SHOT_SETTINGS.verticalLaunchSpeed * 0.45, 72),
      null,
      'auto-finish',
    )
    this.powerShotState = {
      shooterId: receiver.id,
      startedAt: now,
      direction: { ...direction },
      flightType: 'auto-finish',
    }
    this.automaticFinishState = {
      receiverId: receiver.id,
      startedAt: now,
      action: finishAction,
    }
    this.releaseRecovery = {
      playerId: receiver.id,
      startedAt: now,
      originX: this.ball.x,
      originY: this.ball.y,
      hasRebounded: false,
    }
    return true
  }

  stopPassSteering() {
    this.activePass = null
    if (this.passDebug) this.passDebug.steering = false
  }

  resolveHighSpeedDeflection(now) {
    if (
      this.ballOwner
      || this.goalkeeperPossession
      || now < this.ballContactLockUntil
    ) return
    const interceptionHeight = this.ball.flightType === 'power-shot'
      || this.ball.flightType === 'auto-finish'
      ? POWER_SHOT_SETTINGS.outfieldInterceptionHeight
      : CROSS_SETTINGS.playerInterceptionHeight
    if ((this.ball.z ?? 0) > interceptionHeight) return
    const speed = this.ball.body.speed
    if (speed < TEAM_SETTINGS.highSpeedDeflectionThreshold) return
    const player = this.players.find((candidate) => (
      Math.hypot(candidate.x - this.ball.x, candidate.y - this.ball.y)
      <= getBodyRadius(candidate) + BALL_RADIUS + 2
    ))
    if (!player) return
    this.stopPassSteering()
    const incoming = {
      x: this.ball.body.velocity.x / speed,
      y: this.ball.body.velocity.y / speed,
    }
    const awayLength = Math.hypot(this.ball.x - player.x, this.ball.y - player.y) || 1
    const away = {
      x: (this.ball.x - player.x) / awayLength,
      y: (this.ball.y - player.y) / awayLength,
    }
    const directionLength = Math.hypot(incoming.x + away.x, incoming.y + away.y) || 1
    const direction = {
      x: (incoming.x + away.x) / directionLength,
      y: (incoming.y + away.y) / directionLength,
    }
    const clearance = getBodyRadius(player) + BALL_RADIUS + 3
    this.ball.setPosition(
      player.x + away.x * clearance,
      player.y + away.y * clearance,
    )
    const retention = this.ball.flightType === 'power-shot'
      || this.ball.flightType === 'auto-finish'
      ? POWER_SHOT_SETTINGS.blockDeflectionRetention
      : DEEP_DEFENDER_SETTINGS.shotDeflectionRetention
    this.ball.setVelocity(direction.x * speed * retention, direction.y * speed * retention)
    this.ballContactLockUntil = now + TEAM_SETTINGS.ballContactLockDuration
  }

  resolveOrdinaryChallenges(now) {
    const carrier = this.ballOwner
    if (!carrier || this.restartState) {
      this.clearOrdinaryPressure()
      return
    }
    const challengers = this.getOpponents(carrier)
    const assessments = challengers.map((challenger) => {
      const pairKey = [challenger.id, carrier.id].sort().join('|')
      const available = challenger.tackleState.phase === 'idle'
        && now >= challenger.tackleState.stunnedUntil
        && now >= challenger.ordinaryChallengeCooldownUntil
        && now >= (this.ordinaryChallengePairCooldowns.get(pairKey) ?? 0)
      const assessment = assessOrdinaryPressure({
        challenger,
        carrier,
        ball: this.ball,
        field: FIELD_BOUNDS,
        settings: ORDINARY_CHALLENGE_SETTINGS,
      })
      if (!available) assessment.meaningfulContact = false
      return { challenger, pairKey, assessment }
    })
    const validCount = assessments.filter(({ assessment }) => (
      assessment.meaningfulContact
    )).length
    const pressureCandidates = []
    for (const { challenger, pairKey, assessment } of assessments) {
      const pressure = advanceOrdinaryPressure({
        previous: this.ordinaryPressurePairs.get(pairKey),
        assessment,
        challengerId: challenger.id,
        carrierId: carrier.id,
        now,
        multipleDefenders: validCount >= 2,
        settings: ORDINARY_CHALLENGE_SETTINGS,
      })
      if (
        pressure.accumulatedPressure <= 0
        && !assessment.meaningfulContact
        && pressure.lastValidAt > 0
        && now - pressure.lastValidAt
          > ORDINARY_CHALLENGE_SETTINGS.pressureDecayDelay
            + ORDINARY_CHALLENGE_SETTINGS.pressureDecayDuration
      ) {
        this.ordinaryPressurePairs.delete(pairKey)
        continue
      }
      this.ordinaryPressurePairs.set(pairKey, pressure)
      if (assessment.meaningfulContact) {
        pressureCandidates.push({ challenger, pairKey, pressure })
      }
    }
    for (const pairKey of [...this.ordinaryPressurePairs.keys()]) {
      if (!pairKey.includes(carrier.id)) this.ordinaryPressurePairs.delete(pairKey)
    }

    const strongest = pressureCandidates.sort((first, second) => (
      second.pressure.accumulatedPressure - first.pressure.accumulatedPressure
      || second.pressure.pressureQuality - first.pressure.pressureQuality
      || first.challenger.id.localeCompare(second.challenger.id)
    ))[0]
    if (!strongest) {
      this.ordinaryChallengeDebug = null
      return
    }
    const resistance = ORDINARY_CHALLENGE_SETTINGS.carrierResistanceMaximum
      * strongest.pressure.progress
    carrier.setVelocity(
      carrier.body.velocity.x * (1 - resistance),
      carrier.body.velocity.y * (1 - resistance),
    )
    this.ordinaryChallengeDebug = {
      challengerId: strongest.challenger.id,
      carrierId: carrier.id,
      ...strongest.pressure.assessment,
      pressure: strongest.pressure.accumulatedPressure,
      pressureProgress: strongest.pressure.progress,
      pressureQuality: strongest.pressure.pressureQuality,
      validDefenderCount: validCount,
      stealThreshold: ORDINARY_CHALLENGE_SETTINGS.standingStealThreshold,
      decayStartedAt: strongest.pressure.decayStartedAt,
      evaluatedAt: now,
    }

    const burstProtected = carrier.burstState.action === 'dribble'
      && carrier.burstState.protectionActive
      && carrier.burstState.protectedContacts
        < DRIBBLE_BURST_SETTINGS.protectedContactThreshold
    const possessionProtected = now < carrier.possessionProtectedUntil
      || burstProtected
    if (
      strongest.pressure.accumulatedPressure
        < ORDINARY_CHALLENGE_SETTINGS.standingStealThreshold
      || possessionProtected
    ) return

    const attemptId = this.ordinaryChallengeSequence + 1
    const resolution = evaluateStandingSteal({
      pressure: strongest.pressure,
      possessionProtected,
      attemptId,
      multipleDefenders: validCount >= 2,
      settings: ORDINARY_CHALLENGE_SETTINGS,
    })
    this.ordinaryChallengeSequence = attemptId
    strongest.challenger.ordinaryChallengeCooldownUntil = now
      + ORDINARY_CHALLENGE_SETTINGS.challengeCooldown
    this.ordinaryChallengePairCooldowns.set(
      strongest.pairKey,
      now + ORDINARY_CHALLENGE_SETTINGS.pairCooldown,
    )
    this.ordinaryPressurePairs.delete(strongest.pairKey)
    this.ordinaryChallengeDebug = {
      challengerId: strongest.challenger.id,
      carrierId: carrier.id,
      ...resolution,
      validDefenderCount: validCount,
      stealThreshold: ORDINARY_CHALLENGE_SETTINGS.standingStealThreshold,
      evaluatedAt: now,
    }
    if (resolution.success) {
      this.knockBallLooseFromOrdinary(
        strongest.challenger,
        carrier,
        resolution.direction,
        now,
      )
    }
  }

  knockBallLooseFromOrdinary(challenger, carrier, rawDirection, now) {
    this.clearPossession()
    this.stopPassSteering()
    this.releaseRecovery = null
    this.separatePlayerPair(
      challenger,
      carrier,
      ORDINARY_CHALLENGE_SETTINGS.playerSeparationDistance,
    )
    const collisionPoint = {
      x: (challenger.x + carrier.x) / 2,
      y: (challenger.y + carrier.y) / 2,
    }
    const direction = getWallSafeDirection(
      collisionPoint,
      rawDirection,
      FIELD_BOUNDS,
      BALL_RADIUS + 1,
      ORDINARY_CHALLENGE_SETTINGS.looseBallPlacementDistance
        + getBodyRadius(carrier) + BALL_RADIUS,
      TACKLE_SETTINGS.wallInwardBiasStrength,
    )
    const position = findSafeBallPosition({
      x: collisionPoint.x + direction.x
        * (ORDINARY_CHALLENGE_SETTINGS.looseBallPlacementDistance
          + getBodyRadius(carrier) + BALL_RADIUS),
      y: collisionPoint.y + direction.y
        * (ORDINARY_CHALLENGE_SETTINGS.looseBallPlacementDistance
          + getBodyRadius(carrier) + BALL_RADIUS),
    }, direction, this.allPlayers, FIELD_BOUNDS, BALL_RADIUS)
    this.ball.setPosition(position.x, position.y)
    this.ball.setVelocity(
      direction.x * ORDINARY_CHALLENGE_SETTINGS.looseBallPopSpeed,
      direction.y * ORDINARY_CHALLENGE_SETTINGS.looseBallPopSpeed,
    )
    this.lastTacklePopDirection = direction
    this.neutralRecoveryUntil = now
      + ORDINARY_CHALLENGE_SETTINGS.looseBallNeutralDelay
    this.possessionAvailableAt = this.neutralRecoveryUntil
  }

  nextTackleAttemptId() {
    this.tackleSequence += 1
    return this.tackleSequence
  }

  tryStartControlledTackle(now, movement) {
    const player = this.controlledPlayer
    if (this.ballOwner === player) return false
    const target = this.ballOwner ?? this.closestOpponent(player)
    const direction = getCommittedTackleDirection(
      movement,
      player,
      player.facing,
      target,
      TACKLE_SETTINGS.minimumChallengerDirectionSpeed,
    )
    return startTackle(
      player.tackleState,
      now,
      TACKLE_SETTINGS,
      this.nextTackleAttemptId(),
      direction,
    )
  }

  updateAiTackleIntent(now) {
    const carrier = this.ballOwner
    if (!carrier || now < carrier.possessionProtectedUntil) return
    const defendingTeam = carrier.team === 'blue' ? 'red' : 'blue'
    const defendingGoal = GOALS[defendingTeam]
    const opportunity = getAiTackleOpportunity({
      carrier,
      defendingGoal,
      field: FIELD_BOUNDS,
      settings: TACKLE_SETTINGS,
    })
    if (!opportunity.eligible) return
    const defenders = defendingTeam === 'red' ? this.redPlayers : this.bluePlayers
    const primaryPresser = this.primaryPressers[defendingTeam]
    const anchorId = this.teamRoleStates[defendingTeam]?.anchorId
    const deepDefender = defenders.find((player) => player.id === anchorId)
    const deepAssignment = deepDefender
      ? this.teamAssignments[defendingTeam].get(deepDefender.id)
      : null
    const candidates = [
      primaryPresser,
      deepAssignment?.duty === 'deep-challenger' ? deepDefender : null,
    ].filter((player, index, list) => (
      player
      && player !== this.controlledPlayer
      && list.indexOf(player) === index
      && player.tackleState.phase === 'idle'
      && now >= player.tackleState.cooldownUntil
    ))
    const presser = candidates.sort((first, second) => (
      Math.hypot(first.x - carrier.x, first.y - carrier.y)
      - Math.hypot(second.x - carrier.x, second.y - carrier.y)
      || first.id.localeCompare(second.id)
    ))[0]
    if (!presser) return
    if (defenders.some((player) => (
      player !== presser
      && (
        player.tackleState.phase === 'startup'
        || player.tackleState.phase === 'active'
      )
    ))) return
    const distance = Math.hypot(presser.x - carrier.x, presser.y - carrier.y)
    if (distance > TACKLE_SETTINGS.aiTackleTriggerRadius) return
    this.aiDecisionSequence += 1
    if (!shouldAiStartTackle(this.aiDecisionSequence, {
      ...TACKLE_SETTINGS,
      aiAttemptProbability: opportunity.attemptProbability,
    })) {
      presser.tackleState.cooldownUntil = now + TACKLE_SETTINGS.aiTackleCooldown
      return
    }
    const direction = getCommittedTackleDirection(
      null,
      presser,
      presser.facing,
      carrier,
      TACKLE_SETTINGS.minimumChallengerDirectionSpeed,
    )
    if (startTackle(
      presser.tackleState,
      now,
      TACKLE_SETTINGS,
      this.nextTackleAttemptId(),
      direction,
    )) presser.tackleState.cooldownUntil = now + TACKLE_SETTINGS.aiTackleCooldown
  }

  resolveActiveTackles(now) {
    const carrier = this.ballOwner
    if (!carrier) return
    for (const challenger of this.getOpponents(carrier)) {
      if (challenger.tackleState.phase !== 'active') continue
      this.resolveTackleContact(challenger, carrier, now)
      if (!this.ballOwner || this.restartState) break
    }
  }

  resolveTackleContact(challenger, carrier, now) {
    const state = challenger.tackleState
    if (state.contactResolved) return
    const contactType = classifyTackleContact({
      challenger,
      carrier,
      ball: this.ball,
      settings: TACKLE_SETTINGS,
    })
    if (!contactType) return
    state.contactType = contactType
    const assessment = evaluateTackle({
      carrier,
      challenger,
      ball: this.ball,
      carrierFacing: carrier.facing,
      activeProgress: getTackleActiveProgress(state, now, TACKLE_SETTINGS),
      attemptId: state.attemptId,
      contactType,
      possessionProtected: now < carrier.possessionProtectedUntil,
      settings: TACKLE_SETTINGS,
    })
    if (!assessment.withinRadius) return
    if (assessment.outcome === 'foul') {
      this.applyFoul(challenger, carrier, now, assessment)
      return
    }
    finishTackle(state, now, TACKLE_SETTINGS)
    if (assessment.outcome === 'success') {
      this.knockBallLoose(challenger, carrier, now)
    }
  }

  applyFoul(challenger, carrier, now, assessment) {
    finishTackle(
      challenger.tackleState,
      now,
      TACKLE_SETTINGS,
      TACKLE_SETTINGS.foulStunDuration,
    )
    challenger.setVelocity(
      challenger.body.velocity.x * TACKLE_SETTINGS.foulMovementScale,
      challenger.body.velocity.y * TACKLE_SETTINGS.foulMovementScale,
    )
    const carded = this.recordFoul(challenger, assessment)
    if (!carded && this.shouldPlayAdvantage(carrier)) {
      carrier.possessionProtectedUntil = now
        + TACKLE_SETTINGS.foulPossessionProtectionDuration
      this.separatePlayerPair(
        challenger,
        carrier,
        TACKLE_SETTINGS.successfulChallengeSeparationDistance,
      )
      this.dribbleBall()
      this.showStatusMessage('ADVANTAGE', TACKLE_SETTINGS.advantageMessageDuration)
      return
    }
    this.beginQuickFreeKick(challenger, carrier, now)
  }

  recordFoul(challenger, assessment) {
    if (assessment.severityScore >= TACKLE_SETTINGS.seriousFoulSeverityThreshold) {
      challenger.seriousFouls += 1
    }
    const carded = assessment.severityScore
      >= TACKLE_SETTINGS.yellowCardSeverityThreshold
      || challenger.seriousFouls >= TACKLE_SETTINGS.repeatedSeriousFoulsForYellow
    if (!carded) return false
    challenger.yellowCards += 1
    challenger.seriousFouls = 0
    this.showYellowCard(challenger)
    return true
  }

  shouldPlayAdvantage(carrier) {
    const sign = carrier.team === 'blue' ? 1 : -1
    const forwardSpeed = carrier.body.velocity.x * sign
    const goalDistance = carrier.team === 'blue'
      ? FIELD_BOUNDS.x + FIELD_BOUNDS.width - carrier.x
      : carrier.x - FIELD_BOUNDS.x
    return forwardSpeed >= TACKLE_SETTINGS.advantageMinimumForwardSpeed
      && goalDistance <= TACKLE_SETTINGS.advantageMaximumGoalDistance
  }

  beginQuickFreeKick(challenger, carrier, now) {
    const teammates = carrier.team === 'blue'
      ? this.bluePlayers
      : this.redPlayers
    const opponents = carrier.team === 'blue'
      ? this.redPlayers
      : this.bluePlayers
    const plan = createFreeKickPlan({
      team: carrier.team,
      taker: carrier,
      teammates,
      opponents,
      foulLocation: { x: this.ball.x, y: this.ball.y },
      field: FIELD_BOUNDS,
      ballRadius: BALL_RADIUS,
      settings: FREE_KICK_SETTINGS,
      getRadius: getBodyRadius,
    })
    this.setBallOwner(carrier, now, false)
    this.initializeTeamRoles(now)
    this.allPlayers.forEach((player) => player.setVelocity(0, 0))
    this.ball.setVelocity(0, 0)
    const takerTarget = plan.teammateTargets.get(carrier.id)
    carrier.setPosition(takerTarget.x, takerTarget.y)
    this.ball.setPosition(plan.restartPoint.x, plan.restartPoint.y)
    carrier.facing.set(plan.fallbackAim.x, plan.fallbackAim.y)
    carrier.possessionProtectedUntil = now
      + TACKLE_SETTINGS.foulPossessionProtectionDuration
    if (carrier.team === 'blue') this.setControlledPlayer(carrier, now, true)
    this.restartState = {
      ...plan,
      phase: 'repositioning',
      eligibleActions: ['pass', 'shoot'],
      startedAt: now,
      initialPositions: new Map(this.players.map((player) => [
        player.id,
        { x: player.x, y: player.y },
      ])),
      readyAt: now + FREE_KICK_SETTINGS.restartTransitionDuration,
      aiRestartAt: now
        + FREE_KICK_SETTINGS.restartTransitionDuration
        + FREE_KICK_SETTINGS.aiRestartDelay,
      isReady: false,
    }
    this.updateActionStates(false)
    this.showStatusMessage('FOUL — FREE KICK')
  }

  updateQuickFreeKick(now, actions) {
    const state = this.restartState
    const taker = this.players.find((player) => player.id === state.takerId)
    const repositionProgress = clamp(
      (now - state.startedAt) / FREE_KICK_SETTINGS.restartTransitionDuration,
      0,
      1,
    )
    const easedReposition = 1 - Math.pow(1 - repositionProgress, 2)
    for (const player of this.players) {
      if (player === taker) {
        player.setVelocity(0, 0)
        continue
      }
      const target = state.teammateTargets.get(player.id)
        ?? state.opponentTargets.get(player.id)
      const start = state.initialPositions.get(player.id) ?? player
      if (target) {
        player.setPosition(
          Phaser.Math.Linear(start.x, target.x, easedReposition),
          Phaser.Math.Linear(start.y, target.y, easedReposition),
        )
      }
      player.setVelocity(0, 0)
    }
    this.goalkeepers.forEach((goalkeeper) => goalkeeper.setVelocity(0, 0))
    this.constrainPlayersInsideField()
    const takerTarget = state.teammateTargets.get(taker.id)
    taker.setPosition(takerTarget.x, takerTarget.y)
    this.ball.setVelocity(0, 0)
    this.ball.setPosition(state.restartPoint.x, state.restartPoint.y)
    this.updateRestartAim(taker)
    this.drawRestartAim()
    if (now < state.readyAt) {
      this.updateActionStates(false)
      return
    }
    if (!state.isReady) {
      state.isReady = true
      state.phase = 'ready'
      this.showStatusMessage(
        state.team === 'blue'
          ? 'PASS OR SHOOT TO RESTART'
          : 'CPU FREE KICK',
      )
    }
    this.updateActionStates(state.team === 'blue')
    if (state.team === 'blue') {
      if (actions.pass) this.executeBlueFreeKick(now, 'pass')
      else if (actions.shoot) this.executeBlueFreeKick(
        now,
        'shoot',
        actions.shootHoldDuration,
      )
    } else if (now >= state.aiRestartAt) {
      this.executeAiFreeKick(now, taker)
    }
  }

  updateRestartAim(taker) {
    const screenInput = this.controls.preciseMovement
    if (Math.hypot(screenInput.x, screenInput.y) <= 0.08) return
    const logicalInput = this.projection.screenDirectionToLogical(
      screenInput,
      taker.x,
      taker.y,
    )
    this.restartState.aimDirection = getLiveRestartAim(
      logicalInput,
      this.restartState.fallbackAim,
    )
    taker.facing.set(
      this.restartState.aimDirection.x,
      this.restartState.aimDirection.y,
    )
    taker.preciseDirection.copy(taker.facing)
  }

  drawRestartAim() {
    const state = this.restartState
    if (!state || !state.isReady) {
      this.restartAimGraphic.clear().setVisible(false)
      return
    }
    const start = this.projection.project(
      state.restartPoint.x,
      state.restartPoint.y,
    )
    const end = this.projection.project(
      state.restartPoint.x
        + state.aimDirection.x * FREE_KICK_SETTINGS.aimIndicatorLength,
      state.restartPoint.y
        + state.aimDirection.y * FREE_KICK_SETTINGS.aimIndicatorLength,
    )
    this.restartAimGraphic
      .clear()
      .lineStyle(3, 0xffef7b, 0.82)
      .lineBetween(start.x, start.y, end.x, end.y)
      .fillStyle(0xffef7b, 0.82)
      .fillCircle(end.x, end.y, 4)
      .setVisible(true)
  }

  executeBlueFreeKick(now, action, holdDuration = 0) {
    const taker = this.players.find((player) => player.id === this.restartState.takerId)
    const aim = { ...this.restartState.aimDirection }
    taker.facing.set(aim.x, aim.y)
    taker.preciseDirection.copy(taker.facing)
    this.restartState = null
    this.restartAimGraphic.clear().setVisible(false)
    this.clearStatusMessage()
    if (action === 'pass') this.passBall(now)
    else this.shootBall(now, holdDuration)
  }

  executeAiFreeKick(now, taker) {
    const teammates = taker.team === 'blue' ? this.bluePlayers : this.redPlayers
    const opponents = taker.team === 'blue' ? this.redPlayers : this.bluePlayers
    const targetGoal = taker.team === 'blue' ? GOALS.red : GOALS.blue
    const decision = chooseAiFreeKickAction({
      taker,
      targetGoal: {
        x: targetGoal.lineX,
        y: (targetGoal.top + targetGoal.bottom) / 2,
      },
      teammates,
      opponents,
      settings: FREE_KICK_SETTINGS,
    })
    this.restartState = null
    this.restartAimGraphic.clear().setVisible(false)
    this.clearStatusMessage()
    if (decision.action === 'pass') {
      const pass = selectAssistedPass({
        passer: taker,
        teammates,
        opponents,
        aimDirection: decision.direction,
        settings: TEAM_SETTINGS,
        field: FIELD_BOUNDS,
      })
      this.releaseBall(taker, pass.direction, TEAM_SETTINGS.passSpeed, now)
      this.startPassTracking(taker, pass, now)
    } else {
      this.launchPowerShot(taker, decision.direction, now)
    }
  }

  knockBallLoose(challenger, carrier, now) {
    const rawDirection = getTacklePopDirection(
      challenger.tackleState.slideDirection,
      challenger,
      carrier,
      challenger.facing,
      TACKLE_SETTINGS.minimumChallengerDirectionSpeed,
    )
    this.clearPossession()
    this.releaseRecovery = null
    this.separatePlayerPair(
      challenger,
      carrier,
      TACKLE_SETTINGS.successfulChallengeSeparationDistance,
    )
    const collisionPoint = {
      x: (challenger.x + carrier.x) / 2,
      y: (challenger.y + carrier.y) / 2,
    }
    const inGoal = collisionPoint.y - BALL_RADIUS >= GOALS.red.top
      && collisionPoint.y + BALL_RADIUS <= GOALS.red.bottom
    let popField = FIELD_BOUNDS
    if (inGoal && rawDirection.x > 0) {
      popField = {
        ...FIELD_BOUNDS,
        width: FIELD_BOUNDS.width + GOALS.red.depth,
      }
    } else if (inGoal && rawDirection.x < 0) {
      popField = {
        ...FIELD_BOUNDS,
        x: FIELD_BOUNDS.x - GOALS.blue.depth,
        width: FIELD_BOUNDS.width + GOALS.blue.depth,
      }
    }
    const direction = getWallSafeDirection(
      collisionPoint,
      rawDirection,
      popField,
      BALL_RADIUS + 1,
      TACKLE_SETTINGS.ballPlacementDistance + getBodyRadius(carrier) + BALL_RADIUS,
      TACKLE_SETTINGS.wallInwardBiasStrength,
    )
    const desired = getTackleBallPlacement(
      challenger,
      carrier,
      collisionPoint,
      direction,
      TACKLE_SETTINGS.ballPlacementDistance,
      BALL_RADIUS,
    )
    const position = findSafeBallPosition(
      desired,
      direction,
      this.allPlayers,
      popField,
      BALL_RADIUS,
    )
    this.ball.setPosition(position.x, position.y)
    this.ball.setVelocity(
      direction.x * TACKLE_SETTINGS.ballPopSpeed,
      direction.y * TACKLE_SETTINGS.ballPopSpeed,
    )
    this.lastTacklePopDirection = direction
    this.neutralRecoveryUntil = now + TACKLE_SETTINGS.looseBallRecoveryDelay
    this.possessionAvailableAt = this.neutralRecoveryUntil
  }

  getOpponents(player) {
    return player.team === 'blue' ? this.redPlayers : this.bluePlayers
  }

  closestOpponent(player) {
    return [...this.getOpponents(player)].sort((first, second) => (
      Math.hypot(first.x - player.x, first.y - player.y)
      - Math.hypot(second.x - player.x, second.y - player.y)
      || first.id.localeCompare(second.id)
    ))[0]
  }

  constrainPlayersInsideField() {
    for (const player of this.players) {
      const position = clampPointInsideField(
        player,
        FIELD_BOUNDS,
        getBodyRadius(player),
      )
      player.setPosition(position.x, position.y)
    }
  }

  constrainOffBallAttackersAheadOfGoalkeeper() {
    if (!this.ballOwner) return
    const attackingTeam = this.ballOwner.team
    const goalkeeper = this.goalkeepers.find((candidate) => (
      candidate.team !== attackingTeam
    ))
    if (!goalkeeper) return
    const attackSign = attackingTeam === 'blue' ? 1 : -1
    const legalX = goalkeeper.x
      - attackSign * ATTACKER_POSITIONING_SETTINGS.goalkeeperLineSafetyBuffer
    const teammates = attackingTeam === 'blue' ? this.bluePlayers : this.redPlayers
    for (const player of teammates) {
      if (player === this.ballOwner || player === this.controlledPlayer) continue
      const beyondGoalkeeper = attackingTeam === 'blue'
        ? player.x > legalX
        : player.x < legalX
      if (!beyondGoalkeeper) continue
      player.x = legalX
      player.body.velocity.x = Math.min(
        Math.abs(player.body.velocity.x)
          * ATTACKER_POSITIONING_SETTINGS.hardCorrectionStrength,
        DEFENDER_SPEED,
      ) * -attackSign
    }
  }

  separateAllPlayers(distance) {
    for (let first = 0; first < this.allPlayers.length; first += 1) {
      for (let second = first + 1; second < this.allPlayers.length; second += 1) {
        const firstPlayer = this.allPlayers[first]
        const secondPlayer = this.allPlayers[second]
        const separation = firstPlayer.isGoalkeeper || secondPlayer.isGoalkeeper
          ? GOALKEEPER_SETTINGS.separationDistance
          : distance
        this.separatePlayerPair(firstPlayer, secondPlayer, separation)
      }
    }
  }

  separatePlayerPair(first, second, distance) {
    const resolution = resolveWallAwarePlayerSeparation(
      first,
      second,
      FIELD_BOUNDS,
      distance,
      TACKLE_SETTINGS.wallDetectionDistance,
      TACKLE_SETTINGS.wallSeparationInwardShift,
    )
    first.setPosition(resolution.first.x, resolution.first.y)
    second.setPosition(resolution.second.x, resolution.second.y)
    if (resolution.wall) {
      this.lastWallContact = {
        ...resolution.wall,
        point: {
          x: (first.x + second.x) / 2,
          y: (first.y + second.y) / 2,
        },
      }
    }
    if (!resolution.separated) return
    const removeClosingVelocity = (entity, sign) => {
      const closing = (
        entity.body.velocity.x * resolution.normal.x
        + entity.body.velocity.y * resolution.normal.y
      ) * sign
      if (closing <= 0) return
      entity.setVelocity(
        entity.body.velocity.x - resolution.normal.x * closing * sign,
        entity.body.velocity.y - resolution.normal.y * closing * sign,
      )
    }
    removeClosingVelocity(first, 1)
    removeClosingVelocity(second, -1)
  }

  checkBallState() {
    const rebounded = this.fieldRules.bounceOffWalls(this.ball)
    if (rebounded && this.releaseRecovery) this.releaseRecovery.hasRebounded = true
    const scoringTeam = this.fieldRules.getScoringTeam(this.ball)
    if (scoringTeam) {
      this.handleGoal(scoringTeam)
      return
    }
    if (this.fieldRules.isOutOfBounds(this.ball)) this.resetLooseBall()
  }

  handleGoal(scoringTeam) {
    this.score[scoringTeam] += 1
    this.scoreText.setText(
      `BLUE  ${this.score.blue}  -  ${this.score.red}  RED`,
    )
    this.goalText.setVisible(true)
    this.isResetting = true
    this.clearPossession()
    this.allPlayers.forEach((player) => player.setVelocity(0, 0))
    this.ball.setVelocity(0, 0)
    this.physics.pause()
    this.time.delayedCall(1000, () => {
      this.resetPositions()
      this.goalText.setVisible(false)
      this.physics.resume()
      this.isResetting = false
    })
  }

  resetPositions() {
    this.clearTransientMatchState()
    for (const player of this.players) {
      const position = TEAM_START_POSITIONS[player.team]
        .find((candidate) => candidate.id === player.id)
      player.resetForKickoff(position)
      if (player.team === 'red') {
        player.tackleState.cooldownUntil = this.time.now
          + TACKLE_SETTINGS.aiTackleCooldown
      }
    }
    for (const goalkeeper of this.goalkeepers) {
      goalkeeper.resetForKickoff(GOALKEEPER_START_POSITIONS[goalkeeper.team])
    }
    this.ball.setPosition(START_POSITIONS.ball.x, START_POSITIONS.ball.y)
    this.ball.setVelocity(0, 0)
    this.ball.ground()
    this.setControlledPlayer(this.bluePlayers[0], this.time.now, true)
    this.initializeTeamRoles(this.time.now)
    this.possessionAvailableAt = this.time.now + 300
    this.syncWorldVisuals()
    this.cameraController.snapTo(this.ball, this.controlledPlayer)
  }

  resetLooseBall() {
    this.clearTransientMatchState()
    this.ball.setPosition(START_POSITIONS.ball.x, START_POSITIONS.ball.y)
    this.ball.setVelocity(0, 0)
    this.ball.ground()
    this.possessionAvailableAt = this.time.now + 300
    this.syncWorldVisuals()
    this.cameraController.snapTo(this.ball, this.controlledPlayer)
  }

  clearTransientMatchState() {
    this.clearPossession()
    if (this.goalkeeperPossession) {
      this.goalkeeperPossession.goalkeeper.hasPossession = false
    }
    this.goalkeeperPossession = null
    this.goalkeepers.forEach((goalkeeper) => { goalkeeper.hasPossession = false })
    this.goalkeeperDebug = { blue: null, red: null }
    this.restartState = null
    this.restartAimGraphic?.clear().setVisible(false)
    this.possessionTrap = null
    this.neutralRecoveryUntil = 0
    this.looseBallSince = 0
    this.releaseRecovery = null
    this.passDebug = null
    this.activePass = null
    this.activeCross = null
    this.activeReception = null
    this.powerShotState = null
    this.automaticFinishState = null
    this.crossDebug = null
    this.crossEligible = false
    this.crossEligibilityCarrierId = null
    this.aiPassCooldownUntil = 0
    this.switchScores = {}
    this.presserStates = { blue: null, red: null }
    this.primaryPressers = { blue: null, red: null }
    this.lastTacklePopDirection = null
    this.manualControlPriorityUntil = 0
    this.manualSwitchCooldownUntil = 0
    this.manualSwitchCycle = 0
    this.manualSwitchDebug = null
    this.ordinaryChallengePairCooldowns.clear()
    this.ordinaryPressurePairs.clear()
    this.ordinaryChallengeDebug = null
    this.clearStatusMessage()
  }

  showStatusMessage(text, duration = null) {
    this.statusMessageCall?.remove(false)
    this.statusText.setText(text).setVisible(true)
    if (duration === null) return
    this.statusMessageCall = this.time.delayedCall(duration, () => {
      this.statusText.setVisible(false)
      this.statusMessageCall = null
    })
  }

  clearStatusMessage() {
    this.statusMessageCall?.remove(false)
    this.statusMessageCall = null
    this.statusText.setVisible(false)
  }

  showYellowCard(player) {
    this.yellowCardCall?.remove(false)
    this.yellowCardText.setText(
      `YELLOW CARD — ${player.id.toUpperCase()} (${player.yellowCards})`,
    )
    this.yellowCardGraphic.setVisible(true)
    this.yellowCardText.setVisible(true)
    this.yellowCardCall = this.time.delayedCall(
      TACKLE_SETTINGS.yellowCardMessageDuration,
      () => {
        this.yellowCardGraphic.setVisible(false)
        this.yellowCardText.setVisible(false)
        this.yellowCardCall = null
      },
    )
  }

  syncGameplayPresentation(delta) {
    this.syncWorldVisuals()
    this.arenaRenderer.updateNearCageFade(this.controlledPlayer, this.ball)
    this.cameraController.update(this.ball, this.controlledPlayer, delta)
  }

  syncWorldVisuals() {
    if (!this.presentationProfile) return
    const visuals = this.presentationProfile.visuals
    this.players.forEach((player) => (
      player.syncVisual(this.projection, visuals, TACKLE_SETTINGS)
    ))
    this.goalkeepers.forEach((goalkeeper) => (
      goalkeeper.syncVisual(this.projection, visuals)
    ))
    this.ball.syncVisual(this.projection, visuals, CROSS_SETTINGS)
  }

  updateDebugDisplay() {
    const defender = this.primaryPressers.red ?? this.redPlayers[0]
    this.tackleDebugRenderer.update({
      field: FIELD_BOUNDS,
      player: this.controlledPlayer,
      defender,
      ball: this.ball,
      playerTackle: this.controlledPlayer.tackleState,
      defenderTackle: defender.tackleState,
      challengeRadius: TACKLE_SETTINGS.tackleRange,
      wallContact: this.lastWallContact,
      popDirection: this.lastTacklePopDirection,
    })
    this.teamDebugRenderer.update({
      players: this.players,
      controlledPlayer: this.controlledPlayer,
      assignments: this.teamAssignments,
      primaryPressers: this.primaryPressers,
      switchScores: this.switchScores,
      passDebug: this.passDebug,
      roleStates: this.teamRoleStates,
      activePass: this.activePass,
      goalkeepers: this.goalkeepers,
      goalkeeperDebug: this.goalkeeperDebug,
      ordinaryChallengeDebug: this.ordinaryChallengeDebug,
      ordinaryChallengeSettings: ORDINARY_CHALLENGE_SETTINGS,
      deepDefenderDebug: this.deepDefenderDebug,
      restartState: this.restartState,
      ball: this.ball,
      crossDebug: this.crossDebug,
      crossSettings: CROSS_SETTINGS,
      manualSwitchDebug: this.manualSwitchDebug,
      field: FIELD_BOUNDS,
      goals: GOALS,
      goalkeeperSettings: GOALKEEPER_SETTINGS,
      attackerSettings: ATTACKER_POSITIONING_SETTINGS,
    })
  }

  getSerializableMatchState() {
    return {
      players: this.players.map((player) => player.serialize()),
      goalkeepers: this.goalkeepers.map((goalkeeper) => goalkeeper.serialize()),
      ball: {
        x: this.ball.x,
        y: this.ball.y,
        z: this.ball.z,
        velocity: {
          x: this.ball.body.velocity.x,
          y: this.ball.body.velocity.y,
        },
        verticalVelocity: this.ball.verticalVelocity,
        airborne: this.ball.airborne,
        landingState: this.ball.landingState,
        flightType: this.ball.flightType,
        targetId: this.ball.targetId,
        predictedLandingPoint: this.ball.predictedLandingPoint
          ? { ...this.ball.predictedLandingPoint }
          : null,
      },
      possessionPlayerId: this.ballOwner?.id ?? null,
      goalkeeperPossession: this.goalkeeperPossession ? {
        goalkeeperId: this.goalkeeperPossession.goalkeeper.id,
        collectedAt: this.goalkeeperPossession.collectedAt,
        releaseAt: this.goalkeeperPossession.releaseAt,
      } : null,
      controlledPlayerId: this.controlledPlayer?.id ?? null,
      manualSwitch: {
        controlledPlayerId: this.controlledPlayer?.id ?? null,
        priorityUntil: this.manualControlPriorityUntil,
        priorityTimeRemaining: Math.max(
          this.manualControlPriorityUntil - this.time.now,
          0,
        ),
        cooldownUntil: this.manualSwitchCooldownUntil,
      },
      assistedPassTargetId: this.passDebug?.targetId ?? null,
      passSteering: this.activePass ? {
        team: this.activePass.team,
        passerId: this.activePass.passerId,
        targetId: this.activePass.targetId,
        startedAt: this.activePass.startedAt,
        steeringUntil: this.activePass.steeringUntil,
        targetPoint: { ...this.activePass.targetPoint },
        origin: { ...this.activePass.origin },
        initialDistance: this.activePass.initialDistance,
      } : null,
      receiverCommitment: this.activeReception ? {
        ...this.activeReception,
        targetPoint: { ...this.activeReception.targetPoint },
      } : null,
      cross: this.activeCross ? {
        team: this.activeCross.team,
        targetId: this.activeCross.targetId,
        landingPoint: { ...this.activeCross.landingPoint },
        startedAt: this.activeCross.startedAt,
        steeringUntil: this.activeCross.steeringUntil,
        holdDuration: this.activeCross.holdDuration,
      } : null,
      crossChargeDuration: this.controls?.getPassHoldDuration?.() ?? 0,
      actionCharge: (() => {
        const charge = this.controls?.getActiveChargeState?.()
        if (!charge) return null
        return {
          heldAction: charge.action,
          startedAt: this.time.now - charge.duration,
          duration: charge.duration,
          amount: clamp(charge.duration / Math.max(charge.maximum, 1), 0, 1),
          maximumReached: charge.duration >= charge.maximum,
          liveAim: { ...this.getCurrentAimDirection() },
        }
      })(),
      defensiveAssignments: Object.fromEntries(
        ['blue', 'red'].map((team) => [
          team,
          Object.fromEntries([...this.teamAssignments[team]].map(([id, assignment]) => [
            id,
            {
              role: assignment.role,
              duty: assignment.duty,
              target: { ...assignment.target },
            },
          ])),
        ]),
      ),
      looseBall: {
        startedAt: this.looseBallSince,
        recovererIds: Object.fromEntries(['blue', 'red'].map((team) => [
          team,
          this.primaryPressers[team]?.id ?? null,
        ])),
      },
      automaticFinish: this.automaticFinishState
        ? { ...this.automaticFinishState }
        : null,
      powerShot: this.powerShotState ? {
        ...this.powerShotState,
        direction: { ...this.powerShotState.direction },
      } : null,
      teamRoles: {
        blue: { ...this.teamRoleStates.blue },
        red: { ...this.teamRoleStates.red },
      },
      score: this.score,
      freeKick: this.restartState ? {
        foulLocation: { ...this.restartState.foulLocation },
        restartLocation: { ...this.restartState.restartPoint },
        takerId: this.restartState.takerId,
        aimDirection: { ...this.restartState.aimDirection },
        eligibleActions: [...this.restartState.eligibleActions],
        teammateTargets: Object.fromEntries(this.restartState.teammateTargets),
        opponentTargets: Object.fromEntries(this.restartState.opponentTargets),
        opponentExclusionDistance: this.restartState.opponentExclusionDistance,
        phase: this.restartState.phase,
        startedAt: this.restartState.startedAt,
        readyAt: this.restartState.readyAt,
        aiRestartAt: this.restartState.aiRestartAt,
      } : null,
      decisionState: {
        tackleSequence: this.tackleSequence,
        ordinaryChallengeSequence: this.ordinaryChallengeSequence,
        ordinaryChallengePairCooldowns: Object.fromEntries(
          this.ordinaryChallengePairCooldowns,
        ),
        ordinaryPressurePairs: Object.fromEntries(
          [...this.ordinaryPressurePairs].map(([key, pressure]) => [key, {
            challengerId: pressure.challengerId,
            carrierId: pressure.carrierId,
            engagedSince: pressure.engagedSince,
            lastValidAt: pressure.lastValidAt,
            accumulatedPressure: pressure.accumulatedPressure,
            pressureQuality: pressure.pressureQuality,
            decayStartedAt: pressure.decayStartedAt,
          }]),
        ),
        aiTackleSequence: this.aiDecisionSequence,
        aiPassSequence: this.aiPassSequence,
        aiPassCooldownUntil: this.aiPassCooldownUntil,
        aiBurstSequence: this.aiBurstSequence,
        manualControlPriorityUntil: this.manualControlPriorityUntil,
        manualSwitchCooldownUntil: this.manualSwitchCooldownUntil,
      },
      phase: this.isResetting
        ? 'goal-reset'
        : this.restartState
          ? 'free-kick'
          : this.goalkeeperPossession
            ? 'goalkeeper-possession'
            : 'play',
    }
  }

  applyResponsivePresentation(metrics, profile, logicalSize) {
    this.presentationProfile = profile
    const isMobile = profile.key === 'mobileLandscape'
    const canvasBounds = this.game.canvas.getBoundingClientRect()
    const canvasScale = canvasBounds.height > 0
      ? canvasBounds.height / logicalSize.height
      : 1
    this.cameraController.setPresentation({
      ...profile.camera,
      controlledPlayerVisualScale: profile.visuals.playerScale,
    })
    this.controls.applyPresentation(profile.controls, {
      safeAreaPadding: profile.safeAreaPadding,
      safeAreaInsetLeft: metrics.safeAreaInsets.left / canvasScale,
      safeAreaInsetRight: metrics.safeAreaInsets.right / canvasScale,
      safeAreaInsetBottom: metrics.safeAreaInsets.bottom / canvasScale,
      logicalWidth: logicalSize.width,
      logicalHeight: logicalSize.height,
      visibleLogicalBottom: this.getVisibleLogicalBottom(logicalSize.height),
    })
    this.instructionsText.setVisible(!isMobile)
  }

  getVisibleLogicalBottom(logicalHeight = GAME_HEIGHT) {
    const canvasBounds = this.game.canvas.getBoundingClientRect()
    const appBounds = this.game.canvas.parentElement.getBoundingClientRect()
    if (canvasBounds.height <= 0) return GAME_HEIGHT
    const visibleBottom = Math.min(canvasBounds.bottom, appBounds.bottom)
    return logicalHeight * Math.min(
      Math.max(0, visibleBottom - canvasBounds.top) / canvasBounds.height,
      1,
    )
  }

  setupHudCamera() {
    const hudObjects = [
      this.titleText,
      this.scoreText,
      ...this.chargeHud.getGameObjects(),
      this.goalText,
      this.statusText,
      this.yellowCardGraphic,
      this.yellowCardText,
      this.instructionsText,
      ...this.controls.getHudObjects(),
    ]
    const hudSet = new Set(hudObjects)
    const worldObjects = this.children.list.filter((object) => !hudSet.has(object))
    this.cameras.main.ignore(hudObjects)
    this.hudCamera = this.cameras.add(0, 0, GAME_WIDTH, GAME_HEIGHT, false, 'hud')
    this.hudCamera.ignore(worldObjects)
  }

  handleViewportResize() {
    if (this.isRefreshingLayout) return
    this.isRefreshingLayout = true
    try {
      let metrics = getPresentationMetrics(this)
      let profile = resolvePresentationProfile(metrics)
      const logicalSize = getResponsiveGameSize(metrics, profile)
      const currentSize = this.scale.gameSize
      if (currentSize.width !== logicalSize.width || currentSize.height !== logicalSize.height) {
        this.scale.setGameSize(logicalSize.width, logicalSize.height)
        metrics = getPresentationMetrics(this)
        profile = resolvePresentationProfile(metrics)
      }
      this.cameras.main.setViewport(0, 0, logicalSize.width, logicalSize.height)
      this.hudCamera.setViewport(0, 0, logicalSize.width, logicalSize.height)
      this.layoutHud(logicalSize.width)
      this.applyResponsivePresentation(metrics, profile, logicalSize)
      this.cameraController.refresh(this.ball, this.controlledPlayer)
      this.syncWorldVisuals()
    } finally {
      this.isRefreshingLayout = false
    }
  }

  layoutHud(logicalWidth) {
    const centerX = logicalWidth / 2
    this.scoreText.setX(centerX)
    this.chargeHud.setCenterX(centerX)
    this.goalText.setX(centerX)
    this.statusText.setX(centerX)
    this.yellowCardGraphic.setX(centerX)
    this.yellowCardText.setX(centerX)
    this.instructionsText.setX(centerX)
  }

  createTextures() {
    const playerGraphics = this.make.graphics({ add: false })
    playerGraphics.fillStyle(0xffffff)
    playerGraphics.fillCircle(16, 16, 14)
    playerGraphics.generateTexture('player', 32, 32)
    playerGraphics.destroy()
    const ballGraphics = this.make.graphics({ add: false })
    ballGraphics.fillStyle(0xffffff)
    ballGraphics.fillCircle(8, 8, 7)
    ballGraphics.generateTexture('ball', 16, 16)
    ballGraphics.destroy()
  }
}
