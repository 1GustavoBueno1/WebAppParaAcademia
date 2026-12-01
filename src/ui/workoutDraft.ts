// Rascunho do treino em andamento, guardado no localStorage.
// No celular o Chrome descarta abas em segundo plano: ao voltar, a página recarrega
// do zero. O rascunho deixa o app reabrir o treino com tudo o que já foi digitado.
// Puro (o armazenamento entra como parâmetro), para poder ser testado com node --test.
import type { SetRowInput } from './workoutForm.ts'

/** Rascunho mais velho que isso é descartado (treino esquecido aberto). */
export const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000

export interface DraftExercise {
    exerciseId: string
    rows: SetRowInput[]
}

export interface WorkoutDraft {
    uid: string
    planId: string
    dayId: string
    /** Date.now() da última alteração. */
    updatedAt: number
    date: string
    note: string
    exercises: DraftExercise[]
}

/** O pedaço do Storage que o rascunho usa (localStorage no navegador, um Map nos testes). */
export interface DraftStore {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
    removeItem(key: string): void
}

export function draftKey(uid: string): string {
    return `treino:rascunho:${uid}`
}

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isRow(v: unknown): v is SetRowInput {
    return isRecord(v)
        && typeof v.reps === 'string'
        && typeof v.load === 'string'
        && typeof v.rir === 'string'
        && typeof v.done === 'boolean'
}

function isExercise(v: unknown): v is DraftExercise {
    return isRecord(v)
        && typeof v.exerciseId === 'string'
        && Array.isArray(v.rows)
        && v.rows.every(isRow)
}

/** JSON → rascunho do `uid`, ou null se for de outro usuário, malformado ou velho demais. */
export function parseDraft(raw: string, uid: string, now: number): WorkoutDraft | null {
    let v: unknown
    try {
        v = JSON.parse(raw)
    } catch {
        return null
    }
    if (!isRecord(v)) return null
    if (v.uid !== uid) return null
    if (typeof v.planId !== 'string' || typeof v.dayId !== 'string') return null
    if (typeof v.updatedAt !== 'number' || !Number.isFinite(v.updatedAt)) return null
    if (now - v.updatedAt > DRAFT_MAX_AGE_MS) return null
    if (typeof v.date !== 'string' || typeof v.note !== 'string') return null
    if (!Array.isArray(v.exercises) || !v.exercises.every(isExercise)) return null
    return {
        uid: v.uid,
        planId: v.planId,
        dayId: v.dayId,
        updatedAt: v.updatedAt,
        date: v.date,
        note: v.note,
        exercises: v.exercises,
    }
}

/** Lê o rascunho do usuário. Um rascunho inválido ou vencido é apagado. */
export function readDraft(store: DraftStore, uid: string, now: number = Date.now()): WorkoutDraft | null {
    const key = draftKey(uid)
    const raw = store.getItem(key)
    if (raw === null) return null
    const draft = parseDraft(raw, uid, now)
    if (draft === null) store.removeItem(key)
    return draft
}

export function writeDraft(store: DraftStore, draft: WorkoutDraft): void {
    store.setItem(draftKey(draft.uid), JSON.stringify(draft))
}

export function clearDraft(store: DraftStore, uid: string): void {
    store.removeItem(draftKey(uid))
}

/**
 * localStorage sem exceções: no modo privado de alguns navegadores, ou com a cota cheia,
 * ele lança erro. Sem armazenamento o app segue funcionando, só não guarda rascunho.
 */
export function browserDraftStore(): DraftStore {
    return {
        getItem(key) {
            try { return window.localStorage.getItem(key) } catch { return null }
        },
        setItem(key, value) {
            try { window.localStorage.setItem(key, value) } catch { /* sem espaço: segue sem rascunho */ }
        },
        removeItem(key) {
            try { window.localStorage.removeItem(key) } catch { /* nada a apagar */ }
        },
    }
}
