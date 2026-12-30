import { Injectable } from '@angular/core'
import { AgentModelMessage, AgentModelService, AgentModelSettings } from './model.service'
import type { AgentToolDefinition, AgentToolInvocation } from './agent-tool.model'

export interface AgentKernelRequest {
    settings: AgentModelSettings
    messages: AgentModelMessage[]
    onText: (text: string) => void
    signal: AbortSignal
    tools: AgentToolDefinition[]
}

export type AgentKernelStep =
    | { kind: 'assistantMessage', message: AgentModelMessage, text: string }
    | { kind: 'toolRequest', message: AgentModelMessage, calls: AgentToolInvocation[] }

@Injectable({ providedIn: 'root' })
export class AgentKernelService {
    constructor (
        private model: AgentModelService,
    ) { }

    async nextStep (request: AgentKernelRequest): Promise<AgentKernelStep> {
        const response = await this.model.complete(
            request.settings,
            request.messages,
            request.onText,
            request.signal,
            request.tools,
        )
        if (response.toolCalls.length) {
            return {
                kind: 'toolRequest',
                message: response.message,
                calls: response.toolCalls,
            }
        }

        const text = response.message.content ?? ''
        if (!this.hasVisibleResponseText(text)) {
            throw new Error('模型没有返回可显示的回复内容。请检查接口响应格式后重试。')
        }
        return {
            kind: 'assistantMessage',
            message: response.message,
            text,
        }
    }

    private hasVisibleResponseText (text: string): boolean {
        const visible = text
            .replace(/<!--[\s\S]*?-->/g, ' ')
            .replace(/&(?:nbsp|ensp|emsp|thinsp|hairsp|zwsp|#0*160|#0*8203|#x0*a0|#x0*200b);/gi, ' ')
            .replace(/[\u200B-\u200F\u2060\uFEFF]/g, ' ')
            .replace(/<[^>]*>/g, ' ')
        return !!visible.trim()
    }
}
