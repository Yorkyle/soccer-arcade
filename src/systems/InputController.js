import Phaser from 'phaser'
import { VirtualJoystick } from './VirtualJoystick.js'
import { ContextActionButton } from './ContextActionButton.js'
import { getNearestAnimationDirection, resolveMovement } from './inputMath.js'
import {
  ACTION_CONTROL_SETTINGS,
  MOBILE_CONTROLS,
} from '../data/gameConfig.js'

export class InputController {
  constructor(scene) {
    this.scene = scene
    this.cursors = scene.input.keyboard.createCursorKeys()
    this.keys = scene.input.keyboard.addKeys('W,A,S,D,SPACE,SHIFT,X,Z,V')
    this.joystick = new VirtualJoystick(
      scene,
      MOBILE_CONTROLS.joystickX,
      MOBILE_CONTROLS.y,
    )
    const radius = ACTION_CONTROL_SETTINGS.layout.actionButtonDiameter / 2
    const hitRadius = radius
      * ACTION_CONTROL_SETTINGS.layout.touchRegionExpansion
    const buttonOptions = {
      radius,
      hitRadius,
      prominent: true,
      debounceDuration: ACTION_CONTROL_SETTINGS.input.buttonPressDebounce,
    }
    this.lowerLeftButton = new ContextActionButton(scene, 0, 0, buttonOptions)
    this.upperRightButton = new ContextActionButton(scene, 0, 0, buttonOptions)
    this.preciseMovement = new Phaser.Math.Vector2()
    this.animationDirection = null
    this.context = null
    this.passKeyPressedAt = null
    this.shootKeyPressedAt = null

    this.cancelHeldInputs = () => this.cancelPresses()
    window.addEventListener('blur', this.cancelHeldInputs)
    document.addEventListener('visibilitychange', this.cancelHeldInputs)
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('blur', this.cancelHeldInputs)
      document.removeEventListener('visibilitychange', this.cancelHeldInputs)
      this.cancelPresses()
    })
  }

  getMovement() {
    const x = Number(this.cursors.right.isDown || this.keys.D.isDown)
      - Number(this.cursors.left.isDown || this.keys.A.isDown)
    const y = Number(this.cursors.down.isDown || this.keys.S.isDown)
      - Number(this.cursors.up.isDown || this.keys.W.isDown)
    const touchDirection = this.joystick.getDirection()
    const movement = resolveMovement(x, y, touchDirection.x, touchDirection.y)
    this.preciseMovement.set(movement.x, movement.y)
    this.animationDirection = getNearestAnimationDirection(movement)
    return this.preciseMovement.clone()
  }

  consumeActions() {
    const now = this.scene.time.now
    const passContext = this.context === 'offense' || this.context === 'free-kick'
    const shootContext = passContext
    const defensiveContext = this.context === 'defense' || this.context === 'loose'
    const actions = {
      pass: false,
      passHoldDuration: 0,
      shoot: false,
      shootHoldDuration: 0,
      tackle: defensiveContext && (
        Phaser.Input.Keyboard.JustDown(this.keys.SHIFT)
        || Phaser.Input.Keyboard.JustDown(this.keys.X)
      ),
      switch: defensiveContext && Phaser.Input.Keyboard.JustDown(this.keys.V),
    }

    if (passContext && Phaser.Input.Keyboard.JustDown(this.keys.Z)) {
      this.passKeyPressedAt = now
    }
    if (passContext && Phaser.Input.Keyboard.JustUp(this.keys.Z)) {
      actions.pass = true
      actions.passHoldDuration = this.getKeyboardHoldDuration(
        this.passKeyPressedAt,
        ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
        now,
      )
      this.passKeyPressedAt = null
    } else if (!passContext) {
      this.passKeyPressedAt = null
    }

    if (shootContext && Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) {
      this.shootKeyPressedAt = now
    }
    if (shootContext && Phaser.Input.Keyboard.JustUp(this.keys.SPACE)) {
      actions.shoot = true
      actions.shootHoldDuration = this.getKeyboardHoldDuration(
        this.shootKeyPressedAt,
        ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
        now,
      )
      this.shootKeyPressedAt = null
    } else if (!shootContext) {
      this.shootKeyPressedAt = null
    }

    if (passContext) {
      const passRelease = this.lowerLeftButton.consumeRelease()
      if (passRelease) {
        actions.pass = true
        actions.passHoldDuration = Math.min(
          passRelease.duration,
          ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
        )
      }
      const shootRelease = this.upperRightButton.consumeRelease()
      if (shootRelease) {
        actions.shoot = true
        actions.shootHoldDuration = Math.min(
          shootRelease.duration,
          ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
        )
      }
    } else {
      const lowerAction = this.lowerLeftButton.consumePress()
      const upperAction = this.upperRightButton.consumePress()
      if (lowerAction) actions[lowerAction.toLowerCase()] = true
      if (upperAction) actions[upperAction.toLowerCase()] = true
      this.lowerLeftButton.consumeRelease()
      this.upperRightButton.consumeRelease()
    }

    const timeout = ACTION_CONTROL_SETTINGS.input.pointerCancellationTimeout
    this.lowerLeftButton.cancelExpiredPress(now, timeout)
    this.upperRightButton.cancelExpiredPress(now, timeout)
    return actions
  }

  getKeyboardHoldDuration(startedAt, maximum, now) {
    return startedAt === null ? 0 : Math.min(Math.max(now - startedAt, 0), maximum)
  }

  setActionContext(context, layout) {
    if (this.context !== null && this.context !== context) this.cancelPresses()
    this.context = context
    this.lowerLeftButton.configure(layout.lowerLeft)
    this.upperRightButton.configure(layout.upperRight)
  }

  getPassHoldDuration() {
    const now = this.scene.time.now
    return Math.max(
      this.getKeyboardHoldDuration(
        this.passKeyPressedAt,
        ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
        now,
      ),
      Math.min(
        this.lowerLeftButton.getHoldDuration(now),
        ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
      ),
    )
  }

  getShootHoldDuration() {
    const now = this.scene.time.now
    return Math.max(
      this.getKeyboardHoldDuration(
        this.shootKeyPressedAt,
        ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
        now,
      ),
      Math.min(
        this.upperRightButton.getHoldDuration(now),
        ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
      ),
    )
  }

  getActiveChargeState() {
    const passHeld = this.passKeyPressedAt !== null
      || this.lowerLeftButton.pointerId !== null
    const shootHeld = this.shootKeyPressedAt !== null
      || this.upperRightButton.pointerId !== null
    if (!passHeld && !shootHeld) return null
    const passDuration = passHeld ? this.getPassHoldDuration() : -1
    const shootDuration = shootHeld ? this.getShootHoldDuration() : -1
    if (shootDuration > passDuration) {
      return {
        action: 'shoot',
        duration: shootDuration,
        threshold: ACTION_CONTROL_SETTINGS.shoot.powerShotThreshold,
        maximum: ACTION_CONTROL_SETTINGS.shoot.maximumChargeDuration,
      }
    }
    return {
      action: 'pass',
      duration: passDuration,
      threshold: ACTION_CONTROL_SETTINGS.pass.crossHoldThreshold,
      maximum: ACTION_CONTROL_SETTINGS.pass.maximumCrossHoldDuration,
    }
  }

  cancelPresses() {
    this.passKeyPressedAt = null
    this.shootKeyPressedAt = null
    this.lowerLeftButton.cancelPress()
    this.upperRightButton.cancelPress()
  }

  applyPresentation(controls, layout) {
    const settings = ACTION_CONTROL_SETTINGS.layout
    const diameter = Math.min(
      Math.max(
        settings.actionButtonDiameter,
        settings.minimumActionButtonDiameter,
      ),
      settings.maximumActionButtonDiameter,
    )
    const radius = diameter / 2
    const hitRadius = radius * settings.touchRegionExpansion
    this.lowerLeftButton.setRadius(radius, hitRadius)
    this.upperRightButton.setRadius(radius, hitRadius)
    const safePadding = Math.max(
      settings.buttonSafeAreaPadding,
      layout.safeAreaPadding,
    )
    const leftPadding = safePadding + layout.safeAreaInsetLeft
    const rightPadding = safePadding + layout.safeAreaInsetRight
    const bottomPadding = safePadding + layout.safeAreaInsetBottom
    const joystickX = Math.max(
      controls.joystickX,
      this.joystick.hitRadius + leftPadding,
    )
    const upperX = layout.logicalWidth
      - hitRadius
      - settings.upperRightButtonRightInset
      - rightPadding
    let horizontalOffset = settings.lowerLeftHorizontalOffset
    let verticalOffset = settings.lowerLeftVerticalOffset
    const requiredCenterDistance = hitRadius * 2
      + settings.minimumButtonSeparation
    const configuredDistance = Math.hypot(horizontalOffset, verticalOffset)
    if (configuredDistance < requiredCenterDistance) {
      const scale = requiredCenterDistance / Math.max(configuredDistance, 1)
      horizontalOffset *= scale
      verticalOffset *= scale
    }
    const visibleBottom = controls.constrainToVisibleViewport
      ? layout.visibleLogicalBottom
      : layout.logicalHeight
    let upperY = visibleBottom
      - hitRadius
      - settings.upperRightButtonBottomInset
      - bottomPadding
    let lowerY = upperY + verticalOffset
    const maximumLowerY = visibleBottom - hitRadius - bottomPadding
    if (lowerY > maximumLowerY) {
      const correction = lowerY - maximumLowerY
      upperY -= correction
      lowerY -= correction
    }
    const lowerX = upperX - horizontalOffset
    const joystickY = controls.constrainToVisibleViewport
      ? Math.min(
        controls.y,
        layout.visibleLogicalBottom
          - this.joystick.hitRadius
          - bottomPadding,
      )
      : controls.y

    this.joystick.setPosition(joystickX, joystickY)
    this.lowerLeftButton.setPosition(lowerX, lowerY)
    this.upperRightButton.setPosition(upperX, upperY)
  }

  getHudObjects() {
    return [
      ...this.joystick.getGameObjects(),
      ...this.lowerLeftButton.getGameObjects(),
      ...this.upperRightButton.getGameObjects(),
    ]
  }

  getAnimationDirection() {
    return this.animationDirection
  }
}
