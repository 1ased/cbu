import { Injectable } from '@angular/core'
import { SettingsTabProvider } from 'tabby-settings'
import { AgentSettingsTabComponent } from './agent-settings-tab.component'

@Injectable()
export class AgentSettingsTabProvider extends SettingsTabProvider {
    id = 'agent'
    title = 'Agent'
    icon = 'robot'
    weight = 20

    getComponentType (): any {
        return AgentSettingsTabComponent
    }
}
