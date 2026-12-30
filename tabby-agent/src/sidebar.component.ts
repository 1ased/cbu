import { Component, ElementRef, HostListener, ViewChild } from '@angular/core'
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
                        <span>历史记录</span>
                        <span class="agent-history-count">{{ agentState.sessions.length }}</span>
                        <span class="fas" [class.fa-chevron-down]="!historyExpanded" [class.fa-chevron-up]="historyExpanded" aria-hidden="true"></span>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary" type="button" (click)="newSession()" [disabled]="!agentState.storageReady || sessionNavigationBusy || startingTask">新建会话</button>
                </div>
                <div class="agent-active-task-banner agent-muted" *ngIf="agentState.activeTaskSessionId && agentState.activeTaskSessionId !== agentState.selectedSessionId">
                    <span>{{ activeTaskSessionTitle }} · {{ activeTaskStatus }}</span>
                    <button class="btn btn-sm btn-link" type="button" (click)="openActiveTask()">打开</button>
                    <button class="btn btn-sm btn-link" type="button" (click)="stopTask()" [disabled]="!canStopActiveTask">停止</button>
                </div>
                <div id="agent-session-history-list" class="agent-history-content" *ngIf="historyExpanded">
                    <div class="agent-storage-warning" role="status" *ngIf="agentState.unboundReviewCount">
                        有 {{ agentState.unboundReviewCount }} 个历史会话仍有待复核的终端操作。请打开标记为“等待复核”的会话，并重新绑定原终端；确认目标后，其他终端才可继续使用。
                    </div>
                    <div class="agent-session-list" *ngIf="agentState.sessions.length; else noSessions">
                        <div class="agent-session-entry" *ngFor="let session of agentState.sessions">
                            <div class="agent-session-row">
                                <div class="agent-session-title-editor" *ngIf="renameSessionId === session.id">
                                    <input #renameSessionInput class="form-control form-control-sm" type="text" [(ngModel)]="renameTitle" maxlength="80" [attr.aria-label]="'重命名会话：' + session.title" (keydown.enter)="$event.preventDefault(); saveSessionRename(session)" (keydown.escape)="cancelSessionRename()">
                                    <button class="btn btn-sm btn-primary" type="button" (click)="saveSessionRename(session)" [disabled]="!renameTitle.trim() || renameSaving">保存</button>
                                    <button class="btn btn-sm btn-outline-secondary" type="button" (click)="cancelSessionRename()" [disabled]="renameSaving">取消</button>
                                    <small class="agent-storage-error" *ngIf="renameError" role="alert">{{ renameError }}</small>
                                </div>
                                <button class="agent-session-open" *ngIf="renameSessionId !== session.id" type="button" (click)="switchSession(session.id)" [disabled]="sessionNavigationBusy || startingTask" [class.agent-session-selected]="session.id === agentState.selectedSessionId" [title]="session.title">
                                    <strong>{{ session.title }}</strong>
                                    <small>{{ storedSessionStatus(session) }}</small>
                                </button>
                                <button class="agent-copy-button agent-session-menu-toggle" *ngIf="renameSessionId !== session.id" type="button" (click)="toggleSessionActions(session.id)" [attr.aria-expanded]="openSessionActionsId === session.id" [attr.aria-controls]="'agent-session-actions-' + session.id" [attr.aria-label]="'会话操作：' + session.title" title="会话操作"><span class="fas fa-ellipsis-h" aria-hidden="true"></span></button>
                            </div>
                            <div class="agent-session-menu-content" *ngIf="openSessionActionsId === session.id" [id]="'agent-session-actions-' + session.id">
                                <button type="button" (click)="beginSessionRename(session)"><span class="fas fa-edit" aria-hidden="true"></span> 重命名</button>
                                <button type="button" (click)="confirmDeleteSession(session)" [disabled]="!isSessionDeletable(session)" [title]="isSessionDeletable(session) ? '删除会话' : sessionDeleteReason(session)"><span class="fas fa-trash" aria-hidden="true"></span> 删除</button>
                                <label><input type="checkbox" [checked]="selectedForDeletion.has(session.id)" [disabled]="!isSessionDeletable(session)" (change)="toggleSessionDeletion(session.id, $event)"> 选择以清理</label>
                            </div>
                        </div>
                    </div>
                    <ng-template #noSessions><div class="agent-muted agent-history-empty">还没有已保存的会话。</div></ng-template>
                    <div class="agent-storage-usage agent-muted">会话存储：{{ storageUsageLabel }} · {{ agentState.storageUsage.sessions }}/50 个会话</div>
                    <div class="agent-storage-warning" *ngIf="agentState.storageUsage.warning">会话历史已占用 {{ storageUsageLabel }}。请删除不再需要的会话以腾出空间；历史记录不会自动清理。</div>
                    <div class="agent-storage-error" role="alert" *ngIf="agentState.storageError">
                        {{ agentState.storageError }}
                        <button class="btn btn-sm btn-outline-secondary mt-1" type="button" (click)="retryStorage()">重试</button>
                    </div>
                    <div class="agent-session-bulk" *ngIf="selectedForDeletion.size">
                        <span>已选 {{ selectedForDeletion.size }} 项</span>
                        <button class="btn btn-sm btn-outline-danger" type="button" (click)="confirmDeleteSelected()">删除所选</button>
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
                        <div class="agent-muted" *ngIf="thread.targetLabel">绑定终端：{{ thread.targetLabel }}</div>
                        <div class="agent-muted" *ngIf="agentState.pendingReview && !agentState.reviewTargetBound">请先重新绑定执行过此命令的终端，再处理复核。</div>
                        <button class="btn btn-sm btn-outline-secondary mt-2" *ngIf="thread.status === 'pausedRestart' && !agentState.pendingReview" type="button" (click)="continuePausedTask()" [disabled]="agentState.activeTaskSessionId && agentState.activeTaskSessionId !== thread.id">继续任务</button>
                    </div>
                    <div class="agent-timeline agent-conversation">
                        <ng-container *ngFor="let item of conversationItems; trackBy: trackTimelineItem">
                            <article class="agent-timeline-item" [ngClass]="item.kind === 'user' ? 'agent-timeline-user' : 'agent-timeline-assistant'" [class.agent-message-streaming]="item.streaming" [attr.aria-label]="item.kind === 'user' ? '用户消息' : '智能体回复'">
                                <div class="agent-timeline-heading" *ngIf="!item.thinking">
                                    <div class="agent-message-actions">
                                        <time *ngIf="!item.streaming">{{ item.timestamp | date: 'shortTime' }}</time>
                                        <span class="agent-streaming-label" *ngIf="item.streaming && !item.thinking">正在回复</span>
                                        <ng-container *ngIf="item.kind === 'user'">
                                            <button class="agent-copy-button" type="button" (click)="copyMessage(item.id, item.text)" [attr.aria-label]="copiedMessageId === item.id ? '已复制问题' : '复制问题'" [title]="copiedMessageId === item.id ? '已复制' : '复制问题'">
                                                <span class="fas" [class.fa-check]="copiedMessageId === item.id" [class.fa-copy]="copiedMessageId !== item.id"></span>
                                            </button>
                                            <button class="agent-copy-button" *ngIf="isLatestQuestion(item)" type="button" (click)="editQuestion(item)" [disabled]="!canEditQuestion(item)" aria-label="编辑最新问题" [title]="questionEditReason(item)">
                                                <span class="fas fa-edit"></span>
                                            </button>
                                        </ng-container>
                                        <button *ngIf="item.kind === 'assistant' && item.text" class="agent-copy-button" type="button" (click)="copyMessage(item.id, item.text)" [attr.aria-label]="copiedMessageId === item.id ? '已复制回复' : '复制回复'" [title]="copiedMessageId === item.id ? '已复制' : '复制回复'">
                                            <span class="fas" [class.fa-check]="copiedMessageId === item.id" [class.fa-copy]="copiedMessageId !== item.id"></span>
                                        </button>
                                    </div>
                                </div>
                                <div class="agent-thinking-indicator" *ngIf="item.thinking" role="status" aria-live="polite">
                                    <span>思考中</span>
                                    <span class="agent-thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                                    <span class="agent-thinking-elapsed" aria-hidden="true">{{ workedDurationFor(item) }}</span>
                                </div>
                                <div class="agent-message-text" *ngIf="item.kind === 'user' && item.text" (contextmenu)="openTranscriptContextMenu($event)">{{ item.text }}</div>
                                <div class="agent-markdown" *ngIf="item.kind === 'assistant' && item.text" [innerHTML]="item.text | agentMarkdown" (click)="onMarkdownClick($event)" (contextmenu)="openTranscriptContextMenu($event)"></div>
                                <details class="agent-work-details" *ngIf="item.kind === 'assistant' && !item.thinking" [open]="item.streaming || isActiveTurn(item.turnId)">
                                    <summary>
                                        <span>已用时 {{ workedDurationFor(item) }}</span>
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
                                                <summary>查看捕获的终端画面</summary>
                                                <pre>{{ activity.snapshot }}</pre>
                                            </details>
                                        </article>
                                        <section class="agent-reported-files" *ngIf="reportedFilesFor(item.text).length">
                                            <strong>回复提及的文件</strong>
                                            <ul>
                                                <li *ngFor="let file of reportedFilesFor(item.text)"><code>{{ file }}</code></li>
                                            </ul>
                                            <div class="agent-muted">根据最终回复和观察到的终端输出整理；应用没有独立检查目标主机的文件系统。</div>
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
                        配置模型并输入问题。只有任务需要访问选定主机时才绑定终端。
                    </div>
                </ng-template>
            </div>

            <details class="agent-target-card" [open]="!!agentState.pendingReview">
                <summary class="agent-target-summary">
                    <span class="fas fa-terminal" aria-hidden="true"></span>
                    <strong>终端</strong>
                    <span class="agent-target-state" [class.agent-target-bound]="bindingValid" [class.agent-target-invalid]="!!boundTerminal && !bindingValid">
                        {{ bindingValid ? '已绑定' : boundTerminal ? '绑定已失效' : '未绑定' }}
                    </span>
                    <span class="agent-target-name">{{ boundTerminal?.displayTitle || currentTerminal?.displayTitle || '需要时选择终端' }}</span>
                </summary>
                <div class="agent-target-content">
                    <div class="agent-muted" *ngIf="activeTaskElsewhere">此处显示的是会话“{{ activeTaskSessionTitle }}”绑定的终端。任务结束前，目标不会改变。</div>
                    <div class="agent-candidate" *ngIf="currentTerminal as terminal; else noTerminal">
                        <span class="fas fa-terminal" aria-hidden="true"></span>
                        <span class="agent-candidate-title">当前选中终端：{{ terminal.displayTitle }}</span>
                    </div>
                    <ng-template #noTerminal><div class="agent-muted">请先选中一个终端面板。</div></ng-template>
                    <button class="btn btn-primary btn-sm agent-bind-button" type="button" (click)="bindCurrentTerminal()" [disabled]="agentState.taskActive || activeTaskElsewhere">绑定当前终端</button>
                    <div class="agent-binding-feedback" role="status" aria-live="polite" *ngIf="bindingMessage">{{ bindingMessage }}</div>
                    <div class="agent-bound-target" *ngIf="boundTerminal">
                        <div class="agent-bound-row">
                            <span class="fas" [class.fa-link]="bindingValid" [class.fa-triangle-exclamation]="!bindingValid" aria-hidden="true"></span>
                            <strong>{{ bindingValid ? '已绑定目标' : '绑定已失效' }}</strong>
                        </div>
                        <div class="agent-muted">{{ boundTerminal.displayTitle }}</div>
                        <label class="form-label" for="agent-host-label">你在终端中确认的主机名称</label>
                        <input #hostLabelInput id="agent-host-label" class="form-control form-control-sm" [(ngModel)]="hostLabel" [disabled]="!bindingValid || agentState.taskActive || activeTaskElsewhere" maxlength="128" placeholder="例如：已选定的堡垒机内网主机">
                        <button class="btn btn-outline-secondary btn-sm mt-2" type="button" (click)="clearBinding()" [disabled]="agentState.taskActive || activeTaskElsewhere">解除绑定</button>
                    </div>
                </div>
            </details>

            <div class="agent-error-compact" role="alert" *ngIf="agentState.error">
                <span class="fas fa-exclamation-circle" aria-hidden="true"></span>
                <div class="agent-error-copy"><strong>{{ errorSummary(agentState.error, '模型请求未完成') }}</strong><details><summary>查看错误详情</summary><pre class="agent-error-detail">{{ agentState.error }}</pre></details></div>
                <button class="btn btn-sm btn-outline-secondary" *ngIf="agentState.taskActive && !agentState.pendingApproval && !agentState.pendingReview && !agentState.busy" (click)="retryModelRequest()">重试</button>
            </div>

            <section class="agent-action-card" *ngIf="agentState.pendingApproval as approval">
                <div class="agent-section-title">待审批命令</div>
                <div>目标：<strong>{{ approval.targetLabel }}</strong></div>
                <pre>{{ approval.command }}</pre>
                <div class="agent-settings-buttons">
                    <button class="btn btn-primary btn-sm" (click)="approvePendingAction()" [disabled]="agentState.busy || !target.isValid(approval.binding)">批准并执行</button>
                    <button class="btn btn-outline-secondary btn-sm" (click)="rejectPendingAction()" [disabled]="agentState.busy">拒绝</button>
                </div>
                <div class="agent-muted">确认后，命令只会发送到此终端当前的 PTY。</div>
            </section>

            <div class="agent-error-compact agent-error-notice" *ngIf="connectionMessage" role="status"><span class="fas fa-info-circle" aria-hidden="true"></span><div class="agent-error-copy"><strong>{{ errorSummary(connectionMessage, '操作未完成') }}</strong><details><summary>查看详细信息</summary><pre class="agent-error-detail">{{ connectionMessage }}</pre></details></div><button class="agent-notice-dismiss" type="button" (click)="connectionMessage = ''" aria-label="关闭提示">×</button></div>

            <section class="agent-review-card" *ngIf="agentState.pendingReview as review">
                <div class="agent-section-title">需要复核终端结果</div>
                <div class="agent-muted">命令结果目前无法确认。智能体不会中断已发送的命令。如果命令仍在运行，请先在终端手动停止（通常按 Ctrl+C），再选择复核操作。“结束任务”只结束智能体任务，不会停止终端命令。</div>
                <div class="agent-muted">继续后，智能体会根据终端输出进行分析并在对话中回复。</div>
                <pre *ngIf="review.snapshotAvailable">{{ review.snapshot }}</pre>
                <div class="agent-muted" *ngIf="!review.snapshotAvailable">无法获取终端画面。</div>
                <div class="agent-settings-buttons">
                    <button class="btn btn-primary btn-sm" (click)="continueAfterReview()" [disabled]="agentState.busy || activeTaskElsewhere || !agentState.reviewTargetBound">已复核，继续</button>
                    <button class="btn btn-outline-secondary btn-sm" (click)="endTaskAfterReview()" [disabled]="agentState.busy || activeTaskElsewhere || !agentState.reviewTargetBound">结束任务</button>
                </div>
            </section>

            <form #composerForm class="agent-composer" (ngSubmit)="startTask()">
                <div class="agent-composer-box">
                    <div class="agent-context-references" *ngIf="contextReferences.length">
                        <span class="agent-context-reference" *ngFor="let reference of contextReferences">
                            <span class="fas fa-quote-left" aria-hidden="true"></span><span class="agent-context-label">{{ reference.source }}</span>
                            <button type="button" [attr.aria-label]="'移除上下文：' + reference.source" (click)="removeContextReference(reference.id)">×</button>
                        </span>
                    </div>
                    <textarea #agentPromptInput class="form-control" name="agentPrompt" [(ngModel)]="prompt" (ngModelChange)="onDraftChanged($event)" (keydown)="onComposerKeydown($event)" (contextmenu)="openComposerContextMenu($event)" rows="3" maxlength="4000" [disabled]="!canEditPrompt" placeholder="提问，或描述你要完成的任务"></textarea>
                    <div class="agent-composer-controls">
                        <div class="agent-composer-toolbar">
                            <details class="agent-composer-popover">
                                <summary title="添加上下文或文件" aria-label="添加上下文或文件"><span class="fas fa-plus" aria-hidden="true"></span></summary>
                                <div class="agent-popover-menu">
                                    <button type="button" disabled title="将在附件功能阶段开放">添加文件 <small>即将推出</small></button>
                                    <button type="button" disabled title="将在联网搜索功能阶段开放">联网搜索 <small>即将推出</small></button>
                                </div>
                            </details>
                            <details class="agent-composer-popover agent-model-popover">
                                <summary [title]="'模型：' + (model || '未选择')"><span class="fas fa-microchip" aria-hidden="true"></span><span class="agent-popover-summary-text">{{ model || '选择模型' }}</span><span *ngIf="reasoningSupported" class="agent-model-effort-pill">{{ reasoningLabel }}</span></summary>
                                <div class="agent-popover-menu agent-model-menu">
                                    <label>连接
                                        <select class="form-select form-select-sm" aria-label="模型连接" [(ngModel)]="selectedConnectionId" name="agentConnection" (ngModelChange)="changeConnection($event)" [disabled]="!canEditPrompt">
                                            <option *ngFor="let profile of connectionProfiles" [ngValue]="profile.id">{{ connectionDisplayName(profile) }}</option>
                                        </select>
                                    </label>
                                    <label *ngIf="modelChoices.length">选择模型
                                        <select class="form-select form-select-sm" aria-label="选择模型" [(ngModel)]="model" name="agentModel" (ngModelChange)="onModelChanged($event)" [disabled]="!canEditPrompt">
                                            <option *ngIf="currentModelMissingFromChoices" [value]="model">{{ model }}（当前手动设置）</option>
                                            <option *ngFor="let choice of modelChoices" [value]="choice.id">{{ choice.id }}</option>
                                        </select>
                                    </label>
                                    <label>模型 ID
                                        <input class="form-control form-control-sm" aria-label="模型 ID" [(ngModel)]="model" [ngModelOptions]="{standalone: true}" (ngModelChange)="onModelChanged($event)" (keydown.enter)="$event.preventDefault(); $event.stopPropagation()" [disabled]="!canEditPrompt" placeholder="输入模型名称">
                                    </label>
                                    <button class="agent-model-refresh" type="button" (click)="refreshComposerModelList()" [disabled]="fetchingModelChoices || !canEditPrompt || !selectedConnection">{{ fetchingModelChoices ? '正在获取模型…' : '获取模型列表' }}</button>
                                    <small class="agent-model-capability-note" *ngIf="composerModelMessage">{{ composerModelMessage }}</small>
                                    <div class="agent-reasoning-setting">
                                        <label *ngIf="reasoningSupported; else unavailableReasoning">推理强度
                                            <select class="form-select form-select-sm" aria-label="推理强度" [(ngModel)]="reasoningEffort" name="agentReasoning" (ngModelChange)="onComposerPreferencesChanged()" [disabled]="!canEditPrompt">
                                                <option value="low">低</option><option value="medium">中</option><option value="high">高</option><option value="very_high">极高</option>
                                            </select>
                                        </label>
                                        <ng-template #unavailableReasoning>
                                            <span class="agent-model-menu-label">推理强度</span>
                                            <small class="agent-model-capability-note">{{ reasoningUnavailableMessage }}</small>
                                        </ng-template>
                                    </div>
                                </div>
                            </details>
                            <span class="agent-composer-state" *ngIf="draftSaveState">{{ draftSaveState }}</span>
                            <span class="agent-composer-state" *ngIf="agentState.busy">正在处理…</span>
                            <span class="agent-composer-state" *ngIf="agentState.taskActive && !agentState.busy">任务运行中</span>
                        </div>
                        <div class="agent-composer-actions">
                            <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.busy" (click)="stopTask()" [disabled]="agentState.thread?.status === 'executing' || agentState.thread?.status === 'observing'" [title]="agentState.thread?.status === 'executing' || agentState.thread?.status === 'observing' ? '已批准的终端操作不会被中断；请等待复核状态。' : '停止当前任务'">{{ agentState.thread?.status === 'executing' || agentState.thread?.status === 'observing' ? '命令执行中' : '停止' }}</button>
                            <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="agentState.taskActive && !agentState.busy" (click)="stopTask()">停止任务</button>
                            <button class="btn btn-sm btn-outline-secondary" type="button" *ngIf="editingQuestion" (click)="cancelQuestionEdit()">取消编辑</button>
                            <button class="agent-send-button" type="submit" [disabled]="!canStartTask" [title]="canStartTask ? (editingQuestion ? '重新生成回复' : '开始任务') : taskBlockReason" [attr.aria-label]="editingQuestion ? '重新生成回复' : '开始任务'"><span class="fas fa-arrow-up" aria-hidden="true"></span><span>{{ editingQuestion ? '重新生成' : '开始任务' }}</span></button>
                        </div>
                    </div>
                </div>
                <div class="agent-composer-notice" *ngIf="taskBlockReason && (prompt.trim() || contextReferences.length) && !agentState.busy && !agentState.taskActive"><span class="fas fa-info-circle" aria-hidden="true"></span>{{ taskBlockReason }}</div>
            </form>
            <div class="agent-context-menu" *ngIf="contextMenu.visible" [style.left.px]="contextMenu.x" [style.top.px]="contextMenu.y" (click)="$event.stopPropagation()">
                <ng-container *ngIf="contextMenu.source === 'transcript'; else composerMenu">
                    <button type="button" (click)="copyContextSelection()">复制</button>
                    <button type="button" (click)="addSelectionAsContext()">添加为上下文</button>
                </ng-container>
                <ng-template #composerMenu>
                    <button type="button" (click)="cutComposerSelection()" [disabled]="!contextMenu.selection">剪切</button>
                    <button type="button" (click)="copyContextSelection()" [disabled]="!contextMenu.selection">复制</button>
                    <button type="button" (click)="pasteIntoComposer()">粘贴</button>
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
        .agent-composer-box { overflow: visible; padding: 7px; border: 1px solid var(--theme-secondary); border-radius: 8px; background: var(--theme-bg); }
        .agent-composer-box:focus-within { border-color: var(--theme-primary); box-shadow: 0 0 0 1px color-mix(in srgb, var(--theme-primary) 45%, transparent); }
        .agent-composer textarea { width: 100%; min-height: 64px; max-height: 160px; resize: vertical; padding: 5px 7px; border: 0; background: transparent; box-shadow: none; }
        .agent-composer-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; margin-top: 5px; padding-top: 6px; border-top: 1px solid color-mix(in srgb, var(--theme-secondary) 70%, transparent); }
        .agent-composer-toolbar, .agent-composer-actions { display: flex; align-items: center; gap: 6px; min-width: 0; }
        .agent-composer-toolbar { flex: 1 1 180px; flex-wrap: wrap; }
        .agent-composer-actions { flex: 0 0 auto; margin-left: auto; }
        .agent-composer-popover { position: relative; flex: 0 0 auto; }
        .agent-composer-popover > summary { display: flex; width: auto; max-width: 210px; min-height: 30px; align-items: center; gap: 6px; padding: 0 8px; border: 1px solid var(--theme-secondary); border-radius: 6px; cursor: pointer; list-style: none; font-size: 11px; }
        .agent-composer-popover:first-child > summary { width: 30px; justify-content: center; padding: 0; }
        .agent-popover-summary-text { max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-model-popover > summary { max-width: 170px; }
        .agent-model-popover .agent-popover-summary-text { max-width: 100px; }
        .agent-model-effort-pill { padding: 1px 5px; border-radius: 999px; background: var(--theme-bg-more-2); color: var(--theme-fg-more-2); font-size: 10px; }
        .agent-composer-popover > summary::-webkit-details-marker { display: none; }
        .agent-popover-menu { position: absolute; z-index: 30; bottom: 38px; left: 0; min-width: 210px; padding: 6px; border: 1px solid var(--theme-secondary); border-radius: 7px; background: var(--theme-bg); box-shadow: 0 5px 16px rgba(0, 0, 0, .28); }
        .agent-popover-menu button { display: flex; width: 100%; justify-content: space-between; padding: 7px; border: 0; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-popover-menu button:disabled { opacity: .55; }
        .agent-popover-menu small { color: var(--theme-fg-more-2); }
        .agent-model-menu { width: 280px; max-width: calc(100vw - 30px); }
        .agent-model-refresh { width: calc(100% - 10px); margin: 3px 5px 5px; padding: 5px 7px; border: 1px solid var(--theme-secondary); border-radius: 4px; background: transparent; color: var(--theme-fg); text-align: center; font-size: 11px; }
        .agent-model-refresh:hover:not(:disabled) { background: var(--theme-bg-more-2); }
        .agent-model-refresh:disabled { opacity: .55; }
        .agent-popover-menu label { display: block; padding: 5px; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-popover-menu .form-control, .agent-popover-menu .form-select { margin-top: 4px; }
        .agent-model-capability-note { display: block; padding: 4px 5px 6px; color: var(--theme-fg-more-2); font-size: 10px; line-height: 1.4; }
        .agent-model-menu-label { display: block; padding: 5px 5px 0; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-reasoning-setting > label { display: block; margin: 0; padding: 5px; color: var(--theme-fg-more-2); font-size: 11px; }
        .agent-composer-state { min-width: 0; overflow: hidden; color: var(--theme-fg-more-2); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
        .agent-send-button { display: inline-flex; min-width: 32px; height: 32px; flex: 0 0 auto; align-items: center; justify-content: center; gap: 7px; padding: 0 11px; border: 0; border-radius: 16px; background: var(--theme-primary); color: var(--theme-bg); font-size: 12px; font-weight: 600; white-space: nowrap; }
        .agent-send-button:disabled { opacity: .45; cursor: not-allowed; }
        .agent-composer-notice { display: flex; align-items: flex-start; gap: 6px; margin: 6px 2px 0; color: var(--theme-fg-more-2); font-size: 10px; line-height: 1.4; }
        .agent-error-compact { display: flex; align-items: flex-start; gap: 8px; margin: 6px 10px; padding: 7px 9px; border: 1px solid color-mix(in srgb, var(--bs-danger) 45%, var(--theme-secondary)); border-radius: 6px; background: color-mix(in srgb, var(--bs-danger) 7%, var(--theme-bg)); font-size: 11px; }
        .agent-error-notice { border-color: var(--theme-secondary); background: var(--theme-bg-more-2); }
        .agent-error-compact > .fas { margin-top: 2px; color: var(--bs-danger); }
        .agent-error-notice > .fas { color: var(--theme-fg-more-2); }
        .agent-error-copy { flex: 1 1 auto; min-width: 0; }
        .agent-error-compact details { margin-top: 3px; color: var(--theme-fg-more-2); }
        .agent-error-compact details > summary { cursor: pointer; }
        .agent-error-detail { max-height: 100px; overflow: auto; margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--theme-fg); font: inherit; }
        .agent-notice-dismiss { flex: 0 0 auto; padding: 0 4px; border: 0; background: transparent; color: var(--theme-fg-more-2); font-size: 18px; line-height: 1; }
        .agent-context-references { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 6px; }
        .agent-context-reference { display: inline-flex; max-width: 100%; align-items: center; gap: 5px; padding: 3px 6px; border: 1px solid var(--theme-secondary); border-radius: 999px; background: var(--theme-bg-more-2); font-size: 10px; }
        .agent-context-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .agent-context-reference button { padding: 0 2px; border: 0; background: transparent; color: var(--theme-fg-more-2); }
        .agent-context-menu { position: fixed; z-index: 1000; display: flex; min-width: 160px; flex-direction: column; padding: 4px; border: 1px solid var(--theme-secondary); border-radius: 5px; background: var(--theme-bg); box-shadow: 0 5px 18px rgba(0, 0, 0, .35); }
        .agent-context-menu button { padding: 6px 9px; border: 0; border-radius: 3px; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-context-menu button:not(:disabled):hover { background: var(--theme-bg-more-2); }
        .agent-context-menu button:disabled { opacity: .5; }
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
    fetchingModelChoices = false
    composerModelMessage = ''
    selectedForDeletion = new Set<string>()
    private clockNow = Date.now()
    private draftTimer: number|null = null
    private lastSelectedSessionId: string|null = null
    private startPendingSessionId: string|null = null
    private editingTurnId: string|null = null
    private draftBeforeQuestionEdit = ''

    @ViewChild('composerForm') private composerForm?: ElementRef<HTMLFormElement>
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
                this.bindingMessage = '终端会话已更换或关闭，请重新绑定当前终端。'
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
                this.draftSaveState = this.prompt ? '草稿已保存' : ''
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

    connectionDisplayName (profile: AgentConnectionProfile): string {
        return profile.name === 'Default connection' ? '默认连接' : profile.name
    }

    get reasoningSupported (): boolean {
        return !!this.modelChoices.find(choice => choice.id === this.model.trim())?.supportsReasoningEffort
    }

    get currentModelMissingFromChoices (): boolean {
        return !!this.model.trim() && !this.modelChoices.some(choice => choice.id === this.model.trim())
    }

    get reasoningUnavailableMessage (): string {
        if (!this.model.trim()) { return '选择模型后，系统会检查该模型是否支持推理强度。' }
        if (!this.modelChoices.length) { return '点击“获取模型列表”检查支持情况；确认支持前不会发送推理强度参数。' }
        if (this.currentModelMissingFromChoices) { return '当前模型不在已获取的列表中，无法确认是否支持推理强度。' }
        return '模型接口未声明支持推理强度，因此暂不提供档位选择。'
    }

    get reasoningLabel (): string {
        switch (this.reasoningEffort) {
            case 'low': return '低'
            case 'high': return '高'
            case 'very_high': return '极高'
            default: return '中'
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
        this.composerModelMessage = ''
        this.apiKey = ''
        this.onComposerPreferencesChanged()
    }

    onModelChanged (_model: string): void {
        if (!this.reasoningSupported) {
            this.reasoningEffort = this.settings.behavior.defaultReasoningEffort
        }
        this.onComposerPreferencesChanged()
    }

    async refreshComposerModelList (): Promise<void> {
        const profile = this.selectedConnection
        if (!profile || this.fetchingModelChoices) { return }
        this.fetchingModelChoices = true
        this.connectionMessage = ''
        this.composerModelMessage = ''
        try {
            const models = await this.settings.fetchModels(profile)
            const updatedProfiles = this.connectionProfiles.map(item => item.id === profile.id
                ? { ...item, models }
                : item)
            await this.settings.saveProfiles(updatedProfiles)
            this.connectionProfiles = updatedProfiles
            this.modelChoices = models
            this.composerModelMessage = `已获取 ${models.length} 个模型。`
        } catch (error) {
            this.connectionMessage = error instanceof Error ? error.message : '无法获取模型列表。'
        } finally {
            this.fetchingModelChoices = false
        }
    }

    onComposerPreferencesChanged (): void {
        const sessionId = this.agentState.selectedSessionId
        const isSavedSession = this.agentState.sessions.some(session => session.id === sessionId)
        if (!isSavedSession && !this.prompt.trim() && !this.contextReferences.length) { return }
        void this.coordinator.saveDraft(this.prompt, sessionId, this.contextReferences, this.composerPreferences).catch(() => {
            this.draftSaveState = '草稿未保存'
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
        return session?.title ?? '当前任务'
    }

    get activeTaskStatus (): string {
        const session = this.agentState.sessions.find(item => item.id === this.agentState.activeTaskSessionId)
        return session ? this.storedSessionStatus(session) : '运行中'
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
        if (!this.isLatestQuestion(item)) { return '只能编辑当前会话的最新问题。' }
        const thread = this.agentState.thread
        const question = thread?.events.find(event => event.id === item.id)
        if (question?.type === 'userMessage'
            && thread?.events.some(event => event.turnId === question.turnId && event.type === 'commandSent')) {
            return '此轮已向终端发送命令，为避免重复执行，不能编辑。'
        }
        if (this.agentState.pendingReview ?? ['executing', 'observing', 'waitingReview'].includes(this.agentState.thread?.status ?? '')) {
            return '请先复核终端操作，再编辑此问题。'
        }
        return '编辑最新问题，并在当前会话中重新生成回复。'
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
            case 'planning': return '正在规划下一步'
            case 'streaming': return '正在准备回复'
            case 'waitingApproval': return '等待审批'
            case 'executing': return '正在执行已批准的命令'
            case 'observing': return '正在检查终端输出'
            case 'waitingReview': return '需要复核'
            case 'pausedDisconnected': return '已暂停 · 终端断开'
            case 'pausedRestart': return '重启后已暂停'
            case 'completed': return '已完成'
            case 'failed': return '失败'
            case 'cancelled': return '已停止'
        }
        return '处理中'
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
        if (startedAt === undefined) { return '0 秒' }
        const latestEventAt = turnId ? this.cachedTurnLatestEventAt.get(turnId) ?? item.timestamp : item.timestamp
        const end = this.isActiveTurn(turnId) ? this.clockNow : Math.max(item.timestamp, latestEventAt)
        const totalSeconds = Math.floor(Math.max(0, end - startedAt) / 1000)
        if (totalSeconds < 60) { return `${totalSeconds} 秒` }
        const minutes = Math.floor(totalSeconds / 60)
        const seconds = totalSeconds % 60
        if (minutes < 60) { return `${minutes} 分 ${seconds} 秒` }
        return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`
    }

    workSummaryFor (item: AgentTimelineItem): string {
        const activities = this.activityItemsFor(item.turnId)
        const commandCount = activities.filter(activity => activity.title === '已向终端发送命令').length
        const files = this.reportedFilesFor(item.text)
        const summaries = files.length ? [`提及 ${files.length} 个文件`] : []
        if (commandCount) { summaries.push(`执行 ${commandCount} 条命令`) }
        return summaries.join(' · ') || '回复过程'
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
        if (item.streaming && !item.text?.trim()) { return '正在准备回复…' }
        return '此回复没有执行终端命令。'
    }

    errorSummary (message: string, fallback: string): string {
        const normalized = message.toLowerCase()
        const status = /\bhttp\s+(\d{3})\b/i.exec(message)?.[1]
        if (status === '400') { return '模型接口拒绝了本次请求' }
        if (status === '401' || status === '403') { return '认证失败，请检查 API 密钥和访问权限' }
        if (status === '404') { return '接口地址或模型 ID 不存在' }
        if (status === '429') { return '请求过于频繁或账户额度不足' }
        if (status === '408') { return '模型服务响应超时，请稍后重试' }
        if (status && Number(status) >= 500) { return '模型服务暂时异常，请稍后重试' }
        if (/api.?key|密钥|unauthorized|authentication|认证/.test(normalized)) { return '请检查 API 密钥和访问权限' }
        if (/connect|network|fetch|连接|网络/.test(normalized)) { return '无法连接模型服务，请检查接口地址和网络' }
        if (/invalid response|无效响应|响应格式/.test(normalized)) { return '模型服务返回了无法识别的响应' }
        return fallback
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
            this.copyFeedback = '已复制。'
            window.setTimeout(() => {
                if (this.copiedMessageId === id) {
                    this.copiedMessageId = ''
                    this.copyFeedback = ''
                }
            }, 1800)
        } catch {
            this.copyFeedback = '复制失败，请检查剪贴板权限。'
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

    @HostListener('document:click', ['$event'])
    closeComposerPopoversOnOutsideClick (event: MouseEvent): void {
        const target = event.target
        const form = this.composerForm?.nativeElement
        if (!form || !(target instanceof Node)) { return }
        for (const popover of Array.from(form.querySelectorAll<HTMLDetailsElement>('.agent-composer-popover[open]'))) {
            if (!popover.contains(target)) { popover.open = false }
        }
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
            label: (event.target as Element).closest('.agent-timeline-item')?.querySelector('.agent-message-text, .agent-markdown')?.textContent?.trim().slice(0, 48) ?? '对话选区',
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
            label: '输入框选区',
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
            this.connectionMessage = '每份草稿最多添加 20 条上下文，总长度不能超过 3,000 个字符。'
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
            this.connectionMessage = '无法复制所选文字，因此没有剪切。'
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
            this.connectionMessage = '无法访问剪贴板。请在智能体输入框中按 Ctrl+V 粘贴。'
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
            return this.agentState.storageError ?? '正在打开会话存储。'
        }
        if (this.agentState.storageError) {
            return this.agentState.storageError
        }
        if (this.agentState.activeTaskSessionId && this.agentState.activeTaskSessionId !== this.agentState.selectedSessionId) {
            return '另一个会话正在运行任务。请先返回该会话并完成或停止任务。'
        }
        if (this.agentState.pendingReview) {
            return '请先完成待复核的终端操作，或新建会话。'
        }
        if (this.agentState.thread && !['completed', 'failed', 'cancelled'].includes(this.agentState.thread.status)) {
            return '请继续当前暂停任务，或新建会话后再发送。'
        }
        if (!profile) {
            return '请先在 Tabby 设置 → 智能体中添加模型连接。'
        }
        if (!isAgentEndpointAllowed(profile.endpoint, profile.allowInsecureHttp)) {
            return '远程模型地址请使用 HTTPS，或在连接设置中明确允许 HTTP。'
        }
        if (!this.settings.vaultEnabled) {
            return '请启用 Tabby 安全密钥库，并在智能体设置中保存 API 密钥。'
        }
        if (!this.model.trim()) {
            return '请从模型菜单中选择模型，或输入模型 ID。'
        }
        if (this.taskWithContext.length > 4000) {
            return '问题和所选上下文总长度不能超过 4,000 个字符。'
        }
        return ''
    }

    bindCurrentTerminal (): void {
        const terminal = this.currentTerminal
        if (!terminal) {
            this.bindingMessage = '请先选中一个终端面板，再进行绑定。'
            return
        }
        if (!terminal.session?.open) {
            this.bindingMessage = '此终端尚未连接，请先连接后再绑定。'
            return
        }

        const currentBinding = this.target.binding
        if (this.target.isValid(currentBinding) && currentBinding.terminal === terminal) {
            this.coordinator.rememberCurrentBindingForSession(currentBinding)
            if (this.agentState.pendingReview) {
                void this.coordinator.bindRestoredReview(currentBinding, this.hostLabel)
            }
            this.bindingMessage = '此终端已绑定。请在下方填写或修改主机名称。'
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
            this.bindingMessage = `已绑定到 ${terminal.displayTitle}。请填写你在此终端中确认的主机名称。`
            this.focusHostLabel()
        } else {
            this.bindingMessage = '无法绑定此终端，请确认会话仍处于连接状态。'
        }
    }

    clearBinding (): void {
        this.target.clear()
        this.coordinator.clearSelectedBinding()
        this.bindingMessage = '已解除终端绑定。'
    }

    async startTask (): Promise<void> {
        if (!this.canStartTask) {
            return
        }
        this.connectionMessage = ''
        this.startingTask = true
        const sessionId = this.agentState.selectedSessionId
        this.startPendingSessionId = sessionId
        const task = this.taskWithContext
        const replaceLatestTurnId = this.editingQuestion ? this.editingTurnId : null
        try {
            await this.flushDraft(sessionId, this.prompt)
            if (this.agentState.selectedSessionId !== sessionId) {
                this.connectionMessage = '任务启动前所选会话已改变。请检查当前会话后重新发送。'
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
                this.draftSaveState = '草稿已保存'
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
        this.draftSaveState = draft ? '正在保存草稿…' : ''
        if (this.draftTimer !== null) {
            window.clearTimeout(this.draftTimer)
        }
        this.draftTimer = window.setTimeout(() => {
            this.draftTimer = null
            void this.coordinator.saveDraft(draft, sessionId, this.contextReferences, this.composerPreferences).then(() => {
                if (this.agentState.selectedSessionId === sessionId) { this.draftSaveState = '草稿已保存' }
            }).catch(() => {
                if (this.agentState.selectedSessionId === sessionId) { this.draftSaveState = '草稿未保存' }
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
        if (this.agentState.selectedSessionId === requestedSessionId) { this.draftSaveState = '草稿已保存' }
    }

    get storageUsageLabel (): string {
        const megabytes = this.agentState.storageUsage.bytes / (1024 * 1024)
        return `${megabytes.toFixed(1)} / 100 MiB`
    }

    storedSessionStatus (session: StoredAgentSession): string {
        if (!session.thread) { return '草稿' }
        if (this.hasUnresolvedAction(session)) { return '待复核 · 终端已锁定' }
        switch (session.thread.status) {
            case 'pausedRestart': return '重启后已暂停'
            case 'waitingApproval': return '等待审批'
            case 'waitingReview': return '等待复核'
            case 'planning':
            case 'streaming':
            case 'executing':
            case 'observing': return '运行中'
            case 'completed': return '已完成'
            case 'failed': return '失败'
            case 'cancelled': return '已停止'
            case 'pausedDisconnected': return '已暂停'
        }
        return '已保存'
    }

    isSessionDeletable (session: StoredAgentSession): boolean {
        if (!session.thread) { return true }
        if (session.id === this.agentState.activeTaskSessionId) { return false }
        if (['planning', 'streaming', 'waitingApproval', 'executing', 'observing', 'waitingReview', 'pausedRestart', 'pausedDisconnected'].includes(session.thread.status)) { return false }
        const actionSummary = this.getSessionActionSummary(session)
        return !actionSummary.unresolvedApproval && !actionSummary.unresolvedAction
    }

    sessionDeleteReason (session: StoredAgentSession): string {
        if (session.id === this.agentState.activeTaskSessionId) { return '请先停止当前任务。' }
        if (session.thread?.status === 'waitingApproval') { return '请先处理待审批的命令，或停止任务。' }
        if (session.thread?.status === 'pausedRestart' || session.thread?.status === 'pausedDisconnected') { return '请先继续或结束已暂停的任务。' }
        if (this.hasUnresolvedAction(session)) { return '请先复核已发送的终端操作；其 PTY 仍处于锁定状态。' }
        return '此会话仍在运行，暂时无法删除。'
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
            this.renameError = `无法保存会话名称：${String(error)}`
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
        const categories = session.thread ? '对话、草稿和操作记录' : '尚未发送的草稿'
        const confirmation = await this.platform.showMessageBox({
            type: 'warning',
            message: `确定永久删除会话“${session.title}”及其${categories}吗？`,
            detail: '此操作无法撤销。',
            buttons: ['删除会话', '取消'],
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
            message: '确定永久删除所选会话及其对话、草稿和操作记录吗？',
            detail: `${names}\n\n此操作无法撤销。`,
            buttons: ['删除所选', '取消'],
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
        if (!profile) { throw new Error('请先在智能体输入区选择模型连接。') }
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
        if (!apiKey) { throw new Error('此连接尚未在 Tabby 安全密钥库中保存 API 密钥。') }
        const currentProfile = this.selectedConnection
        if (this.selectedConnectionId !== snapshot.connectionProfileId
            || this.model.trim() !== snapshot.model
            || currentProfile?.endpoint.trim() !== snapshot.endpoint
            || currentProfile.allowInsecureHttp !== snapshot.allowInsecureHttp) {
            throw new Error('加载 API 密钥期间模型配置发生了变化。请检查连接设置后重新发送。')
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
