import { Injectable } from '@angular/core'
import { ConfigService, LocaleService, VaultService } from 'tabby-core'
import { BehaviorSubject, Observable } from 'rxjs'
import { isAgentEndpointAllowed } from './endpointPolicy'

export type AgentReasoningEffort = 'low'|'medium'|'high'|'very_high'
export type AgentReplyLanguage = 'auto'|'zh-CN'|'en'

export interface AgentModelChoice {
    id: string
    supportsReasoningEffort: boolean
}

export interface AgentConnectionProfile {
    id: string
    name: string
    endpoint: string
    model: string
    allowInsecureHttp: boolean
    models: AgentModelChoice[]
}

export interface AgentContextReference {
    id: string
    source: string
    text: string
}

export interface AgentComposerPreferences {
    connectionProfileId: string|null
    model: string
    reasoningEffort: AgentReasoningEffort
}

export interface AgentBehaviorSettings {
    defaultConnectionId: string|null
    defaultReasoningEffort: AgentReasoningEffort
    replyLanguage: AgentReplyLanguage
}

export const AGENT_API_KEY_SECRET_TYPE = 'tabby-agent-api-key'
export const LEGACY_AGENT_CONNECTION_ID = 'legacy-openai-compatible'
const LEGACY_AGENT_API_KEY_ID = 'openai-compatible'

@Injectable({ providedIn: 'root' })
export class AgentSettingsService {
    private readonly changes = new BehaviorSubject<AgentConnectionProfile[]>([])
    private initialization: Promise<void>|null = null

    constructor (
        private config: ConfigService,
        private vault: VaultService,
        private locale: LocaleService,
    ) { }

    get changes$ (): Observable<AgentConnectionProfile[]> { return this.changes }

    get vaultEnabled (): boolean { return this.vault.isEnabled() }

    get profiles (): AgentConnectionProfile[] {
        const profiles = this.config.store.agent.connections as AgentConnectionProfile[]|undefined
        return Array.isArray(profiles) ? profiles : []
    }

    get behavior (): AgentBehaviorSettings {
        const settings = this.config.store.agent.behavior ?? {}
        return {
            defaultConnectionId: settings.defaultConnectionId ?? this.profiles[0]?.id ?? null,
            defaultReasoningEffort: this.normalizeReasoning(settings.defaultReasoningEffort),
            replyLanguage: settings.replyLanguage === 'zh-CN' || settings.replyLanguage === 'en' ? settings.replyLanguage : 'auto',
        }
    }

    get replyLanguage (): 'zh-CN'|'en' {
        const configured = this.behavior.replyLanguage
        if (configured === 'zh-CN' || configured === 'en') { return configured }
        return this.locale.getLocale().toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
    }

    initialize (): Promise<void> {
        if (!this.initialization) {
            this.initialization = this.initializeOnce().catch(error => {
                this.initialization = null
                throw error
            })
        }
        return this.initialization
    }

    private async initializeOnce (): Promise<void> {
        const agent = this.config.store.agent
        if (Array.isArray(agent.connections) && agent.connections.length) {
            this.changes.next(this.profiles)
            return
        }
        const legacy = agent.model ?? {}
        const profile: AgentConnectionProfile = {
            id: LEGACY_AGENT_CONNECTION_ID,
            name: 'Default connection',
            endpoint: legacy.endpoint || 'https://api.openai.com/v1',
            model: legacy.model || '',
            allowInsecureHttp: legacy.allowInsecureHttp ?? false,
            models: [],
        }
        agent.connections = [profile]
        this.writeBehavior({
            defaultConnectionId: profile.id,
            defaultReasoningEffort: 'medium',
            replyLanguage: 'auto',
        })
        await this.config.save()
        this.changes.next(this.profiles)
    }

    async saveProfiles (profiles: AgentConnectionProfile[]): Promise<void> {
        this.config.store.agent.connections = profiles.map(profile => ({
            ...profile,
            endpoint: profile.endpoint.trim().replace(/\/+$/, ''),
            model: profile.model.trim(),
            models: profile.models.slice(0, 500),
        }))
        await this.config.save()
        this.changes.next(this.profiles)
    }

    async saveBehavior (behavior: AgentBehaviorSettings): Promise<void> {
        this.writeBehavior(behavior)
        await this.config.save()
        this.changes.next(this.profiles)
    }

    async deleteProfile (profileId: string, fallbackDefaultId: string|null): Promise<boolean> {
        const previousProfiles = this.config.store.agent.connections
        const previousBehavior = this.behavior
        const profiles = this.profiles
        if (!profiles.some(profile => profile.id === profileId)) { return true }

        this.config.store.agent.connections = profiles.filter(profile => profile.id !== profileId)
        this.writeBehavior({
            ...this.behavior,
            defaultConnectionId: this.behavior.defaultConnectionId === profileId
                ? fallbackDefaultId
                : this.behavior.defaultConnectionId,
        })
        try {
            await this.config.save()
        } catch (error) {
            this.config.store.agent.connections = previousProfiles
            this.writeBehavior(previousBehavior)
            throw error
        }
        this.changes.next(this.profiles)

        // Commit the profile removal before touching its secret. If config
        // persistence fails, keep the working connection and its credential.
        try {
            await this.vault.removeSecret(AGENT_API_KEY_SECRET_TYPE, { id: this.vaultKeyId(profileId) })
            return true
        } catch {
            // The profile is already removed. A leftover encrypted Vault entry
            // is safer than restoring a profile whose credential was deleted.
            return false
        }
    }

    profile (id: string|null|undefined): AgentConnectionProfile|null {
        return this.profiles.find(profile => profile.id === id) ?? null
    }

    async getApiKey (profileId: string): Promise<string> {
        if (!this.vault.isEnabled()) { return '' }
        const secret = await this.vault.getSecret(AGENT_API_KEY_SECRET_TYPE, { id: this.vaultKeyId(profileId) })
        return secret?.value ?? ''
    }

    async saveApiKey (profileId: string, value: string): Promise<void> {
        if (!this.vault.isEnabled()) { throw new Error('Enable Tabby Vault before saving an API key.') }
        const key = value.trim()
        if (!key) { throw new Error('Enter an API key first.') }
        await this.vault.addSecret({
            type: AGENT_API_KEY_SECRET_TYPE,
            key: { id: this.vaultKeyId(profileId), description: 'Tabby Agent connection API key' },
            value: key,
        })
        this.changes.next(this.profiles)
    }

    async removeApiKey (profileId: string): Promise<void> {
        await this.vault.removeSecret(AGENT_API_KEY_SECRET_TYPE, { id: this.vaultKeyId(profileId) })
        this.changes.next(this.profiles)
    }

    async fetchModels (profile: AgentConnectionProfile): Promise<AgentModelChoice[]> {
        const apiKey = await this.getApiKey(profile.id)
        if (!apiKey) { throw new Error('Save this connection API key in Vault before fetching models.') }
        const endpoint = profile.endpoint.trim().replace(/\/+$/, '')
        if (!isAgentEndpointAllowed(endpoint, profile.allowInsecureHttp)) {
            throw new Error('Use HTTPS for remote endpoints, or explicitly allow insecure HTTP in Agent settings.')
        }
        const response = await fetch(endpoint.endsWith('/models') ? endpoint : `${endpoint}/models`, {
            headers: { Authorization: `Bearer ${apiKey}` },
        }).catch(() => {
            throw new Error('Could not connect to the model endpoint.')
        })
        if (!response.ok) {
            throw new Error(`Model endpoint returned HTTP ${response.status} while listing models.`)
        }
        const body = await response.json().catch(() => null)
        if (!Array.isArray(body?.data)) { throw new Error('Model endpoint returned an invalid model list.') }
        return body.data.flatMap((item: any) => {
            if (!item || typeof item.id !== 'string' || !item.id.trim()) { return [] }
            const capabilities = Array.isArray(item.capabilities) ? item.capabilities : []
            const supportedParameters = Array.isArray(item.supported_parameters) ? item.supported_parameters : []
            return [{
                id: item.id.trim(),
                supportsReasoningEffort: item.supports_reasoning_effort === true
                    || capabilities.includes('reasoning_effort')
                    || supportedParameters.includes('reasoning_effort'),
            }]
        }).slice(0, 500)
    }

    private vaultKeyId (profileId: string): string {
        return profileId === LEGACY_AGENT_CONNECTION_ID ? LEGACY_AGENT_API_KEY_ID : `connection-${profileId}`
    }

    private normalizeReasoning (value: unknown): AgentReasoningEffort {
        return value === 'low' || value === 'high' || value === 'very_high' ? value : 'medium'
    }

    private writeBehavior (behavior: AgentBehaviorSettings): void {
        const target = this.config.store.agent.behavior
        target.defaultConnectionId = behavior.defaultConnectionId
        target.defaultReasoningEffort = behavior.defaultReasoningEffort
        target.replyLanguage = behavior.replyLanguage
    }
}
