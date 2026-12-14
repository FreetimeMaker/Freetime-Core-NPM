import { registerAdaptiveComponents } from './adaptive-components.js'
import { resolveTheme } from './design.js'

const themeStyle = `
:host {
  --ft-surface: #fffbfe; --ft-on-surface: #1d1b20;
  --ft-container: #f3edf7; --ft-primary: #65558f;
  --ft-selection: #eaddff; --ft-on-selection: #21005d;
  --ft-outline: #cac4d0;
  display: block; background: var(--ft-surface); color: var(--ft-on-surface);
  color-scheme: light; font-family: system-ui, sans-serif;
}
:host([data-dark]) {
  --ft-surface: #141218; --ft-on-surface: #e6e0e9;
  --ft-container: #211f26; --ft-primary: #d0bcff;
  --ft-selection: #4f378b; --ft-on-selection: #eaddff;
  --ft-outline: #49454f; color-scheme: dark;
}
:host([data-oled]) { --ft-surface: #000; }
`
const surfaceStyle = `
:host { display: block; }
section {
  background: var(--ft-container, #f3edf7); color: var(--ft-on-surface, #1d1b20);
  border: 1px solid var(--ft-outline, #cac4d0); border-radius: 24px; padding: 20px;
}
@supports (backdrop-filter: blur(1px)) {
  :host([glass]) section {
    background: color-mix(in srgb, var(--ft-container, #f3edf7) 72%, transparent);
    backdrop-filter: blur(22px) saturate(145%);
  }
}
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  :host([glass]) section { background: var(--ft-container, Canvas); backdrop-filter: none; }
}
`
const navStyle = `
:host { display: block; }
nav { display: flex; align-items: center; justify-content: center; gap: 12px; }
.tabs, .search { background: var(--ft-container, #f3edf7); border: 1px solid var(--ft-outline, #cac4d0); }
.tabs { display: flex; gap: 4px; padding: 4px; min-width: 0; overflow-x: auto; border-radius: 999px; }
.search { border-radius: 50%; }
.search[hidden] { display: none; }
::slotted(button), ::slotted(a) {
  display: inline-grid; place-items: center; box-sizing: border-box; min-height: 54px; min-width: 54px;
  padding: 0 14px; border: 0; border-radius: 999px; background: transparent;
  color: var(--ft-on-surface, #1d1b20); font: inherit; text-decoration: none; cursor: pointer;
}
::slotted([aria-current="page"]) {
  background: var(--ft-selection, #eaddff); color: var(--ft-on-selection, #21005d);
}
::slotted(:focus-visible) { outline: 2px solid var(--ft-primary, #65558f); outline-offset: -3px; }
@supports (backdrop-filter: blur(1px)) {
  :host(:not([solid])) :is(.tabs, .search) {
    background: color-mix(in srgb, var(--ft-container, #f3edf7) var(--ft-nav-opacity, 70%), transparent);
    backdrop-filter: blur(var(--ft-nav-blur, 22px)) saturate(145%);
  }
}
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  :host(:not([solid])) :is(.tabs, .search) { background: var(--ft-container, Canvas); backdrop-filter: none; }
}
`

export function registerFreetimeComponents(window = globalThis.window) {
    if (!window?.customElements)
        throw new Error('Web Components require a DOM window')
    const { customElements, HTMLElement } = window
    registerAdaptiveComponents(window)
    class FreetimeTheme extends HTMLElement {
        static observedAttributes = [
            'mode',
            'light-hour',
            'dark-hour',
            'solid-navigation',
        ]
        #media
        #timer
        #refresh = () => {
            const state = resolveTheme({
                themeMode: this.getAttribute('mode') ?? undefined,
                lightHour: this.hasAttribute('light-hour')
                    ? Number(this.getAttribute('light-hour'))
                    : undefined,
                darkHour: this.hasAttribute('dark-hour')
                    ? Number(this.getAttribute('dark-hour'))
                    : undefined,
                systemDark: this.#media?.matches ?? false,
                floatingBottomNavigationGlassEnabled:
                    !this.hasAttribute('solid-navigation'),
            })
            this.toggleAttribute('data-dark', state.isDark)
            this.toggleAttribute('data-oled', state.oled)
            this.style.setProperty(
                '--ft-nav-opacity',
                state.floatingBottomNavigationGlassEnabled ? '70%' : '100%'
            )
            this.style.setProperty(
                '--ft-nav-blur',
                state.floatingBottomNavigationGlassEnabled ? '22px' : '0px'
            )
        }
        constructor() {
            super()
            this.attachShadow({ mode: 'open' }).innerHTML =
                `<style>${themeStyle}</style><slot></slot>`
        }
        connectedCallback() {
            this.#media = window.matchMedia?.('(prefers-color-scheme: dark)')
            this.#refresh()
            this.#media?.addEventListener('change', this.#refresh)
            this.#timer = window.setInterval(this.#refresh, 60_000)
        }
        disconnectedCallback() {
            this.#media?.removeEventListener('change', this.#refresh)
            window.clearInterval(this.#timer)
        }
        attributeChangedCallback() {
            if (this.isConnected) this.#refresh()
        }
    }
    class FreetimeSurface extends HTMLElement {
        constructor() {
            super()
            this.attachShadow({ mode: 'open' }).innerHTML =
                `<style>${surfaceStyle}</style><section><slot></slot></section>`
        }
    }
    class FreetimeNavigation extends HTMLElement {
        static observedAttributes = ['label']
        constructor() {
            super()
            const root = this.attachShadow({ mode: 'open' })
            root.innerHTML = `<style>${navStyle}</style><nav aria-label="Main navigation"><div class="tabs"><slot></slot></div><div class="search" hidden><slot name="search"></slot></div></nav>`
            const search = root.querySelector('slot[name="search"]')
            search.addEventListener('slotchange', () => {
                search.parentElement.hidden =
                    search.assignedElements().length === 0
            })
        }
        attributeChangedCallback() {
            this.shadowRoot
                .querySelector('nav')
                .setAttribute(
                    'aria-label',
                    this.getAttribute('label') || 'Main navigation'
                )
        }
    }
    for (const [name, element] of [
        ['freetime-theme', FreetimeTheme],
        ['freetime-surface', FreetimeSurface],
        ['freetime-navigation', FreetimeNavigation],
    ]) {
        if (!customElements.get(name)) customElements.define(name, element)
    }
}
