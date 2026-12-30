import { Component } from '@angular/core'
import { BaseComponent, PlatformService, VaultService } from 'tabby-core'
import {
    AgentConnectionProfile,
    AgentBehaviorSettings,
    AgentModelChoice,
    AgentSettingsService,
} from './agent-settings.service'
import { AgentCoordinatorService } from './coordinator.service'

@Component({
    selector: 'tabby-agent-settings',
    template: `
        <div class="agent-settings-page" *ngIf="ready; else loading">
            <h2>Agent</h2>
            <p class="text-muted">Connections and Agent behavior. API keys are stored in Tabby Vault.</p>
            <div class="agent-settings-tabs" role="tablist">
                <button type="button" class="btn btn-sm" [class.btn-primary]="section === 'connections'" [class.btn-outline-secondary]="section !== 'connections'" (click)="selectSection('connections')">Model connections</button>
                <button type="button" class="btn btn-sm" [class.btn-primary]="section === 'behavior'" [class.btn-outline-secondary]="section !== 'behavior'" (click)="selectSection('behavior')">Agent behavior</button>
                <button type="button" class="btn btn-sm" [class.btn-primary]="section === 'skills'" [class.btn-outline-secondary]="section !== 'skills'" (click)="selectSection('skills')">Skills</button>
            </div>

            <section *ngIf="section === 'connections'" class="agent-settings-section">
                <div class="agent-connection-list">
                    <button class="agent-connection-item" *ngFor="let item of profiles" type="button" [disabled]="busy" [class.selected]="item.id === selectedId" (click)="selectProfile(item.id)">
                        <strong>{{ item.name || 'Unnamed connection' }}</strong>
                        <small>{{ item.model || 'No default model' }}</small>
                    </button>
                    <button class="btn btn-sm btn-outline-primary" type="button" (click)="addProfile()" [disabled]="busy">Add connection</button>
                </div>
                <div class="agent-connection-editor" *ngIf="selectedProfile as profile">
                    <label>Connection name<input class="form-control" [(ngModel)]="profile.name" maxlength="80" [disabled]="busy"></label>
                    <label>OpenAI-compatible endpoint<input class="form-control" [(ngModel)]="profile.endpoint" placeholder="https://api.openai.com/v1" [disabled]="busy"></label>
                    <label class="form-check"><input class="form-check-input" type="checkbox" [(ngModel)]="profile.allowInsecureHttp" [disabled]="busy"><span class="form-check-label">Allow remote HTTP (insecure)</span></label>
                    <div class="alert alert-warning py-2" *ngIf="profile.allowInsecureHttp">Requests and API keys may be sent without encryption.</div>
                    <label>Default model<input class="form-control" [(ngModel)]="profile.model" list="agent-model-options" placeholder="Enter a model ID manually" [disabled]="busy"></label>
                    <datalist id="agent-model-options"><option *ngFor="let item of profile.models" [value]="item.id"></option></datalist>
                    <div class="agent-settings-actions">
                        <button class="btn btn-sm btn-outline-secondary" type="button" (click)="fetchModelList()" [disabled]="busy">Get model list</button>
                        <button class="btn btn-sm btn-outline-secondary" type="button" (click)="testConnection()" [disabled]="busy">Test connection</button>
                        <button class="btn btn-sm btn-primary" type="button" (click)="saveProfiles()" [disabled]="busy">Save connection</button>
                        <button class="btn btn-sm btn-outline-danger" type="button" (click)="deleteProfile()" [disabled]="busy || profiles.length <= 1 || connectionInUse(profile.id)">Delete</button>
                    </div>
                    <small class="text-muted" *ngIf="connectionInUse(profile.id)">A saved session uses this connection; it cannot be deleted.</small>

                    <hr>
                    <label>API key<input class="form-control" type="password" autocomplete="new-password" [(ngModel)]="apiKeyInput" placeholder="Saved in Vault"></label>
                    <div class="agent-settings-actions">
                        <button class="btn btn-sm btn-primary" type="button" (click)="saveApiKey()" [disabled]="busy || !vault.isEnabled() || !apiKeyInput">Save key to Vault</button>
                        <button class="btn btn-sm btn-outline-danger" type="button" (click)="removeApiKey()" [disabled]="busy || !vault.isEnabled()">Remove key</button>
                    </div>
                    <p class="text-muted mb-1">{{ message || (vault.isEnabled() ? 'Saved keys remain in Vault and are never loaded back into this form. Enter a new value to replace the saved key.' : 'Enable Vault in Tabby settings to save API keys.') }}</p>
                    <ul class="agent-model-list" *ngIf="modelChoices.length">
                        <li *ngFor="let item of modelChoices"><button type="button" (click)="selectModel(item)" [disabled]="busy">{{ item.id }} <span *ngIf="item.supportsReasoningEffort">· reasoning effort supported</span></button></li>
                    </ul>
                </div>
            </section>

            <section *ngIf="section === 'behavior'" class="agent-settings-section">
                <label>Default connection
                    <select class="form-select" [(ngModel)]="behavior.defaultConnectionId" (ngModelChange)="saveBehavior()">
                        <option *ngFor="let item of profiles" [ngValue]="item.id">{{ item.name }}</option>
                    </select>
                </label>
                <label *ngIf="defaultReasoningSupported">Default reasoning effort
                    <select class="form-select" [(ngModel)]="behavior.defaultReasoningEffort" (ngModelChange)="saveBehavior()">
                        <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="very_high">Very High</option>
                    </select>
                </label>
                <p class="text-muted" *ngIf="!defaultReasoningSupported">Reasoning effort is available after the default model is explicitly marked as supporting it by the model endpoint.</p>
                <label>Reply language
                    <select class="form-select" [(ngModel)]="behavior.replyLanguage" (ngModelChange)="saveBehavior()">
                        <option value="auto">Follow Tabby language</option><option value="zh-CN">简体中文</option><option value="en">English</option>
                    </select>
                </label>
                <p class="text-muted">A direct language request in a message takes precedence. Code, commands, filenames, quotes, and terminal output keep their original language.</p>
                <p class="text-muted">A session remembers its model and reasoning selection. New sessions use these defaults; a running task keeps the settings it started with.</p>
            </section>

            <section *ngIf="section === 'skills'" class="agent-settings-section">
                <p>Skills management is planned for a later Stage 3 milestone.</p>
            </section>
            <div class="alert alert-danger" *ngIf="error" role="alert">{{ error }}</div>
        </div>
        <ng-template #loading><div class="p-3">Loading Agent settings…</div></ng-template>
    `,
    styles: [`
        .agent-settings-page { padding: 20px; max-width: 900px; }
        .agent-settings-page h2 { margin: 0 0 4px; }
        .agent-settings-tabs, .agent-settings-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
        .agent-settings-section { display: grid; grid-template-columns: minmax(170px, 240px) minmax(300px, 1fr); gap: 16px; margin-top: 16px; }
        .agent-connection-list { display: flex; flex-direction: column; align-items: stretch; gap: 6px; }
        .agent-connection-item { display: flex; flex-direction: column; padding: 9px; border: 1px solid var(--theme-secondary); border-radius: 4px; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-connection-item.selected { border-color: var(--theme-primary); background: var(--theme-bg-more-2); }
        .agent-connection-item small { color: var(--theme-fg-more-2); }
        .agent-connection-editor { min-width: 0; }
        .agent-connection-editor > label, .agent-settings-section > label { display: block; margin-bottom: 12px; }
        .agent-connection-editor .form-check { display: flex; align-items: center; gap: 8px; }
        .agent-connection-editor .form-check-input { margin: 0; }
        .agent-model-list { max-height: 160px; overflow: auto; padding-left: 0; list-style: none; }
        .agent-model-list button { width: 100%; padding: 5px 7px; border: 0; background: transparent; color: var(--theme-fg); text-align: left; }
        .agent-model-list button:hover:not(:disabled) { background: var(--theme-bg-more-2); }
        .agent-model-list button span { color: var(--theme-fg-more-2); font-size: 11px; }
        @media (max-width: 680px) { .agent-settings-section { grid-template-columns: 1fr; } }
    `],
})
export class AgentSettingsTabComponent extends BaseComponent {
    ready = false
    section: 'connections'|'behavior'|'skills' = 'connections'
    profiles: AgentConnectionProfile[] = []
    selectedId: string|null = null
    behavior: AgentBehaviorSettings = { defaultConnectionId: null, defaultReasoningEffort: 'medium', replyLanguage: 'auto' }
    apiKeyInput = ''
    message = ''
    error = ''
    busy = false
    modelChoices: AgentModelChoice[] = []

    constructor (
        private settings: AgentSettingsService,
        private coordinator: AgentCoordinatorService,
        public vault: VaultService,
        private platform: PlatformService,
    ) {
        super()
    }

    async ngOnInit (): Promise<void> {
        try {
            await this.settings.initialize()
            await this.coordinator.initialize()
            this.profiles = this.settings.profiles.map(profile => ({ ...profile, models: [...(profile.models ?? [])] }))
            this.behavior = this.settings.behavior
            this.selectedId = this.profiles[0]?.id ?? null
            this.ready = true
        } catch {
            this.error = 'Could not load Agent settings.'
            this.ready = true
        }
    }

    get selectedProfile (): AgentConnectionProfile|null {
        return this.profiles.find(profile => profile.id === this.selectedId) ?? null
    }

    selectSection (section: 'connections'|'behavior'|'skills'): void {
        this.apiKeyInput = ''
        this.section = section
    }

    get defaultReasoningSupported (): boolean {
        const profile = this.profiles.find(item => item.id === this.behavior.defaultConnectionId)
        return !!profile && (profile.models ?? []).some(model => model.id === profile.model && model.supportsReasoningEffort)
    }

    selectProfile (id: string): void {
        if (this.busy) { return }
        this.selectedId = id
        this.modelChoices = []
        this.apiKeyInput = ''
        this.message = ''
    }

    addProfile (): void {
        const id = `connection-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
        this.profiles.push({ id, name: `Connection ${this.profiles.length + 1}`, endpoint: 'https://api.openai.com/v1', model: '', allowInsecureHttp: false, models: [] })
        this.selectedId = id
        this.apiKeyInput = ''
        this.modelChoices = []
    }

    async saveProfiles (): Promise<void> {
        try {
            await this.settings.saveProfiles(this.profiles)
            this.error = ''
            this.message = 'Connection saved.'
        } catch {
            this.error = 'Could not save the connection.'
        }
    }

    async saveBehavior (): Promise<void> {
        try {
            await this.settings.saveBehavior(this.behavior)
            this.error = ''
        } catch {
            this.error = 'Could not save Agent behavior.'
        }
    }

    async fetchModelList (): Promise<void> {
        const profile = this.selectedProfile
        if (!profile) { return }
        this.busy = true
        try {
            this.modelChoices = await this.settings.fetchModels(profile)
            profile.models = this.modelChoices
            await this.settings.saveProfiles(this.profiles)
            this.message = `Found ${this.modelChoices.length} model${this.modelChoices.length === 1 ? '' : 's'}.`
            this.error = ''
        } catch (error) {
            this.error = error instanceof Error ? error.message : 'Could not fetch models.'
        } finally {
            this.busy = false
        }
    }

    async testConnection (): Promise<void> {
        const profile = this.selectedProfile
        if (!profile) { return }
        this.busy = true
        try {
            await this.settings.fetchModels(profile)
            this.message = 'Connection succeeded.'
            this.error = ''
        } catch (error) {
            this.error = error instanceof Error ? error.message : 'Connection failed.'
        } finally {
            this.busy = false
        }
    }

    async selectModel (choice: AgentModelChoice): Promise<void> {
        const profile = this.selectedProfile
        if (!profile) { return }
        profile.model = choice.id
        try {
            await this.settings.saveProfiles(this.profiles)
            this.message = `Default model set to ${choice.id}.`
            this.error = ''
        } catch {
            this.error = 'Could not save the selected model.'
        }
    }

    async saveApiKey (): Promise<void> {
        if (!this.selectedId || !this.apiKeyInput || this.busy) { return }
        const selectedId = this.selectedId
        const value = this.apiKeyInput
        this.busy = true
        try {
            await this.settings.saveApiKey(selectedId, value)
            if (this.selectedId === selectedId) {
                this.apiKeyInput = ''
                this.message = 'API key saved in Vault. Its value is not displayed.'
            }
            this.error = ''
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not save the API key.'
            this.error = value ? message.split(value).join('[REDACTED]') : message
        } finally {
            this.busy = false
        }
    }

    async removeApiKey (): Promise<void> {
        if (!this.selectedId || this.busy) { return }
        const selectedId = this.selectedId
        this.busy = true
        try {
            await this.settings.removeApiKey(selectedId)
            if (this.selectedId === selectedId) { this.apiKeyInput = '' }
            this.message = 'API key removed from Vault.'
            this.error = ''
        } catch {
            this.error = 'Could not remove the API key from Vault.'
        } finally {
            this.busy = false
        }
    }

    connectionInUse (id: string): boolean {
        const defaultProfileIsUsedByLegacySessions = this.settings.behavior.defaultConnectionId === id
            && this.coordinator.state.sessions.some(session => !session.connectionProfileId)
        return defaultProfileIsUsedByLegacySessions
            || this.coordinator.state.sessions.some(session => session.connectionProfileId === id)
    }

    async deleteProfile (): Promise<void> {
        const profile = this.selectedProfile
        if (!profile || this.profiles.length <= 1 || this.connectionInUse(profile.id)) { return }
        const confirmation = await this.platform.showMessageBox({
            type: 'warning',
            message: `Delete the “${profile.name}” model connection?`,
            detail: 'Its API key will also be removed from Tabby Vault.',
            buttons: ['Delete connection', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
        })
        if (confirmation.response !== 0) { return }
        this.busy = true
        try {
            const fallbackId = this.profiles.find(item => item.id !== profile.id)?.id ?? null
            const keyRemoved = await this.settings.deleteProfile(profile.id, fallbackId)
            this.profiles = this.settings.profiles.map(item => ({ ...item, models: [...(item.models ?? [])] }))
            this.behavior = this.settings.behavior
            this.selectedId = this.profiles[0]?.id ?? null
            this.apiKeyInput = ''
            this.modelChoices = []
            this.error = ''
            this.message = keyRemoved
                ? 'Connection deleted.'
                : 'Connection deleted, but its API key may still remain in Vault.'
        } catch {
            this.error = 'Could not save the updated connection list.'
        } finally {
            this.busy = false
        }
    }
}
