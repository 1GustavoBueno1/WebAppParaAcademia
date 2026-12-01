// Testes do rascunho do treino (src/ui/workoutDraft.ts), com um armazenamento em memória.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
    DRAFT_MAX_AGE_MS, clearDraft, draftKey, parseDraft, readDraft, writeDraft,
    type DraftStore, type WorkoutDraft,
} from '../src/ui/workoutDraft.ts'

function memoryStore(): DraftStore & { data: Map<string, string> } {
    const data = new Map<string, string>()
    return {
        data,
        getItem: k => data.get(k) ?? null,
        setItem: (k, v) => { data.set(k, v) },
        removeItem: k => { data.delete(k) },
    }
}

const NOW = 1_800_000_000_000

function draft(over: Partial<WorkoutDraft> = {}): WorkoutDraft {
    return {
        uid: 'u1',
        planId: 'plano-1',
        dayId: 'dia-a',
        updatedAt: NOW,
        date: '2026-12-01',
        note: 'pesado hoje',
        exercises: [
            {
                exerciseId: 'supino-reto',
                rows: [
                    { reps: '10', load: '40', rir: '2', done: true },
                    { reps: '10', load: '40', rir: '', done: false },
                ],
            },
        ],
        ...over,
    }
}

describe('writeDraft / readDraft', () => {
    test('o que foi gravado volta igual', () => {
        const store = memoryStore()
        writeDraft(store, draft())
        assert.deepEqual(readDraft(store, 'u1', NOW + 1000), draft())
    })

    test('sem rascunho → null', () => {
        assert.equal(readDraft(memoryStore(), 'u1', NOW), null)
    })

    test('cada usuário tem o seu', () => {
        const store = memoryStore()
        writeDraft(store, draft())
        assert.equal(readDraft(store, 'u2', NOW), null)
        assert.notEqual(readDraft(store, 'u1', NOW), null)
    })

    test('vencido → null e apagado', () => {
        const store = memoryStore()
        writeDraft(store, draft())
        assert.equal(readDraft(store, 'u1', NOW + DRAFT_MAX_AGE_MS + 1), null)
        assert.equal(store.data.has(draftKey('u1')), false)
    })

    test('no limite da validade ainda vale', () => {
        const store = memoryStore()
        writeDraft(store, draft())
        assert.notEqual(readDraft(store, 'u1', NOW + DRAFT_MAX_AGE_MS), null)
    })

    test('JSON quebrado → null e apagado', () => {
        const store = memoryStore()
        store.setItem(draftKey('u1'), '{nao é json')
        assert.equal(readDraft(store, 'u1', NOW), null)
        assert.equal(store.data.has(draftKey('u1')), false)
    })

    test('clearDraft apaga', () => {
        const store = memoryStore()
        writeDraft(store, draft())
        clearDraft(store, 'u1')
        assert.equal(readDraft(store, 'u1', NOW), null)
    })
})

describe('parseDraft rejeita formato errado', () => {
    const cases: [string, unknown][] = [
        ['não é objeto', [1, 2]],
        ['uid de outro', { ...draft(), uid: 'u2' }],
        ['sem planId', { ...draft(), planId: undefined }],
        ['updatedAt texto', { ...draft(), updatedAt: '123' }],
        ['note número', { ...draft(), note: 3 }],
        ['exercises não é lista', { ...draft(), exercises: {} }],
        ['linha sem done', { ...draft(), exercises: [{ exerciseId: 'x', rows: [{ reps: '1', load: '1', rir: '' }] }] }],
        ['reps número', { ...draft(), exercises: [{ exerciseId: 'x', rows: [{ reps: 1, load: '1', rir: '', done: true }] }] }],
    ]
    for (const [name, value] of cases) {
        test(name, () => assert.equal(parseDraft(JSON.stringify(value), 'u1', NOW), null))
    }

    test('campos extras são descartados', () => {
        const parsed = parseDraft(JSON.stringify({ ...draft(), lixo: 1 }), 'u1', NOW)
        assert.deepEqual(parsed, draft())
    })
})
