import {
    designNavigationSelectedIndex,
    designNavigationType,
} from './design.js'

export const DesignStatus = Object.freeze({
    Loading: 'Loading',
    Empty: 'Empty',
    Offline: 'Offline',
    Error: 'Error',
})

export function registerAdaptiveComponents(window) {
    const { customElements, HTMLElement } = window
    class Status extends HTMLElement {
        static observedAttributes = ['status']
        constructor() {
            super()
            this.attachShadow({ mode: 'open' }).innerHTML = `<style>
                :host { display: block; }
                section { padding: 20px; border-radius: 24px; background: var(--ft-container, #f3edf7); color: var(--ft-on-surface, #1d1b20); }
                progress { display: block; width: 100%; margin-block: 12px; }
                [hidden] { display: none; }
            </style><section role="status"><strong><slot name="title"><span></span></slot></strong>
            <progress aria-label="Loading" hidden></progress><div><slot></slot></div><slot name="action"></slot></section>`
        }
        connectedCallback() {
            this.attributeChangedCallback()
        }
        attributeChangedCallback() {
            const value = this.getAttribute('status')
            const status = Object.values(DesignStatus).includes(value)
                ? value
                : DesignStatus.Empty
            this.shadowRoot.querySelector('span').textContent = status
            this.shadowRoot.querySelector('progress').hidden =
                status !== DesignStatus.Loading
        }
    }

    class AdaptiveNavigation extends HTMLElement {
        static observedAttributes = ['selected-id', 'label']
        #destinations = []
        #updateLayout = () => {
            this.dataset.layout = designNavigationType(window.innerWidth)
        }
        constructor() {
            super()
            const root = this.attachShadow({ mode: 'open' })
            root.innerHTML = `<style>
                :host { display: grid; grid-template-areas: 'content' 'nav'; gap: 8px; }
                :host([data-layout=Rail]), :host([data-layout=Drawer]) { grid-template-areas: 'nav content'; grid-template-columns: auto minmax(0, 1fr); }
                nav { grid-area: nav; display: flex; gap: 4px; padding: 8px; overflow: auto; background: var(--ft-container, #f3edf7); border-radius: 20px; }
                :host([data-layout=Rail]) nav, :host([data-layout=Drawer]) nav { flex-direction: column; }
                :host([data-layout=Drawer]) nav { width: 240px; }
                main { grid-area: content; min-width: 0; }
                button { min-height: 48px; border: 0; border-radius: 24px; padding: 8px 16px; color: inherit; background: transparent; font: inherit; cursor: pointer; }
                button[aria-current=page] { background: var(--ft-selection, #eaddff); color: var(--ft-on-selection, #21005d); }
                nav[hidden] { display: none; }
            </style><main><slot></slot></main><nav hidden></nav>`
        }
        connectedCallback() {
            this.#updateLayout()
            window.addEventListener('resize', this.#updateLayout)
            this.attributeChangedCallback()
        }
        disconnectedCallback() {
            window.removeEventListener('resize', this.#updateLayout)
        }
        get destinations() {
            return this.#destinations.map((item) => ({ ...item }))
        }
        set destinations(items) {
            designNavigationSelectedIndex(
                items.map(({ id }) => id),
                null
            )
            this.#destinations = items.map(({ id, label }) => ({ id, label }))
            const nav = this.shadowRoot.querySelector('nav')
            nav.replaceChildren(
                ...this.#destinations.map(({ id, label }) => {
                    const button = this.ownerDocument.createElement('button')
                    button.type = 'button'
                    button.textContent = label ?? id
                    button.addEventListener('click', () =>
                        this.dispatchEvent(
                            new window.CustomEvent('destination-select', {
                                detail: { id },
                                bubbles: true,
                                composed: true,
                            })
                        )
                    )
                    return button
                })
            )
            nav.hidden = !items.length
            this.attributeChangedCallback()
        }
        attributeChangedCallback() {
            const nav = this.shadowRoot.querySelector('nav')
            nav.setAttribute(
                'aria-label',
                this.getAttribute('label') || 'Main navigation'
            )
            const selected = designNavigationSelectedIndex(
                this.#destinations.map(({ id }) => id),
                this.getAttribute('selected-id')
            )
            Array.from(nav.children).forEach((button, index) => {
                if (index === selected)
                    button.setAttribute('aria-current', 'page')
                else button.removeAttribute('aria-current')
            })
        }
    }
    for (const [name, constructor] of [
        ['freetime-status', Status],
        ['freetime-adaptive-navigation', AdaptiveNavigation],
    ]) {
        if (!customElements.get(name)) customElements.define(name, constructor)
    }
}
