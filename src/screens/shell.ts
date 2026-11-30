import type { Firestore } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { h, type Child } from '../ui/dom.ts'
import { chevronLeftIcon } from '../ui/icons.ts'
import { starsBackground } from '../ui/starsBackground.ts'

/** O que toda tela logada recebe do main.ts. */
export interface AppDeps {
    db: Firestore
    user: User
    /** false depois que o usuário saiu desta tela: resultados async atrasados são ignorados. */
    isCurrent: () => boolean
    /** Sai da conta. `confirmLeave` pode cancelar (ex.: treino não salvo). */
    signOut: (confirmLeave?: () => boolean) => void
}

export interface ShellOptions {
    title: string
    back?: { label: string; onClick: () => void }
    confirmLeave?: () => boolean
    /** Identidade monocromática com fundo de estrelas (classe `mono` no CSS). */
    stars?: boolean
}

export function shell(deps: AppDeps, opts: ShellOptions, ...content: Child[]): HTMLElement {
    const back = opts.back
    const screen = h('div', { class: opts.stars ? 'screen mono' : 'screen' },
        h('header', { class: back ? 'bar bar--back' : 'bar' },
            back
                ? h('button', { class: 'bar-back', type: 'button', 'aria-label': back.label, onclick: back.onClick }, chevronLeftIcon())
                : null,
            h('h1', { class: 'bar-title' }, opts.title),
            h('button', { class: 'bar-out', type: 'button', onclick: () => deps.signOut(opts.confirmLeave) }, 'Sair'),
        ),
        h('main', { class: 'content' }, ...content),
    )
    if (opts.stars) {
        screen.prepend(starsBackground())
        // Um touchstart no ancestral faz o iOS aplicar :active ao tocar nos cartões e botões.
        screen.addEventListener('touchstart', () => {}, { passive: true })
    }
    return screen
}

/** Mensagem de falha ao carregar, com botão de tentar de novo. */
export function loadError(message: string, retry: () => void): HTMLElement {
    return h('div', { class: 'state' },
        h('p', { class: 'msg msg-error', role: 'alert' }, message),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: retry }, 'Tentar de novo'),
    )
}

export function loading(text = 'Carregando…'): HTMLElement {
    return h('p', { class: 'state state-loading', role: 'status' }, text)
}
