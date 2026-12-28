import { Injectable } from '@angular/core'
import { BehaviorSubject, Observable, Subscription } from 'rxjs'
import { BaseSession, BaseTerminalTabComponent } from 'tabby-terminal'

export interface AgentTerminalBinding {
    bindingId: string
    terminal: BaseTerminalTabComponent<any>
    session: BaseSession
    sessionGeneration: number
    valid: boolean
}

@Injectable({ providedIn: 'root' })
export class AgentTargetService {
    private bindingChanged = new BehaviorSubject<AgentTerminalBinding|null>(null)
    private bindingSubscriptions = new Map<AgentTerminalBinding, Subscription>()

    get binding$ (): Observable<AgentTerminalBinding|null> { return this.bindingChanged }
    get binding (): AgentTerminalBinding|null { return this.bindingChanged.value }

    bind (terminal: BaseTerminalTabComponent<any>): AgentTerminalBinding|null {
        const session = terminal.session
        if (!session?.open) {
            return null
        }

        const existing = [...this.bindingSubscriptions.keys()].find(binding => binding.valid
            && binding.terminal === terminal
            && binding.session === session
            && binding.sessionGeneration === terminal.sessionGeneration)
        if (existing) {
            this.bindingChanged.next(existing)
            return existing
        }
        const binding: AgentTerminalBinding = {
            bindingId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            terminal,
            session,
            sessionGeneration: terminal.sessionGeneration,
            valid: true,
        }
        const subscriptions = new Subscription()
        this.bindingSubscriptions.set(binding, subscriptions)
        this.bindingChanged.next(binding)

        subscriptions.add(terminal.sessionChanged$.subscribe(() => this.invalidate(binding)))
        subscriptions.add(terminal.destroyed$.subscribe(() => this.invalidate(binding)))
        subscriptions.add(session.closed$.subscribe(() => this.invalidate(binding)))
        subscriptions.add(session.destroyed$.subscribe(() => this.invalidate(binding)))
        return binding
    }

    clear (): void {
        this.bindingChanged.next(null)
    }

    selectBinding (binding: AgentTerminalBinding|null): void {
        this.bindingChanged.next(this.isValid(binding) ? binding : null)
    }

    isValid (binding = this.binding): binding is AgentTerminalBinding {
        return !!binding?.valid
            && binding.terminal.session === binding.session
            && binding.terminal.sessionGeneration === binding.sessionGeneration
            && binding.session.open
    }

    invalidate (binding = this.binding): void {
        if (!binding?.valid) { return }
        binding.valid = false
        this.bindingSubscriptions.get(binding)?.unsubscribe()
        this.bindingSubscriptions.delete(binding)
        if (this.binding === binding) {
            this.bindingChanged.next(binding)
        }
    }
}
