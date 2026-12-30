import { Pipe, PipeTransform, SecurityContext } from '@angular/core'
import { marked, Renderer } from 'marked'
import { DomSanitizer } from '@angular/platform-browser'

const LANGUAGE_ALIASES: Record<string, string|undefined> = {
    js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
    ts: 'typescript', tsx: 'typescript',
    py: 'python',
    sh: 'shell', bash: 'shell', zsh: 'shell', shell: 'shell',
    yml: 'yaml',
}

const KEYWORDS: Record<string, Set<string>> = {
    javascript: new Set('async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch throw try typeof var void while with yield'.split(' ')),
    typescript: new Set('abstract any as asserts async await boolean break case catch class const constructor continue debugger declare default delete do else enum export extends finally for from function get if implements import in infer instanceof interface is key keyof let module namespace never new number object of package private protected public readonly require return set static string super switch symbol throw try type typeof undefined unique unknown var void while with yield'.split(' ')),
    python: new Set('and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield'.split(' ')),
    shell: new Set('alias bg bind break builtin caller case cd command compgen complete continue declare dirs disown do done echo elif else enable esac eval exec exit export fi fg for function getopts hash help history if in jobs kill let local logout popd printf pushd pwd read readonly return select set shift shopt source suspend test then time times trap type typeset ulimit umask unalias unset until wait while'.split(' ')),
    json: new Set(['true', 'false', 'null']),
    yaml: new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off']),
    sql: new Set('add all alter as asc begin by case cast check column commit constraint create cross current_date current_time database default delete desc distinct drop else end except exists foreign from full grant group having in index inner insert into is join key left like limit not null offset on or order outer primary references right rollback row select set table then union unique update values view when where'.split(' ')),
}

const LITERALS: Record<string, Set<string>> = {
    javascript: new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']),
    typescript: new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']),
    python: new Set(['True', 'False', 'None']),
    json: new Set(['true', 'false', 'null']),
    yaml: new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off']),
    sql: new Set(['true', 'false', 'null']),
}

@Pipe({ name: 'agentMarkdown' })
export class AgentMarkdownPipe implements PipeTransform {
    private renderer: Renderer|null = null

    constructor (
        private sanitizer: DomSanitizer,
    ) { }

    private getRenderer (): Renderer {
        if (this.renderer) { return this.renderer }
        const renderer = new Renderer()
        renderer.html = html => this.escapeHtml(html)
        renderer.code = (code, info?: string) => {
            const rawLanguage = (info ?? '').trim().split(/\s+/, 1)[0].toLowerCase()
            const language = LANGUAGE_ALIASES[rawLanguage] ?? rawLanguage
            const safeLanguage = /^[a-z0-9_+#.-]+$/.test(language) ? language : ''
            const label = safeLanguage || 'Code'
            const highlightedCode = this.highlightCode(code, safeLanguage)
            const languageClass = safeLanguage ? ' class="language-' + this.escapeHtml(safeLanguage) + '"' : ''
            return '<div class="agent-code-block">'
                + '<div class="agent-code-header"><span>' + this.escapeHtml(label) + '</span>'
                + '<button type="button" class="agent-code-copy" data-agent-copy-code aria-label="Copy code block">Copy</button></div>'
                + '<pre><code' + languageClass + '>' + highlightedCode + '</code></pre></div>\n'
        }
        this.renderer = renderer
        return renderer
    }

    transform (source: string|undefined|null): string {
        if (!source) {
            return ''
        }
        try {
            const html = marked.parse(source, { async: false, breaks: true, renderer: this.getRenderer() }) as string
            const sanitized = this.sanitizer.sanitize(SecurityContext.HTML, html)
            if (sanitized && this.hasVisibleText(sanitized)) {
                return sanitized
            }
        } catch { /* Render the source as escaped text below. */ }
        // This path must stay independent of Marked and the sanitizer: even if
        // either fails, Angular can sanitize the escaped source on [innerHTML].
        return this.asVisibleText(source)
    }

    private hasVisibleText (html: string): boolean {
        const text = html
            .replace(/<[^>]*>/g, ' ')
            .replace(/&(?:nbsp|ensp|emsp|thinsp|hairsp|zwsp|#0*160|#0*8203|#x0*a0|#x0*200b);/gi, ' ')
            .replace(/[\s\u200B-\u200F\u2060\uFEFF]/g, '')
        return !!text
    }

    private highlightCode (source: string, language: string): string {
        const tokens = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\$[A-Za-z_][\w]*|\b[A-Za-z_$][\w$]*\b/g
        const keywords = KEYWORDS[language]
        let result = ''
        let cursor = 0
        for (const match of source.matchAll(tokens)) {
            const token = match[0]
            const index = match.index ?? cursor
            result += this.escapeHtml(source.slice(cursor, index))
            const category = this.tokenCategory(token, language, keywords, LITERALS[language])
            const escaped = this.escapeHtml(token)
            result += category ? '<span class="agent-token-' + category + '">' + escaped + '</span>' : escaped
            cursor = index + token.length
        }
        return result + this.escapeHtml(source.slice(cursor))
    }

    private tokenCategory (token: string, language: string, keywords?: Set<string>, literals?: Set<string>): string|null {
        if (token.startsWith('/*') && ['javascript', 'typescript', 'sql'].includes(language)) { return 'comment' }
        if (token.startsWith('//') && ['javascript', 'typescript'].includes(language)) { return 'comment' }
        if (token.startsWith('#') && ['python', 'shell', 'yaml'].includes(language)) { return 'comment' }
        if (/^["'`]/.test(token)) { return 'string' }
        if (/^\d/.test(token)) { return 'number' }
        if (token.startsWith('$')) { return 'variable' }
        if (literals?.has(token)) { return 'literal' }
        if (keywords?.has(token)) { return 'keyword' }
        return null
    }

    private asVisibleText (source: string): string {
        return '<p>' + this.escapeHtml(source).replace(/\r?\n/g, '<br>') + '</p>'
    }

    private escapeHtml (source: string): string {
        return source
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
    }
}
