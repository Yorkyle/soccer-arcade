export class FullscreenController {
  constructor(game) {
    this.game = game
    this.button = document.querySelector('#fullscreen-button')
    this.canFullscreen = Boolean(
      document.fullscreenEnabled
      && document.documentElement.requestFullscreen,
    )

    if (this.canFullscreen) {
      this.button.hidden = false
      this.button.addEventListener('click', () => this.toggle())
    }

    this.refreshLayout = this.refreshLayout.bind(this)
    this.layoutFrame = null
    this.coarsePointerQuery = window.matchMedia('(pointer: coarse)')
    this.anyCoarsePointerQuery = window.matchMedia('(any-pointer: coarse)')
    window.addEventListener('resize', this.refreshLayout)
    window.addEventListener('orientationchange', this.refreshLayout)
    document.addEventListener('fullscreenchange', this.refreshLayout)
    this.coarsePointerQuery.addEventListener?.('change', this.refreshLayout)
    this.anyCoarsePointerQuery.addEventListener?.('change', this.refreshLayout)
    window.visualViewport?.addEventListener('resize', this.refreshLayout)
    window.visualViewport?.addEventListener('scroll', this.refreshLayout, {
      passive: true,
    })
    this.refreshLayout()
  }

  async toggle() {
    if (!this.canFullscreen) return

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      // Fullscreen is optional; browsers may reject it despite exposing the API.
    } finally {
      this.refreshLayout()
    }
  }

  refreshLayout() {
    if (this.layoutFrame !== null) return

    this.layoutFrame = window.requestAnimationFrame(() => {
      this.layoutFrame = null
      this.game.scale.refresh()
      this.button.textContent = document.fullscreenElement ? 'EXIT' : 'FULL'
    })
  }
}
