import DOMPurify from 'dompurify';

const SAFE_URL_RE = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/))/i;

/** Prüft eine benutzerdefinierte URL (blockiert javascript:, vbscript:, data:, //host). */
export function safeHref(url: string | null | undefined): string | null {
  const s = (url ?? '').trim();
  if (!s) return null;
  if (/[\x00-\x1f\x7f]/.test(s)) return null;
  return SAFE_URL_RE.test(s) ? s : null;
}

/** Bereinigt HTML für E-Mail-Antworten, Signaturen und Wissensartikel gegen XSS und CSS-Injection. */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'button', 'svg', 'math', 'base', 'meta', 'link', 'template'],
    FORBID_ATTR: ['formaction', 'xlink:href', 'srcdoc'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|cid):|\/(?!\/)|data:image\/(?:png|jpeg|jpg|gif|webp);base64,)/i,
    ADD_ATTR: ['target', 'data-aperio-signature'],
  });
}
