import { Component } from '@angular/core'
import { Subscription } from 'rxjs'
import { AppService, BaseComponent, BaseTabComponent, SplitTabComponent } from 'tabby-core'
import { BaseTerminalTabComponent } from 'tabby-terminal'
import { AgentTargetService } from './target.service'

@Component({
    selector: 'tabby-agent-sidebar',
    template: `
        <div class="agent-panel">
            <div class="agent-target-card">
                <div class="agent-section-title">Terminal target</div>
                <div class="agent-candidate" *ngIf="currentTerminal as terminal; else noTerminal">
                    <span class="fas fa-terminal"></span>
                    <span class="agent-candidate-title">{{ terminal.displayTitle }}</span>
                </div>
                <ng-template #noTerminal>
                    <div class="agent-muted">Focus a terminal pane to choose a target.</div>
                </ng-template>
                <button class="btn btn-primary btn-sm agent-bind-button" (click)="bindCurrentTerminal()" [disabled]="!currentTerminal?.session?.open">Bind focused terminal</button>

                <div class="agent-bound-target" *ngIf="boundTerminal">
                    <div class="agent-bound-row">
                        <span class="fas" [class.fa-link]="bindingValid" [class.fa-triangle-exclamation]="!bindingValid"></span>
                        <strong>{{ bindingValid ? 'Bound target' : 'Binding expired' }}</strong>
                    </div>
                    <div class="agent-muted">{{ boundTerminal.displayTitle }}</div>
                    <label class="form-label" for="agent-host-label">Inner host label you confirmed (optional)</label>
                    <input id="agent-host-label" class="form-control form-control-sm" [(ngModel)]="hostLabel" [disabled]="!bindingValid" placeholder="Enter it after choosing the host in the terminal">
                    <button class="btn btn-outline-secondary btn-sm mt-2" (click)="clearBinding()">Unbind</button>
                </div>
            </div>

            <div class="agent-phase-note">
                <div class="agent-section-title">Agent</div>
                <p>Terminal binding is ready. Command approval and execution will be added in the next implementation phase.</p>
                <p class="agent-muted">The target stays on this terminal session when you switch tabs. A reconnect or closed session requires a new binding.</p>
            </div>
        </div>
    `,
    styles: [`
        :host { display: block; width: 100%; height: 100%; color: var(--theme-fg); }
        .agent-panel { display: flex; flex-direction: column; width: 100%; height: 100%; overflow: auto; }
        .agent-target-card, .agent-phase-note { padding: 14px; border-bottom: 1px solid var(--theme-secondary); }
        .agent-section-title { margin-bottom: 10px; font-weight: 600; }
        .agent-candidate, .agent-bound-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .agent-candidate-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-muted { color: var(--theme-fg-more-2); font-size: 12px; }
        .agent-bind-button { margin-top: 10px; }
        .agent-bound-target { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--theme-secondary); }
        .agent-bound-target .form-label { margin-top: 12px; margin-bottom: 4px; font-size: 12px; }
        .agent-phase-note p { margin: 0 0 10px; font-size: 13px; }
        .agent-phase-note p:last-child { margin-bottom: 0; }
    `],
})
export class AgentSidebarComponent extends BaseComponent {
    currentTerminal: BaseTerminalTabComponent<any>|null = null
    hostLabel = ''

    private focusSubscriptions = new Subscription()

    constructor (private app: AppService, private target: AgentTargetService) {
        super()
        this.subscribeUntilDestroyed(this.app.activeTabChange$, () => this.watchFocusedPane())
        this.subscribeUntilDestroyed(this.app.tabsChanged$, () => this.watchFocusedPane())
        this.subscribeUntilDestroyed(this.target.binding$, binding => {
            if (!binding) {
                this.hostLabel = ''
            }
        })
        this.watchFocusedPane()
    }

    ngOnDestroy (): void {
        this.focusSubscriptions.unsubscribe()
        super.ngOnDestroy()
    }

    get boundTerminal (): BaseTerminalTabComponent<any>|null {
        return this.target.binding?.terminal ?? null
    }

    get bindingValid (): boolean {
        return this.target.isValid()
    }

    bindCurrentTerminal (): void {
        if (!this.currentTerminal) {
            return
        }
        if (this.target.bind(this.currentTerminal)) {
            this.hostLabel = ''
        }
    }

    clearBinding (): void {
        this.target.clear()
    }

    private watchFocusedPane (): void {
        this.focusSubscriptions.unsubscribe()
        this.focusSubscriptions = new Subscription()

        let tab: BaseTabComponent|null = this.app.activeTab
        while (tab instanceof SplitTabComponent) {
            const split = tab
            this.focusSubscriptions.add(split.focusChanged$.subscribe(() => this.watchFocusedPane()))
            tab = split.getFocusedTab()
        }
        this.currentTerminal = tab instanceof BaseTerminalTabComponent ? tab : null
    }
}
