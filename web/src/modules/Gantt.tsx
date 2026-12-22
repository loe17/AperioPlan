import { useEffect, useMemo, useRef, useState } from 'react';
import { patch, invalidate } from '../lib/api';
import { isoWeekUtc } from '../lib/format';
import { useAction, Empty } from '../components/ui';
import type { Task } from '../components/TaskPanel';
import { Icon } from '../components/Icon';

const DAY = 86_400_000;
const ROW = 34;
const LABEL = 260;

/** Parst YYYY-MM-DD als exakten UTC-Mitternacht-Zeitstempel (frei von Sommerzeit-Sprüngen). */
export function parseUtcDate(s: string): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

/** Formatiert einen UTC-Mitternacht-Zeitstempel wieder exakt als YYYY-MM-DD. */
export function formatUtcDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

/** Berechnet Wochenköpfe (Montag, KW + TT.MM.) in UTC-Tagen ohne Sommerzeit-Versatz. */
export function buildGanttWeeks(fromUtc: number, days: number, zoom: number): { x: number; week: number; label: string }[] {
  const weeks: { x: number; week: number; label: string }[] = [];
  for (let d = 0; d < days; d += 7) {
    const ms = fromUtc + d * DAY;
    const dt = new Date(ms);
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const week = isoWeekUtc(ms);
    weeks.push({ x: d * zoom, week, label: `KW ${week} · ${dd}.${mm}.` });
  }
  return weeks;
}

/** Gantt-Diagramm mit Meilensteinen und Abhängigkeiten. Balken per Maus oder Touch verschieben bzw. am Ende verlängern. */
export function Gantt({ projectId, tasks, onOpen, canEdit }: { projectId: string; tasks: Task[]; onOpen: (id: string) => void; canEdit: boolean }) {
  const act = useAction();
  const [zoom, setZoom] = useState(24);
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'end'; startX: number; deltaDays: number } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => { dragCleanupRef.current?.(); }, []);

  const planned = useMemo(
    () => tasks.filter((t) => t.startDate || t.dueDate).sort((a, b) => (a.startDate ?? a.dueDate!).localeCompare(b.startDate ?? b.dueDate!)),
    [tasks],
  );
  const unplanned = useMemo(() => tasks.filter((t) => !t.startDate && !t.dueDate), [tasks]);

  const todayUtc = useMemo(() => {
    const n = new Date();
    return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
  }, []);

  const { from, days } = useMemo(() => {
    let min = todayUtc - 7 * DAY;
    let max = todayUtc + 30 * DAY;
    for (const t of planned) {
      const s = parseUtcDate(t.startDate ?? t.dueDate!);
      const e = parseUtcDate(t.dueDate ?? t.startDate!);
      min = Math.min(min, s - 3 * DAY);
      max = Math.max(max, e + 7 * DAY);
    }
    const wd = (new Date(min).getUTCDay() + 6) % 7; // Montag in UTC
    const fromUtc = min - wd * DAY;
    return { from: fromUtc, days: Math.max(14, Math.ceil((max - fromUtc) / DAY)) };
  }, [planned, todayUtc]);

  const xOf = (ms: number) => ((ms - from) / DAY) * zoom;
  const todayX = xOf(todayUtc);
  const bars = planned.map((t, i) => {
    let s = parseUtcDate(t.startDate ?? t.dueDate!);
    let e = parseUtcDate(t.dueDate ?? t.startDate!);
    if (drag?.id === t.id) {
      if (drag.mode === 'move') { s += drag.deltaDays * DAY; e += drag.deltaDays * DAY; }
      else e = Math.max(s, e + drag.deltaDays * DAY);
    }
    return { t, i, x: xOf(s), w: Math.max(zoom, xOf(e + DAY) - xOf(s)), y: i * ROW + 36 };
  });
  const byId = new Map(bars.map((b) => [b.t.id, b]));

  const onDown = (e: React.PointerEvent, id: string, mode: 'move' | 'end') => {
    if (!canEdit) { onOpen(id); return; }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation(); e.preventDefault();
    dragCleanupRef.current?.();
    const startX = e.clientX;
    let moved = false;
    setDrag({ id, mode, startX, deltaDays: 0 });
    const move = (ev: PointerEvent) => {
      const dd = Math.round((ev.clientX - startX) / zoom);
      if (dd !== 0) moved = true;
      setDrag((d) => (d ? { ...d, deltaDays: dd } : d));
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      dragCleanupRef.current = null;
    };
    const up = async () => {
      cleanup();
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      if (!moved || d.deltaDays === 0) { if (!moved) onOpen(id); return; }
      const t = tasks.find((x) => x.id === id);
      if (!t) return;
      const s = parseUtcDate(t.startDate ?? t.dueDate!);
      const en = parseUtcDate(t.dueDate ?? t.startDate!);
      const body = d.mode === 'move'
        ? { startDate: formatUtcDate(s + d.deltaDays * DAY), dueDate: formatUtcDate(en + d.deltaDays * DAY) }
        : { startDate: t.startDate ?? formatUtcDate(s), dueDate: formatUtcDate(Math.max(s, en + d.deltaDays * DAY)) };
      await act(() => patch(`/tasks/${id}`, body));
      invalidate(`/projects/${projectId}/tasks`);
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const fitProject = () => {
    const avail = (wrapRef.current?.clientWidth ?? 1100) - LABEL - 24;
    if (avail > 100) setZoom(Math.max(6, Math.min(60, Math.floor(avail / Math.max(14, days)))));
  };

  if (!planned.length) return <Empty icon="chart" title="Noch keine terminierten Aufgaben">Tragen Sie bei Aufgaben Start- und Fälligkeitsdatum ein, dann erscheinen sie hier als Zeitbalken.</Empty>;

  const width = days * zoom;
  const height = planned.length * ROW + 36;
  const weeks = buildGanttWeeks(from, days, zoom);

  return (
    <>
      <div className="toolbar">
        <span className="muted small">Ansicht</span>
        <button type="button" className={`btn sm ${zoom >= 36 ? 'primary' : ''}`} onClick={() => setZoom(42)}>Tag</button>
        <button type="button" className={`btn sm ${zoom >= 16 && zoom < 36 ? 'primary' : ''}`} onClick={() => setZoom(24)}>Woche</button>
        <button type="button" className={`btn sm ${zoom < 16 ? 'primary' : ''}`} onClick={() => setZoom(10)}>Monat</button>
        <button type="button" className="btn sm" onClick={fitProject}>Auf Projekt einpassen</button>
        <button type="button" className="btn sm" title="Verkleinern" onClick={() => setZoom((z) => Math.max(6, z - 6))}>−</button>
        <button type="button" className="btn sm" title="Vergrößern" onClick={() => setZoom((z) => Math.min(60, z + 6))}>＋</button>
        <span className="muted small"><Icon name="milestone" /> Meilenstein · Pfeile zeigen Abhängigkeiten · Balken ziehen zum Verschieben, rechte Kante zum Verlängern</span>
      </div>
      <div className="gantt" ref={wrapRef} style={{ maxHeight: 'calc(100vh - 260px)' }}>
        <div style={{ display: 'flex', minWidth: LABEL + width }}>
          <div style={{ width: LABEL, flex: 'none', position: 'sticky', left: 0, zIndex: 4, background: 'var(--card)' }}>
            <div className="gantt-label gantt-head" style={{ height: 36 }}>Aufgabe</div>
            {planned.map((t) => (
              <div key={t.id} className="gantt-label" style={{ height: ROW, cursor: 'pointer' }} onClick={() => onOpen(t.id)}>
                <span className="mono muted small">P{t.number}</span> {t.title}
              </div>
            ))}
          </div>
          <div style={{ position: 'relative', width, height }}>
            <div className="gantt-head" style={{ position: 'sticky', top: 0, height: 36, display: 'flex' }}>
              {weeks.map((w) => <div key={w.x} style={{ position: 'absolute', left: w.x, top: 0, height: 36, borderLeft: '1px solid var(--line)', paddingLeft: 4, lineHeight: '36px', whiteSpace: 'nowrap' }}>{w.label}</div>)}
            </div>
            {Array.from({ length: days }, (_, d) => {
              const wd = new Date(from + d * DAY).getUTCDay();
              return wd === 0 || wd === 6 ? <div key={d} style={{ position: 'absolute', left: d * zoom, top: 36, width: zoom, height: height - 36, background: 'var(--bg-soft)' }} /> : null;
            })}
            {planned.map((_, i) => <div key={i} style={{ position: 'absolute', left: 0, right: 0, top: 36 + (i + 1) * ROW - 1, borderTop: '1px solid var(--line)' }} />)}
            <div style={{ position: 'absolute', left: todayX, top: 0, bottom: 0, borderLeft: '2px solid var(--red)', opacity: 0.6 }} title="Heute" />
            <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
              <defs><marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--text-3)" /></marker></defs>
              {bars.flatMap((b) => b.t.dependsOn.map((depId) => {
                const d = byId.get(depId);
                if (!d) return null;
                const x1 = d.x + d.w, y1 = d.y + ROW / 2, x2 = b.x, y2 = b.y + ROW / 2;
                const mid = Math.max(x1 + 8, Math.min(x2 - 8, (x1 + x2) / 2));
                const late = x2 < x1;
                return <path key={`${depId}-${b.t.id}`} d={`M${x1},${y1} H${mid} V${y2} H${x2 - 2}`} fill="none" stroke={late ? 'var(--red)' : 'var(--text-3)'} strokeWidth="1.3" markerEnd="url(#arr)" />;
              }))}
            </svg>
            {bars.map((b) => {
              const late = b.t.status !== 'done' && b.t.dueDate && parseUtcDate(b.t.dueDate) < todayUtc;
              if (b.t.milestone) {
                return <div key={b.t.id} className="gantt-milestone" title={b.t.title} style={{ left: b.x + b.w - 7 - zoom / 2, top: b.y + ROW / 2 - 7, cursor: canEdit ? 'grab' : 'pointer', touchAction: 'none' }} onPointerDown={(e) => onDown(e, b.t.id, 'move')} />;
              }
              return (
                <div key={b.t.id} className={`gantt-bar ${b.t.status === 'done' ? 'done' : late ? 'late' : ''}`} title={`${b.t.title}\n${b.t.startDate ?? ''} – ${b.t.dueDate ?? ''}`}
                  style={{ left: b.x, top: b.y + 7, width: b.w, touchAction: 'none' }} onPointerDown={(e) => onDown(e, b.t.id, 'move')}>
                  {b.t.title}
                  {canEdit && <span onPointerDown={(e) => onDown(e, b.t.id, 'end')} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 10, cursor: 'ew-resize', touchAction: 'none' }} />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {unplanned.length > 0 && <div className="small muted" style={{ marginTop: 10 }}>Ohne Termin: {unplanned.map((t) => <button type="button" key={t.id} className="link" onClick={() => onOpen(t.id)} style={{ marginRight: 10 }}>P{t.number} {t.title}</button>)}</div>}
    </>
  );
}
