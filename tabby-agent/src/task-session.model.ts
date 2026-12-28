export type AgentTaskStatus =
    | 'planning'
    | 'streaming'
    | 'waitingApproval'
    | 'executing'
    | 'observing'
    | 'waitingReview'
    | 'pausedDisconnected'
    | 'pausedRestart'
    | 'completed'
    | 'failed'
    | 'cancelled'

export interface AgentTaskEventMetadata {
    id: string
    threadId: string
    turnId: string
    timestamp: number
}

export interface AgentTaskThreadStartedEvent extends AgentTaskEventMetadata {
    type: 'threadStarted'
    goal: string
}

export interface AgentTaskUserMessageEvent extends AgentTaskEventMetadata {
    type: 'userMessage'
    text: string
}

export interface AgentTaskAssistantMessageEvent extends AgentTaskEventMetadata {
    type: 'assistantMessage'
    text: string
}

export interface AgentTaskAssistantDeltaEvent extends AgentTaskEventMetadata {
    type: 'assistantDelta'
    text: string
}

export interface AgentTaskPlanUpdatedEvent extends AgentTaskEventMetadata {
    type: 'planUpdated'
    summary: string
}

export interface AgentTaskApprovalRequestedEvent extends AgentTaskEventMetadata {
    type: 'approvalRequested'
    actionId: string
    command: string
    targetLabel: string
}

export interface AgentTaskApprovalResolvedEvent extends AgentTaskEventMetadata {
    type: 'approvalResolved'
    actionId: string
    decision: 'approved'|'rejected'|'expired'
}

export interface AgentTaskCommandSentEvent extends AgentTaskEventMetadata {
    type: 'commandSent'
    actionId: string
    command: string
}

export interface AgentTaskOutputObservedEvent extends AgentTaskEventMetadata {
    type: 'outputObserved'
    actionId: string
    completion: 'running'|'completed'|'cancelled'|'unknown'
    outputChanged: boolean
    manualInputDetected: boolean
    submissionError: boolean
    snapshotAvailable?: boolean
    recoveredAfterRestart?: boolean
    snapshot: string|null
}

export interface AgentTaskReviewResolvedEvent extends AgentTaskEventMetadata {
    type: 'reviewResolved'
    actionId: string
    decision: 'continue'|'end'
}

export interface AgentTaskStatusChangedEvent extends AgentTaskEventMetadata {
    type: 'statusChanged'
    status: AgentTaskStatus
}

export interface AgentTaskErrorEvent extends AgentTaskEventMetadata {
    type: 'error'
    message: string
}

export type AgentTaskEvent =
    | AgentTaskThreadStartedEvent
    | AgentTaskUserMessageEvent
    | AgentTaskAssistantMessageEvent
    | AgentTaskAssistantDeltaEvent
    | AgentTaskPlanUpdatedEvent
    | AgentTaskApprovalRequestedEvent
    | AgentTaskApprovalResolvedEvent
    | AgentTaskCommandSentEvent
    | AgentTaskOutputObservedEvent
    | AgentTaskReviewResolvedEvent
    | AgentTaskStatusChangedEvent
    | AgentTaskErrorEvent

export interface AgentTaskThreadStartedInput {
    type: 'threadStarted'
    goal: string
}

export interface AgentTaskUserMessageInput {
    type: 'userMessage'
    text: string
}

export interface AgentTaskAssistantMessageInput {
    type: 'assistantMessage'
    text: string
}

export interface AgentTaskAssistantDeltaInput {
    type: 'assistantDelta'
    text: string
}

export interface AgentTaskPlanUpdatedInput {
    type: 'planUpdated'
    summary: string
}

export interface AgentTaskApprovalRequestedInput {
    type: 'approvalRequested'
    actionId: string
    command: string
    targetLabel: string
}

export interface AgentTaskApprovalResolvedInput {
    type: 'approvalResolved'
    actionId: string
    decision: 'approved'|'rejected'|'expired'
}

export interface AgentTaskCommandSentInput {
    type: 'commandSent'
    actionId: string
    command: string
}

export interface AgentTaskOutputObservedInput {
    type: 'outputObserved'
    actionId: string
    completion: 'running'|'completed'|'cancelled'|'unknown'
    outputChanged: boolean
    manualInputDetected: boolean
    submissionError: boolean
    snapshotAvailable?: boolean
    recoveredAfterRestart?: boolean
    snapshot: string|null
}

export interface AgentTaskReviewResolvedInput {
    type: 'reviewResolved'
    actionId: string
    decision: 'continue'|'end'
}

export interface AgentTaskStatusChangedInput {
    type: 'statusChanged'
    status: AgentTaskStatus
}

export interface AgentTaskErrorInput {
    type: 'error'
    message: string
}

export type AgentTaskEventInput =
    | AgentTaskThreadStartedInput
    | AgentTaskUserMessageInput
    | AgentTaskAssistantMessageInput
    | AgentTaskAssistantDeltaInput
    | AgentTaskPlanUpdatedInput
    | AgentTaskApprovalRequestedInput
    | AgentTaskApprovalResolvedInput
    | AgentTaskCommandSentInput
    | AgentTaskOutputObservedInput
    | AgentTaskReviewResolvedInput
    | AgentTaskStatusChangedInput
    | AgentTaskErrorInput

export function createAgentTaskEvent (metadata: AgentTaskEventMetadata, input: AgentTaskEventInput): AgentTaskEvent {
    return { ...input, ...metadata } as AgentTaskEvent
}

export interface AgentTaskThread {
    id: string
    title: string
    targetBindingId: string|null
    targetLabel: string|null
    targetSessionGeneration: number|null
    status: AgentTaskStatus
    createdAt: number
    updatedAt: number
    lastEventId: string
    turns: AgentTaskTurn[]
    events: AgentTaskEvent[]
}

export interface AgentTaskTurn {
    id: string
    threadId: string
    source: 'userGoal'|'followUp'|'steering'
    text: string
    createdAt: number
}

export interface CreateAgentTaskThreadOptions {
    id: string
    goal: string
    targetBindingId: string|null
    targetLabel: string|null
    targetSessionGeneration: number|null
    createdAt?: number
}

const allowedTransitions: Record<AgentTaskStatus, ReadonlySet<AgentTaskStatus>> = {
    planning: new Set(['streaming', 'waitingApproval', 'completed', 'failed', 'cancelled', 'pausedDisconnected', 'pausedRestart']),
    streaming: new Set(['planning', 'waitingApproval', 'completed', 'failed', 'cancelled', 'pausedDisconnected', 'pausedRestart']),
    waitingApproval: new Set(['executing', 'planning', 'failed', 'cancelled', 'pausedDisconnected', 'pausedRestart']),
    executing: new Set(['observing', 'waitingReview', 'failed', 'pausedDisconnected', 'pausedRestart']),
    observing: new Set(['waitingReview', 'failed', 'pausedDisconnected', 'pausedRestart']),
    waitingReview: new Set(['planning', 'completed', 'failed', 'cancelled', 'pausedDisconnected', 'pausedRestart']),
    pausedDisconnected: new Set(['planning', 'failed', 'cancelled', 'pausedRestart']),
    pausedRestart: new Set(['planning', 'failed', 'cancelled']),
    completed: new Set(['planning', 'pausedRestart']),
    failed: new Set(['planning', 'cancelled', 'pausedRestart']),
    cancelled: new Set(['planning', 'pausedRestart']),
}

export function createAgentTaskThread (options: CreateAgentTaskThreadOptions): AgentTaskThread {
    const goal = options.goal.trim()
    const targetBindingId = options.targetBindingId?.trim() ?? null
    const targetLabel = options.targetLabel?.trim() ?? null
    const createdAt = options.createdAt ?? Date.now()
    if (!options.id.trim()) {
        throw new Error('Task thread ID cannot be empty')
    }
    if (!goal) {
        throw new Error('Task goal cannot be empty')
    }
    const hasTargetBinding = !!targetBindingId
        && !!targetLabel
        && options.targetSessionGeneration !== null
        && Number.isInteger(options.targetSessionGeneration)
        && options.targetSessionGeneration >= 0
    const hasNoTargetBinding = !targetBindingId
        && !targetLabel
        && options.targetSessionGeneration === null
    if (!hasTargetBinding && !hasNoTargetBinding) {
        throw new Error('Task target metadata must be complete or absent')
    }
    if (!Number.isFinite(createdAt)) {
        throw new Error('Task creation time must be finite')
    }

    const threadId = options.id
    const turnId = `${threadId}:turn:1`
    const turn: AgentTaskTurn = {
        id: turnId,
        threadId,
        source: 'userGoal',
        text: goal,
        createdAt,
    }
    const event: AgentTaskEvent = {
        id: `${threadId}:started`,
        threadId,
        turnId,
        timestamp: createdAt,
        type: 'threadStarted',
        goal,
    }
    return {
        id: threadId,
        title: [...goal.replace(/\s+/g, ' ').trim()].slice(0, 32).join(''),
        targetBindingId: hasTargetBinding ? targetBindingId : null,
        targetLabel: hasTargetBinding ? targetLabel : null,
        targetSessionGeneration: hasTargetBinding ? options.targetSessionGeneration : null,
        status: 'planning',
        createdAt,
        updatedAt: createdAt,
        lastEventId: event.id,
        turns: [turn],
        events: [event],
    }
}

export function appendAgentTaskEvent (thread: AgentTaskThread, event: AgentTaskEvent): AgentTaskThread {
    if (event.threadId !== thread.id) {
        throw new Error('Task event belongs to a different thread')
    }
    if (!event.id.trim() || !event.turnId.trim() || !Number.isFinite(event.timestamp)) {
        throw new Error('Task event requires an ID, turn ID, and finite timestamp')
    }
    if (thread.events.some(existing => existing.id === event.id)) {
        return thread
    }
    return {
        ...thread,
        updatedAt: Math.max(thread.updatedAt, event.timestamp),
        lastEventId: event.id,
        events: [...thread.events, event],
    }
}

export function hasAgentTaskAction (thread: AgentTaskThread, actionId: string): boolean {
    return thread.events.some(event => 'actionId' in event && event.actionId === actionId)
}

export function transitionAgentTaskThread (
    thread: AgentTaskThread,
    status: AgentTaskStatus,
    event: Omit<Extract<AgentTaskEvent, { type: 'statusChanged' }>, 'type'|'status'|'threadId'>,
): AgentTaskThread {
    if (thread.status === status || thread.events.some(existing => existing.id === event.id)) {
        return thread
    }
    if (!allowedTransitions[thread.status].has(status)) {
        throw new Error(`Invalid task status transition: ${thread.status} -> ${status}`)
    }
    const statusEvent: AgentTaskEvent = {
        ...event,
        threadId: thread.id,
        type: 'statusChanged',
        status,
    }
    return {
        ...appendAgentTaskEvent(thread, statusEvent),
        status,
    }
}
