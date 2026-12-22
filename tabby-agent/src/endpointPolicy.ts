/**
 * Model API keys are sent as bearer tokens. Require TLS for remote endpoints
 * unless the user explicitly opts into cleartext HTTP.
 */
export function isAgentEndpointAllowed (endpoint: string, allowInsecureRemoteHttp = false): boolean {
    try {
        const url = new URL(endpoint.trim())
        const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
        const protocolAllowed = url.protocol === 'https:'
            || url.protocol === 'http:' && (isLocalHost || allowInsecureRemoteHttp)
        return protocolAllowed
            && !url.username
            && !url.password
            && !url.search
            && !url.hash
    } catch {
        return false
    }
}
