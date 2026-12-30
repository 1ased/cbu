import { Component, ElementRef, ViewChild } from '@angular/core'
import { interval, Subscription } from 'rxjs'
import { AppService, BaseComponent, BaseTabComponent, PlatformService, SplitTabComponent } from 'tabby-core'
import { BaseTerminalTabComponent } from 'tabby-terminal'
import { AgentCoordinatorService, AgentCoordinatorState } from './coordinator.service'
import { isAgentEndpointAllowed } from './endpointPolicy'
import { AgentTimelineItem, createAgentTimelineItems } from './task-session.timeline'
import { AgentTargetService } from './target.service'
import { StoredAgentSession } from './session-store.service'
import {
    AgentComposerPreferences,
    AgentConnectionProfile,
    AgentContextReference,
    AgentModelChoice,
    AgentReasoningEffort,
    AgentSettingsService,
} from './agent-settings.service'

@Component({
    selector: 'tabby-agent-sidebar',
    template: `
        <div class="agent-panel" (keydown)="isolateAgentPaste($event)" (click)="closeContextMenu()">
            <section class="agent-session-history">
                <div class="agent-session-toolbar">
                    <button class="agent-history-toggle" type="button" (click)="toggleSessionHistory()" [attr.aria-expanded]="historyExpanded" aria-controls="agent-session-history-list">
                        <span class="fas fa-history" aria-hidden="true"></span>
                        <span>History</span>
                        <span class="agent-history-count">{{ agentState.sessions.length }}</span>
                        <span class="fas" [class.fa-chevron-down]="!historyExpanded" [class.fa-chevron-up]="historyExpanded" aria-hidden="true"></span>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" (click)="newSession()" [disabled]="!agentState.storageReady || sessionNavigationBusy || startingTask">New chat</button>
                </div>
                <div class="agent-active-task-banner agent-muted" *ngIf="agentState.activeTaskSessionId && agentState.activeTaskSessionId !== agentState.selectedSessionId">
                    <span>{{ activeTaskSessionTitle }} · {{ activeTaskStatus }}</span>
                    <button class="btn btn-sm btn-link" type="button" (click)="openActiveTask()">Open</button>
                    <button class="btn btn-sm btn-link" type="button" (click)="stopTask()" [disabled]="!canStopActiveTask">Stop</button>
                </div>
                <div id="agent-session-history-list" class="agent-history-content" *ngIf="historyExpanded">
                    <div class="agent-storage-warning" role="status" *ngIf="agentState.unboundReviewCount">
                        {{ agentState.unboundReviewCount }} terminal review{{ agentState.unboundReviewCount === 1 ? '' : 's' }} from the previous run must be rebound before Agent commands can be sent. Open each session marked Review required and bind its original terminal; other PTYs unlock after their identity is established.
                    </div>
                    <div class="agent-session-list" *ngIf="agentState.sessions.length; else noSessions">
                        <div class="agent-session-entry" *ngFor="let session of agentState.sessions">
                            <div class="agent-session-row">
                                <div class="agent-session-title-editor" *ngIf="renameSessionId === session.id">
                                    <input #renameSessionInput class="form-control form-control-sm" type="text" [(ngModel)]="renameTitle" maxlength="80" [attr.aria-label]="'Rename ' + session.title" (keydown.enter)="$event.preventDefault(); saveSessionRename(session)" (keydown.escape)="cancelSessionRename()">
                                    <button class="btn btn-sm btn-primary" type="button" (click)="saveSessionRename(session)" [disabled]="!renameTitle.trim() || renameSaving">Save</button>
                                    <button class="btn btn-sm btn-outline-secondary" type="button" (click)="cancelSessionRename()" [disabled]="renameSaving">Cancel</button>
                                    <small class="agent-storage-error" *ngIf="renameError" role="alert">{{ renameError }}</small>
                                </div>
                                <button class="agent-session-open" *ngIf="renameSessionId !== session.id" type="button" (click)="switchSession(session.id)" [disabled]="sessionNavigationBusy || startingTask" [class.agent-session-selected]="session.id === agentState.selectedSessionId" [title]="session.title">
                                    <strong>{{ session.title }}</strong>
                                    <small>{{ storedSessionStatus(session) }}</small>
                                </button>
                                <button class="agent-copy-button agent-session-menu-toggle" *ngIf="renameSessionId !== session.id" type="button" (click)="toggleSessionActions(session.id)" [attr.aria-expanded]="openSessionActionsId === session.id" [attr.aria-controls]="'agent-session-actions-' + session.id" [attr.aria-label]="'Actions for ' + session.title" title="Session actions"><span class="fas fa-ellipsis-h" aria-hidden="true"></span></button>
                            </div>
                            <div class="agent-session-menu-content" *ngIf="openSessionActionsId === session.id" [id]="'agent-session-actions-' + session.id">
                                <button type="button" (click)="beginSessionRename(session)"><span class="fas fa-edit" aria-hidden="true"></span> Rename</button>
                                <button type="button" (click)="confirmDeleteSession(session)" [disabled]="!isSessionDeletable(session)" [title]="isSessionDeletable(session) ? 'Delete session' : sessionDeleteReason(session)"><span class="fas fa-trash" aria-hidden="true"></span> Delete</button>
                                <label><input type="checkbox" [checked]="selectedForDeletion.has(session.id)" [disabled]="!isSessionDeletable(session)" (change)="toggleSessionDeletion(session.id, $event)"> Select for cleanup</label>
                            </div>
                        </div>
                    </div>
                    <ng-template #noSessions><div class="agent-muted agent-history-empty">No saved conversations yet.</div></ng-template>
                    <div class="agent-storage-usage agent-muted">Agent storage: {{ storageUsageLabel }} · {{ agentState.storageUsage.sessions }}/50 sessions</div>
                    <div class="agent-storage-warning" *ngIf="agentState.storageUsage.warning">Agent history is using {{ storageUsageLabel }}. Delete eligible sessions to make room; history is never removed automatically.</div>
                    <div class="agent-storage-error" role="alert" *ngIf="agentState.storageError">
                        {{ agentState.storageError }}
                        <button class="btn btn-sm btn-outline-secondary mt-1" type="button" (click)="retryStorage()">Retry storage</button>
                    </div>
                    <div class="agent-session-bulk" *ngIf="selectedForDeletion.size">
                        <span>{{ selectedForDeletion.size }} selected</span>
                        <button class="btn btn-sm btn-outline-danger" type="button" (click)="confirmDeleteSelected()">Delete selected</button>
                    </div>
                </div>
            </section>
            <div class="agent-chat">
                <ng-container *ngIf="agentState.thread as thread; else emptyState">
                    <div class="agent-thread-summary">
                        <div class="agent-thread-heading">
                            <strong>{{ thread.title }}</strong>
                            <span class="agent-thread-status">{{ threadStatusLabel }}</span>
                        </div>
                        <div class="agent-muted" *ngIf="thread.targetLabel">Bound to {{ thread.targetLabel }}</div>
                        <div class="agent-muted" *ngIf="agentState.pendingReview && !agentState.reviewTargetBound">Bind the terminal that received this command before resolving the review.</div>
                        <button class="btn btn-sm btn-outline-secondary mt-2" *ngIf="thread.status === 'pausedRestart' && !agentState.pendingReview" type="button" (click)="continuePausedTask()" [disabled]="agentState.activeTaskSessionId && agentState.activeTaskSessionId !== thread.id">Continue task</button>
                    </div>
                    <div class="agent-timeline agent-conversation">
                        <ng-container *ngFor="let item of conversationItems; trackBy: trackTimelineItem">
                            <article class="agent-timeline-item" [ngClass]="item.kind === 'user' ? 'agent-timeline-user' : 'agent-timeline-assistant'" [class.agent-message-streaming]="item.streaming" [attr.aria-label]="item.kind === 'user' ? 'User message' : 'Agent response'">
                                <div class="agent-timeline-heading" *ngIf="!item.thinking">
                                    <div class="agent-message-actions">
                                        <time *ngIf="!item.streaming">{{ item.timestamp | date: 'shortTime' }}</time>
                                        <span class="agent-streaming-label" *ngIf="item.streaming && !item.thinking">Responding</span>
                                        <ng-container *ngIf="item.kind === 'user'">
                                            <button class="agent-copy-button" type="button" (click)="copyMessage(item.id, item.text)" [attr.aria-label]="copiedMessageId === item.id ? 'Copied question' : 'Copy question'" [title]="copiedMessageId === item.id ? 'Copied' : 'Copy question'">
                                                <span class="fas" [class.fa-check]="copiedMessageId === item.id" [class.fa-copy]="copiedMessageId !== item.id"></span>
                                            </button>
                                            <button class="agent-copy-button" *ngIf="isLatestQuestion(item)" type="button" (click)="editQuestion(item)" [disabled]="!canEditQuestion(item)" aria-label="Edit latest question" [title]="questionEditReason(item)">
                                                <span class="fas fa-edit"></span>
                                            </button>
                                        </ng-container>
                                        <button *ngIf="item.kind === 'assistant' && item.text" class="agent-copy-button" type="button" (click)="copyMessage(item.id, item.text)" [attr.aria-label]="copiedMessageId === item.id ? 'Copied reply' : 'Copy reply'" [title]="copiedMessageId === item.id ? 'Copied' : 'Copy reply'">
                                            <span class="fas" [class.fa-check]="copiedMessageId === item.id" [class.fa-copy]="copiedMessageId !== item.id"></span>
                                        </button>
                                    </div>
                                </div>
                                <div class="agent-thinking-indicator" *ngIf="item.thinking" role="status" aria-live="polite">
                                    <span>Thinking</span>
                                    <span class="agent-thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                                    <span class="agent-thinking-elapsed" aria-hidden="true">{{ workedDurationFor(item) }}</span>
                                </div>
                                <div class="agent-message-text" *ngIf="item.kind === 'user' && item.text" (contextmenu)="openTranscriptContextMenu($event)">{{ item.text }}</div>
                                <div class="agent-markdown" *ngIf="item.kind === 'assistant' && item.text" [innerHTML]="item.text | agentMarkdown" (click)="onMarkdownClick($event)" (contextmenu)="openTranscriptContextMenu($event)"></div>
                                <details class="agent-work-details" *ngIf="item.kind === 'assistant' && !item.thinking" [open]="item.streaming || isActiveTurn(item.turnId)">
                                    <summary>
                                        <span>Worked for {{ workedDurationFor(item) }}</span>
                                        <span class="agent-work-summary">{{ workSummaryFor(item) }}</span>
                                    </summary>
                                    <div class="agent-work-body">
                                        <article class="agent-timeline-item agent-work-item" *ngFor="let activity of activityItemsFor(item.turnId); trackBy: trackTimelineItem" [class.agent-timeline-command]="activity.kind === 'command'" [class.agent-timeline-observation]="activity.kind === 'observation'" [class.agent-timeline-progress]="activity.kind === 'progress'" [class.agent-timeline-error]="activity.kind === 'error'">
                                            <div class="agent-timeline-heading">
                                                <strong>{{ activity.title }}</strong>
                                                <time>{{ activity.timestamp | date: 'shortTime' }}</time>
                                            </div>
                                            <div class="agent-message-text" *ngIf="activity.text">{{ activity.text }}</div>
                                            <pre class="agent-timeline-command-text" *ngIf="activity.command">{{ activity.command }}</pre>
                                            <details class="agent-timeline-snapshot" *ngIf="activity.snapshot">
                                                <summary>Captured terminal screen</summary>
                                                <pre>{{ activity.snapshot }}</pre>
                                            </details>
                                        </article>
                                        <section class="agent-reported-files" *ngIf="reportedFilesFor(item.text).length">
                                            <strong>Files reported by Agent</strong>
                                            <ul>
                                                <li *ngFor="let file of reportedFilesFor(item.text)"><code>{{ file }}</code></li>
                                            </ul>
                                            <div class="agent-muted">Based on the final response and observed terminal output; the app has not independently inspected the target filesystem.</div>
                                        </section>
                                        <div class="agent-muted" *ngIf="!activityItemsFor(item.turnId).length && !reportedFilesFor(item.text).length">{{ activityEmptyMessageFor(item) }}</div>
                                    </div>
                                </details>
                            </article>
                        </ng-container>
                    </div>
                    <div class="agent-copy-feedback" role="status" aria-live="polite" *ngIf="copyFeedback">{{ copyFeedback }}</div>
                </ng-container>
                <ng-template #emptyState>
                    <div class="agent-empty-state">
                        Configure a model and describe what you need. Bind a terminal when the task requires access to a selected machine.
                    </div>
                </ng-template>
            </div>

            <details class="agent-target-card" [open]="!!agentState.pendingReview">
                <summary class="agent-target-summary">
                    <span class="fas fa-terminal" aria-hidden="true"></span>
                    <strong>Terminal</strong>
                    <span class="agent-target-state" [class.agent-target-bound]="bindingValid" [class.agent-target-invalid]="!!boundTerminal && !bindingValid">
                        {{ bindingValid ? 'Bound' : boundTerminal ? 'Binding expired' : 'Not bound' }}
                    </span>
                    <span class="agent-target-name">{{ boundTerminal?.displayTitle || currentTerminal?.displayTitle || 'Choose a terminal when needed' }}</span>
                </summary>
                <div class="agent-target-content">
                    <div class="agent-muted" *ngIf="activeTaskElsewhere">The terminal binding shown here belongs to {{ activeTaskSessionTitle }}. Its target stays fixed until that task ends.</div>
                    <div class="agent-candidate" *ngIf="currentTerminal as terminal; else noTerminal">
                        <span class="fas fa-terminal" aria-hidden="true"></span>
                        <span class="agent-candidate-title">Focused terminal: {{ terminal.displayTitle }}</span>
                    </div>
                    <ng-template #noTerminal><div class="agent-muted">Focus a terminal pane to choose a target.</div></ng-template>
                    <button class="btn btn-primary btn-sm agent-bind-button" type="button" (click)="bindCurrentTerminal()" [disabled]="agentState.taskActive || activeTaskElsewhere">Bind focused terminal</button>
                    <div class="agent-binding-feedback" role="status" aria-live="polite" *ngIf="bindingMessage">{{ bindingMessage }}</div>
                    <div class="agent-bound-target" *ngIf="boundTerminal">
                        <div class="agent-bound-row">
                            <span class="fas" [class.fa-link]="bindingValid" [class.fa-triangle-exclamation]="!bindingValid" aria-hidden="true"></span>
                            <strong>{{ bindingValid ? 'Bound target' : 'Binding expired' }}</strong>
                        </div>
                        <div class="agent-muted">{{ boundTerminal.displayTitle }}</div>
                        <label class="form-label" for="agent-host-label">Host label you confirmed in the terminal</label>
                        <input #hostLabelInput id="agent-host-label" class="form-control form-control-sm" [(ngModel)]="hostLabel" [disabled]="!bindingValid || agentState.taskActive || activeTaskElsewhere" maxlength="128" placeholder="For example: selected bastion host">
                        <button class="btn btn-outline-secondary btn-sm mt-2" type="button" (click)="clearBinding()" [disabled]="agentState.taskActive || activeTaskElsewhere">Unbind</button>
                    </div>
                </div>
            </details>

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

            <div class="agent-error" *ngIf="connectionMessage" role="status">{{ connectionMessage }}</div>

            <section class="agent-review-card" *ngIf="agentState.pendingReview as review">
                <div class="agent-section-title">Terminal result needs review</div>
                <div class="agent-muted">Completion is unknown. The Agent will not interrupt a dispatched command. If it is still running, stop it manually in the terminal (usually Ctrl+C) before choosing either review action. “End task” ends only the Agent task; it does not stop the terminal command.</div>
                <div class="agent-muted">After you continue, the Agent will interpret this output and reply in chat.</div>
                <pre *ngIf="review.snapshotAvailable">{{ review.snapshot }}</pre>
                <div class="agent-muted" *ngIf="!review.snapshotAvailable">The terminal screen could not be captured.</div>
                <div class="agent-settings-buttons">
                    <button class="btn btn-primary btn-sm" (click)="continueAfterReview()" [disabled]="agentState.busy || activeTaskElsewhere || !agentState.reviewTargetBound">I reviewed it; continue</button>
                    <button class="btn btn-outline-secondary btn-sm" (click)="endTaskAfterReview()" [disabled]="agentState.busy || activeTaskElsewhere || !agentState.reviewTargetBound">End task</button>
                </div>
            </section>

            <form class="agent-composer" (ngSubmit)="startTask()">
                <div class="agent-context-references" *ngIf="contextReferences.length">
                    <span class="agent-context-reference" *ngFor="let reference of contextReferences">
                        <span class="fas fa-quote-left" aria-hidden="true"></span><span class="agent-context-label">{{ reference.source }}</span>
                        <button type="button" [attr.aria-label]="'Remove context from ' + reference.source" (click)="removeContextReference(reference.id)">×</button>
                    </span>
                </div>
                <textarea #agentPromptInput class="form-control" name="agentPrompt" [(ngModel)]="prompt" (ngModelChange)="onDraftChanged($event)" (keydown)="onComposerKeydown($event)" (contextmenu)="openComposerContextMenu($event)" rows="3" maxlength="4000" [disabled]="!canEditPrompt" placeholder="Ask a question or describe a task"></textarea>
                <div class="agent-composer-toolbar">
                    <details class="agent-composer-popover">
                        <summary title="Add context or files"><span class="fas fa-plus" aria-hidden="true"></span></summary>
                        <div class="agent-popover-menu">
                            <button type="button" disabled title="Available in the attachments milestone">Add files <small>Coming later</small></button>
                            <button type="button" disabled title="Available in the web-search milestone">Web search <small>Coming later</small></button>
                        </div>
                    </details>
                    <details class="agent-composer-popover agent-model-popover">
                        <summary [title]="'Model: ' + (model || 'not selected')"><span class="fas fa-microchip" aria-hidden="true"></span><span class="agent-popover-summary-text">{{ model || 'Model' }}</span></summary>
                        <div class="agent-popover-menu agent-model-menu">
                            <label>Connection
                                <select class="form-select form-select-sm" aria-label="Model connection" [(ngModel)]="selectedConnectionId" name="agentConnection" (ngModelChange)="changeConnection($event)" [disabled]="!canEditPrompt">
                                    <option *ngFor="let profile of connectionProfiles" [ngValue]="profile.id">{{ profile.name }}</option>
                                </select>
                            </label>
                            <label>Model
                                <input class="form-control form-control-sm" aria-label="Model" [(ngModel)]="model" [ngModelOptions]="{standalone: true}" [attr.list]="'agent-model-options-' + selectedConnectionId" (ngModelChange)="onModelChanged($event)" (keydown.enter)="$event.preventDefault(); $event.stopPropagation()" [disabled]="!canEditPrompt" placeholder="Enter or select a model">
                                <datalist [id]="'agent-model-options-' + selectedConnectionId"><option *ngFor="let choice of modelChoices" [value]="choice.id"></option></datalist>
                            </label>
                        </div>
                    </details>
                    <details *ngIf="reasoningSupported" class="agent-composer-popover">
                        <summary [title]="'Reasoning effort: ' + reasoningLabel"><span class="fas fa-brain" aria-hidden="true"></span><span>{{ reasoningLabel }}</span></summary>
                        <div class="agent-popover-menu agent-reasoning-menu">
                            <label>Reasoning effort
                                <select class="form-select form-select-sm" aria-label="Reasoning effort" [(ngModel)]="reasoningEffort" name="agentReasoning" (ngModelChange)="onComposerPreferencesChanged()" [disabled]="!canEditPrompt">
                                    <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="very_high">Very High</option>
                                </select>
                            </label>
                        </div>
                    </details>
                    <span class="agent-composer-key-hint">Enter to send · Ctrl+Enter for newline</span>
                </div>
                <div class="agent-muted agent-composer-hint" *ngIf="taskBlockReason && !agentState.busy && !agentState.taskActive">{{ taskBlockReason }}</div>
                <div class="agent-composer-footer">
                    <span class="agent-muted" *ngIf="editingQuestion">Editing the latest question; sending replaces its reply in this session.</span>
                    <span class="agent-muted" *ngIf="draftSaveState">{{ draftSaveState }}</span>
                    <span class="agent-muted" *ngIf="agentState.busy">Working…</span>
                    <span class="agent-muted" *ngIf="agentState.taskActive && !agentState.busy">Task active</span>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.busy" (click)="stopTask()" [disabled]="agentState.thread?.status === 'executing' || agentState.thread?.status === 'observing'" [title]="agentState.thread?.status === 'executing' || agentState.thread?.status === 'observing' ? 'The approved PTY action is not interrupted; wait for its review state.' : 'Stop this task'">{{ agentState.thread?.status === 'executing' || agentState.thread?.status === 'observing' ? 'Command in progress' : 'Stop' }}</button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.taskActive && !agentState.busy" (click)="stopTask()">Stop task</button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="editingQuestion" (click)="cancelQuestionEdit()">Cancel edit</button>
                    <button class="btn btn-primary btn-sm" type="submit" [disabled]="!canStartTask">{{ editingQuestion ? 'Regenerate answer' : 'Start task' }}</button>
                </div>
            </form>
            <div class="agent-context-menu" *ngIf="contextMenu.visible" [style.left.px]="contextMenu.x" [style.top.px]="contextMenu.y" (click)="$event.stopPropagation()">
                <ng-container *ngIf="contextMenu.source === 'transcript'; else composerMenu">
                    <button type="button" (click)="copyContextSelection()">Copy</button>
                    <button type="button" (click)="addSelectionAsContext()">Add as context</button>
                </ng-container>
                <ng-template #composerMenu>
                    <button type="button" (click)="cutComposerSelection()" [disabled]="!contextMenu.selection">Cut</button>
                    <button type="button" (click)="copyContextSelection()" [disabled]="!contextMenu.selection">Copy</button>
                    <button type="button" (click)="pasteIntoComposer()">Paste</button>
                </ng-template>
            </div>
        </div>
    `,
    styles: [`
        :host { display: block; width: 100%; height: 100%; color: var(--theme-fg); }
        .agent-panel { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow-x: hidden; overflow-y: auto; }
        .agent-target-card { flex: 0 0 auto; padding: 12px; border-bottom: 1px solid var(--theme-secondary); }
        .agent-section-title { margin-bottom: 8px; font-weight: 600; }
        .agent-candidate, .agent-bound-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .agent-candidate-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-muted { color: var(--theme-fg-more-2); font-size: 12px; }
        .agent-bind-button { margin-top: 8px; }
        .agent-binding-feedback { margin-top: 6px; color: var(--theme-fg-more-1); font-size: 12px; }
        .agent-bound-target { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--theme-secondary); }
        .agent-bound-target .form-label { margin: 8px 0 4px; font-size: 12px; }
        .agent-settings-buttons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .agent-chat { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 10px; }
        .agent-session-toolbar, .agent-session-bulk { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; }
        .agent-session-toolbar .agent-muted { min-width: 0; }
        .agent-session-list { display: flex; flex-direction: column; gap: 3px; max-height: 150px; overflow: auto; margin-bottom: 8px; }
        .agent-session-row { display: flex; align-items: center; gap: 3px; min-width: 0; }
        .agent-session-title-editor { display: flex; flex: 1 1 auto; min-width: 0; align-items: center; gap: 4px; flex-wrap: wrap; }
        .agent-session-title-editor input { flex: 1 1 120px; min-width: 80px; }
        .agent-session-title-editor .agent-storage-error { flex-basis: 100%; margin: 0; }
        .agent-session-open { display: flex; flex: 1 1 auto; min-width: 0; flex-direction: column; align-items: flex-start; overflow: hidden; padding: 5px 7px; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-session-open strong { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-session-open small { color: var(--theme-fg-more-2); font-size: 10px; }
        .agent-session-selected { border-color: var(--theme-primary); background: var(--theme-bg-more-2); }
        .agent-storage-warning, .agent-storage-error { margin-bottom: 8px; padding: 7px; border-radius: 4px; font-size: 12px; }
        .agent-storage-warning { background: var(--theme-bg-more-2); color: var(--bs-warning); }
        .agent-storage-error { background: var(--theme-bg-more-2); color: var(--bs-danger); }
        .agent-storage-usage { margin-bottom: 6px; }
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
        .agent-thinking-indicator { display: flex; align-items: center; gap: 5px; min-height: 22px; color: var(--theme-fg-more-2); font-size: 12px; }
        .agent-thinking-dots { display: inline-flex; align-items: center; gap: 3px; }
        .agent-thinking-dots i { width: 3px; height: 3px; border-radius: 50%; background: currentColor; animation: agent-thinking-pulse 1.2s ease-in-out infinite; }
        .agent-thinking-dots i:nth-child(2) { animation-delay: 0.15s; }
        .agent-thinking-dots i:nth-child(3) { animation-delay: 0.3s; }
        .agent-thinking-elapsed { margin-left: 3px; font-size: 10px; opacity: 0.8; }
        @keyframes agent-thinking-pulse { 0%, 60%, 100% { opacity: 0.3; transform: translateY(0); } 30% { opacity: 1; transform: translateY(-2px); } }
        @media (prefers-reduced-motion: reduce) { .agent-thinking-dots i { animation: none; opacity: 0.65; } }
        .agent-copy-button { display: inline-flex; min-width: 24px; min-height: 24px; align-items: center; justify-content: center; padding: 2px 4px; border: 0; border-radius: 4px; background: transparent; color: var(--theme-fg-more-2); cursor: pointer; }
        .agent-copy-button:hover, .agent-copy-button:focus-visible { background: var(--theme-bg); color: var(--theme-fg); }
        .agent-copy-feedback { padding: 2px 0 8px; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-timeline-item { margin: 0 0 10px; padding: 8px; border-radius: 5px; background: var(--theme-bg-more-2); }
        .agent-timeline-item { border-left: 3px solid var(--theme-secondary); }
        .agent-conversation, .agent-conversation * { user-select: text; -webkit-user-select: text; }
        .agent-timeline-user { border-left-color: var(--theme-primary); }
        .agent-timeline-assistant { border-left-color: var(--theme-success, var(--theme-secondary)); }
        .agent-conversation { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; padding-left: 0; border-left: 0; }
        .agent-conversation > .agent-timeline-item { width: 100%; margin: 0; }
        .agent-conversation > .agent-timeline-user { width: fit-content; max-width: 85%; align-self: flex-start; padding: 8px 10px; border: 1px solid var(--theme-secondary); border-left: 3px solid var(--theme-primary); border-radius: 8px; background: var(--theme-bg-more-2); }
        .agent-conversation > .agent-timeline-assistant { display: flex; flex-direction: column; align-items: flex-end; padding: 2px 0; border: 0; background: transparent; }
        .agent-conversation .agent-timeline-heading { width: 100%; justify-content: flex-end; }
        .agent-conversation .agent-markdown { width: fit-content; max-width: 100%; align-self: flex-end; }
        .agent-conversation .agent-timeline-assistant > .agent-work-details { width: 100%; }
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
        .agent-composer-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 7px; min-width: 0; }
        .agent-composer-popover { position: relative; flex: 0 0 auto; }
        .agent-composer-popover > summary { display: flex; width: auto; max-width: 155px; min-height: 30px; align-items: center; gap: 6px; padding: 0 8px; border: 1px solid var(--theme-secondary); border-radius: 4px; cursor: pointer; list-style: none; font-size: 11px; }
        .agent-composer-popover:first-child > summary { width: 30px; justify-content: center; padding: 0; }
        .agent-popover-summary-text { max-width: 95px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-composer-popover > summary::-webkit-details-marker { display: none; }
        .agent-popover-menu { position: absolute; z-index: 30; bottom: 34px; left: 0; min-width: 180px; padding: 5px; border: 1px solid var(--theme-secondary); border-radius: 5px; background: var(--theme-bg); box-shadow: 0 5px 16px rgba(0, 0, 0, .28); }
        .agent-popover-menu button { display: flex; width: 100%; justify-content: space-between; padding: 7px; border: 0; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-popover-menu button:disabled { opacity: .55; }
        .agent-popover-menu small { color: var(--theme-fg-more-2); }
        .agent-model-menu { width: 260px; max-width: calc(100vw - 30px); }
        .agent-reasoning-menu { width: 190px; max-width: calc(100vw - 30px); }
        .agent-popover-menu label { display: block; padding: 5px; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-popover-menu .form-control, .agent-popover-menu .form-select { margin-top: 4px; }
        .agent-composer-key-hint { flex: 1 0 100%; min-width: 0; color: var(--theme-fg-more-2); font-size: 10px; }
        .agent-context-references { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 6px; }
        .agent-context-reference { display: inline-flex; max-width: 100%; align-items: center; gap: 5px; padding: 3px 6px; border: 1px solid var(--theme-secondary); border-radius: 999px; background: var(--theme-bg-more-2); font-size: 10px; }
        .agent-context-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-context-reference button { padding: 0 2px; border: 0; background: transparent; color: var(--theme-fg-more-2); }
        .agent-context-menu { position: fixed; z-index: 1000; display: flex; min-width: 160px; flex-direction: column; padding: 4px; border: 1px solid var(--theme-secondary); border-radius: 5px; background: var(--theme-bg); box-shadow: 0 5px 18px rgba(0, 0, 0, .35); }
        .agent-context-menu button { padding: 6px 9px; border: 0; border-radius: 3px; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-context-menu button:not(:disabled):hover { background: var(--theme-bg-more-2); }
        .agent-context-menu button:disabled { opacity: .5; }
        .agent-composer-hint { margin-top: 6px; }
        .agent-composer-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 8px; }
        .agent-composer-footer .agent-muted { margin-right: auto; }
        .agent-panel { overflow: hidden; }
        .agent-session-history { flex: 0 0 auto; padding: 6px 10px; border-bottom: 1px solid var(--theme-secondary); }
        .agent-history-toggle { display: inline-flex; align-items: center; gap: 8px; padding: 5px 7px; border: 0; border-radius: 4px; background: transparent; color: var(--theme-fg); font: inherit; cursor: pointer; }
        .agent-history-toggle:hover, .agent-history-toggle:focus-visible { background: var(--theme-bg-more-2); }
        .agent-history-count { min-width: 20px; padding: 1px 6px; border-radius: 999px; background: var(--theme-bg-more-2); color: var(--theme-fg-more-2); font-size: 11px; text-align: center; }
        .agent-session-toolbar { justify-content: space-between; margin: 0; }
        .agent-active-task-banner { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: 4px; padding-left: 7px; }
        .agent-history-content { max-height: 36vh; overflow-y: auto; padding: 7px 2px 2px; }
        .agent-history-empty { padding: 8px; }
        .agent-session-list { max-height: none; overflow: visible; }
        .agent-session-entry { min-width: 0; }
        .agent-session-menu-toggle { flex: 0 0 auto; }
        .agent-session-menu-content { display: flex; min-width: 0; flex-direction: column; gap: 2px; margin: 4px 0 6px; padding: 5px; border: 1px solid var(--theme-secondary); border-radius: 5px; background: var(--theme-bg); box-shadow: 0 5px 16px rgba(0, 0, 0, .28); }
        .agent-session-menu-content button, .agent-session-menu-content label { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border: 0; border-radius: 3px; background: transparent; color: var(--theme-fg); font: inherit; font-size: 12px; text-align: left; }
        .agent-session-menu-content button:not(:disabled) { cursor: pointer; }
        .agent-session-menu-content button:not(:disabled):hover, .agent-session-menu-content label:hover { background: var(--theme-bg-more-2); }
        .agent-session-menu-content button:disabled { opacity: .55; }
        .agent-session-menu-content input { margin: 0; }
        .agent-target-card { flex: 0 0 auto; padding: 0 10px; border-top: 1px solid var(--theme-secondary); border-bottom: 0; }
        .agent-target-summary { display: flex; min-height: 36px; align-items: center; gap: 8px; overflow: hidden; cursor: pointer; list-style-position: inside; }
        .agent-target-state { flex: 0 0 auto; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-target-bound { color: color-mix(in srgb, #27804a 70%, var(--theme-fg)); }
        .agent-target-invalid { color: color-mix(in srgb, #d04e48 70%, var(--theme-fg)); }
        .agent-target-name { min-width: 0; overflow: hidden; color: var(--theme-fg-more-2); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
        .agent-target-content { padding: 0 0 10px; }
        .agent-thread-summary { padding-top: 2px; }
        .agent-timeline { margin-top: 4px; }
        .agent-work-details { margin: 6px 0 0; padding-top: 4px; border-top: 1px solid color-mix(in srgb, var(--theme-secondary) 75%, transparent); }
        .agent-work-details > summary { min-height: 24px; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-work-body { margin-left: 2px; padding-left: 8px; }
        .agent-markdown { color: var(--theme-fg); }
        :host ::ng-deep .agent-markdown h1, :host ::ng-deep .agent-markdown h2, :host ::ng-deep .agent-markdown h3, :host ::ng-deep .agent-markdown h4 { color: color-mix(in srgb, #d29128 55%, var(--theme-fg)); }
        :host ::ng-deep .agent-markdown strong { color: color-mix(in srgb, #d85895 55%, var(--theme-fg)); }
        :host ::ng-deep .agent-markdown a { color: var(--theme-primary); }
        :host ::ng-deep .agent-markdown :not(pre) > code { color: color-mix(in srgb, #319767 68%, var(--theme-fg)); }
        :host ::ng-deep .agent-markdown .agent-code-block { overflow: hidden; margin: 9px 0; border: 1px solid var(--theme-secondary); border-radius: 6px; background: var(--theme-bg); }
        :host ::ng-deep .agent-markdown .agent-code-header { display: flex; min-height: 30px; align-items: center; justify-content: space-between; padding: 0 8px; border-bottom: 1px solid var(--theme-secondary); color: var(--theme-fg-more-2); font-size: 10px; }
        :host ::ng-deep .agent-markdown .agent-code-copy { padding: 3px 7px; border: 0; border-radius: 3px; background: transparent; color: var(--theme-fg-more-2); font-size: 10px; cursor: pointer; }
        :host ::ng-deep .agent-markdown .agent-code-copy:hover, :host ::ng-deep .agent-markdown .agent-code-copy:focus-visible { background: var(--theme-bg-more-2); color: var(--theme-fg); }
        :host ::ng-deep .agent-markdown .agent-code-block pre { max-height: 280px; overflow: auto; margin: 0; padding: 10px; border-radius: 0; background: transparent; white-space: pre; }
        :host ::ng-deep .agent-markdown .agent-code-block code { color: var(--theme-fg); font-size: 12px; }
        :host ::ng-deep .agent-markdown .agent-token-keyword { color: color-mix(in srgb, #8b78e6 62%, var(--theme-fg)); }
        :host ::ng-deep .agent-markdown .agent-token-string { color: color-mix(in srgb, #319767 68%, var(--theme-fg)); }
        :host ::ng-deep .agent-markdown .agent-token-comment { color: var(--theme-fg-more-2); font-style: italic; }
        :host ::ng-deep .agent-markdown .agent-token-number, :host ::ng-deep .agent-markdown .agent-token-variable { color: color-mix(in srgb, #378dbe 68%, var(--theme-fg)); }
        :host ::ng-deep .agent-markdown .agent-token-literal { color: color-mix(in srgb, #d85895 58%, var(--theme-fg)); }
    `],
})
export class AgentSidebarComponent extends BaseComponent {
    currentTerminal: BaseTerminalTabComponent<any>|null = null
    agentState: AgentCoordinatorState
    connectionProfiles: AgentConnectionProfile[] = []
    selectedConnectionId: string|null = null
    model = ''
    apiKey = ''
    reasoningEffort: AgentReasoningEffort = 'medium'
    modelChoices: AgentModelChoice[] = []
    contextReferences: AgentContextReference[] = []
    contextMenu: { visible: boolean, x: number, y: number, source: 'transcript'|'composer', selection: string, label: string } = {
        visible: false, x: 0, y: 0, source: 'transcript', selection: '', label: '',
    }

    prompt = ''
    hostLabel = ''
    bindingMessage = ''
    connectionMessage = ''
    copiedMessageId = ''
    copyFeedback = ''
    private codeCopySequence = 0
    editingQuestion = false
    draftSaveState = ''
    historyExpanded = false
    openSessionActionsId: string|null = null
    sessionNavigationBusy = false
    startingTask = false
    selectedForDeletion = new Set<string>()
    private clockNow = Date.now()
    private draftTimer: number|null = null
    private lastSelectedSessionId: string|null = null
    private startPendingSessionId: string|null = null
    private editingTurnId: string|null = null
    private draftBeforeQuestionEdit = ''

    @ViewChild('hostLabelInput') private hostLabelInput?: ElementRef<HTMLInputElement>
    @ViewChild('agentPromptInput') private agentPromptInput?: ElementRef<HTMLTextAreaElement>
    @ViewChild('renameSessionInput') private renameSessionInput?: ElementRef<HTMLInputElement>

    private focusSubscriptions = new Subscription()
    private clockSubscription = new Subscription()
    private cachedThread: AgentCoordinatorState['thread'] = null
    private cachedTimelineItems: AgentTimelineItem[] = []
    private readonly cachedActivityItemsByTurn = new Map<string, AgentTimelineItem[]>()
    private readonly cachedTurnStartedAt = new Map<string, number>()
    private readonly cachedTurnLatestEventAt = new Map<string, number>()
    private readonly sessionActionSummary = new WeakMap<StoredAgentSession, { unresolvedApproval: boolean, unresolvedAction: boolean }>()
    renameSessionId: string|null = null
    renameTitle = ''
    renameError: string|null = null
    renameSaving = false

    constructor (
        private app: AppService,
        public target: AgentTargetService,
        private coordinator: AgentCoordinatorService,
        private platform: PlatformService,
        private settings: AgentSettingsService,
    ) {
        super()
        this.agentState = this.coordinator.state
        this.subscribeUntilDestroyed(this.settings.changes$, profiles => {
            this.connectionProfiles = profiles.map(profile => ({ ...profile, models: [...profile.models] }))
            this.modelChoices = this.settings.profile(this.selectedConnectionId)?.models ?? []
            this.apiKey = ''
            const selectedConnectionStillExists = profiles.some(profile => profile.id === this.selectedConnectionId)
            if (!selectedConnectionStillExists && profiles.length && !this.agentState.busy) {
                this.loadComposerState(this.agentState.selectedSessionId)
            }
        })
        this.subscribeUntilDestroyed(this.app.activeTabChange$, () => this.watchFocusedPane())
        this.subscribeUntilDestroyed(this.app.tabsChanged$, () => this.watchFocusedPane())
        this.subscribeUntilDestroyed(this.target.binding$, binding => {
            if (!binding) {
                this.hostLabel = ''
            } else if (!binding.valid) {
                this.bindingMessage = 'The terminal session changed or closed. Bind the focused terminal again.'
            } else if (!this.activeTaskElsewhere) {
                this.hostLabel = this.agentState.thread?.targetLabel ?? ''
            }
        })
        this.subscribeUntilDestroyed(this.coordinator.state$, state => {
            this.agentState = state
            if (this.startPendingSessionId && state.activeTaskSessionId === this.startPendingSessionId) {
                this.startPendingSessionId = null
                this.startingTask = false
            }
            if (state.selectedSessionId !== this.lastSelectedSessionId) {
                this.lastSelectedSessionId = state.selectedSessionId
                this.editingQuestion = false
                this.editingTurnId = null
                this.prompt = state.sessions.find(session => session.id === state.selectedSessionId)?.draft ?? ''
                this.closeContextMenu()
                this.loadComposerState(state.selectedSessionId)
                this.draftSaveState = this.prompt ? 'Draft saved' : ''
                if (!this.activeTaskElsewhere) {
                    this.hostLabel = state.sessions.find(session => session.id === state.selectedSessionId)?.thread?.targetLabel ?? ''
                }
            }
        })
        this.clockSubscription.add(interval(1000).subscribe(() => {
            this.clockNow = Date.now()
        }))
        this.watchFocusedPane()
        void this.initializeAgentSettings().catch(error => {
            this.connectionMessage = String(error)
        })
    }

    ngOnDestroy (): void {
        if (this.draftTimer !== null) {
            window.clearTimeout(this.draftTimer)
            this.draftTimer = null
            void this.coordinator.saveDraft(this.prompt, this.agentState.selectedSessionId, this.contextReferences, this.composerPreferences).catch(() => undefined)
        }
        this.focusSubscriptions.unsubscribe()
        this.clockSubscription.unsubscribe()
        super.ngOnDestroy()
    }

    get boundTerminal (): BaseTerminalTabComponent<any>|null {
        return this.target.binding?.terminal ?? null
    }

    get selectedConnection (): AgentConnectionProfile|null {
        return this.settings.profile(this.selectedConnectionId)
    }

    get reasoningSupported (): boolean {
        return !!this.modelChoices.find(choice => choice.id === this.model)?.supportsReasoningEffort
    }

    get reasoningLabel (): string {
        switch (this.reasoningEffort) {
            case 'low': return 'Low'
            case 'high': return 'High'
            case 'very_high': return 'Very High'
            default: return 'Medium'
        }
    }

    get taskWithContext (): string {
        const context = this.contextReferences.map(reference => `[Context from ${reference.source}]\n${reference.text}`).join('\n\n')
        return [this.prompt.trim(), context].filter(Boolean).join('\n\n')
    }

    private get composerPreferences (): AgentComposerPreferences {
        return {
            connectionProfileId: this.selectedConnectionId,
            model: this.model.trim(),
            reasoningEffort: this.reasoningEffort,
        }
    }

    private async initializeAgentSettings (): Promise<void> {
        await this.settings.initialize()
        this.connectionProfiles = this.settings.profiles.map(profile => ({ ...profile, models: [...profile.models] }))
        this.loadComposerState(this.agentState.selectedSessionId)
        await this.coordinator.initialize()
        const selectedSessionIsSaved = this.agentState.sessions.some(session => session.id === this.agentState.selectedSessionId)
        if (this.agentState.storageReady && selectedSessionIsSaved) {
            await this.coordinator.createNewSession()
        }
    }

    private loadComposerState (sessionId: string|null): void {
        const session = this.agentState.sessions.find(item => item.id === sessionId)
        const behavior = this.settings.behavior
        const firstProfileId = this.connectionProfiles.length ? this.connectionProfiles[0].id : null
        const selectedConnectionId = session?.connectionProfileId ?? behavior.defaultConnectionId ?? firstProfileId
        const profile = this.settings.profile(selectedConnectionId)
        this.selectedConnectionId = profile ? profile.id : firstProfileId
        this.modelChoices = profile?.models ?? []
        this.model = session?.modelSelection ?? ''
        if (!this.model) { this.model = profile?.model ?? '' }
        this.reasoningEffort = session?.reasoningEffort ?? behavior.defaultReasoningEffort
        this.contextReferences = (session?.contextReferences ?? []).map(reference => ({ ...reference }))
        this.apiKey = ''
    }

    changeConnection (profileId: string): void {
        const profile = this.settings.profile(profileId)
        this.selectedConnectionId = profile?.id ?? null
        this.apiKey = ''
        this.model = profile?.model ?? ''
        this.modelChoices = profile?.models ?? []
        this.reasoningEffort = this.settings.behavior.defaultReasoningEffort
        this.apiKey = ''
        this.onComposerPreferencesChanged()
    }

    onModelChanged (_model: string): void {
        if (!this.reasoningSupported) {
            this.reasoningEffort = this.settings.behavior.defaultReasoningEffort
        }
        this.onComposerPreferencesChanged()
    }

    onComposerPreferencesChanged (): void {
        const sessionId = this.agentState.selectedSessionId
        const isSavedSession = this.agentState.sessions.some(session => session.id === sessionId)
        if (!isSavedSession && !this.prompt.trim() && !this.contextReferences.length) { return }
        void this.coordinator.saveDraft(this.prompt, sessionId, this.contextReferences, this.composerPreferences).catch(() => {
            this.draftSaveState = 'Draft not saved'
        })
    }

    get bindingValid (): boolean {
        return this.target.isValid()
    }

    get activeTaskElsewhere (): boolean {
        return !!this.agentState.activeTaskSessionId && this.agentState.activeTaskSessionId !== this.agentState.selectedSessionId
    }

    get activeTaskSessionTitle (): string {
        const session = this.agentState.sessions.find(item => item.id === this.agentState.activeTaskSessionId)
        return session?.title ?? 'The active task'
    }

    get activeTaskStatus (): string {
        const session = this.agentState.sessions.find(item => item.id === this.agentState.activeTaskSessionId)
        return session ? this.storedSessionStatus(session) : 'running'
    }

    get canStopActiveTask (): boolean {
        const session = this.agentState.sessions.find(item => item.id === this.agentState.activeTaskSessionId)
        return !!this.agentState.activeTaskSessionId
            && (!session?.thread || !['executing', 'observing'].includes(session.thread.status))
    }

    get canStartTask (): boolean {
        const profile = this.selectedConnection
        return this.agentState.storageReady
            && !this.agentState.storageError
            && (!this.agentState.activeTaskSessionId || this.agentState.activeTaskSessionId === this.agentState.selectedSessionId)
            && !!profile
            && isAgentEndpointAllowed(profile.endpoint, profile.allowInsecureHttp)
            && this.settings.vaultEnabled
            && !!this.model.trim()
            && !!this.prompt.trim()
            && this.taskWithContext.length <= 4000
            && !this.startingTask
            && !this.sessionNavigationBusy
            && !this.agentState.busy
            && !this.agentState.taskActive
            && !this.agentState.pendingReview
            && (!this.agentState.thread || ['completed', 'failed', 'cancelled'].includes(this.agentState.thread.status))
    }

    get canEditPrompt (): boolean {
        const activeTaskIsSelected = this.agentState.activeTaskSessionId === this.agentState.selectedSessionId
        return (this.agentState.storageReady || !!this.agentState.storageError)
            && !this.startingTask && !this.sessionNavigationBusy
            && !(activeTaskIsSelected && (this.agentState.busy || this.agentState.taskActive))
    }

    isLatestQuestion (item: AgentTimelineItem): boolean {
        if (item.kind !== 'user') { return false }
        const thread = this.agentState.thread
        const latestQuestion = thread?.events.filter(event => event.type === 'userMessage').at(-1)
        return !!thread && !!latestQuestion && latestQuestion.id === item.id
            && latestQuestion.turnId === thread.turns.at(-1)?.id
    }

    canEditQuestion (item: AgentTimelineItem): boolean {
        if (!this.isLatestQuestion(item) || !this.agentState.storageReady
            || this.startingTask || this.sessionNavigationBusy || !this.agentState.selectedSessionId
            || this.agentState.thread?.id !== this.agentState.selectedSessionId) {
            return false
        }
        const thread = this.agentState.thread
        const question = thread.events.find(event => event.id === item.id)
        if (!question || question.type !== 'userMessage'
            || thread.events.some(event => event.turnId === question.turnId && event.type === 'commandSent')) {
            return false
        }
        if (this.agentState.activeTaskSessionId) {
            return this.agentState.activeTaskSessionId === thread.id
                && ['planning', 'streaming', 'waitingApproval'].includes(thread.status)
                && !this.agentState.pendingReview
        }
        return !this.agentState.busy && !this.agentState.taskActive
            && ['completed', 'failed', 'cancelled'].includes(thread.status)
    }

    questionEditReason (item: AgentTimelineItem): string {
        if (!this.isLatestQuestion(item)) { return 'Only the latest question can be edited.' }
        const thread = this.agentState.thread
        const question = thread?.events.find(event => event.id === item.id)
        if (question?.type === 'userMessage'
            && thread?.events.some(event => event.turnId === question.turnId && event.type === 'commandSent')) {
            return 'This turn already sent a terminal command and cannot be edited safely.'
        }
        if (this.agentState.pendingReview ?? ['executing', 'observing', 'waitingReview'].includes(this.agentState.thread?.status ?? '')) {
            return 'Resolve the terminal action before editing this question.'
        }
        return 'Edit the latest question and regenerate its answer in this session.'
    }

    get timelineItems (): AgentTimelineItem[] {
        const thread = this.agentState.thread
        if (thread !== this.cachedThread) {
            this.cachedThread = thread
            this.cachedTimelineItems = thread ? createAgentTimelineItems(thread.events) : []
            this.cachedActivityItemsByTurn.clear()
            this.cachedTurnStartedAt.clear()
            this.cachedTurnLatestEventAt.clear()
            for (const turn of thread?.turns ?? []) {
                this.cachedTurnStartedAt.set(turn.id, turn.createdAt)
                this.cachedTurnLatestEventAt.set(turn.id, turn.createdAt)
            }
            for (const event of thread?.events ?? []) {
                this.cachedTurnLatestEventAt.set(event.turnId, Math.max(
                    this.cachedTurnLatestEventAt.get(event.turnId) ?? event.timestamp,
                    event.timestamp,
                ))
            }
            for (const item of this.cachedTimelineItems) {
                if (!item.turnId || ['user', 'assistant', 'status'].includes(item.kind)) { continue }
                const items = this.cachedActivityItemsByTurn.get(item.turnId) ?? []
                items.push(item)
                this.cachedActivityItemsByTurn.set(item.turnId, items)
            }
        }
        return this.cachedTimelineItems
    }

    get conversationItems (): AgentTimelineItem[] {
        const items = this.timelineItems.filter(item => (item.kind === 'user' || item.kind === 'assistant')
            && !!item.text?.trim())
        const thread = this.agentState.thread
        const streamingText = this.agentState.streamingText
        const ownsActiveModelRequest = !!thread
            && this.agentState.busy
            && this.agentState.taskActive
            && this.agentState.activeTaskSessionId === this.agentState.selectedSessionId
            && ['planning', 'streaming', 'failed'].includes(thread.status)
        if (thread && ownsActiveModelRequest) {
            const currentTurn = thread.turns[thread.turns.length - 1]
            if (streamingText.trim()) {
                items.push({
                    id: `${thread.id}:streaming:${currentTurn.id}`,
                    turnId: currentTurn.id,
                    timestamp: currentTurn.createdAt,
                    kind: 'assistant',
                    title: 'Agent',
                    text: streamingText,
                    streaming: true,
                })
            } else if (this.agentState.modelRequestStartedAt !== null && this.agentState.modelRequestStartedAt !== undefined) {
                items.push({
                    id: `${thread.id}:thinking:${currentTurn.id}`,
                    turnId: currentTurn.id,
                    timestamp: this.agentState.modelRequestStartedAt,
                    kind: 'assistant',
                    title: 'Agent',
                    streaming: true,
                    thinking: true,
                })
            }
        }
        return items
    }

    activityItemsFor (turnId?: string): AgentTimelineItem[] {
        return turnId ? this.cachedActivityItemsByTurn.get(turnId) ?? [] : []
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
            case 'pausedRestart': return 'Paused after restart'
            case 'completed': return 'Completed'
            case 'failed': return 'Failed'
            case 'cancelled': return 'Stopped'
        }
        return 'Working'
    }

    isActiveTurn (turnId?: string): boolean {
        return !!turnId && !!this.agentState.taskActive
            && this.agentState.thread?.turns.at(-1)?.id === turnId
            && this.agentState.activeTaskSessionId === this.agentState.selectedSessionId
    }

    workedDurationFor (item: AgentTimelineItem): string {
        const turnId = item.turnId
        const startedAt = item.thinking
            ? item.timestamp
            : turnId ? this.cachedTurnStartedAt.get(turnId) : undefined
        if (startedAt === undefined) { return '0 sec' }
        const latestEventAt = turnId ? this.cachedTurnLatestEventAt.get(turnId) ?? item.timestamp : item.timestamp
        const end = this.isActiveTurn(turnId) ? this.clockNow : Math.max(item.timestamp, latestEventAt)
        const totalSeconds = Math.floor(Math.max(0, end - startedAt) / 1000)
        if (totalSeconds < 60) { return `${totalSeconds} sec` }
        const minutes = Math.floor(totalSeconds / 60)
        const seconds = totalSeconds % 60
        if (minutes < 60) { return `${minutes} min ${seconds} sec` }
        return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`
    }

    workSummaryFor (item: AgentTimelineItem): string {
        const activities = this.activityItemsFor(item.turnId)
        const commandCount = activities.filter(activity => activity.title === 'Command sent to terminal').length
        const files = this.reportedFilesFor(item.text)
        const summaries = files.length ? [`${files.length} file${files.length === 1 ? '' : 's'} reported`] : []
        if (commandCount) { summaries.push(`${commandCount} command${commandCount === 1 ? '' : 's'} run`) }
        return summaries.join(' · ') || 'Reply activity'
    }

    reportedFilesFor (text?: string): string[] {
        if (!text) { return [] }
        const lines = text.split(/\r?\n/)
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

    activityEmptyMessageFor (item: AgentTimelineItem): string {
        if (item.streaming && !item.text?.trim()) { return 'Preparing a response…' }
        return 'No terminal commands ran for this reply.'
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

    onMarkdownClick (event: MouseEvent): void {
        if (!(event.target instanceof Element)) { return }
        const button = event.target.closest<HTMLButtonElement>('.agent-code-copy')
        if (!button) { return }
        const code = button.closest('.agent-code-block')?.querySelector('pre code')?.textContent
        if (code === undefined || code === null) { return }
        event.preventDefault()
        void this.copyMessage(`code-block-${++this.codeCopySequence}`, code)
    }

    isolateAgentPaste (event: KeyboardEvent): void {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
            // Keep the browser's native paste in the focused Agent field, but
            // prevent Tabby's document-level terminal paste hotkey from seeing it.
            event.stopPropagation()
        }
    }

    onComposerKeydown (event: KeyboardEvent): void {
        if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) { return }
        event.preventDefault()
        event.stopPropagation()
        void this.startTask()
    }

    openTranscriptContextMenu (event: MouseEvent): void {
        const selection = window.getSelection()?.toString().trim() ?? ''
        if (!selection) { return }
        event.preventDefault()
        event.stopPropagation()
        this.contextMenu = {
            visible: true,
            x: Math.min(event.clientX, window.innerWidth - 190),
            y: Math.min(event.clientY, window.innerHeight - 100),
            source: 'transcript',
            selection: selection.slice(0, 4000),
            label: (event.target as Element).closest('.agent-timeline-item')?.querySelector('.agent-message-text, .agent-markdown')?.textContent?.trim().slice(0, 48) || 'Conversation selection',
        }
    }

    openComposerContextMenu (event: MouseEvent): void {
        const input = event.currentTarget as HTMLTextAreaElement
        const selection = input.value.slice(input.selectionStart, input.selectionEnd)
        event.preventDefault()
        event.stopPropagation()
        this.contextMenu = {
            visible: true,
            x: Math.min(event.clientX, window.innerWidth - 190),
            y: Math.min(event.clientY, window.innerHeight - 120),
            source: 'composer',
            selection,
            label: 'Composer selection',
        }
    }

    closeContextMenu (): void {
        if (this.contextMenu.visible) { this.contextMenu.visible = false }
    }

    async copyContextSelection (): Promise<void> {
        const selection = this.contextMenu.selection
        this.closeContextMenu()
        if (selection) { await this.copyMessage('context-selection', selection) }
    }

    addSelectionAsContext (): void {
        const text = this.contextMenu.selection.trim()
        this.closeContextMenu()
        if (!text) { return }
        if (this.contextReferences.length >= 20 || this.contextReferences.reduce((size, reference) => size + reference.text.length, 0) + text.length > 3000) {
            this.connectionMessage = 'Selected context is limited to 20 references and 3,000 characters per draft.'
            return
        }
        this.contextReferences = [...this.contextReferences, {
            id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
            source: this.contextMenu.label,
            text,
        }]
        this.onDraftChanged(this.prompt)
    }

    removeContextReference (id: string): void {
        this.contextReferences = this.contextReferences.filter(reference => reference.id !== id)
        this.onDraftChanged(this.prompt)
    }

    async cutComposerSelection (): Promise<void> {
        const input = this.agentPromptInput?.nativeElement
        const selection = this.contextMenu.selection
        if (!input || !selection) { this.closeContextMenu(); return }
        const start = input.selectionStart
        const end = input.selectionEnd
        let copied = false
        try {
            await navigator.clipboard.writeText(selection)
            copied = true
        } catch {
            copied = this.copyWithTextarea(selection)
        }
        if (!copied) {
            this.closeContextMenu()
            this.connectionMessage = 'Could not copy the selected text, so it was not cut.'
            return
        }
        this.prompt = `${this.prompt.slice(0, start)}${this.prompt.slice(end)}`
        this.closeContextMenu()
        this.onDraftChanged(this.prompt)
        window.setTimeout(() => {
            input.focus()
            input.setSelectionRange(start, start)
        })
    }

    async pasteIntoComposer (): Promise<void> {
        const input = this.agentPromptInput?.nativeElement
        this.closeContextMenu()
        if (!input) { return }
        try {
            const text = await navigator.clipboard.readText()
            const start = input.selectionStart
            const end = input.selectionEnd
            this.prompt = `${this.prompt.slice(0, start)}${text}${this.prompt.slice(end)}`
            this.onDraftChanged(this.prompt)
            window.setTimeout(() => {
                input.focus()
                input.setSelectionRange(start + text.length, start + text.length)
            })
        } catch {
            this.connectionMessage = 'Clipboard access is unavailable. Use Ctrl+V in the Agent input.'
        }
    }

    editQuestion (item: AgentTimelineItem): void {
        if (!item.text || !this.canEditQuestion(item)) {
            return
        }
        this.sessionNavigationBusy = true
        const sourceSessionId = this.agentState.selectedSessionId
        const sourceDraft = this.prompt
        void (async () => {
            await this.flushDraft(sourceSessionId, sourceDraft)
            if (this.agentState.selectedSessionId !== sourceSessionId) { return }
            const edit = await this.coordinator.prepareLatestQuestionEdit(sourceSessionId, item.id)
            this.draftBeforeQuestionEdit = sourceDraft
            this.editingTurnId = edit.turnId
            this.prompt = edit.text
            this.editingQuestion = true
            this.onDraftChanged(edit.text)
            window.setTimeout(() => {
                const input = this.agentPromptInput?.nativeElement
                input?.focus()
                input?.setSelectionRange(input.value.length, input.value.length)
            })
        })().catch(error => {
            this.connectionMessage = String(error)
        }).finally(() => {
            this.sessionNavigationBusy = false
        })
    }

    cancelQuestionEdit (): void {
        this.prompt = this.draftBeforeQuestionEdit
        this.draftBeforeQuestionEdit = ''
        this.editingQuestion = false
        this.editingTurnId = null
        this.onDraftChanged(this.prompt)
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
        const profile = this.selectedConnection
        if (!this.agentState.storageReady) {
            return this.agentState.storageError ?? 'Opening persistent Agent storage.'
        }
        if (this.agentState.storageError) {
            return this.agentState.storageError
        }
        if (this.agentState.activeTaskSessionId && this.agentState.activeTaskSessionId !== this.agentState.selectedSessionId) {
            return 'Another session has the active task. Return to it and complete or stop it before starting here.'
        }
        if (this.agentState.pendingReview) {
            return 'Resolve the pending terminal review first, or start a separate session.'
        }
        if (this.agentState.thread && !['completed', 'failed', 'cancelled'].includes(this.agentState.thread.status)) {
            return 'Continue this paused task or create a new session before starting another task.'
        }
        if (!profile) {
            return 'Add a model connection in Tabby Settings → Agent.'
        }
        if (!isAgentEndpointAllowed(profile.endpoint, profile.allowInsecureHttp)) {
            return 'Use HTTPS for remote model endpoints or enable Allow remote HTTP (insecure).'
        }
        if (!this.settings.vaultEnabled) {
            return 'Enable Tabby Vault and save an API key in Tabby Settings → Agent.'
        }
        if (!this.model.trim()) {
            return 'Enter the model name supported by your endpoint.'
        }
        if (!this.prompt.trim()) {
            return 'Describe the task to enable Start task.'
        }
        if (this.taskWithContext.length > 4000) {
            return 'Question and selected context must fit within 4,000 characters.'
        }
        if (!this.apiKey) {
            return 'The API key is loaded from Vault when you send the request.'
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
            this.coordinator.rememberCurrentBindingForSession(currentBinding)
            if (this.agentState.pendingReview) {
                void this.coordinator.bindRestoredReview(currentBinding, this.hostLabel)
            }
            this.bindingMessage = 'This terminal is already bound. Enter or edit the host label below.'
            this.focusHostLabel()
            return
        }

        if (this.target.bind(terminal)) {
            const binding = this.target.binding
            if (binding) {
                this.coordinator.rememberCurrentBindingForSession(binding)
                if (this.agentState.pendingReview) {
                    void this.coordinator.bindRestoredReview(binding, this.hostLabel)
                }
            }
            this.hostLabel = ''
            this.bindingMessage = `Bound to ${terminal.displayTitle}. Enter the host label you confirmed in this terminal.`
            this.focusHostLabel()
        } else {
            this.bindingMessage = 'Could not bind this terminal. Check that its session is still connected.'
        }
    }

    clearBinding (): void {
        this.target.clear()
        this.coordinator.clearSelectedBinding()
        this.bindingMessage = 'Terminal unbound.'
    }

    async startTask (): Promise<void> {
        if (!this.canStartTask) {
            return
        }
        this.startingTask = true
        const sessionId = this.agentState.selectedSessionId
        this.startPendingSessionId = sessionId
        const task = this.taskWithContext
        const replaceLatestTurnId = this.editingQuestion ? this.editingTurnId : null
        try {
            await this.flushDraft(sessionId, this.prompt)
            if (this.agentState.selectedSessionId !== sessionId) {
                this.connectionMessage = 'The selected session changed before the task started. Review the current session and send again.'
                return
            }
            await this.coordinator.startTask(task, this.hostLabel, await this.currentModelSettings(), sessionId, replaceLatestTurnId)
            // startTask can remain pending while the Agent works. If the user switched
            // sessions meanwhile, never clear or overwrite the newly visible draft.
            if (this.agentState.selectedSessionId === sessionId) {
                this.prompt = ''
                this.editingQuestion = false
                this.editingTurnId = null
                this.draftBeforeQuestionEdit = ''
                this.contextReferences = []
                await this.coordinator.saveDraft('', sessionId, [], this.composerPreferences)
                this.draftSaveState = 'Draft saved'
            }
        } catch (error) {
            this.connectionMessage = String(error)
        } finally {
            if (this.startPendingSessionId === sessionId) {
                this.startPendingSessionId = null
                this.startingTask = false
            }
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

    async continueAfterReview (): Promise<void> {
        try {
            await this.flushDraft()
            await this.coordinator.continueAfterReview(await this.currentModelSettings(), this.hostLabel)
        } catch (error) {
            this.connectionMessage = String(error)
        }
    }

    endTaskAfterReview (): void {
        this.coordinator.endTaskAfterReview().catch(error => {
            this.connectionMessage = String(error)
        })
    }

    async continuePausedTask (): Promise<void> {
        try {
            await this.flushDraft()
            await this.coordinator.continuePausedTask(await this.currentModelSettings(), this.hostLabel)
        } catch (error) {
            this.connectionMessage = String(error)
        }
    }

    retryModelRequest (): void {
        this.coordinator.retryModelRequest().catch(error => {
            this.connectionMessage = String(error)
        })
    }

    stopTask (): void {
        this.coordinator.stop()
    }

    async newSession (): Promise<void> {
        if (this.sessionNavigationBusy || this.startingTask) { return }
        this.sessionNavigationBusy = true
        const sourceSessionId = this.agentState.selectedSessionId
        const sourceDraft = this.prompt
        try {
            await this.flushDraft(sourceSessionId, sourceDraft)
            if (this.agentState.selectedSessionId !== sourceSessionId) { return }
            await this.coordinator.createNewSession()
            this.historyExpanded = false
            this.openSessionActionsId = null
            this.prompt = ''
            this.draftSaveState = ''
        } catch (error) {
            this.connectionMessage = String(error)
        } finally {
            this.sessionNavigationBusy = false
        }
    }

    async retryStorage (): Promise<void> {
        await this.coordinator.retryStorage()
    }

    async switchSession (sessionId: string): Promise<void> {
        if (sessionId === this.agentState.selectedSessionId || this.sessionNavigationBusy || this.startingTask) { return }
        this.sessionNavigationBusy = true
        const sourceSessionId = this.agentState.selectedSessionId
        const sourceDraft = this.prompt
        try {
            await this.flushDraft(sourceSessionId, sourceDraft)
            if (this.agentState.selectedSessionId !== sourceSessionId) { return }
            await this.coordinator.selectSession(sessionId)
            if (this.agentState.selectedSessionId === sessionId) {
                this.historyExpanded = false
                this.openSessionActionsId = null
            }
            if (this.agentState.selectedSessionId === sessionId && !this.activeTaskElsewhere) {
                this.hostLabel = this.agentState.sessions.find(session => session.id === sessionId)?.thread?.targetLabel ?? ''
            }
        } catch (error) {
            this.connectionMessage = String(error)
        } finally {
            this.sessionNavigationBusy = false
        }
    }

    toggleSessionHistory (): void {
        if (this.historyExpanded) { this.openSessionActionsId = null }
        this.historyExpanded = !this.historyExpanded
    }

    toggleSessionActions (sessionId: string): void {
        this.openSessionActionsId = this.openSessionActionsId === sessionId ? null : sessionId
    }

    openActiveTask (): void {
        const sessionId = this.agentState.activeTaskSessionId
        if (sessionId) { void this.switchSession(sessionId) }
    }

    onDraftChanged (draft: string): void {
        const sessionId = this.agentState.selectedSessionId
        this.draftSaveState = draft ? 'Unsaved draft' : ''
        if (this.draftTimer !== null) {
            window.clearTimeout(this.draftTimer)
        }
        this.draftTimer = window.setTimeout(() => {
            this.draftTimer = null
            void this.coordinator.saveDraft(draft, sessionId, this.contextReferences, this.composerPreferences).then(() => {
                if (this.agentState.selectedSessionId === sessionId) { this.draftSaveState = 'Draft saved' }
            }).catch(() => {
                if (this.agentState.selectedSessionId === sessionId) { this.draftSaveState = 'Draft not saved' }
            })
        }, 300)
    }

    async flushDraft (
        requestedSessionId: string|null = this.agentState.selectedSessionId,
        draft = this.prompt,
    ): Promise<void> {
        if (this.draftTimer !== null) {
            window.clearTimeout(this.draftTimer)
            this.draftTimer = null
        }
        await this.coordinator.saveDraft(draft, requestedSessionId, this.contextReferences, this.composerPreferences)
        if (this.agentState.selectedSessionId === requestedSessionId) { this.draftSaveState = 'Draft saved' }
    }

    get storageUsageLabel (): string {
        const megabytes = this.agentState.storageUsage.bytes / (1024 * 1024)
        return `${megabytes.toFixed(1)} MiB of 100 MiB`
    }

    storedSessionStatus (session: StoredAgentSession): string {
        if (!session.thread) { return 'Draft' }
        if (this.hasUnresolvedAction(session)) { return 'Review required · terminal locked' }
        switch (session.thread.status) {
            case 'pausedRestart': return 'Paused after restart'
            case 'waitingApproval': return 'Waiting for approval'
            case 'waitingReview': return 'Waiting for review'
            case 'planning':
            case 'streaming':
            case 'executing':
            case 'observing': return 'Running'
            case 'completed': return 'Completed'
            case 'failed': return 'Failed'
            case 'cancelled': return 'Stopped'
            case 'pausedDisconnected': return 'Paused'
        }
        return 'Saved'
    }

    isSessionDeletable (session: StoredAgentSession): boolean {
        if (!session.thread) { return true }
        if (session.id === this.agentState.activeTaskSessionId) { return false }
        if (['planning', 'streaming', 'waitingApproval', 'executing', 'observing', 'waitingReview', 'pausedRestart', 'pausedDisconnected'].includes(session.thread.status)) { return false }
        const actionSummary = this.getSessionActionSummary(session)
        return !actionSummary.unresolvedApproval && !actionSummary.unresolvedAction
    }

    sessionDeleteReason (session: StoredAgentSession): string {
        if (session.id === this.agentState.activeTaskSessionId) { return 'Stop the active task first.' }
        if (session.thread?.status === 'waitingApproval') { return 'Resolve or stop the pending approval first.' }
        if (session.thread?.status === 'pausedRestart' || session.thread?.status === 'pausedDisconnected') { return 'Continue or finish the paused task first.' }
        if (this.hasUnresolvedAction(session)) { return 'Review the dispatched terminal action first; its PTY remains locked.' }
        return 'This session is active and cannot be deleted.'
    }

    beginSessionRename (session: StoredAgentSession): void {
        this.openSessionActionsId = null
        this.renameSessionId = session.id
        this.renameTitle = session.title
        this.renameError = null
        window.setTimeout(() => {
            if (this.renameSessionId !== session.id) { return }
            const input = this.renameSessionInput?.nativeElement
            input?.focus()
            input?.select()
        })
    }

    cancelSessionRename (): void {
        if (this.renameSaving) { return }
        this.renameSessionId = null
        this.renameTitle = ''
        this.renameError = null
    }

    async saveSessionRename (session: StoredAgentSession): Promise<void> {
        if (this.renameSessionId !== session.id || this.renameSaving) { return }
        const title = this.renameTitle.replace(/\s+/g, ' ').trim().slice(0, 80)
        if (!title) { return }
        this.renameSaving = true
        this.renameError = null
        try {
            if (session.id === this.agentState.selectedSessionId) {
                await this.flushDraft()
            }
            await this.coordinator.renameSession(session.id, title)
            this.renameSessionId = null
            this.renameTitle = ''
        } catch (error) {
            this.renameError = `Could not save title: ${String(error)}`
        } finally {
            this.renameSaving = false
        }
    }

    async confirmDeleteSession (session: StoredAgentSession): Promise<void> {
        if (!this.isSessionDeletable(session)) { return }
        this.openSessionActionsId = null
        if (session.id === this.agentState.selectedSessionId) {
            await this.flushDraft()
        }
        const categories = session.thread ? 'conversation, draft, and activity records' : 'the unsent draft'
        const confirmation = await this.platform.showMessageBox({
            type: 'warning',
            message: `Permanently delete “${session.title}” and ${categories}?`,
            detail: 'This cannot be undone.',
            buttons: ['Delete session', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
        })
        if (confirmation.response === 0) {
            await this.coordinator.deleteSession(session.id)
            const selected = new Set(this.selectedForDeletion)
            selected.delete(session.id)
            this.selectedForDeletion = selected
        }
    }

    toggleSessionDeletion (sessionId: string, event: Event): void {
        const selected = new Set(this.selectedForDeletion)
        if ((event.target as HTMLInputElement).checked) { selected.add(sessionId) } else { selected.delete(sessionId) }
        this.selectedForDeletion = selected
    }

    async confirmDeleteSelected (): Promise<void> {
        const sessions = this.agentState.sessions.filter(session => this.selectedForDeletion.has(session.id) && this.isSessionDeletable(session))
        if (!sessions.length) { return }
        if (sessions.some(session => session.id === this.agentState.selectedSessionId)) {
            await this.flushDraft()
        }
        const names = sessions.map(session => `• ${session.title}`).join('\n')
        const confirmation = await this.platform.showMessageBox({
            type: 'warning',
            message: 'Permanently delete these sessions and their conversation, drafts, and activity records?',
            detail: `${names}\n\nThis cannot be undone.`,
            buttons: ['Delete selected', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
        })
        if (confirmation.response === 0) {
            for (const session of sessions) { await this.coordinator.deleteSession(session.id) }
            this.selectedForDeletion = new Set()
        }
    }

    private hasUnresolvedAction (session: StoredAgentSession): boolean {
        return this.getSessionActionSummary(session).unresolvedAction
    }

    private getSessionActionSummary (session: StoredAgentSession): { unresolvedApproval: boolean, unresolvedAction: boolean } {
        const cached = this.sessionActionSummary.get(session)
        if (cached) { return cached }

        const approvals = new Set<string>()
        const resolvedApprovals = new Set<string>()
        const dispatchedActions = new Set<string>()
        const reviewedActions = new Set<string>()
        for (const event of session.thread?.events ?? []) {
            if (event.type === 'approvalRequested') { approvals.add(event.actionId) }
            if (event.type === 'approvalResolved') { resolvedApprovals.add(event.actionId) }
            if (event.type === 'commandSent') { dispatchedActions.add(event.actionId) }
            if (event.type === 'reviewResolved') { reviewedActions.add(event.actionId) }
        }

        const summary = {
            unresolvedApproval: [...approvals].some(id => !resolvedApprovals.has(id)),
            unresolvedAction: [...dispatchedActions].some(id => !reviewedActions.has(id)),
        }
        this.sessionActionSummary.set(session, summary)
        return summary
    }

    private async currentModelSettings () {
        const profile = this.selectedConnection
        if (!profile) { throw new Error('Select a model connection in the Agent composer.') }
        const snapshot = {
            endpoint: profile.endpoint.trim(),
            model: this.model.trim(),
            allowInsecureHttp: profile.allowInsecureHttp,
            connectionProfileId: profile.id,
            reasoningEffort: this.reasoningEffort,
            supportsReasoningEffort: this.reasoningSupported,
            replyLanguage: this.settings.replyLanguage,
        }
        const apiKey = this.apiKey || await this.settings.getApiKey(profile.id)
        if (!apiKey) { throw new Error('No API key is saved for this connection in Tabby Vault.') }
        const currentProfile = this.selectedConnection
        if (this.selectedConnectionId !== snapshot.connectionProfileId
            || this.model.trim() !== snapshot.model
            || currentProfile?.endpoint.trim() !== snapshot.endpoint
            || currentProfile?.allowInsecureHttp !== snapshot.allowInsecureHttp) {
            throw new Error('The model selection changed while loading its API key. Review the connection and send again.')
        }
        this.apiKey = apiKey
        return {
            ...snapshot,
            apiKey,
        }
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
