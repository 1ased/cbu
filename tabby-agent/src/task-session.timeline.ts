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
                return { id: event.id, timestamp: event.timestamp, kind: 'status', title: '任务已开始' }
            case 'userMessage':
                return { id: event.id, timestamp: event.timestamp, kind: 'user', title: 'You', text: event.text }
            case 'assistantMessage':
            case 'assistantDelta':
                return { id: event.id, timestamp: event.timestamp, kind: 'assistant', title: 'Agent', text: event.text }
            case 'planUpdated':
                return { id: event.id, timestamp: event.timestamp, kind: 'progress', title: '进度更新', text: event.summary }
            case 'approvalRequested':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'command',
                    title: `向 ${event.targetLabel} 提议命令`,
                    command: event.command,
                }
            case 'approvalResolved':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'progress',
                    title: event.decision === 'approved' ? '命令已批准' : event.decision === 'expired' ? '审批已过期' : '命令已拒绝',
                    text: event.decision === 'approved'
                        ? '提议的命令已获批准。'
                        : event.decision === 'expired' ? '审批已过期，没有向终端发送内容。' : '提议的命令未执行。',
                }
            case 'commandSent':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'command',
                    title: '已向终端发送命令',
                    command: event.command,
                }
            case 'outputObserved':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'observation',
                    title: `终端结果：${event.completion === 'unknown' ? '未知' : event.completion === 'completed' ? '已完成' : event.completion === 'running' ? '仍在运行' : '已取消'}`,
                    text: [
                        event.snapshotAvailable === false
                            ? '无法捕获终端画面，结果仍未知。'
                            : event.outputChanged ? '检测到可见画面发生变化。' : '未检测到可见画面变化。',
                        event.manualInputDetected ? '检测到人工键盘输入。' : '',
                        event.submissionError ? 'Tabby 报告终端输入错误。' : '',
                    ].filter(Boolean).join(' '),
                    snapshot: event.snapshot ?? undefined,
                }
            case 'reviewResolved':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'progress',
                    title: event.decision === 'continue' ? '复核完成，继续任务' : '复核后结束任务',
                    text: event.decision === 'continue' ? '正在继续下一步。' : '不会再执行终端操作。',
                }
            case 'statusChanged':
                return {
                    id: event.id,
                    timestamp: event.timestamp,
                    kind: 'status',
                    title: `状态：${{
                        planning: '规划中',
                        streaming: '正在回复',
                        waitingApproval: '等待审批',
                        executing: '命令执行中',
                        observing: '检查终端输出',
                        waitingReview: '等待复核',
                        pausedDisconnected: '终端断开，已暂停',
                        pausedRestart: '应用重启后已暂停',
                        completed: '已完成',
                        failed: '失败',
                        cancelled: '已停止',
                    }[event.status]}`,
                }
            case 'error':
                return { id: event.id, timestamp: event.timestamp, kind: 'error', title: '错误', text: event.message }
        }
    })
    return items.map((item, index) => ({ ...item, turnId: events[index].turnId }))
}
