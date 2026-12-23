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
    private bindingSubscriptions = new Subscription()

    get binding$ (): Observable<AgentTerminalBinding|null> { return this.bindingChanged }
    get binding (): AgentTerminalBinding|null { return this.bindingChanged.value }

    bind (terminal: BaseTerminalTabComponent<any>): AgentTerminalBinding|null {
        const session = terminal.session
        if (!session?.open) {
            return null
        }

        this.bindingSubscriptions.unsubscribe()
        this.bindingSubscriptions = new Subscription()
        const binding: AgentTerminalBinding = {
            bindingId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            terminal,
            session,
            sessionGeneration: terminal.sessionGeneration,
            valid: true,
        }
        this.bindingChanged.next(binding)

        this.bindingSubscriptions.add(terminal.sessionChanged$.subscribe(() => this.invalidate()))
        this.bindingSubscriptions.add(terminal.destroyed$.subscribe(() => this.invalidate()))
        this.bindingSubscriptions.add(session.closed$.subscribe(() => this.invalidate()))
        this.bindingSubscriptions.add(session.destroyed$.subscribe(() => this.invalidate()))
        return binding
    }

    clear (): void {
        this.bindingSubscriptions.unsubscribe()
        this.bindingSubscriptions = new Subscription()
        this.bindingChanged.next(null)
    }

    isValid (binding = this.binding): binding is AgentTerminalBinding {
        return !!binding?.valid
            && this.binding === binding
            && binding.terminal.session === binding.session
            && binding.terminal.sessionGeneration === binding.sessionGeneration
            && binding.session.open
    }

    invalidate (): void {
        const binding = this.binding
        if (binding?.valid) {
            this.bindingChanged.next({ ...binding, valid: false })
        }
    }
}
