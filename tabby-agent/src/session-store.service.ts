import { Injectable } from '@angular/core'
import { AgentTaskThread } from './task-session.model'
import type { AgentComposerPreferences, AgentContextReference } from './agent-settings.service'

export interface StoredAgentSession {
    id: string
    title: string
    thread: AgentTaskThread|null
    draft: string
    contextReferences?: AgentContextReference[]
    connectionProfileId?: string|null
    modelSelection?: string
    reasoningEffort?: AgentComposerPreferences['reasoningEffort']
    titleManuallySet: boolean
    updatedAt: number
}

export interface AgentSessionUsage {
    sessions: number
    bytes: number
    warning: boolean
}

const DATABASE_NAME = 'tabby-agent-sessions'
const DATABASE_VERSION = 1
const SESSION_STORE = 'sessions'
const META_STORE = 'metadata'
const MAX_SESSIONS = 50
const MAX_EVENTS_PER_SESSION = 2000
const MAX_TOTAL_BYTES = 100 * 1024 * 1024
const WARNING_BYTES = MAX_TOTAL_BYTES * 0.8
const MAX_OBSERVATION_BYTES = 16 * 1024

@Injectable({ providedIn: 'root' })
export class AgentSessionStoreService {
    private database: Promise<IDBDatabase>|null = null
    private writeQueue = Promise.resolve()
    private readonly reservations = new Map<string, number>()
    private readonly knownSessionBytes = new Map<string, number>()

    async list (): Promise<StoredAgentSession[]> {
        const db = await this.openDatabase()
        const records = await this.readAll(db)
        return records.sort((a, b) => b.updatedAt - a.updatedAt)
    }

    async get (id: string): Promise<StoredAgentSession|null> {
        const db = await this.openDatabase()
        return this.request<StoredAgentSession|null>(db.transaction(SESSION_STORE, 'readonly')
            .objectStore(SESSION_STORE).get(id)).then(value => value ?? null)
    }

    async save (session: StoredAgentSession): Promise<AgentSessionUsage> {
        return this.serializeWrite(async () => {
            const db = await this.openDatabase()
            const safeSession = this.sanitizeSession(session)
            const bytes = this.payloadBytes(safeSession)
            return new Promise<AgentSessionUsage>((resolve, reject) => {
                const transaction = db.transaction(SESSION_STORE, 'readwrite')
                const store = transaction.objectStore(SESSION_STORE)
                const allRequest = store.getAll()
                let failure: Error|null = null
                let result: AgentSessionUsage|null = null
                let committedSizes: Map<string, number>|null = null
                transaction.oncomplete = () => {
                    if (!result || !committedSizes) {
                        reject(new Error('Agent session storage write completed without a result.'))
                        return
                    }
                    this.knownSessionBytes.clear()
                    for (const [id, size] of committedSizes) { this.knownSessionBytes.set(id, size) }
                    resolve(result)
                }
                transaction.onabort = () => reject(failure ?? new Error('Agent session storage transaction failed. Existing data was preserved.'))
                transaction.onerror = () => undefined
                allRequest.onerror = () => {
                    failure = new Error('Agent session storage read/write failed. Existing data was preserved.')
                }
                allRequest.onsuccess = () => {
                    try {
                        const all = allRequest.result as StoredAgentSession[]
                        const existing = all.find(record => record.id === session.id) ?? null
                        const count = all.length + (existing ? 0 : 1)
                        if (count > MAX_SESSIONS) {
                            throw new Error('Agent storage holds 50 sessions. Delete an eligible session before creating another.')
                        }
                        if (safeSession.thread && safeSession.thread.events.length > MAX_EVENTS_PER_SESSION) {
                            throw new Error('This session reached the 2,000 event limit. Delete an eligible session to free storage.')
                        }
                        committedSizes = new Map(all.map(record => [record.id, this.payloadBytes(record)]))
                        const totalBytes = [...committedSizes.values()].reduce((total, size) => total + size, 0)
                        const updatedBytes = totalBytes - (existing ? committedSizes.get(existing.id) ?? 0 : 0) + bytes
                        const reservedForOtherSessions = [...this.reservations.entries()]
                            .filter(([id]) => id !== session.id)
                            .reduce((total, [, reserved]) => total + reserved, 0)
                        if (updatedBytes + reservedForOtherSessions > MAX_TOTAL_BYTES) {
                            throw new Error('Agent storage is full. Delete an eligible session to continue; existing history was preserved.')
                        }
                        committedSizes.set(safeSession.id, bytes)
                        result = this.makeUsage(count, updatedBytes)
                        store.put(safeSession)
                    } catch (error) {
                        failure = error instanceof Error ? error : new Error(String(error))
                        transaction.abort()
                    }
                }
            })
        })
    }

    async delete (id: string, previousUsage: AgentSessionUsage): Promise<AgentSessionUsage> {
        return this.serializeWrite(async () => {
            const db = await this.openDatabase()
            const transaction = db.transaction([SESSION_STORE, META_STORE], 'readwrite')
            const sessions = transaction.objectStore(SESSION_STORE)
            const meta = transaction.objectStore(META_STORE)
            return new Promise<AgentSessionUsage>((resolve, reject) => {
                let existing: StoredAgentSession|null = null
                let lastViewed: { key: string, value: string }|undefined = undefined
                let sessionCount = 0
                let ready = 0
                let failure: Error|null = null
                let result: AgentSessionUsage|null = null
                transaction.oncomplete = () => {
                    if (!result) {
                        reject(new Error('Agent session deletion completed without a result.'))
                        return
                    }
                    this.knownSessionBytes.delete(id)
                    resolve(result)
                }
                const finishRead = (): void => {
                    ready++
                    if (ready !== 3) { return }
                    if (existing?.thread && !this.canDelete(existing.thread)) {
                        failure = new Error('This session has an active task or unresolved approval/review and cannot be deleted.')
                        transaction.abort()
                        return
                    }
                    const deletedBytes = existing
                        ? this.knownSessionBytes.get(id) ?? this.payloadBytes(existing)
                        : 0
                    const nextCount = Math.max(0, sessionCount - (existing ? 1 : 0))
                    const cachedTotalBytes = [...this.knownSessionBytes.values()].reduce((total, size) => total + size, 0)
                    const totalBytes = existing && this.knownSessionBytes.has(id) ? cachedTotalBytes : previousUsage.bytes
                    const nextBytes = Math.max(0, totalBytes - deletedBytes)
                    result = this.makeUsage(nextCount, nextBytes)
                    sessions.delete(id)
                    if (lastViewed?.value === id) { meta.delete('lastViewedSessionId') }
                }
                transaction.onabort = () => reject(failure ?? new Error('Agent session storage transaction failed. Existing data was preserved.'))
                transaction.onerror = () => undefined
                const sessionRequest = sessions.get(id)
                const lastViewedRequest = meta.get('lastViewedSessionId')
                const countRequest = sessions.count()
                sessionRequest.onsuccess = () => {
                    existing = sessionRequest.result ?? null
                    finishRead()
                }
                lastViewedRequest.onsuccess = () => {
                    lastViewed = lastViewedRequest.result
                    finishRead()
                }
                countRequest.onsuccess = () => {
                    sessionCount = countRequest.result
                    finishRead()
                }
                sessionRequest.onerror = () => { failure = new Error('Agent session storage read/write failed. Existing data was preserved.') }
                lastViewedRequest.onerror = () => { failure = new Error('Agent session storage read/write failed. Existing data was preserved.') }
                countRequest.onerror = () => { failure = new Error('Agent session storage read/write failed. Existing data was preserved.') }
            })
        })
    }

    async setLastViewed (id: string|null): Promise<void> {
        const db = await this.openDatabase()
        const transaction = db.transaction(META_STORE, 'readwrite')
        const store = transaction.objectStore(META_STORE)
        if (id) {
            store.put({ key: 'lastViewedSessionId', value: id })
        } else {
            store.delete('lastViewedSessionId')
        }
        await this.transactionDone(transaction)
    }

    async getLastViewed (): Promise<string|null> {
        const db = await this.openDatabase()
        const value = await this.request<{ key: string, value: string }|undefined>(
            db.transaction(META_STORE, 'readonly').objectStore(META_STORE).get('lastViewedSessionId'),
        )
        return value?.value ?? null
    }

    async usage (): Promise<AgentSessionUsage> {
        const db = await this.openDatabase()
        return this.calculateUsage(await this.readAll(db))
    }

    async reserveCapacity (
        additionalBytes: number,
        sessionId?: string,
        additionalEvents = 0,
        currentEventCount?: number,
    ): Promise<void> {
        if (!Number.isFinite(additionalBytes) || additionalBytes < 0) {
            throw new Error('Agent storage reservation must be a non-negative byte count.')
        }
        const db = await this.openDatabase()
        const sessions = await this.readAll(db)
        const current = this.calculateUsage(sessions)
        const reservedForOtherSessions = [...this.reservations.entries()]
            .filter(([id]) => id !== sessionId)
            .reduce((total, [, reserved]) => total + reserved, 0)
        const ownReservation = Math.max(sessionId ? this.reservations.get(sessionId) ?? 0 : 0, additionalBytes)
        if (current.bytes + reservedForOtherSessions + ownReservation > MAX_TOTAL_BYTES) {
            throw new Error('Not enough Agent storage is available for this turn. Delete an eligible session before continuing; existing history was preserved.')
        }
        if (sessionId) {
            const session = sessions.find(record => record.id === sessionId)
            const eventCount = Math.max(session?.thread?.events.length ?? 0, currentEventCount ?? 0)
            if (eventCount + additionalEvents > MAX_EVENTS_PER_SESSION) {
                throw new Error('Not enough event capacity remains in this session for another turn. Delete an eligible session to free total storage or end this task.')
            }
        }
        if (sessionId) {
            this.reservations.set(sessionId, ownReservation)
        }
    }

    releaseReservation (sessionId: string): void {
        this.reservations.delete(sessionId)
    }

    private openDatabase (): Promise<IDBDatabase> {
        if (!this.database) {
            this.database = new Promise<IDBDatabase>((resolve, reject) => {
                if (typeof indexedDB === 'undefined') {
                    reject(new Error('Persistent Agent sessions are unavailable in this application environment.'))
                    return
                }
                const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
                request.onupgradeneeded = () => {
                    const db = request.result
                    if (!db.objectStoreNames.contains(SESSION_STORE)) {
                        db.createObjectStore(SESSION_STORE, { keyPath: 'id' })
                    }
                    if (!db.objectStoreNames.contains(META_STORE)) {
                        db.createObjectStore(META_STORE, { keyPath: 'key' })
                    }
                }
                request.onsuccess = () => resolve(request.result)
                request.onerror = () => reject(new Error('Could not open Agent session storage. Existing data was not changed.'))
                request.onblocked = () => reject(new Error('Agent session storage upgrade is blocked by another open Tabby window.'))
            }).catch(error => {
                this.database = null
                throw error
            })
        }
        return this.database!
    }

    private readAll (db: IDBDatabase): Promise<StoredAgentSession[]> {
        return this.request<StoredAgentSession[]>(db.transaction(SESSION_STORE, 'readonly').objectStore(SESSION_STORE).getAll())
    }

    private serializeWrite<T> (operation: () => Promise<T>): Promise<T> {
        const next = this.writeQueue.then(operation, operation)
        this.writeQueue = next.then(() => undefined, () => undefined)
        return next
    }

    private sanitizeSession (session: StoredAgentSession): StoredAgentSession {
        const thread = session.thread ? this.sanitizeValue(session.thread) as AgentTaskThread : null
        const contextReferences: unknown = session.contextReferences
        return {
            // IDs are structural references used to join turns, events and tool results.
            // Redact user-visible content, never mutate those references.
            id: session.id,
            title: this.redactCredentialLikeText(session.title),
            thread,
            draft: this.redactCredentialLikeText(session.draft).slice(0, 4000),
            contextReferences: (Array.isArray(contextReferences) ? contextReferences : []).slice(0, 20).flatMap(value => {
                if (!value || typeof value !== 'object') { return [] }
                const reference = value as Partial<AgentContextReference>
                if (typeof reference.id !== 'string' || typeof reference.text !== 'string') { return [] }
                return [{
                    id: reference.id.slice(0, 100),
                    source: this.redactCredentialLikeText(String(reference.source ?? '')).slice(0, 160),
                    text: this.redactCredentialLikeText(reference.text).slice(0, 4000),
                }]
            }),
            connectionProfileId: session.connectionProfileId?.slice(0, 120) ?? null,
            modelSelection: this.redactCredentialLikeText(session.modelSelection ?? '').slice(0, 200),
            reasoningEffort: session.reasoningEffort === 'low' || session.reasoningEffort === 'high' || session.reasoningEffort === 'very_high'
                ? session.reasoningEffort
                : 'medium',
            titleManuallySet: session.titleManuallySet,
            updatedAt: session.updatedAt,
        }
    }

    private sanitizeValue (value: unknown, parentType = '', key = ''): unknown {
        if (typeof value === 'string') {
            let text = this.redactCredentialLikeText(value)
            if (parentType === 'outputObserved' && key === 'snapshot') {
                text = this.truncateUtf8(text, MAX_OBSERVATION_BYTES)
            }
            return text
        }
        if (Array.isArray(value)) {
            return value.map(item => this.sanitizeValue(item, parentType))
        }
        if (value && typeof value === 'object') {
            const object = value as Record<string, unknown>
            const nextParentType = typeof object.type === 'string' ? object.type : parentType
            return Object.fromEntries(Object.entries(object).map(([childKey, childValue]) => [
                childKey,
                ['id', 'threadId', 'turnId', 'actionId', 'bindingId', 'targetBindingId'].includes(childKey)
                    ? childValue
                    : this.sanitizeValue(childValue, nextParentType, childKey),
            ]))
        }
        return value
    }

    private canDelete (thread: AgentTaskThread): boolean {
        if (thread.status === 'planning' || thread.status === 'streaming'
            || thread.status === 'waitingApproval' || thread.status === 'executing'
            || thread.status === 'observing' || thread.status === 'waitingReview'
            || thread.status === 'pausedRestart' || thread.status === 'pausedDisconnected') {
            return false
        }
        const dispatched = new Set<string>()
        const resolved = new Set<string>()
        const requestedApprovals = new Set<string>()
        const resolvedApprovals = new Set<string>()
        for (const event of thread.events) {
            if (event.type === 'commandSent') { dispatched.add(event.actionId) }
            if (event.type === 'reviewResolved') { resolved.add(event.actionId) }
            if (event.type === 'approvalRequested') { requestedApprovals.add(event.actionId) }
            if (event.type === 'approvalResolved') { resolvedApprovals.add(event.actionId) }
        }
        const outstandingApproval = [...requestedApprovals].some(id => !resolvedApprovals.has(id))
        const outstandingAction = [...dispatched].some(id => !resolved.has(id))
        return !outstandingApproval && !outstandingAction
    }

    private payloadBytes (session: StoredAgentSession): number {
        return new TextEncoder().encode(JSON.stringify(session)).byteLength
    }

    private truncateUtf8 (value: string, maxBytes: number): string {
        const encoder = new TextEncoder()
        if (encoder.encode(value).byteLength <= maxBytes) { return value }
        let result = ''
        for (const character of value) {
            if (encoder.encode(result + character).byteLength > maxBytes) { break }
            result += character
        }
        return result
    }

    private redactCredentialLikeText (value: string): string {
        return value
            .replace(/(authorization\s*:\s*bearer\s+)[^\s"']+/gi, '$1[REDACTED]')
            .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_KEY]')
            .replace(/((?:api[_-]?key|access[_-]?token|token)\s*[=:]\s*)[^\s&,"']+/gi, '$1[REDACTED]')
    }

    private calculateUsage (sessions: StoredAgentSession[]): AgentSessionUsage {
        this.knownSessionBytes.clear()
        const bytes = sessions.reduce((total, session) => {
            const size = this.payloadBytes(session)
            this.knownSessionBytes.set(session.id, size)
            return total + size
        }, 0)
        return this.makeUsage(sessions.length, bytes)
    }

    private makeUsage (sessions: number, bytes: number): AgentSessionUsage {
        return { sessions, bytes, warning: bytes >= WARNING_BYTES }
    }

    private request<T> (request: IDBRequest<T>): Promise<T> {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(new Error('Agent session storage read/write failed. Existing data was preserved.'))
        })
    }

    private transactionDone (transaction: IDBTransaction): Promise<void> {
        return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve()
            transaction.onabort = () => reject(new Error('Agent session storage transaction failed. Existing data was preserved.'))
            transaction.onerror = () => reject(new Error('Agent session storage transaction failed. Existing data was preserved.'))
        })
    }
}
