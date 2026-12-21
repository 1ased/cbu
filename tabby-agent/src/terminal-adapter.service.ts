import { Injectable } from '@angular/core'
import { Subscription } from 'rxjs'
import { AgentTerminalBinding, AgentTargetService } from './target.service'

export interface ApprovedTerminalStep {
    id: string
    command: string
    binding: AgentTerminalBinding
}

export interface TerminalStepObservation {
    actionId: string
    snapshot: string|null
    snapshotAvailable: boolean
    outputChanged: boolean
    manualInputDetected: boolean
    completion: 'unknown'
}

const MAX_OBSERVATION_WAIT_MS = 5000
const MAX_COMMAND_LENGTH = 4096

@Injectable({ providedIn: 'root' })
export class TerminalAdapterService {
    private activeSessions = new WeakSet<object>()
    private sessionsAwaitingReview = new WeakSet<object>()

    constructor (private target: AgentTargetService) { }

    captureScreen (binding: AgentTerminalBinding, maxLines = 80, maxCharacters = 12000): string {
        this.assertTargetValid(binding)
        return binding.terminal.getBufferSnapshot(maxLines, maxCharacters)
    }

    async executeApprovedLine (step: ApprovedTerminalStep, observationWaitMs = 1000): Promise<TerminalStepObservation> {
        const binding = step.binding
        this.validateActionId(step.id)
        this.assertTargetValid(binding)
        this.validateCommand(step.command)

        const session = binding.session
        if (this.activeSessions.has(session) || this.sessionsAwaitingReview.has(session)) {
            throw new Error('This terminal session is busy or awaiting review')
        }

        const before = this.captureScreen(binding)
        this.activeSessions.add(session)
        const inputSubscription = new Subscription()
        let manualInputDetected = false
        let actionAttempted = false

        try {
            inputSubscription.add(binding.terminal.input$.subscribe(() => {
                manualInputDetected = true
            }))
            this.assertTargetValid(binding)
            actionAttempted = true
            this.sessionsAwaitingReview.add(session)
            binding.terminal.sendInput(`${step.command}\r`)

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
                completion: 'unknown',
            }
        } finally {
            inputSubscription.unsubscribe()
            this.activeSessions.delete(session)
            if (actionAttempted) {
                this.sessionsAwaitingReview.add(session)
            }
        }
    }

    resolveUnknownResult (binding: AgentTerminalBinding): void {
        if (!this.target.isValid(binding)) {
            throw new Error('The bound terminal session is no longer valid')
        }
        this.sessionsAwaitingReview.delete(binding.session)
    }

    private assertTargetValid (binding: AgentTerminalBinding): void {
        if (!this.target.isValid(binding)) {
            throw new Error('The bound terminal session is no longer valid')
        }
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
