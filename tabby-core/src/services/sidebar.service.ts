import { Injectable } from '@angular/core'
import { ConfigService } from './config.service'

@Injectable({ providedIn: 'root' })
export class SidebarService {
    activePanelId: string|null = null
    isOpen = false

    constructor (private config: ConfigService) { }

    get side (): 'left'|'right' {
        return this.config.store?.agent?.sidebar?.side === 'left' ? 'left' : 'right'
    }

    set side (value: 'left'|'right') {
        this.config.store.agent.sidebar.side = value
        this.config.save()
    }

    get width (): number {
        const value = Number(this.config.store?.agent?.sidebar?.width ?? 380)
        return Number.isFinite(value) ? Math.min(Math.max(value, 260), 600) : 380
    }

    set width (value: number) {
        this.config.store.agent.sidebar.width = Math.min(Math.max(value, 260), 600)
    }

    toggle (panelId: string): void {
        if (this.activePanelId === panelId) {
            this.isOpen = !this.isOpen
        } else {
            this.activePanelId = panelId
            this.isOpen = true
        }
    }

    close (): void {
        this.isOpen = false
    }
}
