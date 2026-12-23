import { Component, ElementRef, ViewChild } from '@angular/core'
import { Subscription } from 'rxjs'
import { AppService, BaseComponent, BaseTabComponent, ConfigService, SplitTabComponent, VaultService } from 'tabby-core'
import { BaseTerminalTabComponent } from 'tabby-terminal'
import { AgentCoordinatorService, AgentCoordinatorState, AgentDisplayMessage } from './coordinator.service'
import { isAgentEndpointAllowed } from './endpointPolicy'
import { AgentTargetService } from './target.service'

const AGENT_API_KEY_SECRET_TYPE = 'tabby-agent-api-key'
const AGENT_API_KEY_SECRET_ID = 'openai-compatible'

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
                <button class="btn btn-primary btn-sm agent-bind-button" (click)="bindCurrentTerminal()" [disabled]="agentState.taskActive">Bind focused terminal</button>
                <div class="agent-binding-feedback" role="status" aria-live="polite" *ngIf="bindingMessage">{{ bindingMessage }}</div>

                <div class="agent-bound-target" *ngIf="boundTerminal">
                    <div class="agent-bound-row">
                        <span class="fas" [class.fa-link]="bindingValid" [class.fa-triangle-exclamation]="!bindingValid"></span>
                        <strong>{{ bindingValid ? 'Bound target' : 'Binding expired' }}</strong>
                    </div>
                    <div class="agent-muted">{{ boundTerminal.displayTitle }}</div>
                    <label class="form-label" for="agent-host-label">Host label you confirmed in the terminal</label>
                    <input #hostLabelInput id="agent-host-label" class="form-control form-control-sm" [(ngModel)]="hostLabel" [disabled]="!bindingValid || agentState.taskActive" maxlength="128" placeholder="For example: selected bastion host">
                    <button class="btn btn-outline-secondary btn-sm mt-2" (click)="clearBinding()" [disabled]="agentState.taskActive">Unbind</button>
                </div>
            </div>

            <details class="agent-settings">
                <summary>Model connection</summary>
                <div class="agent-settings-fields">
                    <label for="agent-endpoint">OpenAI-compatible endpoint</label>
                    <input id="agent-endpoint" class="form-control form-control-sm" [(ngModel)]="endpoint" [disabled]="agentState.busy || agentState.taskActive" placeholder="https://api.openai.com/v1">
                    <label class="agent-insecure-setting">
                        <input type="checkbox" [(ngModel)]="allowInsecureHttp" [disabled]="agentState.busy || agentState.taskActive">
                        <span>Allow remote HTTP (insecure)</span>
                    </label>
                    <div class="agent-insecure-warning" *ngIf="allowInsecureHttp">The API key and requests may be sent without encryption. Enable only on a trusted network.</div>
                    <label for="agent-model">Model name</label>
                    <input id="agent-model" class="form-control form-control-sm" [(ngModel)]="model" [disabled]="agentState.busy || agentState.taskActive" placeholder="Enter the model name supported by your endpoint">
                    <label for="agent-api-key">API key</label>
                    <input id="agent-api-key" class="form-control form-control-sm" type="password" autocomplete="off" [(ngModel)]="apiKey" [disabled]="agentState.busy || agentState.taskActive" placeholder="Kept in memory unless saved to Vault">
                    <div class="agent-settings-buttons">
                        <button class="btn btn-sm btn-secondary" (click)="saveConnectionSettings()" [disabled]="agentState.busy || agentState.taskActive">Save connection</button>
                        <button class="btn btn-sm btn-secondary" (click)="loadApiKeyFromVault()" [disabled]="agentState.busy || agentState.taskActive || !vault.isEnabled()">Load Vault key</button>
                        <button class="btn btn-sm btn-secondary" (click)="saveApiKeyToVault()" [disabled]="agentState.busy || agentState.taskActive || !vault.isEnabled() || !apiKey">Save key to Vault</button>
                    </div>
                    <div class="agent-muted">{{ connectionMessage || (vault.isEnabled() ? 'API key is not shown in chat or terminal context.' : 'Vault is disabled. The API key stays in memory for this app session.') }}</div>
                </div>
            </details>

            <div class="agent-chat">
                <div class="agent-empty-state" *ngIf="agentState.messages.length === 0">
                    Bind a terminal, confirm its host label, configure a model, then describe the task.
                </div>
                <div class="agent-message" *ngFor="let message of agentState.messages; trackBy: trackMessage" [class.agent-message-user]="message.role === 'user'" [class.agent-message-tool]="message.role === 'tool'">
                    <div class="agent-message-role">{{ message.role }}</div>
                    <div class="agent-message-text">{{ message.text }}</div>
                </div>
                <div class="agent-streaming" *ngIf="agentState.streamingText">
                    <div class="agent-message-role">Agent</div>
                    <div class="agent-message-text">{{ agentState.streamingText }}</div>
                </div>
            </div>

            <div class="agent-error" *ngIf="agentState.error">
                <div>{{ agentState.error }}</div>
                <button class="btn btn-sm btn-outline-secondary mt-2" *ngIf="agentState.taskActive && !agentState.pendingApproval && !agentState.pendingReview && !agentState.busy" (click)="retryModelRequest()">Retry model request</button>
            </div>

            <section class="agent-action-card" *ngIf="agentState.pendingApproval as approval">
                <div class="agent-section-title">Review command</div>
                <div>Target: <strong>{{ approval.targetLabel }}</strong></div>
                <pre>{{ approval.command }}</pre>
                <div class="agent-settings-buttons">
                    <button class="btn btn-primary btn-sm" (click)="approvePendingAction()" [disabled]="agentState.busy || !target.isValid(approval.binding)">Approve and run</button>
                    <button class="btn btn-outline-secondary btn-sm" (click)="rejectPendingAction()" [disabled]="agentState.busy">Reject</button>
                </div>
                <div class="agent-muted">The exact command will be sent to this terminal's existing PTY.</div>
            </section>

            <section class="agent-review-card" *ngIf="agentState.pendingReview as review">
                <div class="agent-section-title">Terminal result needs review</div>
                <div class="agent-muted">Completion is unknown. Inspect the raw terminal on the left before continuing.</div>
                <pre *ngIf="review.snapshotAvailable">{{ review.snapshot }}</pre>
                <div class="agent-muted" *ngIf="!review.snapshotAvailable">The terminal screen could not be captured.</div>
                <div class="agent-settings-buttons">
                    <button class="btn btn-primary btn-sm" (click)="continueAfterReview()" [disabled]="agentState.busy || !bindingValid">I reviewed it; continue</button>
                    <button class="btn btn-outline-secondary btn-sm" (click)="endTaskAfterReview()" [disabled]="agentState.busy">End task</button>
                </div>
            </section>

            <form class="agent-composer" (ngSubmit)="startTask()">
                <textarea class="form-control" name="agentPrompt" [(ngModel)]="prompt" rows="3" maxlength="4000" [disabled]="!canEditPrompt" placeholder="Describe one task for the bound terminal"></textarea>
                <div class="agent-muted agent-composer-hint" *ngIf="taskBlockReason && !agentState.busy && !agentState.taskActive">{{ taskBlockReason }}</div>
                <div class="agent-composer-footer">
                    <span class="agent-muted" *ngIf="agentState.busy">Thinking…</span>
                    <span class="agent-muted" *ngIf="agentState.taskActive && !agentState.busy">Task active</span>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.busy" (click)="stopTask()">Stop</button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.taskActive && !agentState.busy && !agentState.pendingApproval && !agentState.pendingReview" (click)="stopTask()">End task</button>
                    <button class="btn btn-primary btn-sm" type="submit" [disabled]="!canStartTask">Start task</button>
                </div>
            </form>
        </div>
    `,
    styles: [`
        :host { display: block; width: 100%; height: 100%; color: var(--theme-fg); }
        .agent-panel { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow-x: hidden; overflow-y: auto; }
        .agent-target-card, .agent-settings { flex: 0 0 auto; padding: 12px; border-bottom: 1px solid var(--theme-secondary); }
        .agent-section-title { margin-bottom: 8px; font-weight: 600; }
        .agent-candidate, .agent-bound-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .agent-candidate-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-muted { color: var(--theme-fg-more-2); font-size: 12px; }
        .agent-bind-button { margin-top: 8px; }
        .agent-binding-feedback { margin-top: 6px; color: var(--theme-fg-more-1); font-size: 12px; }
        .agent-bound-target { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--theme-secondary); }
        .agent-bound-target .form-label, .agent-settings-fields label { margin: 8px 0 4px; font-size: 12px; }
        .agent-settings summary { cursor: pointer; font-weight: 600; }
        .agent-settings-fields { display: flex; flex-direction: column; gap: 4px; padding-top: 8px; }
        .agent-insecure-setting { display: flex; align-items: center; gap: 8px; margin: 6px 0 0; font-size: 12px; }
        .agent-insecure-setting input { margin: 0; }
        .agent-insecure-warning { color: var(--bs-warning); font-size: 12px; }
        .agent-settings-buttons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .agent-chat { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 10px; }
        .agent-empty-state { padding: 18px 8px; color: var(--theme-fg-more-2); text-align: center; }
        .agent-message, .agent-streaming { margin: 0 0 10px; padding: 8px; border-radius: 5px; background: var(--theme-bg-more-2); }
        .agent-message-user { background: var(--theme-primary); color: var(--theme-primary-fg, var(--theme-fg)); }
        .agent-message-tool { border-left: 3px solid var(--theme-secondary); }
        .agent-message-role { margin-bottom: 4px; font-size: 11px; font-weight: 700; text-transform: uppercase; opacity: .75; }
        .agent-message-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
        .agent-action-card, .agent-review-card, .agent-error { flex: 0 0 auto; padding: 12px; border-top: 1px solid var(--theme-secondary); }
        .agent-review-card { background: var(--theme-bg-more-2); }
        .agent-action-card pre, .agent-review-card pre { max-height: 180px; overflow: auto; margin: 8px 0; padding: 8px; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--theme-bg); color: var(--theme-fg); }
        .agent-error { color: var(--bs-danger); }
        .agent-composer { flex: 0 0 auto; padding: 10px; border-top: 1px solid var(--theme-secondary); }
        .agent-composer textarea { resize: vertical; max-height: 160px; }
        .agent-composer-hint { margin-top: 6px; }
        .agent-composer-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 8px; }
        .agent-composer-footer .agent-muted { margin-right: auto; }
    `],
})
export class AgentSidebarComponent extends BaseComponent {
    currentTerminal: BaseTerminalTabComponent<any>|null = null
    agentState: AgentCoordinatorState
    endpoint: string
    model: string
    apiKey = ''
    allowInsecureHttp = false
    prompt = ''
    hostLabel = ''
    bindingMessage = ''
    connectionMessage = ''

    @ViewChild('hostLabelInput') private hostLabelInput?: ElementRef<HTMLInputElement>

    private focusSubscriptions = new Subscription()

    constructor (
        private app: AppService,
        public target: AgentTargetService,
        private coordinator: AgentCoordinatorService,
        private config: ConfigService,
        public vault: VaultService,
    ) {
        super()
        this.agentState = this.coordinator.state
        this.endpoint = this.config.store.agent.model.endpoint
        this.model = this.config.store.agent.model.model
        this.allowInsecureHttp = this.config.store.agent.model.allowInsecureHttp ?? false
        this.subscribeUntilDestroyed(this.app.activeTabChange$, () => this.watchFocusedPane())
        this.subscribeUntilDestroyed(this.app.tabsChanged$, () => this.watchFocusedPane())
        this.subscribeUntilDestroyed(this.target.binding$, binding => {
            if (!binding) {
                this.hostLabel = ''
            } else if (!binding.valid) {
                this.bindingMessage = 'The terminal session changed or closed. Bind the focused terminal again.'
            }
        })
        this.subscribeUntilDestroyed(this.coordinator.state$, state => {
            this.agentState = state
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

    get canStartTask (): boolean {
        return this.bindingValid
            && !!this.hostLabel.trim()
            && isAgentEndpointAllowed(this.endpoint, this.allowInsecureHttp)
            && !!this.model.trim()
            && !!this.apiKey.trim()
            && !!this.prompt.trim()
            && !this.agentState.busy
            && !this.agentState.taskActive
    }

    get canEditPrompt (): boolean {
        return !this.agentState.busy && !this.agentState.taskActive
    }

    get taskBlockReason (): string {
        if (!this.bindingValid) {
            return 'Bind an active terminal before starting a task.'
        }
        if (!this.hostLabel.trim()) {
            return 'Enter the host label you confirmed in the terminal.'
        }
        if (!isAgentEndpointAllowed(this.endpoint, this.allowInsecureHttp)) {
            return 'Use HTTPS for remote model endpoints or enable Allow remote HTTP (insecure).'
        }
        if (!this.model.trim()) {
            return 'Enter the model name supported by your endpoint.'
        }
        if (!this.apiKey.trim()) {
            return 'Complete Model connection, including an API key.'
        }
        if (!this.prompt.trim()) {
            return 'Describe the task to enable Start task.'
        }
        return ''
    }

    bindCurrentTerminal (): void {
        const terminal = this.currentTerminal
        if (!terminal) {
            this.bindingMessage = 'Focus a terminal pane before binding.'
            return
        }
        if (!terminal.session?.open) {
            this.bindingMessage = 'This terminal is not connected. Connect it before binding.'
            return
        }

        const currentBinding = this.target.binding
        if (this.target.isValid(currentBinding) && currentBinding.terminal === terminal) {
            this.bindingMessage = 'This terminal is already bound. Enter or edit the host label below.'
            this.focusHostLabel()
            return
        }

        if (this.target.bind(terminal)) {
            this.hostLabel = ''
            this.bindingMessage = `Bound to ${terminal.displayTitle}. Enter the host label you confirmed in this terminal.`
            this.focusHostLabel()
        } else {
            this.bindingMessage = 'Could not bind this terminal. Check that its session is still connected.'
        }
    }

    clearBinding (): void {
        this.target.clear()
        this.bindingMessage = 'Terminal unbound.'
    }

    async saveConnectionSettings (): Promise<void> {
        const endpoint = this.endpoint.trim().replace(/\/+$/, '')
        if (!isAgentEndpointAllowed(endpoint, this.allowInsecureHttp)) {
            this.connectionMessage = 'Use HTTPS for remote endpoints or enable Allow remote HTTP (insecure). Do not put keys or tokens in the URL.'
            return
        }
        if (!this.model.trim()) {
            this.connectionMessage = 'Enter the model name supported by this endpoint.'
            return
        }
        this.config.store.agent.model.endpoint = endpoint
        this.config.store.agent.model.model = this.model.trim()
        this.config.store.agent.model.allowInsecureHttp = this.allowInsecureHttp
        try {
            await this.config.save()
            this.connectionMessage = 'Model endpoint saved.'
        } catch {
            this.connectionMessage = 'Could not save model settings.'
        }
    }

    async loadApiKeyFromVault (): Promise<void> {
        if (!this.vault.isEnabled()) {
            this.connectionMessage = 'Enable Vault in Tabby settings to save API keys.'
            return
        }
        try {
            const secret = await this.vault.getSecret(AGENT_API_KEY_SECRET_TYPE, { id: AGENT_API_KEY_SECRET_ID })
            if (!secret) {
                this.connectionMessage = 'No Agent API key was found in Vault.'
                return
            }
            this.apiKey = secret.value
            this.connectionMessage = 'API key loaded from Vault.'
        } catch {
            this.connectionMessage = 'Could not load the API key from Vault.'
        }
    }

    async saveApiKeyToVault (): Promise<void> {
        if (!this.vault.isEnabled()) {
            this.connectionMessage = 'Enable Vault in Tabby settings to save API keys.'
            return
        }
        if (!this.apiKey.trim()) {
            this.connectionMessage = 'Enter an API key first.'
            return
        }
        try {
            await this.vault.addSecret({
                type: AGENT_API_KEY_SECRET_TYPE,
                key: { id: AGENT_API_KEY_SECRET_ID, description: 'Tabby Agent model API key' },
                value: this.apiKey,
            })
            this.connectionMessage = 'API key saved in Vault.'
        } catch {
            this.connectionMessage = 'Could not save the API key in Vault.'
        }
    }

    async startTask (): Promise<void> {
        if (!this.canStartTask) {
            return
        }
        const task = this.prompt
        try {
            await this.coordinator.startTask(task, this.hostLabel, {
                endpoint: this.endpoint.trim(),
                model: this.model.trim(),
                apiKey: this.apiKey,
                allowInsecureHttp: this.allowInsecureHttp,
            })
            this.prompt = ''
        } catch (error) {
            this.connectionMessage = String(error)
        }
    }

    approvePendingAction (): void {
        this.coordinator.approvePendingAction().catch(error => {
            this.connectionMessage = String(error)
        })
    }

    rejectPendingAction (): void {
        this.coordinator.rejectPendingAction()
    }

    continueAfterReview (): void {
        this.coordinator.continueAfterReview().catch(error => {
            this.connectionMessage = String(error)
        })
    }

    endTaskAfterReview (): void {
        this.coordinator.endTaskAfterReview()
    }

    retryModelRequest (): void {
        this.coordinator.retryModelRequest().catch(error => {
            this.connectionMessage = String(error)
        })
    }

    stopTask (): void {
        this.coordinator.stop()
    }

    trackMessage (_index: number, message: AgentDisplayMessage): string {
        return message.id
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

    private focusHostLabel (): void {
        setTimeout(() => this.hostLabelInput?.nativeElement.focus())
    }
}
