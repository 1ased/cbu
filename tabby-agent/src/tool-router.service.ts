import { Injectable } from '@angular/core'
import type { AgentToolDefinition, AgentToolInvocation } from './agent-tool.model'

export type { AgentToolDefinition, AgentToolInvocation } from './agent-tool.model'

export type AgentToolRoute =
    | { kind: 'none' }
    | { kind: 'terminalStep', id: string, command: string }

const TERMINAL_STEP_TOOL: AgentToolDefinition = {
    name: 'terminal_step',
    description: 'Propose one single-line command for the currently bound terminal. Tabby will ask the user to approve it before sending it.',
    parameters: {
        type: 'object',
        properties: {
            command: { type: 'string', description: 'Exactly one command line, without a newline.' },
        },
        required: ['command'],
        additionalProperties: false,
    },
}

const MAX_TOOL_ARGUMENT_CHARACTERS = 5000

@Injectable({ providedIn: 'root' })
export class AgentToolRouterService {
    getAvailableTools (terminalAvailable: boolean): AgentToolDefinition[] {
        return terminalAvailable ? [TERMINAL_STEP_TOOL] : []
    }

    route (calls: AgentToolInvocation[], availableTools: AgentToolDefinition[]): AgentToolRoute {
        if (!calls.length) {
            return { kind: 'none' }
        }
        if (calls.length > 1) {
            throw new Error('The Agent can handle one tool action per model step')
        }

        const call = calls[0]
        if (typeof call.id !== 'string' || !call.id.trim() || typeof call.name !== 'string' || !call.name.trim()) {
            throw new Error('The model returned an incomplete tool call')
        }
        if (typeof call.arguments !== 'string' || call.arguments.length > MAX_TOOL_ARGUMENT_CHARACTERS) {
            throw new Error('The model tool arguments are invalid or exceed the size limit')
        }
        if (!availableTools.some(tool => tool.name === call.name)) {
            throw new Error('The model requested a tool that is not available for this task')
        }
        if (call.name !== 'terminal_step') {
            throw new Error('The model returned an unsupported tool action')
        }

        const args = (() => {
            try {
                return JSON.parse(call.arguments) as unknown
            } catch (_error) {
                throw new Error('The model returned invalid terminal action arguments')
            }
        })()
        if (!args || typeof args !== 'object' || Array.isArray(args)) {
            throw new Error('The model returned invalid terminal action arguments')
        }
        const entries = Object.entries(args)
        if (entries.length !== 1 || entries[0][0] !== 'command' || typeof entries[0][1] !== 'string') {
            throw new Error('The model terminal action must contain only one command string')
        }

        return {
            kind: 'terminalStep',
            id: call.id,
            command: entries[0][1],
        }
    }
}
