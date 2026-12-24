import { Injectable } from '@angular/core'
import { isAgentEndpointAllowed } from './endpointPolicy'

export type AgentModelRole = 'system'|'user'|'assistant'|'tool'

export interface AgentModelToolCall {
    id: string
    type: 'function'
    function: {
        name: string
        arguments: string
    }
}

export interface AgentModelMessage {
    role: AgentModelRole
    content: string|null
    tool_calls?: AgentModelToolCall[]
    tool_call_id?: string
}

export interface AgentModelSettings {
    endpoint: string
    model: string
    apiKey: string
    allowInsecureHttp: boolean
}

export interface AgentModelResponse {
    message: AgentModelMessage
    terminalCommand?: {
        id: string
        command: string
    }
}

interface ToolCallBuffer {
    id: string
    type: 'function'
    function: {
        name: string
        arguments: string
    }
}

const MAX_MODEL_RESPONSE_CHARACTERS = 16000
const MAX_TOOL_ARGUMENT_CHARACTERS = 5000

@Injectable({ providedIn: 'root' })
export class AgentModelService {
    async complete (
        settings: AgentModelSettings,
        messages: AgentModelMessage[],
        onText: (text: string) => void,
        signal: AbortSignal,
        terminalAvailable: boolean,
    ): Promise<AgentModelResponse> {
        if (!settings.endpoint.trim() || !settings.model.trim() || !settings.apiKey.trim()) {
            throw new Error('Configure the model endpoint, model name, and API key first')
        }
        if (!isAgentEndpointAllowed(settings.endpoint, settings.allowInsecureHttp)) {
            throw new Error('Use HTTPS for remote model endpoints, or explicitly allow insecure HTTP in Agent settings.')
        }

        const tools = terminalAvailable ? [{
            type: 'function',
            'function': {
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
            },
        }] : undefined

        const response = await fetch(this.completionsURL(settings.endpoint), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${settings.apiKey}`,
            },
            body: JSON.stringify({
                model: settings.model,
                messages,
                stream: true,
                tools,
                tool_choice: terminalAvailable ? 'auto' : undefined,
            }),
            signal,
        }).catch(() => {
            if (signal.aborted) {
                throw new Error('Model request stopped')
            }
            throw new Error('Could not connect to the model endpoint')
        })

        if (!response.ok) {
            const detail = await response.text().catch(() => '')
            const message = this.readErrorMessage(detail)
                .split(settings.apiKey).join('[REDACTED]')
                .replace(/\s+/g, ' ')
                .slice(0, 600)
            throw new Error(`Model endpoint returned HTTP ${response.status}${message ? `: ${message}` : ''}`)
        }

        const contentType = response.headers.get('content-type') ?? ''
        const chunks = contentType.includes('text/event-stream')
            ? await this.readEventStream(response, onText, signal)
            : await this.readJSONResponse(response, onText)

        return this.makeResponse(chunks.content, chunks.toolCalls, terminalAvailable)
    }

    static redactTerminalText (value: string): string {
        return value
            .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gi, '[REDACTED PRIVATE KEY]')
            .replace(/\b(Authorization\s*:\s*(?:Bearer|Basic)\s+)\S+/gi, '$1[REDACTED]')
            .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
            .replace(/(\b(?:-p|--password)\s+)\S+/gi, '$1[REDACTED]')
            .replace(/([A-Z0-9_.-]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API[_-]?KEY|ACCESS[_-]?KEY)[A-Z0-9_.-]*\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;]+)/gi, '$1[REDACTED]')
            .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[REDACTED AWS KEY]')
            .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED TOKEN]')
    }

    private completionsURL (endpoint: string): string {
        const base = endpoint.trim().replace(/\/+$/, '')
        return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
    }

    private async readJSONResponse (response: Response, onText: (text: string) => void): Promise<{ content: string, toolCalls: ToolCallBuffer[] }> {
        const body = await response.json().catch(() => {
            throw new Error('Model endpoint returned an invalid response')
        })
        const message = body.choices?.[0]?.message
        if (!message || message.role !== 'assistant') {
            throw new Error('Model endpoint did not return an assistant message')
        }
        const content = this.extractText(message.content)
        if (content.length > MAX_MODEL_RESPONSE_CHARACTERS) {
            throw new Error('Model response exceeded the size limit')
        }
        if (content) {
            onText(content)
        }
        return {
            content,
            toolCalls: message.tool_calls ?? [],
        }
    }

    private async readEventStream (
        response: Response,
        onText: (text: string) => void,
        signal: AbortSignal,
    ): Promise<{ content: string, toolCalls: ToolCallBuffer[] }> {
        if (!response.body) {
            throw new Error('Model endpoint returned an empty stream')
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        const toolCalls = new Map<number, ToolCallBuffer>()
        let content = ''
        let buffer = ''

        const processLine = (line: string): boolean => {
            if (!line.startsWith('data:')) {
                return false
            }
            const data = line.substring(5).trim()
            if (!data || data === '[DONE]') {
                return data === '[DONE]'
            }

            const payload = (() => {
                try {
                    return JSON.parse(data)
                } catch (_error) {
                    throw new Error('Model endpoint returned an invalid stream chunk')
                }
            })()
            const delta = payload.choices?.[0]?.delta
            if (!delta) {
                if (payload.error) {
                    throw new Error('Model endpoint reported a streaming error')
                }
                return false
            }

            const text = this.extractText(delta.content)
            if (text) {
                content += text
                if (content.length > MAX_MODEL_RESPONSE_CHARACTERS) {
                    throw new Error('Model response exceeded the size limit')
                }
                onText(text)
            }

            for (const partial of delta.tool_calls ?? []) {
                const index = partial.index ?? 0
                let call = toolCalls.get(index)
                if (!call) {
                    call = { id: '', type: 'function', 'function': { name: '', arguments: '' } }
                    toolCalls.set(index, call)
                }
                call.id += partial.id ?? ''
                call.function.name += partial.function?.name ?? ''
                call.function.arguments += partial.function?.arguments ?? ''
                if (call.function.arguments.length > MAX_TOOL_ARGUMENT_CHARACTERS) {
                    throw new Error('Model tool arguments exceeded the size limit')
                }
            }
            return false
        }

        try {
            while (!signal.aborted) {
                const { done, value } = await reader.read()
                buffer += decoder.decode(value, { stream: !done })
                const lines = buffer.split(/\r?\n/)
                buffer = lines.pop() ?? ''
                for (const line of lines) {
                    if (processLine(line)) {
                        await reader.cancel()
                        return { content, toolCalls: [...toolCalls.values()] }
                    }
                }
                if (done) {
                    break
                }
            }
        } finally {
            reader.releaseLock()
        }

        if (signal.aborted) {
            throw new Error('Model request stopped')
        }
        if (buffer.trim()) {
            processLine(buffer.trim())
        }
        return { content, toolCalls: [...toolCalls.values()] }
    }

    private makeResponse (content: string, toolCalls: ToolCallBuffer[], terminalAvailable: boolean): AgentModelResponse {
        if (toolCalls.length > 1) {
            throw new Error('The Agent can handle one terminal action per model step')
        }

        if (!toolCalls.length) {
            return { message: { role: 'assistant', content } }
        }
        if (!terminalAvailable) {
            throw new Error('The model requested terminal access, but no valid terminal is bound')
        }

        const call = toolCalls[0]
        if (call.function.name !== 'terminal_step' || !call.id) {
            throw new Error('The model returned an unsupported terminal action')
        }

        const args = (() => {
            try {
                return JSON.parse(call.function.arguments) as { command?: unknown }
            } catch (_error) {
                throw new Error('The model returned invalid terminal action arguments')
            }
        })()
        if (typeof args.command !== 'string') {
            throw new Error('The model terminal action did not include a command')
        }

        return {
            message: {
                role: 'assistant',
                content: content.length ? content : null,
                tool_calls: [call],
            },
            terminalCommand: {
                id: call.id,
                command: args.command,
            },
        }
    }

    private extractText (content: unknown): string {
        if (typeof content === 'string') {
            return content
        }
        if (!Array.isArray(content)) {
            return ''
        }
        return content.map(part => {
            if (!part || typeof part !== 'object') {
                return ''
            }
            const text = (part as { text?: unknown }).text
            return typeof text === 'string' ? text : ''
        }).join('')
    }

    private readErrorMessage (body: string): string {
        const trimmed = body.trim()
        if (!trimmed) {
            return ''
        }
        try {
            const parsed = JSON.parse(trimmed) as {
                error?: { message?: unknown }|string
                message?: unknown
                detail?: unknown
            }
            const candidates = [
                typeof parsed.error === 'string' ? parsed.error : parsed.error?.message,
                parsed.message,
                parsed.detail,
            ]
            const message = candidates.find(candidate => typeof candidate === 'string' && candidate.trim())
            if (typeof message === 'string') {
                return message
            }
        } catch {
            // Some compatible endpoints return plain text instead of a JSON error object.
        }
        return trimmed
    }
}
