// Fundo animado da tela de login: fumaça grafite em WebGL.
// Puramente decorativo: não conhece login, rede nem estado do app.
//
// Ciclo de vida sem framework: a tela é montada fora do DOM e o main.ts a troca
// com replaceChildren. O WebGL só começa quando o elemento entra no documento e
// se desmonta sozinho (loop, listeners, observers e contexto) quando ele sai.

type RGB = readonly [number, number, number]

const FALLBACK_BASE: RGB = [9 / 255, 9 / 255, 11 / 255] // --background
const FALLBACK_SMOKE: RGB = [56 / 255, 56 / 255, 56 / 255] // --shader-color

/** Resolução de render em relação aos pixels CSS. A fumaça é macia: meia resolução não aparece. */
const RENDER_SCALE = 0.5
const MAX_DPR = 2
const MAX_SIDE = 1280
/** Instante usado no quadro único de prefers-reduced-motion. */
const STILL_TIME = 14
/** Depois de quanto tempo parado o ponteiro "apaga". */
const POINTER_IDLE_MS = 2500

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uPointer;   // pixels do canvas, origem embaixo à esquerda
uniform float uPresence; // 0 = sem ponteiro, 1 = ponteiro ativo
uniform vec3 uBase;
uniform vec3 uSmoke;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
    float unit = min(uResolution.x, uResolution.y);
    vec2 uv = (2.0 * gl_FragCoord.xy - uResolution) / unit;
    vec2 pointer = (2.0 * uPointer - uResolution) / unit;
    vec2 drift = uPointer / uResolution - 0.5;

    // Ondas de distorção do SmokeyBackground original, mais lentas e com o
    // ponteiro deslocando a fase só um pouco (no original, x PI).
    float t = uTime * 0.18;
    vec2 d = uv * 0.85;
    for (float i = 1.0; i < 7.0; i += 1.0) {
        d.x += 0.5 / i * cos(i * 2.0 * d.y + t + drift.x * 0.6);
        d.y += 0.5 / i * cos(i * 2.0 * d.x + t + drift.y * 0.6);
    }
    float wave = abs(sin(d.x + d.y + t));

    // O original usava smoothstep(0.9, 0.2, wave): edge0 > edge1 é indefinido
    // em GLSL e varia entre GPUs. Mesma curva, bordas na ordem certa.
    float smoke = 1.0 - smoothstep(0.2, 0.9, wave);
    smoke *= smoke; // mais preto, véus mais finos

    // Luz difusa vinda de cima e vinheta: profundidade sem cor.
    float fromAbove = mix(0.55, 1.0, gl_FragCoord.y / uResolution.y);
    float vignette = 1.0 - 0.7 * smoothstep(0.3, 2.0, length(uv));

    // O ponteiro é uma lâmpada fraca que revela a fumaça por perto.
    vec2 toPointer = uv - pointer;
    float lamp = exp(-dot(toPointer, toPointer) * 1.8) * uPresence;

    float k = smoke * fromAbove * vignette;
    k = k * (1.0 + 0.6 * lamp) + 0.05 * lamp;

    vec3 color = mix(uBase, uSmoke, clamp(k, 0.0, 1.0));
    // Pontilhado de ±0,5/255 contra faixas no degradê escuro.
    color += (hash(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
}
`

interface Renderer {
    draw(width: number, height: number, time: number, pointerX: number, pointerY: number, presence: number): void
    dispose(): void
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type)
    if (shader === null) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn('smokeyBackground: shader não compilou', gl.getShaderInfoLog(shader))
        gl.deleteShader(shader)
        return null
    }
    return shader
}

function createRenderer(canvas: HTMLCanvasElement, base: RGB, smoke: RGB): Renderer | null {
    const gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
    })
    if (gl === null) return null

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
    const program = gl.createProgram()
    const buffer = gl.createBuffer()

    const release = (): void => {
        gl.deleteBuffer(buffer)
        gl.deleteProgram(program)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
        // Libera o contexto já, sem esperar o GC: navegadores limitam contextos ativos.
        gl.getExtension('WEBGL_lose_context')?.loseContext()
    }

    if (vs === null || fs === null || program === null || buffer === null) {
        release()
        return null
    }
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.warn('smokeyBackground: programa não ligou', gl.getProgramInfoLog(program))
        release()
        return null
    }
    gl.useProgram(program)

    // Um triângulo que cobre a tela inteira.
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const uResolution = gl.getUniformLocation(program, 'uResolution')
    const uTime = gl.getUniformLocation(program, 'uTime')
    const uPointer = gl.getUniformLocation(program, 'uPointer')
    const uPresence = gl.getUniformLocation(program, 'uPresence')
    gl.uniform3f(gl.getUniformLocation(program, 'uBase'), base[0], base[1], base[2])
    gl.uniform3f(gl.getUniformLocation(program, 'uSmoke'), smoke[0], smoke[1], smoke[2])

    return {
        draw(width, height, time, pointerX, pointerY, presence) {
            gl.viewport(0, 0, width, height)
            gl.uniform2f(uResolution, width, height)
            gl.uniform1f(uTime, time)
            gl.uniform2f(uPointer, pointerX * width, (1 - pointerY) * height)
            gl.uniform1f(uPresence, presence)
            gl.drawArrays(gl.TRIANGLES, 0, 3)
        },
        dispose: release,
    }
}

/** Lê uma cor #rrggbb de uma custom property; usa o padrão se não houver. */
function cssColor(el: Element, name: string, fallback: RGB): RGB {
    const raw = getComputedStyle(el).getPropertyValue(name).trim()
    const m = /^#([0-9a-f]{6})$/i.exec(raw)
    if (m === null || m[1] === undefined) return fallback
    const n = Number.parseInt(m[1], 16)
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function start(host: HTMLElement, canvas: HTMLCanvasElement): void {
    const base = cssColor(host, '--background', FALLBACK_BASE)
    const smoke = cssColor(host, '--shader-color', FALLBACK_SMOKE)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    let renderer = createRenderer(canvas, base, smoke)
    let disposed = false
    let raf = 0
    let last = 0
    let time = 0
    let width = 0
    let height = 0
    // Ponteiro em coordenadas 0..1 da viewport. Valores mutáveis, nunca estado de tela.
    const pointer = { targetX: 0.5, targetY: 0.5, x: 0.5, y: 0.5, presence: 0, lastMove: -Infinity }

    function resize(): boolean {
        const scale = Math.min(window.devicePixelRatio || 1, MAX_DPR) * RENDER_SCALE
        let w = host.clientWidth * scale
        let h = host.clientHeight * scale
        const cap = Math.min(1, MAX_SIDE / Math.max(w, h, 1))
        w = Math.max(1, Math.round(w * cap))
        h = Math.max(1, Math.round(h * cap))
        if (w === width && h === height) return false
        width = w
        height = h
        canvas.width = w // trocar o tamanho limpa o buffer: só quando muda
        canvas.height = h
        return true
    }

    function reveal(): void {
        host.classList.add('smoke--ready')
    }

    function frame(now: number): void {
        raf = 0
        if (renderer === null) return
        const dt = last === 0 ? 0 : Math.min((now - last) / 1000, 0.05)
        last = now
        time += dt

        const follow = 1 - Math.exp(-dt * 2.5)
        pointer.x += (pointer.targetX - pointer.x) * follow
        pointer.y += (pointer.targetY - pointer.y) * follow
        const lit = now - pointer.lastMove < POINTER_IDLE_MS ? 1 : 0
        pointer.presence += (lit - pointer.presence) * (1 - Math.exp(-dt * 1.5))

        renderer.draw(width, height, time, pointer.x, pointer.y, pointer.presence)
        reveal()
        raf = requestAnimationFrame(frame)
    }

    function pause(): void {
        if (raf !== 0) cancelAnimationFrame(raf)
        raf = 0
        last = 0
    }

    function drawStill(): void {
        if (renderer === null) return
        renderer.draw(width, height, STILL_TIME, 0.5, 0.5, 0)
        reveal()
    }

    /** Decide entre loop, quadro parado e fallback estático. Seguro para chamar várias vezes. */
    function apply(): void {
        if (disposed) return
        if (renderer === null) {
            pause()
            host.classList.add('smoke--static')
            return
        }
        host.classList.remove('smoke--static')
        if (document.hidden) {
            pause()
        } else if (reduceMotion.matches) {
            pause()
            drawStill()
        } else if (raf === 0) {
            raf = requestAnimationFrame(frame)
        }
    }

    const onPointerMove = (ev: PointerEvent): void => {
        pointer.targetX = ev.clientX / Math.max(window.innerWidth, 1)
        pointer.targetY = ev.clientY / Math.max(window.innerHeight, 1)
        pointer.lastMove = performance.now()
    }
    const onPointerOut = (ev: PointerEvent): void => {
        if (ev.relatedTarget === null) pointer.lastMove = -Infinity // saiu da janela
    }
    const onVisibility = (): void => apply()
    const onMotionChange = (): void => apply()
    const onContextLost = (ev: Event): void => {
        ev.preventDefault() // permite o contextrestored
        pause()
        renderer = null
        apply()
    }
    const onContextRestored = (): void => {
        renderer = createRenderer(canvas, base, smoke)
        width = 0
        height = 0
        resize()
        apply()
    }

    const resizeObserver = new ResizeObserver(() => {
        if (resize() && raf === 0) apply() // parado: redesenha o quadro com o tamanho novo
    })
    // Quando o main.ts troca a tela, o host sai do documento e tudo é liberado.
    const unmountObserver = new MutationObserver(() => {
        if (!host.isConnected) dispose()
    })

    function dispose(): void {
        if (disposed) return
        disposed = true
        pause()
        unmountObserver.disconnect()
        resizeObserver.disconnect()
        // Listeners primeiro: o loseContext() do dispose dispara webglcontextlost.
        window.removeEventListener('pointermove', onPointerMove)
        document.removeEventListener('pointerout', onPointerOut)
        document.removeEventListener('visibilitychange', onVisibility)
        reduceMotion.removeEventListener('change', onMotionChange)
        canvas.removeEventListener('webglcontextlost', onContextLost)
        canvas.removeEventListener('webglcontextrestored', onContextRestored)
        renderer?.dispose()
        renderer = null
    }

    // Ouvir na janela: o formulário fica por cima do canvas e engoliria os eventos.
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerout', onPointerOut, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    reduceMotion.addEventListener('change', onMotionChange)
    canvas.addEventListener('webglcontextlost', onContextLost)
    canvas.addEventListener('webglcontextrestored', onContextRestored)
    resizeObserver.observe(host)
    unmountObserver.observe(document.body, { childList: true, subtree: true })

    resize()
    apply()
}

/**
 * Cria o fundo. Pode ser montado fora do DOM: o WebGL só inicia depois que o
 * elemento entra no documento. Sem WebGL, fica um degradê cinza estático (CSS).
 */
export function smokeyBackground(): HTMLElement {
    const host = document.createElement('div')
    host.className = 'smoke'
    host.setAttribute('aria-hidden', 'true')
    const canvas = document.createElement('canvas')
    canvas.className = 'smoke-canvas'
    host.append(canvas)

    requestAnimationFrame(() => {
        if (host.isConnected) start(host, canvas)
    })
    return host
}
