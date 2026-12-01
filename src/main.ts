import './styles.css'
import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { auth, db } from './firebase-config.ts'
import type { Plan, PlanDay } from './domain/types.ts'
import { ensureUserDoc } from './data/users.ts'
import { loadPlans } from './data/reads.ts'
import { authErrorMessage } from './ui/authErrors.ts'
import { toast } from './ui/dom.ts'
import { browserDraftStore, clearDraft, readDraft } from './ui/workoutDraft.ts'
import { loginScreen, signupScreen } from './screens/auth.ts'
import { loadError, loading, shell, type AppDeps } from './screens/shell.ts'
import { templatesScreen } from './screens/templates.ts'
import { planListScreen, planScreen } from './screens/plans.ts'
import { workoutScreen } from './screens/workout.ts'

function getRoot(): HTMLElement {
    const el = document.getElementById('app')
    if (el === null) throw new Error('Elemento #app não encontrado no index.html')
    return el
}
const root = getRoot()

// Cada troca de tela incrementa navId. Uma tela só mexe no DOM se ainda for a atual.
let navId = 0
// Enquanto o cadastro roda (createUser → updateProfile → ensureUserDoc), o
// onAuthStateChanged não navega: quem conclui é a própria tela de cadastro.
let signupInFlight = false

function show(build: (isCurrent: () => boolean) => HTMLElement): void {
    const id = ++navId
    const isCurrent = (): boolean => id === navId
    // replaceChildren tira a tela anterior inteira (e os listeners presos a ela).
    root.replaceChildren(build(isCurrent))
    window.scrollTo(0, 0)
}

function leave(confirmLeave?: () => boolean): void {
    if (confirmLeave && !confirmLeave()) return
    signOut(auth).catch((err: unknown) => toast(authErrorMessage(err)))
}

function depsFor(user: User, isCurrent: () => boolean): AppDeps {
    return { db, user, isCurrent, signOut: leave }
}

// ---------- telas sem login ----------

function showLogin(): void {
    show(() => loginScreen(auth, showSignup))
}

function showSignup(): void {
    show(() => signupScreen(auth, db, {
        begin: () => { signupInFlight = true },
        abort: () => { signupInFlight = false },
        finish: (user) => {
            signupInFlight = false
            void enter(user)
        },
    }, showLogin))
}

// ---------- telas logadas ----------

async function enter(user: User): Promise<void> {
    let isCurrent: () => boolean = () => false
    show(c => {
        isCurrent = c
        return shell(depsFor(user, c), { title: 'Treino', stars: true }, loading())
    })

    // Não é erro de login: os dados do app não dependem desse documento.
    const doc = await ensureUserDoc(db, user.uid, user.displayName ?? '')
    if (!doc.ok) console.warn(`ensureUserDoc: ${doc.message}`)
    if (!isCurrent()) return

    const r = await loadPlans(db, user.uid)
    if (!isCurrent()) return
    if (!r.ok) {
        const message = r.message
        show(c => shell(depsFor(user, c), { title: 'Treino', stars: true }, loadError(message, () => void enter(user))))
        return
    }
    if (resumeWorkout(user, r.data)) return
    routePlans(user, r.data)
}

/**
 * Se a página recarregou no meio de um treino (no celular o navegador descarta abas
 * em segundo plano), volta direto para ele. O rascunho é apagado se o plano ou o dia
 * não existirem mais.
 */
function resumeWorkout(user: User, plans: Map<string, Plan>): boolean {
    const store = browserDraftStore()
    const draft = readDraft(store, user.uid)
    if (draft === null) return false
    const plan = plans.get(draft.planId)
    const day = plan?.days.find(d => d.id === draft.dayId)
    if (plan === undefined || day === undefined) {
        clearDraft(store, user.uid)
        return false
    }
    showWorkout(user, plans, draft.planId, plan, day)
    return true
}

function routePlans(user: User, plans: Map<string, Plan>): void {
    if (plans.size === 0) {
        showTemplates(user)
        return
    }
    const [first] = plans.keys()
    if (plans.size === 1 && first !== undefined) {
        showPlan(user, plans, first)
        return
    }
    showPlanList(user, plans)
}

/** Modelos de treino. Escolher um recarrega os planos; `back` volta sem escolher. */
function showTemplates(user: User, back?: () => void): void {
    show(c => templatesScreen(depsFor(user, c), () => void enter(user), back))
}

function showPlanList(user: User, plans: Map<string, Plan>): void {
    show(c => planListScreen(depsFor(user, c), plans, id => showPlan(user, plans, id)))
}

function showPlan(user: User, plans: Map<string, Plan>, planId: string): void {
    const plan = plans.get(planId)
    if (plan === undefined) {
        showPlanList(user, plans)
        return
    }
    show(c => planScreen(depsFor(user, c), plan, {
        back: plans.size > 1
            ? { label: 'Voltar para os planos', onClick: () => showPlanList(user, plans) }
            : { label: 'Voltar para os modelos', onClick: () => showTemplates(user, () => showPlan(user, plans, planId)) },
        openDay: (day: PlanDay) => showWorkout(user, plans, planId, plan, day),
    }))
}

function showWorkout(user: User, plans: Map<string, Plan>, planId: string, plan: Plan, day: PlanDay): void {
    show(c => workoutScreen(depsFor(user, c), plan, planId, day, {
        back: () => showPlan(user, plans, planId),
        saved: () => showPlan(user, plans, planId),
    }))
}

// ---------- início ----------

show(() => {
    const p = document.createElement('p')
    p.className = 'state state-loading'
    p.textContent = 'Carregando…'
    return p
})

onAuthStateChanged(auth, (user) => {
    if (user === null) {
        signupInFlight = false
        showLogin()
        return
    }
    if (signupInFlight) return
    void enter(user)
})
