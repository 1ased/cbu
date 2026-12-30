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
            <h2>智能体设置</h2>
            <p class="text-muted">管理模型连接、回复语言和智能体行为。API 密钥仅保存在 Tabby 的安全密钥库中。</p>
            <div class="agent-settings-tabs" role="tablist">
                <button type="button" class="btn btn-sm" [class.btn-primary]="section === 'connections'" [class.btn-outline-secondary]="section !== 'connections'" (click)="selectSection('connections')">模型连接</button>
                <button type="button" class="btn btn-sm" [class.btn-primary]="section === 'behavior'" [class.btn-outline-secondary]="section !== 'behavior'" (click)="selectSection('behavior')">智能体行为</button>
                <button type="button" class="btn btn-sm" [class.btn-primary]="section === 'skills'" [class.btn-outline-secondary]="section !== 'skills'" (click)="selectSection('skills')">技能</button>
            </div>

            <section *ngIf="section === 'connections'" class="agent-settings-section">
                <div class="agent-connection-list">
                    <button class="agent-connection-item" *ngFor="let item of profiles" type="button" [disabled]="busy" [class.selected]="item.id === selectedId" (click)="selectProfile(item.id)">
                        <strong>{{ connectionName(item) || '未命名连接' }}</strong>
                        <small>{{ item.model || '未设置默认模型' }}</small>
                    </button>
                    <button class="btn btn-sm btn-outline-primary" type="button" (click)="addProfile()" [disabled]="busy">添加连接</button>
                </div>
                <div class="agent-connection-editor" *ngIf="selectedProfile as profile">
                    <label>连接名称<input class="form-control" [(ngModel)]="profile.name" maxlength="80" [disabled]="busy"></label>
                    <label>OpenAI 兼容接口地址<input class="form-control" [(ngModel)]="profile.endpoint" placeholder="https://api.openai.com/v1" [disabled]="busy"></label>
                    <label class="form-check"><input class="form-check-input" type="checkbox" [(ngModel)]="profile.allowInsecureHttp" [disabled]="busy"><span class="form-check-label">允许远程 HTTP（不安全）</span></label>
                    <div class="alert alert-warning py-2" *ngIf="profile.allowInsecureHttp">请求和 API 密钥可能以未加密的方式传输。</div>
                    <label>默认模型<input class="form-control" [(ngModel)]="profile.model" list="agent-model-options" placeholder="手动输入模型 ID" [disabled]="busy"></label>
                    <datalist id="agent-model-options"><option *ngFor="let item of profile.models" [value]="item.id"></option></datalist>
                    <div class="agent-settings-actions">
                        <button class="btn btn-sm btn-outline-secondary" type="button" (click)="fetchModelList()" [disabled]="busy">获取模型列表</button>
                        <button class="btn btn-sm btn-outline-secondary" type="button" (click)="testConnection()" [disabled]="busy">测试连接</button>
                        <button class="btn btn-sm btn-primary" type="button" (click)="saveProfiles()" [disabled]="busy">保存连接</button>
                        <button class="btn btn-sm btn-outline-danger" type="button" (click)="deleteProfile()" [disabled]="busy || profiles.length <= 1 || connectionInUse(profile.id)">删除</button>
                    </div>
                    <small class="text-muted" *ngIf="connectionInUse(profile.id)">已有会话正在使用此连接，暂时不能删除。</small>

                    <hr>
                    <label>API 密钥<input class="form-control" type="password" autocomplete="new-password" [(ngModel)]="apiKeyInput" placeholder="保存在安全密钥库中"></label>
                    <div class="agent-settings-actions">
                        <button class="btn btn-sm btn-primary" type="button" (click)="saveApiKey()" [disabled]="busy || !vault.isEnabled() || !apiKeyInput">保存密钥</button>
                        <button class="btn btn-sm btn-outline-danger" type="button" (click)="removeApiKey()" [disabled]="busy || !vault.isEnabled()">删除密钥</button>
                    </div>
                    <p class="text-muted mb-1">{{ message || (vault.isEnabled() ? '已保存的密钥只保留在安全密钥库中，不会重新显示在输入框里。输入新值即可替换。' : '请先在 Tabby 设置中启用安全密钥库，再保存 API 密钥。') }}</p>
                    <ul class="agent-model-list" *ngIf="modelChoices.length">
                        <li *ngFor="let item of modelChoices"><button type="button" (click)="selectModel(item)" [disabled]="busy">{{ item.id }} <span *ngIf="item.supportsReasoningEffort">· 支持推理强度</span></button></li>
                    </ul>
                </div>
            </section>

            <section *ngIf="section === 'behavior'" class="agent-settings-section">
                <label>默认连接
                    <select class="form-select" [(ngModel)]="behavior.defaultConnectionId" (ngModelChange)="saveBehavior()">
                    <option *ngFor="let item of profiles" [ngValue]="item.id">{{ connectionName(item) }}</option>
                    </select>
                </label>
                <label *ngIf="defaultReasoningSupported">默认推理强度
                    <select class="form-select" [(ngModel)]="behavior.defaultReasoningEffort" (ngModelChange)="saveBehavior()">
                        <option value="low">低</option><option value="medium">中</option><option value="high">高</option><option value="very_high">极高</option>
                    </select>
                </label>
                <p class="text-muted" *ngIf="!defaultReasoningSupported">模型接口明确标记支持推理强度后，才会显示此选项。</p>
                <label>回复语言
                    <select class="form-select" [(ngModel)]="behavior.replyLanguage" (ngModelChange)="saveBehavior()">
                        <option value="auto">跟随 Tabby 界面语言</option><option value="zh-CN">简体中文</option><option value="en">English</option>
                    </select>
                </label>
                <p class="text-muted">如果你在消息中指定回复语言，将优先遵循该要求。代码、命令、文件名、引用内容和终端输出保留原语言。</p>
                <p class="text-muted">每个会话会记住所选模型和推理强度；新会话使用默认值，正在运行的任务沿用启动时的设置。</p>
            </section>

            <section *ngIf="section === 'skills'" class="agent-settings-section">
                <p>技能管理将在第三阶段后续里程碑中开放。</p>
            </section>
            <div class="alert alert-danger" *ngIf="error" role="alert">{{ error }}</div>
        </div>
        <ng-template #loading><div class="p-3">正在加载智能体设置…</div></ng-template>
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
            this.profiles = this.settings.profiles.map(profile => ({ ...profile, models: [...profile.models] }))
            this.behavior = this.settings.behavior
            this.selectedId = this.profiles[0]?.id ?? null
            this.ready = true
        } catch {
            this.error = '无法加载智能体设置。'
            this.ready = true
        }
    }

    get selectedProfile (): AgentConnectionProfile|null {
        return this.profiles.find(profile => profile.id === this.selectedId) ?? null
    }

    connectionName (profile: AgentConnectionProfile): string {
        return profile.name === 'Default connection' ? '默认连接' : profile.name
    }

    selectSection (section: 'connections'|'behavior'|'skills'): void {
        this.apiKeyInput = ''
        this.section = section
    }

    get defaultReasoningSupported (): boolean {
        const profile = this.profiles.find(item => item.id === this.behavior.defaultConnectionId)
        return !!profile && profile.models.some(model => model.id === profile.model && model.supportsReasoningEffort)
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
        this.profiles.push({ id, name: `连接 ${this.profiles.length + 1}`, endpoint: 'https://api.openai.com/v1', model: '', allowInsecureHttp: false, models: [] })
        this.selectedId = id
        this.apiKeyInput = ''
        this.modelChoices = []
    }

    async saveProfiles (): Promise<void> {
        try {
            await this.settings.saveProfiles(this.profiles)
            this.error = ''
            this.message = '连接已保存。'
        } catch {
            this.error = '无法保存连接。'
        }
    }

    async saveBehavior (): Promise<void> {
        try {
            await this.settings.saveBehavior(this.behavior)
            this.error = ''
        } catch {
            this.error = '无法保存智能体行为设置。'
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
            this.message = `已找到 ${this.modelChoices.length} 个模型。`
            this.error = ''
        } catch (error) {
            this.error = error instanceof Error ? error.message : '无法获取模型列表。'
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
            this.message = '连接成功。'
            this.error = ''
        } catch (error) {
            this.error = error instanceof Error ? error.message : '连接失败。'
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
            this.message = `默认模型已设为 ${choice.id}。`
            this.error = ''
        } catch {
            this.error = '无法保存所选模型。'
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
                this.message = 'API 密钥已保存到安全密钥库；密钥内容不会显示。'
            }
            this.error = ''
        } catch (error) {
            const message = error instanceof Error ? error.message : '无法保存 API 密钥。'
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
            this.message = 'API 密钥已从安全密钥库中删除。'
            this.error = ''
        } catch {
            this.error = '无法从安全密钥库中删除 API 密钥。'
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
            message: `确定删除模型连接“${profile.name}”吗？`,
            detail: '该连接对应的 API 密钥也会从 Tabby 安全密钥库中删除。',
            buttons: ['删除连接', '取消'],
            defaultId: 1,
            cancelId: 1,
        })
        if (confirmation.response !== 0) { return }
        this.busy = true
        try {
            const fallbackId = this.profiles.find(item => item.id !== profile.id)?.id ?? null
            const keyRemoved = await this.settings.deleteProfile(profile.id, fallbackId)
            this.profiles = this.settings.profiles.map(item => ({ ...item, models: [...item.models] }))
            this.behavior = this.settings.behavior
            this.selectedId = this.profiles[0]?.id ?? null
            this.apiKeyInput = ''
            this.modelChoices = []
            this.error = ''
            this.message = keyRemoved
                ? '连接已删除。'
                : '连接已删除，但对应的 API 密钥可能仍保留在安全密钥库中。'
        } catch {
            this.error = '无法保存更新后的连接列表。'
        } finally {
            this.busy = false
        }
    }
}
