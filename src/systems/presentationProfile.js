import {
  GAME_HEIGHT,
  GAME_WIDTH,
  RESPONSIVE_PRESENTATION,
} from '../data/gameConfig.js'

const clamp = (value, minimum, maximum) => Math.min(
  Math.max(value, minimum),
  maximum,
)

export function resolvePresentationProfile(
  metrics,
  settings = RESPONSIVE_PRESENTATION,
) {
  const {
    viewportWidth,
    viewportHeight,
    renderedWidth,
    renderedHeight,
    hasTouch,
  } = metrics
  const aspectRatio = viewportHeight > 0
    ? viewportWidth / viewportHeight
    : 0
  const isTouchLandscape = hasTouch
    && aspectRatio >= settings.detection.minimumLandscapeAspectRatio
    && viewportWidth <= settings.detection.maximumTouchLandscapeWidth
    && viewportHeight <= settings.detection.maximumTouchLandscapeHeight
    && renderedWidth > renderedHeight

  return isTouchLandscape
    ? { key: 'mobileLandscape', ...settings.mobileLandscape }
    : { key: 'desktop', ...settings.desktop }
}

export function getResponsiveGameSize(metrics, profile) {
  if (profile.key !== 'mobileLandscape') {
    return { width: GAME_WIDTH, height: GAME_HEIGHT }
  }

  const aspectRatio = metrics.viewportHeight > 0
    ? metrics.viewportWidth / metrics.viewportHeight
    : GAME_WIDTH / GAME_HEIGHT
  const gameSize = profile.gameSize

  return {
    width: clamp(
      Math.round(gameSize.logicalHeight * aspectRatio),
      gameSize.minimumLogicalWidth,
      gameSize.maximumLogicalWidth,
    ),
    height: gameSize.logicalHeight,
  }
}

export function getPresentationMetrics(scene) {
  const visualViewport = window.visualViewport
  const canvasBounds = scene.game.canvas.getBoundingClientRect()
  const rootStyles = getComputedStyle(document.documentElement)
  const firstPositive = (...values) => values.find(
    (value) => Number.isFinite(value) && value > 0,
  )
  const viewportWidth = firstPositive(
    visualViewport?.width,
    document.documentElement.clientWidth,
    window.innerWidth,
  )
  const viewportHeight = firstPositive(
    visualViewport?.height,
    document.documentElement.clientHeight,
    window.innerHeight,
  )

  return {
    viewportWidth,
    viewportHeight,
    renderedWidth: canvasBounds.width || viewportWidth,
    renderedHeight: canvasBounds.height || viewportHeight,
    safeAreaInsets: {
      left: Number.parseFloat(rootStyles.getPropertyValue('--safe-area-left')) || 0,
      right: Number.parseFloat(rootStyles.getPropertyValue('--safe-area-right')) || 0,
      bottom: Number.parseFloat(rootStyles.getPropertyValue('--safe-area-bottom')) || 0,
    },
    hasTouch: navigator.maxTouchPoints > 0
      || 'ontouchstart' in window
      || window.matchMedia('(pointer: coarse)').matches
      || window.matchMedia('(any-pointer: coarse)').matches,
  }
}
