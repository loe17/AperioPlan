import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { APPS } from '@aperio/shared';
import { get } from '../lib/api';
import { useT } from '../i18n';
import { useCan, useSession } from '../session';
import { CAD_STATE_META } from './ui';
import { EntityIcon } from './Icon';

interface Item { group: string; icon: string; label: string; meta?: string; go: () => void }

const CAD_TYPE_LABEL: Record<string, string> = { part: 'Teil', assembly: 'Baugruppe', drawing: 'Zeichnung' };
const NAV_ROUTE: Record<string, string> = { calendar: '/calendar/team', resources: '/calendar/resources' };

/** Globale Blitzsuche (Strg + K / ⌘K) – durchsucht alle freigeschalteten Anwendungen und Daten */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const t = useT();
  const nav = useNavigate();
  const can = useCan();
  const { me, setTheme } = useSession();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any>(null);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return; }
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      get(`/search?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal }).then(setResults).catch(() => {});
    }, 120);
    return () => { clearTimeout(id); ctrl.abort(); };
  }, [q]);

  const go = (path: string) => () => { onClose(); nav(path); };

  const items: Item[] = useMemo(() => {
    const out: Item[] = [];
    const isGuest = me?.role === 'guest';
    const actions: Item[] = [
      ...(!isGuest ? [{ group: 'Aktionen', icon: 'rocket', label: t('Neues Projekt'), go: go('/projects?new=1') }] : []),
      ...(can('absences') ? [{ group: 'Aktionen', icon: 'palm', label: t('Urlaub beantragen'), go: go('/absences?new=1') }] : []),
      ...(can('kvp') ? [{ group: 'Aktionen', icon: 'lightbulb', label: t('Neue Idee'), go: go('/kvp?new=1') }] : []),
      { group: 'Aktionen', icon: 'settings', label: t('Einstellungen'), go: go('/settings') },
      ...(!isGuest ? [{ group: 'Aktionen', icon: 'puzzle', label: t('App-Store'), go: go('/apps') }] : []),
      { group: 'Aktionen', icon: 'moon', label: t('Dunkelmodus'), go: () => { setTheme('dark'); onClose(); } },
      { group: 'Aktionen', icon: 'sun', label: t('Hellmodus'), go: () => { setTheme('light'); onClose(); } },
    ];
    const appNavs: Item[] = APPS
      .filter((a) => a.route && (isGuest ? a.id === 'cad' : can(a.id)) && (a.id !== 'payroll' || me?.payrollManager))
      .map((a) => ({ group: 'Anwendungen', icon: a.icon, label: t(a.name), meta: a.category, go: go(NAV_ROUTE[a.id] ?? a.route!) }));

    const ql = q.trim().toLowerCase();
    const match = (it: Item) => !ql || it.label.toLowerCase().includes(ql) || (it.meta?.toLowerCase().includes(ql) ?? false);
    out.push(...actions.filter(match));
    out.push(...(ql ? appNavs.filter(match) : appNavs.slice(0, 12)));

    if (results) {
      for (const p of results.projects ?? []) out.push({ group: 'Projekte', icon: p.icon, label: `${p.number} ${p.name}`, go: go(`/projects/${p.id}`) });
      for (const tk of results.tasks ?? []) out.push({ group: 'Aufgaben', icon: 'check-circle', label: `P${tk.number} ${tk.title}`, meta: tk.projectNumber, go: go(`/projects/${tk.projectId}?task=${tk.id}`) });
      for (const c of results.cad ?? []) {
        const typeLbl = CAD_TYPE_LABEL[c.type] ?? c.type;
        const stLbl = CAD_STATE_META[c.state]?.label;
        out.push({
          group: 'Baugruppen & Teile',
          icon: c.type === 'assembly' ? 'assembly' : c.type === 'drawing' ? 'drawing' : 'part',
          label: `${c.baseNumber}-${String(c.revision).padStart(2, '0')} ${c.designation}`,
          meta: stLbl ? `${typeLbl} · ${stLbl}` : typeLbl,
          go: go(`/cad?item=${c.id}`),
        });
      }
      for (const f of results.files ?? []) out.push({ group: 'Dateien', icon: 'file', label: f.name, meta: f.path.split('/').slice(-2, -1)[0], go: go(`/projects/${f.projectId}?tab=files&path=${encodeURIComponent(f.path.split('/').slice(0, -1).join('/'))}`) });
      for (const a of results.crm ?? []) out.push({ group: 'Kunden & Lieferanten', icon: 'building', label: `${a.number} ${a.name}`, meta: a.city || undefined, go: go(`/crm/${a.id}`) });
      for (const inv of results.invoices ?? []) out.push({ group: 'Rechnungen', icon: 'file-text', label: `${inv.number ?? 'Entwurf'} ${inv.title || inv.accountName}`, meta: inv.accountName, go: go('/finance') });
      for (const art of results.articles ?? []) out.push({ group: 'Lagerartikel', icon: 'box', label: `${art.number} ${art.name}`, meta: art.category || undefined, go: go(`/warehouse/article/${art.id}`) });
      for (const po of results.orders ?? []) out.push({ group: 'Bestellungen', icon: 'truck', label: `${po.number}${po.supplierName ? ` · ${po.supplierName}` : ''}`, meta: po.note || undefined, go: go('/purchasing') });
      for (const mo of results.mfg ?? []) out.push({ group: 'Fertigungsaufträge', icon: 'factory', label: `${mo.number} ${mo.title}`, meta: mo.status, go: go('/manufacturing') });
      for (const tk of results.tickets ?? []) out.push({ group: 'Kundenanfragen', icon: 'headset', label: `${tk.number} ${tk.subject}`, meta: tk.status, go: go('/helpdesk') });
      for (const m of results.mindmaps ?? []) out.push({ group: 'Mindmaps', icon: 'dependency', label: m.title, go: go(`/mindmaps/${m.id}`) });
      for (const em of results.mails ?? []) out.push({ group: 'E-Mails', icon: 'mail', label: em.subject || '(kein Betreff)', meta: em.fromAddr, go: go('/mail') });
      for (const u of results.users ?? []) out.push({ group: 'Mitarbeiter', icon: 'user', label: u.displayName, meta: u.email ?? u.username, go: go(`/chat?user=${u.id}`) });
      for (const k of results.kvp ?? []) out.push({ group: 'KVP-Ideen', icon: 'lightbulb', label: `#${k.number} ${k.title}`, go: go(`/kvp?idea=${k.id}`) });
      for (const k of results.knowledge ?? []) out.push({ group: 'Wissen', icon: k.icon || 'lightbulb', label: k.title || 'Ohne Titel', go: go(`/knowledge/${k.id}`) });
    }
    return out;
  }, [results, q, me?.role, me?.payrollManager]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setSel(0); }, [items.length, q]);
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('.palette-item.sel');
    active?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, Math.max(0, items.length - 1))); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); items[sel]?.go(); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  let lastGroup = '';
  return createPortal(
    <>
      <div className="overlay" onClick={onClose} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Blitzsuche">
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
          placeholder="App, Projekt, Aufgabe, Kunde, Artikel, Ticket oder Mitarbeiter suchen …" />
        <div className="palette-list" ref={listRef} role="listbox">
          {items.length === 0 && <div className="muted" style={{ padding: 14 }}>Keine Treffer</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? <div className="palette-group">{t(it.group)}</div> : null;
            lastGroup = it.group;
            return (
              <div key={`${it.group}-${i}`}>
                {head}
                <button type="button" role="option" aria-selected={i === sel} className={`palette-item nav-item-btn ${i === sel ? 'sel' : ''}`}
                  onMouseEnter={() => setSel(i)} onClick={it.go}>
                  <EntityIcon value={it.icon} /><span>{it.label}</span>{it.meta && <span className="meta">{it.meta}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <div className="row small muted" style={{ padding: '6px 14px', borderTop: '1px solid var(--line)' }}>
          <span><kbd>↑</kbd> <kbd>↓</kbd> auswählen</span><span><kbd>Enter</kbd> öffnen</span><span><kbd>Esc</kbd> schließen</span>
        </div>
      </div>
    </>,
    document.body,
  );
}
