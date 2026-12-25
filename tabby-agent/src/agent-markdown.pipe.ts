import { Pipe, PipeTransform } from '@angular/core'
import { marked } from 'marked'

@Pipe({ name: 'agentMarkdown' })
export class AgentMarkdownPipe implements PipeTransform {
    transform (source: string|undefined|null): string {
        if (!source) {
            return ''
        }
        try {
            const html = marked.parse(source, { async: false, breaks: true }) as string
            return html.trim() ? html : this.asVisibleText(source)
        } catch {
            return this.asVisibleText(source)
        }
    }

    private asVisibleText (source: string): string {
        const escaped = source
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\r?\n/g, '<br>')
        return `<p>${escaped}</p>`
    }
}
