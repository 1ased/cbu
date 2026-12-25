import { Injectable } from '@angular/core'
import { AgentModelService } from './model.service'
import type { AgentModelMessage, AgentModelSettings } from './model.service'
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
            throw new Error('The model returned no visible answer text. Check the endpoint response format and retry.')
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
