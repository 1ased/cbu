import { Component, ElementRef, ViewChild } from '@angular/core'
import { interval, Subscription } from 'rxjs'
import { AppService, BaseComponent, BaseTabComponent, ConfigService, SplitTabComponent, VaultService } from 'tabby-core'
import { BaseTerminalTabComponent } from 'tabby-terminal'
import { AgentCoordinatorService, AgentCoordinatorState } from './coordinator.service'
import { isAgentEndpointAllowed } from './endpointPolicy'
import { AgentTimelineItem, createAgentTimelineItems } from './task-session.timeline'
import { AgentTargetService } from './target.service'

const AGENT_API_KEY_SECRET_TYPE = 'tabby-agent-api-key'
const AGENT_API_KEY_SECRET_ID = 'openai-compatible'

@Component({
    selector: 'tabby-agent-sidebar',
    template: `
        <div class="agent-panel" (keydown)="isolateAgentPaste($event)">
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
                <ng-container *ngIf="agentState.thread as thread; else emptyState">
                    <div class="agent-thread-summary">
                        <div class="agent-thread-heading">
                            <strong>{{ thread.title }}</strong>
                            <span class="agent-thread-status">{{ threadStatusLabel }}</span>
                        </div>
                        <div class="agent-muted" *ngIf="thread.targetLabel">Bound to {{ thread.targetLabel }}</div>
                    </div>
                    <div class="agent-timeline agent-conversation">
                        <ng-container *ngFor="let item of conversationItems; trackBy: trackTimelineItem">
                            <article class="agent-timeline-item" [ngClass]="item.kind === 'user' ? 'agent-timeline-user' : 'agent-timeline-assistant'" [class.agent-message-streaming]="item.streaming">
                                <div class="agent-timeline-heading">
                                    <strong>{{ item.title }}</strong>
                                    <div class="agent-message-actions">
                                        <time *ngIf="!item.streaming">{{ item.timestamp | date: 'shortTime' }}</time>
                                        <span class="agent-streaming-label" *ngIf="item.streaming">Responding</span>
                                        <ng-container *ngIf="item.kind === 'user'">
                                            <button class="agent-copy-button" type="button" (click)="copyMessage(item.id, item.text)" [attr.aria-label]="copiedMessageId === item.id ? 'Copied question' : 'Copy question'" [title]="copiedMessageId === item.id ? 'Copied' : 'Copy question'">
                                                <span class="fas" [class.fa-check]="copiedMessageId === item.id" [class.fa-copy]="copiedMessageId !== item.id"></span>
                                            </button>
                                            <button class="agent-copy-button" type="button" (click)="editQuestion(item.text)" [disabled]="!canEditPrompt || !item.text" aria-label="Edit question" title="Edit question">
                                                <span class="fas fa-edit"></span>
                                            </button>
                                        </ng-container>
                                        <button *ngIf="item.kind === 'assistant' && item.text" class="agent-copy-button" type="button" (click)="copyMessage(item.id, item.text)" [attr.aria-label]="copiedMessageId === item.id ? 'Copied reply' : 'Copy reply'" [title]="copiedMessageId === item.id ? 'Copied' : 'Copy reply'">
                                            <span class="fas" [class.fa-check]="copiedMessageId === item.id" [class.fa-copy]="copiedMessageId !== item.id"></span>
                                        </button>
                                    </div>
                                </div>
                                <div class="agent-message-text" *ngIf="item.kind === 'user' && item.text">{{ item.text }}</div>
                                <div class="agent-markdown" *ngIf="item.kind === 'assistant' && item.text" [innerHTML]="item.text | agentMarkdown"></div>
                            </article>
                        </ng-container>
                    </div>
                    <details class="agent-work-details" [open]="agentState.taskActive">
                        <summary>
                            <span>Worked for {{ workedDuration }}</span>
                            <span class="agent-work-summary">{{ workSummary }}</span>
                        </summary>
                        <div class="agent-work-body">
                            <article class="agent-timeline-item agent-work-item" *ngFor="let item of activityItems; trackBy: trackTimelineItem" [class.agent-timeline-command]="item.kind === 'command'" [class.agent-timeline-observation]="item.kind === 'observation'" [class.agent-timeline-progress]="item.kind === 'progress'" [class.agent-timeline-error]="item.kind === 'error'">
                                <div class="agent-timeline-heading">
                                    <strong>{{ item.title }}</strong>
                                    <time>{{ item.timestamp | date: 'shortTime' }}</time>
                                </div>
                                <div class="agent-message-text" *ngIf="item.text">{{ item.text }}</div>
                                <pre class="agent-timeline-command-text" *ngIf="item.command">{{ item.command }}</pre>
                                <details class="agent-timeline-snapshot" *ngIf="item.snapshot">
                                    <summary>Captured terminal screen</summary>
                                    <pre>{{ item.snapshot }}</pre>
                                </details>
                            </article>
                            <section class="agent-reported-files" *ngIf="reportedFiles.length">
                                <strong>Files reported by Agent</strong>
                                <ul>
                                    <li *ngFor="let file of reportedFiles"><code>{{ file }}</code></li>
                                </ul>
                                <div class="agent-muted">Based on the final response and observed terminal output; the app has not independently inspected the target filesystem.</div>
                            </section>
                            <div class="agent-muted" *ngIf="!activityItems.length && !reportedFiles.length">{{ activityEmptyMessage }}</div>
                        </div>
                    </details>
                    <div class="agent-copy-feedback" role="status" aria-live="polite" *ngIf="copyFeedback">{{ copyFeedback }}</div>
                </ng-container>
                <ng-template #emptyState>
                    <div class="agent-empty-state">
                        Configure a model and describe what you need. Bind a terminal when the task requires access to a selected machine.
                    </div>
                </ng-template>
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
                <div class="agent-muted">After you continue, the Agent will interpret this output and reply in chat.</div>
                <pre *ngIf="review.snapshotAvailable">{{ review.snapshot }}</pre>
                <div class="agent-muted" *ngIf="!review.snapshotAvailable">The terminal screen could not be captured.</div>
                <div class="agent-settings-buttons">
                    <button class="btn btn-primary btn-sm" (click)="continueAfterReview()" [disabled]="agentState.busy || !bindingValid">I reviewed it; continue</button>
                    <button class="btn btn-outline-secondary btn-sm" (click)="endTaskAfterReview()" [disabled]="agentState.busy">End task</button>
                </div>
            </section>

            <form class="agent-composer" (ngSubmit)="startTask()">
                <textarea #agentPromptInput class="form-control" name="agentPrompt" [(ngModel)]="prompt" rows="3" maxlength="4000" [disabled]="!canEditPrompt" placeholder="Ask a question or describe a task"></textarea>
                <div class="agent-muted agent-composer-hint" *ngIf="taskBlockReason && !agentState.busy && !agentState.taskActive">{{ taskBlockReason }}</div>
                <div class="agent-composer-footer">
                    <span class="agent-muted" *ngIf="editingQuestion">Editing a previous question; starting creates a new task.</span>
                    <span class="agent-muted" *ngIf="agentState.busy">Working…</span>
                    <span class="agent-muted" *ngIf="agentState.taskActive && !agentState.busy">Task active</span>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.busy" (click)="stopTask()">Stop</button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.taskActive && !agentState.busy && !agentState.pendingApproval && !agentState.pendingReview" (click)="stopTask()">End task</button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="editingQuestion" (click)="cancelQuestionEdit()">Cancel edit</button>
                    <button class="btn btn-primary btn-sm" type="submit" [disabled]="!canStartTask">{{ editingQuestion ? 'Start new task' : 'Start task' }}</button>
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
        .agent-thread-summary { padding: 2px 2px 10px; border-bottom: 1px solid var(--theme-secondary); }
        .agent-thread-heading, .agent-timeline-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
        .agent-thread-heading strong { min-width: 0; overflow-wrap: anywhere; }
        .agent-thread-status { flex: 0 0 auto; padding: 2px 8px; border: 1px solid var(--theme-secondary); border-radius: 999px; background: var(--theme-bg); color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-timeline { margin-top: 10px; padding-left: 10px; border-left: 1px solid var(--theme-secondary); }
        .agent-work-details { margin: 4px 0 10px; color: var(--theme-fg-more-1); }
        .agent-work-details > summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; cursor: pointer; list-style-position: inside; }
        .agent-work-summary { color: var(--theme-fg-more-2); font-size: 12px; }
        .agent-work-body { margin: 8px 0 0 10px; padding-left: 10px; border-left: 1px solid var(--theme-secondary); }
        .agent-work-item { margin-bottom: 8px; }
        .agent-reported-files { margin: 8px 0; padding: 8px; border-radius: 5px; background: var(--theme-bg-more-2); font-size: 12px; }
        .agent-reported-files ul { margin: 6px 0; padding-left: 20px; }
        .agent-reported-files code { color: var(--theme-fg); overflow-wrap: anywhere; }
        .agent-message-actions { display: flex; align-items: center; gap: 8px; }
        .agent-streaming-label { color: var(--theme-fg-more-2); font-size: 10px; }
        .agent-copy-button { display: inline-flex; min-width: 24px; min-height: 24px; align-items: center; justify-content: center; padding: 2px 4px; border: 0; border-radius: 4px; background: transparent; color: var(--theme-fg-more-2); cursor: pointer; }
        .agent-copy-button:hover, .agent-copy-button:focus-visible { background: var(--theme-bg); color: var(--theme-fg); }
        .agent-copy-feedback { padding: 2px 0 8px; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-timeline-item { margin: 0 0 10px; padding: 8px; border-radius: 5px; background: var(--theme-bg-more-2); }
        .agent-timeline-item { border-left: 3px solid var(--theme-secondary); }
        .agent-conversation, .agent-conversation * { user-select: text; -webkit-user-select: text; }
        .agent-timeline-user { border-left-color: var(--theme-primary); }
        .agent-timeline-assistant { border-left-color: var(--theme-success, var(--theme-secondary)); }
        .agent-timeline-command { border-left-color: var(--bs-warning); }
        .agent-timeline-observation { border-left-color: var(--theme-info, var(--theme-secondary)); }
        .agent-timeline-progress { border-left-color: var(--theme-primary); }
        .agent-timeline-error { border-left-color: var(--bs-danger); }
        .agent-timeline-heading { margin-bottom: 4px; font-size: 12px; }
        .agent-timeline-heading time { flex: 0 0 auto; color: var(--theme-fg-more-2); font-size: 10px; }
        .agent-message-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; user-select: text; -webkit-user-select: text; }
        .agent-markdown { overflow-wrap: anywhere; font-size: 13px; line-height: 1.55; user-select: text; -webkit-user-select: text; }
        .agent-markdown * { user-select: text; -webkit-user-select: text; }
        :host ::ng-deep .agent-markdown > :first-child { margin-top: 0; }
        :host ::ng-deep .agent-markdown > :last-child { margin-bottom: 0; }
        :host ::ng-deep .agent-markdown p { margin: 0 0 9px; }
        :host ::ng-deep .agent-markdown ul, :host ::ng-deep .agent-markdown ol { margin: 0 0 9px; padding-left: 22px; }
        :host ::ng-deep .agent-markdown h1, :host ::ng-deep .agent-markdown h2, :host ::ng-deep .agent-markdown h3, :host ::ng-deep .agent-markdown h4 { margin: 12px 0 6px; font-size: 1.08em; font-weight: 700; }
        :host ::ng-deep .agent-markdown pre { max-height: 280px; overflow: auto; margin: 8px 0; padding: 9px; border-radius: 4px; background: var(--theme-bg); color: var(--theme-fg); }
        :host ::ng-deep .agent-markdown pre code { padding: 0; background: transparent; }
        :host ::ng-deep .agent-markdown :not(pre) > code { padding: 1px 4px; border-radius: 3px; background: var(--theme-bg); }
        :host ::ng-deep .agent-markdown table { width: 100%; border-collapse: collapse; margin: 8px 0; }
        :host ::ng-deep .agent-markdown th, :host ::ng-deep .agent-markdown td { padding: 4px 7px; border: 1px solid var(--theme-secondary); text-align: left; }
        :host ::ng-deep .agent-markdown blockquote { margin: 8px 0; padding-left: 10px; border-left: 2px solid var(--theme-secondary); color: var(--theme-fg-more-2); }
        :host ::ng-deep .agent-markdown a { color: var(--theme-primary); }
        .agent-timeline-command-text, .agent-timeline-snapshot pre { max-height: 180px; overflow: auto; margin: 6px 0 0; padding: 7px; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--theme-bg); color: var(--theme-fg); font-size: 12px; user-select: text; -webkit-user-select: text; }
        .agent-timeline-snapshot { margin-top: 6px; font-size: 11px; }
        .agent-timeline-snapshot summary { color: var(--theme-fg-more-2); cursor: pointer; }
        .agent-action-card, .agent-review-card, .agent-error { flex: 0 0 auto; padding: 12px; border-top: 1px solid var(--theme-secondary); }
        .agent-review-card { background: var(--theme-bg-more-2); }
        .agent-action-card pre, .agent-review-card pre { max-height: 180px; overflow: auto; margin: 8px 0; padding: 8px; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--theme-bg); color: var(--theme-fg); user-select: text; -webkit-user-select: text; }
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
    copiedMessageId = ''
    copyFeedback = ''
    editingQuestion = false
    private clockNow = Date.now()

    @ViewChild('hostLabelInput') private hostLabelInput?: ElementRef<HTMLInputElement>
    @ViewChild('agentPromptInput') private agentPromptInput?: ElementRef<HTMLTextAreaElement>

    private focusSubscriptions = new Subscription()
    private clockSubscription = new Subscription()
    private cachedThread: AgentCoordinatorState['thread'] = null
    private cachedTimelineItems: AgentTimelineItem[] = []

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
        this.clockSubscription.add(interval(1000).subscribe(() => {
            this.clockNow = Date.now()
        }))
        this.watchFocusedPane()
    }

    ngOnDestroy (): void {
        this.focusSubscriptions.unsubscribe()
        this.clockSubscription.unsubscribe()
        super.ngOnDestroy()
    }

    get boundTerminal (): BaseTerminalTabComponent<any>|null {
        return this.target.binding?.terminal ?? null
    }

    get bindingValid (): boolean {
        return this.target.isValid()
    }

    get canStartTask (): boolean {
        return isAgentEndpointAllowed(this.endpoint, this.allowInsecureHttp)
            && !!this.model.trim()
            && !!this.apiKey.trim()
            && !!this.prompt.trim()
            && !this.agentState.busy
            && !this.agentState.taskActive
    }

    get canEditPrompt (): boolean {
        return !this.agentState.busy && !this.agentState.taskActive
    }

    get timelineItems (): AgentTimelineItem[] {
        const thread = this.agentState.thread
        if (thread !== this.cachedThread) {
            this.cachedThread = thread
            this.cachedTimelineItems = thread ? createAgentTimelineItems(thread.events) : []
        }
        return this.cachedTimelineItems
    }

    get conversationItems (): AgentTimelineItem[] {
        const items = this.timelineItems.filter(item => (item.kind === 'user' || item.kind === 'assistant')
            && !!item.text?.trim())
        const thread = this.agentState.thread
        const streamingText = this.agentState.streamingText
        if (thread && streamingText.trim()) {
            const currentTurn = thread.turns[thread.turns.length - 1]
            items.push({
                id: `${thread.id}:streaming:${currentTurn?.id ?? 'reply'}`,
                timestamp: currentTurn?.createdAt ?? thread.updatedAt,
                kind: 'assistant',
                title: 'Agent',
                text: streamingText,
                streaming: true,
            })
        }
        return items
    }

    get activityItems (): AgentTimelineItem[] {
        return this.timelineItems.filter(item => item.kind !== 'user' && item.kind !== 'assistant' && item.kind !== 'status')
    }

    get threadStatusLabel (): string {
        const thread = this.agentState.thread
        if (!thread) {
            return ''
        }
        switch (thread.status) {
            case 'planning': return 'Planning next step'
            case 'streaming': return 'Preparing response'
            case 'waitingApproval': return 'Waiting for approval'
            case 'executing': return 'Running approved command'
            case 'observing': return 'Checking terminal output'
            case 'waitingReview': return 'Review needed'
            case 'pausedDisconnected': return 'Paused · terminal disconnected'
            case 'completed': return 'Completed'
            case 'failed': return 'Failed'
            case 'cancelled': return 'Stopped'
        }
        return 'Working'
    }

    get activityEmptyMessage (): string {
        if (this.agentState.busy) {
            return this.agentState.streamingText
                ? 'The response is streaming below.'
                : 'Preparing a response…'
        }
        if (this.agentState.taskActive) {
            return 'Waiting for the next step.'
        }
        return 'No terminal commands ran for this task.'
    }

    get workedDuration (): string {
        const thread = this.agentState.thread
        if (!thread) {
            return '0 sec'
        }
        const end = this.agentState.taskActive ? this.clockNow : thread.updatedAt
        const totalSeconds = Math.floor(Math.max(0, end - thread.createdAt) / 1000)
        if (totalSeconds < 60) {
            return `${totalSeconds} sec`
        }
        const minutes = Math.floor(totalSeconds / 60)
        const seconds = totalSeconds % 60
        if (minutes < 60) {
            return `${minutes} min ${seconds} sec`
        }
        return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`
    }

    get workSummary (): string {
        const thread = this.agentState.thread
        if (!thread) {
            return ''
        }
        const commandCount = thread.events.filter(event => event.type === 'commandSent').length
        const commandSummary = `${commandCount} command${commandCount === 1 ? '' : 's'} run`
        const fileCount = this.reportedFiles.length
        const fileSummary = fileCount
            ? `${fileCount} file${fileCount === 1 ? '' : 's'} reported`
            : commandCount && !this.agentState.taskActive ? 'file changes not verified' : ''
        return [fileSummary, commandSummary].filter(Boolean).join(' · ')
    }

    get reportedFiles (): string[] {
        const finalReply = [...(this.agentState.thread?.events ?? [])].reverse().find(event => event.type === 'assistantMessage')
        if (!finalReply || finalReply.type !== 'assistantMessage') {
            return []
        }
        const lines = finalReply.text.split(/\r?\n/)
        const headingIndex = lines.findIndex(line => /^(files changed|changed files|modified files|改动文件|修改文件)$/i.exec(line.trim().replace(/^[#*_\s]+|[#*_\s:]+$/g, '')) !== null)
        if (headingIndex < 0) {
            return []
        }
        const files: string[] = []
        for (const line of lines.slice(headingIndex + 1)) {
            const entry = /^[-*+]\s+(.+)$/.exec(line.trim())?.[1]
            if (!entry) {
                if (!line.trim() && files.length) {
                    break
                }
                continue
            }
            if (/^(not verified|unknown|none|未验证|无法确认)/i.test(entry)) {
                return []
            }
            files.push(entry.replace(/`/g, ''))
        }
        return [...new Set(files)]
    }

    async copyMessage (id: string, text: string|undefined): Promise<void> {
        if (!text) {
            return
        }
        try {
            try {
                await navigator.clipboard.writeText(text)
            } catch {
                if (!this.copyWithTextarea(text)) {
                    throw new Error('Clipboard access failed')
                }
            }
            this.copiedMessageId = id
            this.copyFeedback = 'Copied to clipboard.'
            window.setTimeout(() => {
                if (this.copiedMessageId === id) {
                    this.copiedMessageId = ''
                    this.copyFeedback = ''
                }
            }, 1800)
        } catch {
            this.copyFeedback = 'Could not copy the message. Check clipboard access.'
        }
    }

    isolateAgentPaste (event: KeyboardEvent): void {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
            // Keep the browser's native paste in the focused Agent field, but
            // prevent Tabby's document-level terminal paste hotkey from seeing it.
            event.stopPropagation()
        }
    }

    editQuestion (text: string|undefined): void {
        if (!text || !this.canEditPrompt) {
            return
        }
        this.prompt = text
        this.editingQuestion = true
        window.setTimeout(() => {
            const input = this.agentPromptInput?.nativeElement
            input?.focus()
            input?.setSelectionRange(input.value.length, input.value.length)
        })
    }

    cancelQuestionEdit (): void {
        this.prompt = ''
        this.editingQuestion = false
    }

    private copyWithTextarea (text: string): boolean {
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        const copied = document.execCommand('copy')
        textarea.remove()
        return copied
    }

    get taskBlockReason (): string {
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
            }, this.editingQuestion)
            this.prompt = ''
            this.editingQuestion = false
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

    trackTimelineItem (_index: number, item: AgentTimelineItem): string {
        return item.id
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
