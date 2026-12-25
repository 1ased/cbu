export interface AgentToolDefinition {
    name: string
    description: string
    parameters: Record<string, unknown>
}

export interface AgentToolInvocation {
    id: string
    name: string
    arguments: string
}
