/* eslint-disable @typescript-eslint/no-extraneous-class */
import { CommonModule } from '@angular/common'
import { Injectable, NgModule } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { ConfigProvider, SIDEBAR_PANELS, SidebarService, ToolbarButtonProvider } from 'tabby-core'
import { SettingsTabProvider } from 'tabby-settings'

import { AgentMarkdownPipe } from './agent-markdown.pipe'
import { AgentSidebarComponent } from './sidebar.component'
import { AgentSettingsTabComponent } from './agent-settings-tab.component'
import { AgentSettingsTabProvider } from './agent-settings-tab.provider'

@Injectable()
class AgentConfigProvider extends ConfigProvider {
    defaults = {
        agent: {
            sidebar: {
                side: 'right',
                width: 380,
            },
            model: {
                endpoint: 'https://api.openai.com/v1',
                model: '',
                allowInsecureHttp: false,
            },
            connections: [],
            behavior: {
                defaultConnectionId: null,
                defaultReasoningEffort: 'medium',
                replyLanguage: 'auto',
            },
        },
    }
}

@Injectable()
class AgentToolbarButtonProvider extends ToolbarButtonProvider {
    constructor (private sidebar: SidebarService) {
        super()
    }

    provide () {
        return [{
            title: 'Agent',
            icon: '<i class="fas fa-robot"></i>',
            weight: 10,
            click: () => this.sidebar.toggle('tabby-agent'),
        }]
    }
}

@NgModule({
    imports: [
        CommonModule,
        FormsModule,
    ],
    declarations: [AgentSidebarComponent, AgentSettingsTabComponent, AgentMarkdownPipe],
    providers: [
        { provide: ConfigProvider, useClass: AgentConfigProvider, multi: true },
        { provide: SettingsTabProvider, useClass: AgentSettingsTabProvider, multi: true },
        {
            provide: SIDEBAR_PANELS,
            useValue: {
                id: 'tabby-agent',
                title: 'Agent',
                icon: '<i class="fas fa-brain"></i>',
                component: AgentSidebarComponent,
            },
            multi: true,
        },
        { provide: ToolbarButtonProvider, useClass: AgentToolbarButtonProvider, multi: true },
    ],
})
export default class AgentModule { }

export { AgentTargetService } from './target.service'
export { TerminalAdapterService, ApprovedTerminalStep, TerminalStepObservation } from './terminal-adapter.service'
