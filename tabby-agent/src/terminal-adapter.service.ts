import { Injectable } from '@angular/core'
import { Subscription } from 'rxjs'
import { AgentTerminalBinding, AgentTargetService } from './target.service'

export interface ApprovedTerminalStep {
    id: string
    threadId: string
    command: string
    binding: AgentTerminalBinding
}

export interface TerminalStepObservation {
    actionId: string
    snapshot: string|null
    snapshotAvailable: boolean
    outputChanged: boolean
    manualInputDetected: boolean
    submissionError: boolean
    completion: 'unknown'
}

const MAX_OBSERVATION_WAIT_MS = 5000
const MAX_COMMAND_LENGTH = 4096

@Injectable({ providedIn: 'root' })
export class TerminalAdapterService {
    private activeSessions = new WeakSet()
    private readonly sessionsAwaitingReview = new Map<object, Set<string>>()
    private readonly restoredReviewLocks = new Set<string>()

    constructor (private target: AgentTargetService) { }

    lockForReview (binding: AgentTerminalBinding, reviewKey: string): void {
        this.assertTargetValid(binding)
        this.addReviewLock(binding.session, reviewKey)
    }

    registerRestoredReview (reviewKey: string): void {
        this.restoredReviewLocks.add(reviewKey)
    }

    bindRestoredReview (reviewKey: string, binding: AgentTerminalBinding): void {
        this.lockForReview(binding, reviewKey)
        this.restoredReviewLocks.delete(reviewKey)
    }

    clearRestoredReview (reviewKey: string): void {
        this.restoredReviewLocks.delete(reviewKey)
    }

    get unboundRestoredReviewCount (): number {
        return this.restoredReviewLocks.size
    }

    captureScreen (binding: AgentTerminalBinding, maxLines = 80, maxCharacters = 12000): string {
        this.assertTargetValid(binding)
        return binding.terminal.getBufferSnapshot(maxLines, maxCharacters)
    }

    validateProposal (actionId: string, command: string): void {
        this.validateActionId(actionId)
        this.validateCommand(command)
    }

    assertWritable (binding: AgentTerminalBinding, allowedReviewKey?: string): void {
        this.assertTargetValid(binding)
        if (this.restoredReviewLocks.size) {
            throw new Error('Rebind every terminal with a pending review from the previous run before sending Agent commands.')
        }
        const session = binding.session
        const reviewLocks = this.sessionsAwaitingReview.get(session)
        const hasOtherReviewLock = !!reviewLocks && [...reviewLocks].some(key => key !== allowedReviewKey)
        if (this.activeSessions.has(session) || hasOtherReviewLock) {
            throw new Error('This terminal session is busy or awaiting review')
        }
    }

    async executeApprovedLine (step: ApprovedTerminalStep, observationWaitMs = 1000): Promise<TerminalStepObservation> {
        const binding = step.binding
        this.validateProposal(step.id, step.command)
        const reviewKey = this.reviewKey(step.threadId, step.id)
        this.assertWritable(binding, reviewKey)
        const session = binding.session

        const before = this.captureScreen(binding)
        this.activeSessions.add(session)
        const inputSubscription = new Subscription()
        let manualInputDetected = false
        let submissionError = false

        try {
            inputSubscription.add(binding.terminal.input$.subscribe(() => {
                manualInputDetected = true
            }))
            this.assertTargetValid(binding)
            this.addReviewLock(session, reviewKey)
            try {
                binding.terminal.sendInput(`${step.command}\r`)
            } catch (_error) {
                submissionError = true
            }

            const boundedWaitMs = Number.isFinite(observationWaitMs)
                ? Math.max(0, Math.min(Math.floor(observationWaitMs), MAX_OBSERVATION_WAIT_MS))
                : 1000
            await new Promise(resolve => setTimeout(resolve, boundedWaitMs))

            let after: string|null = null
            let snapshotAvailable = false
            if (this.target.isValid(binding)) {
                try {
                    after = this.captureScreen(binding)
                    snapshotAvailable = true
                } catch (_error) {
                    after = null
                }
            }
            return {
                actionId: step.id,
                snapshot: after,
                snapshotAvailable,
                outputChanged: after !== null && after !== before,
                manualInputDetected,
                submissionError,
                completion: 'unknown',
            }
        } finally {
            inputSubscription.unsubscribe()
            this.activeSessions.delete(session)
        }
    }

    resolveUnknownResult (binding: AgentTerminalBinding, reviewKey: string): void {
        if (!this.target.isValid(binding)) {
            throw new Error('The bound terminal session is no longer valid')
        }
        this.removeReviewLock(binding.session, reviewKey)
    }

    abandonUnknownResult (binding: AgentTerminalBinding, reviewKey: string): void {
        this.removeReviewLock(binding.session, reviewKey)
    }

    private assertTargetValid (binding: AgentTerminalBinding): void {
        if (!this.target.isValid(binding)) {
            throw new Error('The bound terminal session is no longer valid')
        }
    }

    private addReviewLock (session: object, reviewKey: string): void {
        let locks = this.sessionsAwaitingReview.get(session)
        if (!locks) {
            locks = new Set<string>()
            this.sessionsAwaitingReview.set(session, locks)
        }
        locks.add(reviewKey)
    }

    private removeReviewLock (session: object, reviewKey: string): void {
        const locks = this.sessionsAwaitingReview.get(session)
        if (!locks) { return }
        locks.delete(reviewKey)
        if (!locks.size) { this.sessionsAwaitingReview.delete(session) }
    }

    private reviewKey (threadId: string, actionId: string): string {
        return `${threadId}:${actionId}`
    }

    private validateCommand (command: string): void {
        if (!command.trim()) {
            throw new Error('Command cannot be empty')
        }
        if (command.length > MAX_COMMAND_LENGTH) {
            throw new Error(`Command exceeds the ${MAX_COMMAND_LENGTH} character limit`)
        }
        if (/[\u0000-\u001f\u007f]/.test(command)) {
            throw new Error('Command must be a single line without control characters')
        }
    }

    private validateActionId (actionId: string): void {
        if (!actionId.trim() || actionId.length > 128) {
            throw new Error('Action ID must contain 1 to 128 characters')
        }
    }
}
