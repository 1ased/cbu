import { Pipe, PipeTransform } from '@angular/core'
import { marked } from 'marked'

@Pipe({ name: 'agentMarkdown' })
export class AgentMarkdownPipe implements PipeTransform {
    transform (source: string|undefined|null): string {
        if (!source) {
            return ''
        }
        return marked.parse(source, { async: false, breaks: true }) as string
    }
}
