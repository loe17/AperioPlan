import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { colorFor, initials } from '../lib/format';
import { useT } from '../i18n';
import { Icon } from './Icon';
import { useAvatarUrl } from '../lib/avatars';

// ---------------------------------------------------------------- Toasts
interface Toast { id: number; text: string; kind: 'info' | 'error' }
const ToastCtx = createContext<(text: string, kind?: 'info' | 'error') => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastToast = useRef(0);
  const push = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    lastToast.current = Date.now();
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  // Jede Speicherung bekommt eine Rückmeldung – außer die Aktion hat schon selbst eine gezeigt
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ ok: boolean; message?: string; startedAt: number }>).detail;
      setTimeout(() => {
        if (lastToast.current >= d.startedAt) return;
        if (d.ok) push('Gespeichert');
        else push(`Nicht gespeichert: ${d.message ?? 'unbekannter Fehler'}`, 'error');
      }, 80);
    };
    const w = (e: Event) => setTimeout(() => push((e as CustomEvent<string>).detail, 'error'), 120);
    window.addEventListener('aperio:saved', h);
    window.addEventListener('aperio:warning', w);
    return () => { window.removeEventListener('aperio:saved', h); window.removeEventListener('aperio:warning', w); };
  }, [push]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : 'ok'}`} role={t.kind === 'error' ? 'alert' : 'status'}><Icon name={t.kind === 'error' ? 'alert' : 'check-circle'} /> <span>{t.text}</span></div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/** Führt eine Aktion aus und zeigt Fehler als Toast */
export function useAction() {
  const toast = useToast();
  return useCallback(async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
    try {
      const r = await fn();
      if (success) toast(success);
      return r;
    } catch (e) {
      toast((e as Error).message, 'error');
      return undefined;
    }
  }, [toast]);
}

// ---------------------------------------------------------------- Overlays (Stapel für Escape + Fokus-Falle)
const overlayStack: symbol[] = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useOverlayBehavior(onClose: () => void, containerRef: React.RefObject<HTMLElement | null>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const token = Symbol('overlay');
    overlayStack.push(token);
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      const root = containerRef.current;
      if (root && !root.contains(document.activeElement)) {
        const first = root.querySelector<HTMLElement>(FOCUSABLE);
        (first ?? root).focus({ preventScroll: true });
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== token) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key === 'Tab' && containerRef.current) {
        const els = [...containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0]!;
        const last = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      const idx = overlayStack.lastIndexOf(token);
      if (idx >= 0) overlayStack.splice(idx, 1);
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
    };
  }, [containerRef]);
}

export function Modal({ title, onClose, children, footer, size }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'lg' | 'full' }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useOverlayBehavior(onClose, ref);
  return createPortal(
    <>
      <div className="overlay" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className={`modal ${size ?? ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head"><h2 id={titleId} className="grow">{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

/** Detail-Fenster, das von rechts hereingleitet. Klick daneben schließt. */
export function SlideOver({ title, onClose, children, actions, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  useOverlayBehavior(onClose, ref);
  return createPortal(
    <>
      <div className="overlay" onClick={onClose} />
      <aside ref={ref} tabIndex={-1} className={`slideover ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="slideover-head">
          <div id={titleId} className="grow" style={{ minWidth: 0 }}>{title}</div>
          {actions}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>
        <div className="slideover-body">{children}</div>
      </aside>
    </>,
    document.body,
  );
}

export function Confirm({ text, onConfirm, onClose, danger, confirmLabel }: { text: ReactNode; onConfirm: () => void | Promise<void>; onClose: () => void; danger?: boolean; confirmLabel?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t('Bitte bestätigen')} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t('Abbrechen')}</button>
      <button className={`btn ${danger ? 'danger solid' : 'primary'}`} disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } finally { setBusy(false); } }}>
        {confirmLabel ?? t('Ja')}
      </button>
    </>}>
      {text}
    </Modal>
  );
}

export function Dropdown({ trigger, children, align = 'right' }: { trigger: (toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {trigger(() => setOpen((o) => !o))}
      {open && <div className="dropdown" style={align === 'left' ? { left: 0, right: 'auto' } : undefined}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Kleinteile
export function Avatar({ id, name, size }: { id?: string | null; name?: string | null; size?: 'lg' | 'xl' }) {
  const url = useAvatarUrl(id);
  const [broken, setBroken] = useState<string | null>(null);
  if (url && broken !== url) return <img className={`avatar img ${size ?? ''}`} src={url} alt="" title={name ?? ''} onError={() => setBroken(url)} />;
  return <span className={`avatar ${size ?? ''}`} style={{ background: colorFor(id ?? name) }} title={name ?? ''}>{initials(name)}</span>;
}

export function Empty({ icon = 'inbox', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return <div className="empty"><div className="big"><Icon name={icon} size={36} strokeWidth={1.5} /></div><div style={{ fontWeight: 550, color: 'var(--text-2)' }}>{title}</div>{children && <div style={{ marginTop: 8 }}>{children}</div>}</div>;
}

export function Loading() {
  const t = useT();
  return <div className="empty">{t('Wird geladen …')}</div>;
}

export function ErrorBox({ error }: { error: Error | null | undefined }) {
  if (!error) return null;
  return <div className="card" style={{ borderColor: 'var(--red)', color: 'var(--red)' }}>{error.message}</div>;
}

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}{required && <span className="req"> *</span>}</span>
      {children}
      {hint && <div className="hint" style={{ marginTop: 3 }}>{hint}</div>}
    </label>
  );
}

export const STATUS_META: Record<string, { label: string; tone: string }> = {
  todo: { label: 'Zu erledigen', tone: 'amber' },
  in_progress: { label: 'In Arbeit', tone: 'blue' },
  review: { label: 'Prüfung', tone: 'accent' },
  done: { label: 'Fertig', tone: 'green' },
};
export const PRIORITY_META: Record<string, { label: string; tone: string }> = {
  low: { label: 'Niedrig', tone: '' },
  normal: { label: 'Normal', tone: '' },
  high: { label: 'Hoch', tone: 'amber' },
  urgent: { label: 'Dringend', tone: 'red' },
};
export const CAD_STATE_META: Record<string, { label: string; tone: string }> = {
  in_work: { label: 'In Arbeit', tone: 'amber' },
  review: { label: 'Prüfung', tone: 'blue' },
  released: { label: 'Freigegeben', tone: 'green' },
  obsolete: { label: 'Ungültig', tone: 'red' },
};
export const REQUEST_META: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Offen', tone: 'amber' },
  approved: { label: 'Genehmigt', tone: 'green' },
  rejected: { label: 'Abgelehnt', tone: 'red' },
  cancelled: { label: 'Storniert', tone: '' },
};

export function Pill({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={`pill ${tone ?? ''}`}>{children}</span>;
}

export function StatusDot({ status }: { status: string }) {
  return <span className={`status-dot ${STATUS_META[status]?.tone ?? ''}`} />;
}

export function StatusPill({ status, meta = STATUS_META }: { status: string; meta?: Record<string, { label: string; tone: string }> }) {
  const t = useT();
  const m = meta[status] ?? { label: status, tone: '' };
  return <Pill tone={m.tone}>{t(m.label)}</Pill>;
}

export function Tabs<T extends string>({ value, onChange, tabs, extra, menu, onReorder }: {
  value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode }[]; extra?: ReactNode;
  /** Menü eines Reiters (Rechtsklick oder „⋯“ am aktiven Reiter); null = kein Menü */
  menu?: (id: T, close: () => void) => ReactNode | null;
  /** Reiter per Ziehen umsortieren (nur wenn erlaubt) */
  onReorder?: (moved: T, before: T) => void;
}) {
  // Passen nicht alle Reiter in die Breite, wandern die übrigen in ein Menü „Mehr“ – kein Rollbalken.
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(tabs.length);
  const [open, setOpen] = useState(false);
  const [ctx, setCtx] = useState<{ id: T; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<T | null>(null);
  const key = tabs.map((t) => t.id).join('|');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const buttons = [...el.querySelectorAll<HTMLElement>('[data-tab-measure]')];
      const reserve = extra ? 40 : 0;
      const avail = el.clientWidth - 96 - reserve;
      let used = 0; let n = 0;
      for (const b of buttons) { used += b.offsetWidth + 2; if (used > avail && n > 0) break; n++; }
      const total = buttons.reduce((sum, b) => sum + b.offsetWidth + 2, 0);
      setVisible(total <= el.clientWidth - reserve ? buttons.length : n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [key, Boolean(extra)]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = tabs.slice(0, visible);
  const more = tabs.slice(visible);
  const activeHidden = more.find((t) => t.id === value);
  const hasMenu = (id: T) => Boolean(menu && menu(id, () => {}) !== null);
  const openMenu = (id: T, x: number, y: number) => { if (hasMenu(id)) setCtx({ id, x, y }); };
  return (
    <div className="tabs" ref={ref}>
      <div className="tabs-measure" aria-hidden>{tabs.map((tb) => <span key={tb.id} data-tab-measure className={`tab ${menu ? 'with-menu' : ''}`}>{tb.label}</span>)}</div>
      {shown.map((tb) => {
        const active = value === tb.id;
        const showMenuBtn = Boolean(menu && active && hasMenu(tb.id));
        const dragProps = {
          onContextMenu: menu ? (e: React.MouseEvent) => { if (hasMenu(tb.id)) { e.preventDefault(); openMenu(tb.id, e.clientX, e.clientY); } } : undefined,
          draggable: Boolean(onReorder),
          onDragStart: onReorder ? () => setDrag(tb.id) : undefined,
          onDragEnd: () => setDrag(null),
          onDragOver: onReorder ? (e: React.DragEvent) => { if (drag && drag !== tb.id) e.preventDefault(); } : undefined,
          onDrop: onReorder ? (e: React.DragEvent) => { e.preventDefault(); if (drag && drag !== tb.id) onReorder(drag, tb.id); setDrag(null); } : undefined,
        };
        if (showMenuBtn) {
          return (
            <div key={tb.id} className={`tab-group active ${drag === tb.id ? 'dragging' : ''}`} {...dragProps}>
              <button type="button" className="tab active" onClick={() => onChange(tb.id)}>{tb.label}</button>
              <button type="button" className="tab-menu-btn" title="Reiter ausblenden oder entfernen" aria-label="Reiter-Menü"
                onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); openMenu(tb.id, r.left, r.bottom + 4); }}>
                <Icon name="more" size={14} />
              </button>
            </div>
          );
        }
        return (
          <button type="button" key={tb.id} className={`tab ${active ? 'active' : ''} ${drag === tb.id ? 'dragging' : ''}`} onClick={() => onChange(tb.id)} {...dragProps}>
            {tb.label}
          </button>
        );
      })}
      {more.length > 0 && (
        <div className="tabs-more">
          <button className={`tab ${activeHidden ? 'active' : ''}`} onClick={() => setOpen(!open)}>{activeHidden ? activeHidden.label : 'Mehr'} <Icon name="chevron-down" size={14} /></button>
          {open && <>
            <div className="overlay transparent" onClick={() => setOpen(false)} />
            <div className="dropdown-menu">
              {more.map((tb) => <div key={tb.id} className={`item ${value === tb.id ? 'active' : ''}`} onClick={() => { setOpen(false); onChange(tb.id); }}
                onContextMenu={menu ? (e) => { if (hasMenu(tb.id)) { e.preventDefault(); setOpen(false); openMenu(tb.id, e.clientX, e.clientY); } } : undefined}>{tb.label}</div>)}
            </div>
          </>}
        </div>
      )}
      {extra}
      {ctx && menu && <>
        <div className="overlay transparent" onClick={() => setCtx(null)} onContextMenu={(e) => { e.preventDefault(); setCtx(null); }} />
        <div className="dropdown-menu tab-context" style={{ position: 'fixed', left: Math.min(ctx.x, window.innerWidth - 280), top: ctx.y, right: 'auto' }}>{menu(ctx.id, () => setCtx(null))}</div>
      </>}
    </div>
  );
}

export function UserSelect({ users, value, onChange, placeholder = '– niemand –', allowEmpty = true }: {
  users: { id: string; displayName: string }[] | undefined; value: string | null; onChange: (v: string | null) => void; placeholder?: string; allowEmpty?: boolean;
}) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowEmpty && <option value="">{placeholder}</option>}
      {users?.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
    </select>
  );
}

export function Progress({ value }: { value: number }) {
  return <div className="progress"><div style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} /></div>;
}
