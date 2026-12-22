/**
 * E-Mail-Signaturen: eigenes HTML ohne Programmteile, Platzhalter aus dem Benutzerprofil
 * ({Name}, {Position}, {Abteilung}, {Telefon}, {Mobil}, {E-Mail}, {Firma}) und die optionale Firmen-Signatur.
 */
import sanitizeHtml from 'sanitize-html';
import type { AppContext } from '../context';

const SAFE_URL = /^(?:https?:|mailto:|tel:|cid:|data:image\/(?:png|jpeg|jpg|gif|webp);base64,)/i;

/** Gefährliche Teile aus eingefügtem HTML entfernen (Parser-basiert); Aussehen (Tabellen, Farben, Bilder) bleibt */
export function cleanHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      'a', 'b', 'blockquote', 'br', 'caption', 'col', 'colgroup', 'div', 'em', 'font',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'li', 'ol', 'p', 'pre',
      's', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot',
      'th', 'thead', 'tr', 'u', 'ul',
    ],
    allowedAttributes: {
      '*': ['style', 'align', 'valign', 'width', 'height', 'cellpadding', 'cellspacing', 'border', 'bgcolor', 'color', 'size', 'face', 'colspan', 'rowspan', 'dir'],
      a: ['href', 'title', 'target', 'rel', 'style'],
      img: ['src', 'alt', 'title', 'width', 'height', 'style'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel', 'cid', 'data'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    disallowedTagsMode: 'discard',
    transformTags: {
      a: (tagName, attribs) => {
        const href = (attribs.href ?? '').trim();
        const safe = SAFE_URL.test(href) && !/^data:/i.test(href);
        return { tagName, attribs: { ...attribs, href: safe ? href : '#', rel: 'noopener noreferrer' } };
      },
      img: (tagName, attribs) => {
        const src = (attribs.src ?? '').trim();
        if (!SAFE_URL.test(src)) return { tagName: 'span', attribs: {} };
        return { tagName, attribs };
      },
    },
    allowedStyles: {
      '*': {
        color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i, /^[a-z]+$/i],
        'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i, /^[a-z]+$/i],
        'font-family': [/^[a-z0-9 ,'"-]+$/i],
        'font-size': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/],
        'font-weight': [/^(?:normal|bold|bolder|lighter|[1-9]00)$/],
        'font-style': [/^(?:normal|italic|oblique)$/],
        'text-decoration': [/^(?:none|underline|line-through)$/],
        'text-align': [/^(?:left|right|center|justify)$/],
        'line-height': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        margin: [/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?(?:\s+-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?){0,3}$/],
        'margin-top': [/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        'margin-bottom': [/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        'margin-left': [/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        'margin-right': [/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        padding: [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?(?:\s+\d+(?:\.\d+)?(?:px|pt|em|rem|%)?){0,3}$/],
        'padding-top': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        'padding-bottom': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        'padding-left': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        'padding-right': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/],
        border: [/^[\w\s.#(),-]+$/],
        'border-top': [/^[\w\s.#(),-]+$/],
        'border-bottom': [/^[\w\s.#(),-]+$/],
        'border-left': [/^[\w\s.#(),-]+$/],
        'border-right': [/^[\w\s.#(),-]+$/],
        'border-collapse': [/^(?:collapse|separate)$/],
        width: [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/],
        'max-width': [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/],
        height: [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%|auto)$/],
        'vertical-align': [/^(?:top|middle|bottom|baseline)$/],
        display: [/^(?:block|inline|inline-block|table|table-row|table-cell)$/],
      },
    },
  });
}

export interface SigFields { name: string; firstName: string; lastName: string; position: string; department: string; phone: string; mobile: string; email: string; company: string }

export async function signatureFields(ctx: AppContext, userId: string): Promise<SigFields> {
  const [u] = await ctx.sql<{ display_name: string; job_title: string; phone: string; mobile: string; email: string | null; dept: string | null }[]>`
    select display_name, job_title, phone, mobile, email, (select name from teams where id = users.department_id) as dept from users where id = ${userId}`;
  const company = await ctx.settings.get('company') as unknown as { name?: string; logoText?: string };
  const parts = (u?.display_name ?? '').trim().split(/\s+/);
  return {
    name: u?.display_name ?? '', firstName: parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] ?? '', lastName: parts.length > 1 ? parts[parts.length - 1]! : '',
    position: u?.job_title ?? '', department: u?.dept ?? '', phone: u?.phone ?? '', mobile: u?.mobile ?? '', email: u?.email ?? '', company: company?.name ?? company?.logoText ?? '',
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Platzhalter füllen. Zeilen, deren Platzhalter alle leer bleiben (z. B. kein Mobiltelefon), entfallen. */
export function renderSignature(html: string, f: SigFields, accountEmail?: string) {
  const map: Record<string, string> = {
    name: f.name, vorname: f.firstName, nachname: f.lastName, position: f.position, berufsbezeichnung: f.position, abteilung: f.department,
    telefon: f.phone, mobil: f.mobile, 'e-mail': accountEmail ?? f.email, email: accountEmail ?? f.email, firma: f.company,
  };
  // Zeilen (<p>, <div>, <tr>, <li> oder Zeilen mit <br>) entfernen, die nur leere Platzhalter enthalten
  const empty = (chunk: string) => {
    const keys = [...chunk.matchAll(/\{([\w-äöüÄÖÜ]+)\}/g)].map((m) => m[1]!.toLowerCase()).filter((k) => k in map);
    return keys.length > 0 && keys.every((k) => !map[k]);
  };
  let s = html.replace(/<(p|div|tr|li)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => (empty(m) ? '' : m));
  s = s.split(/<br\s*\/?>/i).filter((line) => !(empty(line) && !/<\/?(p|div|tr|td|li|table)\b/i.test(line))).join('<br>');
  return s.replace(/\{([\w-äöüÄÖÜ]+)\}/g, (m, k: string) => { const v = map[k.toLowerCase()]; return v === undefined ? m : esc(v); });
}

export const SIG_PLACEHOLDERS = ['Name', 'Vorname', 'Nachname', 'Position', 'Abteilung', 'Telefon', 'Mobil', 'E-Mail', 'Firma'];
