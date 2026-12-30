import { Injectable } from '@angular/core'
import { isAgentEndpointAllowed } from './endpointPolicy'
import type { AgentReasoningEffort, AgentReplyLanguage } from './agent-settings.service'
import type { AgentToolDefinition, AgentToolInvocation } from './agent-tool.model'

export type AgentModelRole = 'system'|'user'|'assistant'|'tool'

export interface AgentModelToolCall {
    id: string
    type: 'function'
    'function': {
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
    connectionProfileId?: string|null
    reasoningEffort?: AgentReasoningEffort
    supportsReasoningEffort?: boolean
    replyLanguage?: AgentReplyLanguage
}

export interface AgentModelResponse {
    message: AgentModelMessage
    toolCalls: AgentToolInvocation[]
}

interface ToolCallBuffer {
    id: string
    type: 'function'
    'function': {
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
        tools: AgentToolDefinition[],
    ): Promise<AgentModelResponse> {
        if (!settings.endpoint.trim() || !settings.model.trim() || !settings.apiKey.trim()) {
            throw new Error('请先配置模型服务地址、模型名称和 API 密钥。')
        }
        if (!isAgentEndpointAllowed(settings.endpoint, settings.allowInsecureHttp)) {
            throw new Error('远程模型地址请使用 HTTPS，或在智能体连接设置中明确允许不安全的 HTTP。')
        }

        const response = await fetch(this.completionsURL(settings.endpoint), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${settings.apiKey}`,
            },
            body: JSON.stringify({
                model: settings.model,
                ...(settings.supportsReasoningEffort && settings.reasoningEffort
                    ? { reasoning_effort: settings.reasoningEffort }
                    : {}),
                messages,
                stream: true,
                tools: tools.length ? tools.map(tool => ({
                    type: 'function',
                    'function': {
                        name: tool.name,
                        description: tool.description,
                        parameters: tool.parameters,
                    },
                })) : undefined,
                tool_choice: tools.length ? 'auto' : undefined,
            }),
            signal,
        }).catch(() => {
            if (signal.aborted) {
                throw new Error('模型请求已停止。')
            }
            throw new Error('无法连接到模型服务，请检查地址、网络和连接设置。')
        })

        if (!response.ok) {
            const detail = await response.text().catch(() => '')
            const message = this.readErrorMessage(detail)
                .split(settings.apiKey).join('[REDACTED]')
                .replace(/\s+/g, ' ')
                .slice(0, 600)
            throw new Error(`模型服务返回 HTTP ${response.status}${message ? `：${message}` : ''}`)
        }

        const contentType = response.headers.get('content-type') ?? ''
        const chunks = contentType.includes('text/event-stream')
            ? await this.readEventStream(response, onText, signal)
            : await this.readJSONResponse(response, onText)

        return this.makeResponse(chunks.content, chunks.toolCalls)
    }

    private completionsURL (endpoint: string): string {
        const base = endpoint.trim().replace(/\/+$/, '')
        return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
    }

    private async readJSONResponse (response: Response, onText: (text: string) => void): Promise<{ content: string, toolCalls: ToolCallBuffer[] }> {
        const body = await response.json().catch(() => {
            throw new Error('模型服务返回了无效响应，请检查接口地址和响应格式。')
        })
        const message = body.choices?.[0]?.message
        if (!message || message.role !== 'assistant') {
            throw new Error('模型服务没有返回助手消息，请检查所选模型是否受支持。')
        }
        const content = this.extractText(message.content)
        if (content.length > MAX_MODEL_RESPONSE_CHARACTERS) {
            throw new Error('模型回复超过大小限制。')
        }
        if (content) {
            onText(content)
        }
        return {
            content,
            toolCalls: message.tool_calls === undefined ? [] : this.parseToolCalls(message.tool_calls),
        }
    }

    private parseToolCalls (value: unknown): ToolCallBuffer[] {
        if (!Array.isArray(value)) {
            throw new Error('模型服务返回了无效的工具调用。')
        }
        return value.map(call => {
            if (!call || typeof call !== 'object') {
                throw new Error('模型服务返回了无效的工具调用。')
            }
            const candidate = call as Partial<ToolCallBuffer>
            if (typeof candidate.id !== 'string'
                || candidate.type !== 'function'
                || !candidate.function
                || typeof candidate.function.name !== 'string'
                || typeof candidate.function.arguments !== 'string') {
                throw new Error('模型服务返回了无效的工具调用。')
            }
            return {
                id: candidate.id,
                type: 'function',
                'function': {
                    name: candidate.function.name,
                    arguments: candidate.function.arguments,
                },
            }
        })
    }

    private async readEventStream (
        response: Response,
        onText: (text: string) => void,
        signal: AbortSignal,
    ): Promise<{ content: string, toolCalls: ToolCallBuffer[] }> {
        if (!response.body) {
            throw new Error('模型服务返回了空数据流。')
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
                    throw new Error('模型服务返回了无效的数据块。')
                }
            })()
            const delta = payload.choices?.[0]?.delta
            if (!delta) {
                if (payload.error) {
                    throw new Error('模型服务在生成回复时返回错误。')
                }
                return false
            }

            const text = this.extractText(delta.content)
            if (text) {
                content += text
                if (content.length > MAX_MODEL_RESPONSE_CHARACTERS) {
                    throw new Error('模型回复超过大小限制。')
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
                    throw new Error('模型工具参数超过大小限制。')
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
            throw new Error('模型请求已停止。')
        }
        if (buffer.trim()) {
            processLine(buffer.trim())
        }
        return { content, toolCalls: [...toolCalls.values()] }
    }

    private makeResponse (content: string, toolCalls: ToolCallBuffer[]): AgentModelResponse {
        const modelToolCalls = toolCalls.map(call => ({
            id: call.id,
            type: call.type,
            'function': { ...call.function },
        }))
        return {
            message: {
                role: 'assistant',
                content: content.length ? content : null,
                ...(modelToolCalls.length ? { tool_calls: modelToolCalls } : {}),
            },
            toolCalls: modelToolCalls.map(call => ({
                id: call.id,
                name: call.function.name,
                arguments: call.function.arguments,
            })),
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
