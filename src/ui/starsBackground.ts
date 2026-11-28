// Fundo de estrelas da tela "Seus planos". Versão leve do StarsBackground
// (React + motion) em CSS: cada camada é um ponto de 1 a 3 px cujo box-shadow
// desenha as estrelas, e a camada sobe em loop com transform. O compositor anima
// sozinho; o JavaScript só gera as posições e, no desktop, move o parallax.
//
// Puramente decorativo: não conhece planos, rede nem estado do app.

interface LayerSpec {
    count: number
    size: number
    /** Multiplicador da duração: camadas maiores sobem mais devagar. */
    slowness: number
}

const DESKTOP: readonly LayerSpec[] = [
    { count: 250, size: 1, slowness: 1 },
    { count: 80, size: 2, slowness: 2 },
    { count: 15, size: 3, slowness: 3 },
]
// Celular: menos estrelas, sem a camada grande, mais devagar e sem parallax.
const MOBILE: readonly LayerSpec[] = [
    { count: 60, size: 1, slowness: 1 },
    { count: 20, size: 2, slowness: 2 },
]
const MOBILE_SLOWDOWN = 1.5

/** Segundos para subir 2000 px na camada mais rápida (o `speed` do original). */
const SPEED = 100
/** Deslocamento do parallax por pixel de distância do centro (o `factor` do original). */
const FACTOR = 0.015
const STAR_COLOR = 'rgba(255, 255, 255, 0.30)'
/** Folga lateral para o parallax não mostrar borda vazia. */
const MARGIN = 24

const MOBILE_QUERY = '(max-width: 767px), (pointer: coarse)'
const PARALLAX_QUERY = '(hover: hover) and (pointer: fine)'
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'

/**
 * Estrelas espalhadas num retângulo de `width` x `tile`, repetidas uma vez
 * logo abaixo. Subindo exatamente `tile` px, o loop não tem emenda.
 */
function starShadows(count: number, width: number, tile: number): string {
    const parts: string[] = []
    for (let i = 0; i < count; i++) {
        const x = Math.round(Math.random() * (width + 2 * MARGIN)) - MARGIN
        const y = Math.round(Math.random() * tile)
        parts.push(`${x}px ${y}px ${STAR_COLOR}`, `${x}px ${y + tile}px ${STAR_COLOR}`)
    }
    return parts.join(',')
}

export function starsBackground(): HTMLElement {
    const host = document.createElement('div')
    host.className = 'stars'
    host.setAttribute('aria-hidden', 'true')
    const parallax = document.createElement('div')
    parallax.className = 'stars-parallax'
    host.append(parallax)

    const mobile = window.matchMedia(MOBILE_QUERY).matches
    const specs = mobile ? MOBILE : DESKTOP
    const layers = specs.map(spec => {
        const el = document.createElement('div')
        el.className = 'stars-layer'
        el.style.width = `${spec.size}px`
        el.style.height = `${spec.size}px`
        parallax.append(el)
        return { el, spec }
    })

    // Área gerada. Só cresce: gera de novo apenas se a janela ficar maior.
    let width = 0
    let tile = 0

    function generate(): void {
        const w = window.innerWidth
        const h = window.innerHeight
        if (w <= width && h <= tile) return
        width = Math.max(w, width)
        tile = Math.max(h, tile, 600)
        host.style.setProperty('--stars-tile', `${tile}px`)
        for (const { el, spec } of layers) {
            el.style.boxShadow = starShadows(spec.count, width, tile)
            // Mesma velocidade em px/s do original (SPEED s por 2000 px).
            const seconds = SPEED * spec.slowness * (tile / 2000) * (mobile ? MOBILE_SLOWDOWN : 1)
            el.style.animationDuration = `${seconds.toFixed(1)}s`
        }
    }
    generate()

    const parallaxMedia = window.matchMedia(PARALLAX_QUERY)
    const reducedMedia = window.matchMedia(REDUCED_QUERY)
    let frame = 0
    let pointerX = 0
    let pointerY = 0
    let resizeFrame = 0

    const onPointerMove = (ev: PointerEvent): void => {
        if (mobile || ev.pointerType !== 'mouse' || !parallaxMedia.matches || reducedMedia.matches) return
        pointerX = ev.clientX
        pointerY = ev.clientY
        if (frame !== 0) return
        frame = requestAnimationFrame(() => {
            frame = 0
            const dx = -(pointerX - window.innerWidth / 2) * FACTOR
            const dy = -(pointerY - window.innerHeight / 2) * FACTOR
            parallax.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`
        })
    }
    const onResize = (): void => {
        if (resizeFrame !== 0) return
        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = 0
            generate()
        })
    }
    const onVisibility = (): void => {
        host.classList.toggle('stars--paused', document.hidden)
    }

    // A tela é montada fora do DOM e o main.ts a troca com replaceChildren:
    // quando o host sai do documento, os listeners da janela vão junto.
    const unmountObserver = new MutationObserver(() => {
        if (host.isConnected) return
        unmountObserver.disconnect()
        if (frame !== 0) cancelAnimationFrame(frame)
        if (resizeFrame !== 0) cancelAnimationFrame(resizeFrame)
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('resize', onResize)
        document.removeEventListener('visibilitychange', onVisibility)
    })

    requestAnimationFrame(() => {
        if (!host.isConnected) return
        if (!mobile) window.addEventListener('pointermove', onPointerMove, { passive: true })
        window.addEventListener('resize', onResize, { passive: true })
        document.addEventListener('visibilitychange', onVisibility)
        unmountObserver.observe(document.body, { childList: true, subtree: true })
        onVisibility()
    })

    return host
}
