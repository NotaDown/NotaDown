import type { Plugin } from 'vite'

// Production builds run without eval, so scripts stay locked to bundled files.
// Inline styles are required: Vue, CodeMirror, Milkdown, KaTeX and Mermaid all
// set style attributes or inject <style> elements at runtime.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  // Notes may embed remote images over http(s); the desktop app serves local
  // attachments through the notadown-asset: protocol and the web app uses blob:.
  "img-src 'self' data: blob: https: http: notadown-asset:",
  "media-src 'self' data: blob: notadown-asset:",
  "font-src 'self' data:",
  "connect-src 'self' notadown-asset:",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ')

// The Vite dev server relies on inline scripts, eval and websocket HMR, so the
// policy is injected into built HTML only.
export function contentSecurityPolicy(): Plugin {
  return {
    name: 'notadown-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
          injectTo: 'head-prepend',
        },
      ],
    },
  }
}
