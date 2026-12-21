import { InjectionToken, Type } from '@angular/core'

/** A panel that can be mounted in Tabby's resizable application sidebar. */
export interface SidebarPanel {
    id: string
    title: string
    icon?: string
    component: Type<any>
}

/** Plugins can register sidebar panels without coupling the app shell to them. */
export const SIDEBAR_PANELS = new InjectionToken<SidebarPanel[]>('SidebarPanel')
