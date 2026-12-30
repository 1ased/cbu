import type { AgentTaskEvent } from './task-session.model'

export interface AgentTimelineItem {
    id: string
    turnId?: string
    timestamp: number
    kind: 'user'|'assistant'|'command'|'observation'|'progress'|'status'|'error'
    title: string
    text?: string
    streaming?: boolean
    thinking?: boolean
    command?: string
    snapshot?: string
}

export function createAgentTimelineItems (events: AgentTaskEvent[]): AgentTimelineItem[] {
    const items = events.map((event): AgentTimelineItem => {
        switch (event.type) {
            case 'threadStarted':
                return { id: event.id, timestamp: event.timestamp, kind: 'status', title: 'Task started' }
            case 'userMessage':
                return { id: event.id, timestamp: event.timestamp, kind: 'user', title: 'You', text: event.text }
            case 'assistantMessage':
            case 'assistantDelta':
                return { id: event.id, timestamp: event.timestamp, kind: 'assistant', title: 'Agent', text: event.text }
            case 'planUpdated':
                return { id: event.id, timestamp: event.timestamp, kind: 'progress', title: 'Progress update', text: event.summary }
            case 'approvalRequested':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'command',
                    title: `Command proposed for ${event.targetLabel}`,
                    command: event.command,
                }
            case 'approvalResolved':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'progress',
                    title: event.decision === 'approved' ? 'Command approved' : event.decision === 'expired' ? 'Approval expired' : 'Command rejected',
                    text: event.decision === 'approved'
                        ? 'The proposed command was approved.'
                        : event.decision === 'expired' ? 'The pending approval expired without sending input.' : 'The proposed command was not run.',
                }
            case 'commandSent':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'command',
                    title: 'Command sent to terminal',
                    command: event.command,
                }
            case 'outputObserved':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'observation',
                    title: `Terminal result: ${event.completion}`,
                    text: [
                        event.snapshotAvailable === false
                            ? 'The screen could not be captured; the result remains unknown.'
                            : event.outputChanged ? 'The visible screen changed.' : 'No visible screen change was detected.',
                        event.manualInputDetected ? 'Manual keyboard input was detected.' : '',
                        event.submissionError ? 'Tabby reported a terminal input error.' : '',
                    ].filter(Boolean).join(' '),
                    snapshot: event.snapshot ?? undefined,
                }
            case 'reviewResolved':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'progress',
                    title: event.decision === 'continue' ? 'Review resolved; continuing' : 'Task ended after review',
                    text: event.decision === 'continue' ? 'Continuing to the next step.' : 'No further terminal action will be taken.',
                }
            case 'statusChanged':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'status',
                    title: `Status: ${event.status}`,
                }
            case 'error':
                return { id: event.id, timestamp: event.timestamp, kind: 'error', title: 'Error', text: event.message }
        }
    })
    return items.map((item, index) => ({ ...item, turnId: events[index].turnId }))
}
