// Ícones do Lucide (licença ISC, lucide.dev) como SVG inline: só os usados,
// sem dependência nova. Traço em currentColor, decorativos (aria-hidden).

const NS = 'http://www.w3.org/2000/svg'

type Shape = readonly [tag: 'path' | 'rect', attrs: Readonly<Record<string, string>>]

function lucide(shapes: readonly Shape[]): SVGSVGElement {
    const svg = document.createElementNS(NS, 'svg')
    const attrs: Record<string, string> = {
        viewBox: '0 0 24 24',
        width: '18',
        height: '18',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.75',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
        focusable: 'false',
    }
    for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
    for (const [tag, shapeAttrs] of shapes) {
        const el = document.createElementNS(NS, tag)
        for (const [k, v] of Object.entries(shapeAttrs)) el.setAttribute(k, v)
        svg.append(el)
    }
    return svg
}

export function mailIcon(): SVGSVGElement {
    return lucide([
        ['path', { d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7' }],
        ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2' }],
    ])
}

export function chevronLeftIcon(): SVGSVGElement {
    return lucide([['path', { d: 'm15 18-6-6 6-6' }]])
}

export function chevronRightIcon(): SVGSVGElement {
    return lucide([['path', { d: 'm9 18 6-6-6-6' }]])
}

export function lockIcon(): SVGSVGElement {
    return lucide([
        ['rect', { x: '3', y: '11', width: '18', height: '11', rx: '2', ry: '2' }],
        ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
    ])
}
