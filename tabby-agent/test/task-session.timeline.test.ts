import test from 'node:test'
import assert from 'node:assert/strict'
import { createAgentTaskEvent } from '../src/task-session.model.ts'
import type { AgentTaskEvent } from '../src/task-session.model.ts'
import { createAgentTimelineItems } from '../src/task-session.timeline.ts'

function createEvent (id: string, input: Parameters<typeof createAgentTaskEvent>[1]): AgentTaskEvent {
    return createAgentTaskEvent({
        id,
        threadId: 'thread-1',
        turnId: 'thread-1:turn:1',
        timestamp: 100,
    }, input)
}

test('projects thread messages and lifecycle changes in event order', () => {
    const items = createAgentTimelineItems([
        createEvent('start', { type: 'threadStarted', goal: 'Inspect this host' }),
        createEvent('user', { type: 'userMessage', text: 'Inspect this host' }),
        createEvent('assistant', { type: 'assistantMessage', text: 'I will check the host.' }),
        createEvent('status', { type: 'statusChanged', status: 'waitingApproval' }),
    ])

    assert.deepEqual(items.map(item => item.id), ['start', 'user', 'assistant', 'status'])
    assert.equal(items[0].title, 'Task started')
    assert.equal(items[1].kind, 'user')
    assert.equal(items[2].text, 'I will check the host.')
    assert.equal(items[3].title, 'Status: waitingApproval')
})

test('shows proposed and sent commands with bounded terminal observations', () => {
    const items = createAgentTimelineItems([
        createEvent('approval', {
            type: 'approvalRequested',
            actionId: 'action-1',
            command: 'hostname',
            targetLabel: 'app server',
        }),
        createEvent('sent', { type: 'commandSent', actionId: 'action-1', command: 'hostname' }),
        createEvent('observed', {
            type: 'outputObserved',
            actionId: 'action-1',
            completion: 'unknown',
            outputChanged: true,
            manualInputDetected: false,
            submissionError: false,
            snapshot: 'app-host-1',
        }),
    ])

    assert.equal(items[0].title, 'Command proposed for app server')
    assert.equal(items[0].command, 'hostname')
    assert.equal(items[1].title, 'Command sent to terminal')
    assert.equal(items[2].title, 'Terminal result: unknown')
    assert.equal(items[2].snapshot, 'app-host-1')
})

test('keeps review decisions and errors visible as separate timeline events', () => {
    const items = createAgentTimelineItems([
        createEvent('review', { type: 'reviewResolved', actionId: 'action-2', decision: 'continue' }),
        createEvent('error', { type: 'error', message: 'Model request failed' }),
    ])

    assert.equal(items[0].title, 'Review resolved; continuing')
    assert.equal(items[1].kind, 'error')
    assert.equal(items[1].text, 'Model request failed')
})
