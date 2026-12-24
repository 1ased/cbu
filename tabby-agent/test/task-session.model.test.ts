import test from 'node:test'
import assert from 'node:assert/strict'
import {
    appendAgentTaskEvent,
    createAgentTaskEvent,
    createAgentTaskThread,
    hasAgentTaskAction,
    transitionAgentTaskThread,
} from '../src/task-session.model.ts'

function createThread () {
    return createAgentTaskThread({
        id: 'thread-1',
        goal: '  Check the selected host\nextra context ',
        targetBindingId: 'binding-1',
        targetLabel: '  app server ',
        targetSessionGeneration: 2,
        createdAt: 100,
    })
}

test('creates a thread with a normalized title, bound target metadata, and start event', () => {
    const thread = createThread()
    assert.equal(thread.id, 'thread-1')
    assert.equal(thread.title, 'Check the selected host')
    assert.equal(thread.targetBindingId, 'binding-1')
    assert.equal(thread.targetLabel, 'app server')
    assert.equal(thread.targetSessionGeneration, 2)
    assert.equal(thread.status, 'planning')
    assert.equal(thread.lastEventId, thread.events[0].id)
    assert.deepEqual(thread.turns, [{
        id: 'thread-1:turn:1',
        threadId: 'thread-1',
        source: 'userGoal',
        text: 'Check the selected host\nextra context',
        createdAt: 100,
    }])
    assert.equal(thread.events.length, 1)
    assert.equal(thread.events[0].type, 'threadStarted')
})

test('appends ordered events and advances updatedAt without modifying the prior thread', () => {
    const initial = createThread()
    const event = {
        id: 'event-2',
        threadId: initial.id,
        turnId: 'turn-1',
        timestamp: 125,
        type: 'userMessage' as const,
        text: 'Use the host I selected in the bastion menu',
    }
    const updated = appendAgentTaskEvent(initial, event)

    assert.equal(initial.events.length, 1)
    assert.equal(updated.events.length, 2)
    assert.equal(updated.events[1], event)
    assert.equal(updated.updatedAt, 125)
    assert.equal(updated.lastEventId, event.id)
})

test('treats duplicate event IDs as idempotent and rejects events from other threads', () => {
    const thread = createThread()
    const event = {
        id: 'event-2',
        threadId: thread.id,
        turnId: 'turn-1',
        timestamp: 125,
        type: 'assistantMessage' as const,
        text: 'I will inspect the selected host.',
    }
    const withEvent = appendAgentTaskEvent(thread, event)
    assert.equal(appendAgentTaskEvent(withEvent, event), withEvent)
    assert.throws(() => appendAgentTaskEvent(thread, { ...event, threadId: 'thread-2' }), /different thread/)
})

test('allows safe lifecycle transitions and rejects skipping approval', () => {
    let thread = createThread()
    const move = (status: Parameters<typeof transitionAgentTaskThread>[1], n: number) => {
        thread = transitionAgentTaskThread(thread, status, {
            id: `event-${n}`,
            turnId: 'turn-1',
            timestamp: 100 + n,
        })
    }

    move('streaming', 2)
    move('waitingApproval', 3)
    move('executing', 4)
    move('observing', 5)
    move('waitingReview', 6)
    assert.equal(thread.status, 'waitingReview')
    assert.equal(thread.events.at(-1)?.type, 'statusChanged')
    assert.throws(() => transitionAgentTaskThread(thread, 'executing', {
        id: 'event-invalid',
        turnId: 'turn-1',
        timestamp: 107,
    }), /Invalid task status transition/)
})

test('continuing from review is allowed and a completed thread can resume planning', () => {
    let thread = createThread()
    const threadId = thread.id
    const move = (status: Parameters<typeof transitionAgentTaskThread>[1], id: string, timestamp: number) => {
        thread = transitionAgentTaskThread(thread, status, { id, turnId: 'turn-1', timestamp })
    }
    move('streaming', 'event-streaming', 101)
    move('waitingApproval', 'event-approval', 102)
    move('executing', 'event-executing', 103)
    move('observing', 'event-observing', 104)
    move('waitingReview', 'event-review', 105)
    move('planning', 'event-continue', 106)
    assert.equal(thread.status, 'planning')
    move('completed', 'event-done', 110)
    assert.equal(thread.status, 'completed')
    thread = transitionAgentTaskThread(thread, 'planning', {
        id: 'event-reopen',
        turnId: 'turn-2',
        timestamp: 120,
    })
    assert.equal(thread.id, threadId)
    assert.equal(thread.status, 'planning')
    assert.equal(thread.events.at(-1)?.type, 'statusChanged')
})

test('duplicate status event IDs do not mutate the thread', () => {
    const thread = transitionAgentTaskThread(createThread(), 'streaming', {
        id: 'event-2',
        turnId: 'turn-1',
        timestamp: 102,
    })
    assert.equal(transitionAgentTaskThread(thread, 'waitingApproval', {
        id: 'event-2',
        turnId: 'turn-1',
        timestamp: 103,
    }), thread)
})

test('records a complete approved-command review cycle and keeps events on one thread', () => {
    let thread = createThread()
    const turnId = 'thread-1:turn:1'
    let eventNumber = 1
    const record = (input: Parameters<typeof createAgentTaskEvent>[1]) => {
        thread = appendAgentTaskEvent(thread, createAgentTaskEvent({
            id: `event-${eventNumber}`,
            threadId: thread.id,
            turnId,
            timestamp: 100 + eventNumber++,
        }, input))
    }
    const move = (status: Parameters<typeof transitionAgentTaskThread>[1]) => {
        thread = transitionAgentTaskThread(thread, status, {
            id: `event-${eventNumber}`,
            turnId,
            timestamp: 100 + eventNumber++,
        })
    }

    record({ type: 'userMessage', text: 'Check the selected host' })
    move('streaming')
    record({ type: 'assistantMessage', text: 'I will inspect the host.' })
    assert.equal(hasAgentTaskAction(thread, 'action-1'), false)
    record({ type: 'approvalRequested', actionId: 'action-1', command: 'hostname', targetLabel: 'app server' })
    assert.equal(hasAgentTaskAction(thread, 'action-1'), true)
    move('waitingApproval')
    record({ type: 'approvalResolved', actionId: 'action-1', decision: 'approved' })
    move('executing')
    move('observing')
    record({
        type: 'commandSent',
        actionId: 'action-1',
        command: 'hostname',
    })
    record({
        type: 'outputObserved',
        actionId: 'action-1',
        completion: 'unknown',
        outputChanged: true,
        manualInputDetected: false,
        submissionError: false,
        snapshot: 'app-host-1',
    })
    move('waitingReview')
    record({ type: 'reviewResolved', actionId: 'action-1', decision: 'continue' })
    move('planning')

    assert.equal(thread.status, 'planning')
    assert.equal(thread.events.at(-1)?.type, 'statusChanged')
    assert.ok(thread.events.every(event => event.threadId === thread.id))
    assert.ok(thread.events.some(event => event.type === 'outputObserved' && event.completion === 'unknown'))
})

test('pauses a task when its exact terminal target becomes unavailable', () => {
    let thread = createThread()
    thread = transitionAgentTaskThread(thread, 'streaming', {
        id: 'event-streaming',
        turnId: 'turn-1',
        timestamp: 101,
    })
    thread = transitionAgentTaskThread(thread, 'pausedDisconnected', {
        id: 'event-paused',
        turnId: 'turn-1',
        timestamp: 102,
    })

    assert.equal(thread.status, 'pausedDisconnected')
    assert.throws(() => transitionAgentTaskThread(thread, 'executing', {
        id: 'event-execute',
        turnId: 'turn-1',
        timestamp: 103,
    }), /Invalid task status transition/)
})
