import { lazy, Suspense, useEffect, useState } from 'react';
import { TASK_PRIORITIES, TASK_STATUSES } from '@aperio/shared';
import { del, get, invalidate, patch, post, put } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useSession } from '../session';
import { useT } from '../i18n';
import { fmtDateTime, fmtHours } from '../lib/format';
import { Avatar, Confirm, Field, PRIORITY_META, SlideOver, STATUS_META, useAction, UserSelect } from './ui';
import { Icon } from './Icon';
import { MentionInput } from './MentionInput';
import { UserPicker } from './UserPicker';

const TaskRichEditor = lazy(() => import('./TaskRichEditor'));

export interface Task {
  id: string; projectId: string; number: number; title: string; description: string; status: string; priority: string;
  assigneeId: string | null; assigneeName: string | null; teamId: string | null; teamName: string | null;
  startDate: string | null; dueDate: string | null; estimateHours: number | null; milestone: boolean; sort: number;
  commentCount: number; checklistTotal?: number; checklistDone?: number; hoursBooked: number; dependsOn: string[]; watchers?: string[]; columnId?: string | null; createdAt: string; completedAt: string | null;
  projectNumber?: string; projectName?: string;
}

interface ChecklistItem { id: string; taskId: string; title: string; done: boolean; sort: number; createdAt: string }

function DependencyPicker({ tasks, selfId, value, onChange }: { tasks: Task[]; selfId: string; value: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const candidates = tasks.filter((x) => x.id !== selfId && !value.includes(x.id));
  const ql = q.trim().toLowerCase();
  const hits = candidates.filter((x) => !ql || `p${x.number} ${x.title}`.toLowerCase().includes(ql)).slice(0, 12);
  const byId = new Map(tasks.map((x) => [x.id, x]));

  return (
    <div className="user-picker">
      <div className="chips">
        {value.map((id) => {
          const tk = byId.get(id);
          return (
            <span key={id} className="chip" style={{ paddingLeft: 8 }}>
              <span className="mono small muted">P{tk?.number ?? '?'}</span>
              <span>{tk?.title ?? id}</span>
              <button type="button" className="chip-x" aria-label="Abhängigkeit entfernen" onClick={() => onChange(value.filter((x) => x !== id))}>
                <Icon name="x" size={12} />
              </button>
            </span>
          );
        })}
        <input
          value={q}
          placeholder="Aufgabe suchen (Nummer oder Titel) …"
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        />
      </div>
      {open && hits.length > 0 && (
        <div className="mention-list">
          {hits.map((x) => (
            <button type="button" key={x.id} className="item nav-item-btn" onMouseDown={(e) => { e.preventDefault(); onChange([...value, x.id]); setQ(''); }}>
              <span className="mono small muted">P{x.number}</span>
              <span className="grow">{x.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TaskChecklist({ taskId, projectId }: { taskId: string; projectId: string }) {
  const act = useAction();
  const { data: items, reload } = useApi<ChecklistItem[]>(`/tasks/${taskId}/checklist`);
  const [newItem, setNewItem] = useState('');
  const doneCount = items?.filter((i) => i.done).length ?? 0;
  const totalCount = items?.length ?? 0;

  const add = async () => {
    const title = newItem.trim();
    if (!title) return;
    const r = await act(() => post<ChecklistItem>(`/tasks/${taskId}/checklist`, { title }));
    if (r) { setNewItem(''); void reload(); invalidate(`/projects/${projectId}/tasks`); }
  };

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="row" style={{ marginBottom: 6 }}>
        <b className="small"><Icon name="check-square" /> Checkliste / Unteraufgaben</b>
        {totalCount > 0 && <span className="small muted">{doneCount} / {totalCount} erledigt</span>}
      </div>
      {totalCount > 0 && (
        <div className="task-checklist">
          {items!.map((it) => (
            <div key={it.id} className={`task-check-item ${it.done ? 'done' : ''}`}>
              <input type="checkbox" checked={it.done} onChange={async (e) => {
                await act(() => patch(`/tasks/checklist/${it.id}`, { done: e.target.checked }));
                void reload(); invalidate(`/projects/${projectId}/tasks`);
              }} />
              <span className="grow task-check-title">{it.title}</span>
              <button type="button" className="btn ghost sm" title="Entfernen" aria-label="Punkt entfernen" onClick={async () => {
                await act(() => del(`/tasks/checklist/${it.id}`));
                void reload(); invalidate(`/projects/${projectId}/tasks`);
              }}><Icon name="x" size={13} /></button>
            </div>
          ))}
        </div>
      )}
      <form className="row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Neuer Checklistenpunkt …" />
        <button type="submit" className="btn sm" disabled={!newItem.trim()}><Icon name="plus" /> Hinzufügen</button>
      </form>
    </div>
  );
}

export function Comments({ type, id, preferred = [] }: { type: 'task' | 'cad_item' | 'pcb_board' | 'board_post' | 'kvp' | 'kb_article'; id: string; preferred?: string[] }) {
  const t = useT();
  const { users } = useSession();
  const [notifyIds, setNotifyIds] = useState<string[]>([]);
  const [showNotify, setShowNotify] = useState(false);
  const { data, reload } = useApi<{ id: string; body: string; userId: string; userName: string; createdAt: string }[]>(`/comments/${type}/${id}`);
  const [text, setText] = useState('');
  const act = useAction();
  const send = async () => {
    if (!text.trim()) return;
    const r = await act(() => post(`/comments/${type}/${id}`, { body: text, notify: notifyIds }), notifyIds.length ? 'Kommentar gesendet und Personen benachrichtigt' : 'Kommentar gesendet');
    if (r) { setText(''); setNotifyIds([]); setShowNotify(false); reload(); }
  };
  return (
    <div>
      <h3 style={{ margin: '18px 0 10px' }}><Icon name="chat" /> {t('Kommentare')}</h3>
      {data?.map((c) => (
        <div key={c.id} className="msg">
          <Avatar id={c.userId} name={c.userName} />
          <div className="grow"><div className="who">{c.userName}<span className="when">{fmtDateTime(c.createdAt)}</span></div><div className="body">{c.body}</div></div>
        </div>
      ))}
      <div className="row" style={{ marginTop: 8, alignItems: 'flex-end' }}>
        <MentionInput value={text} onChange={setText} users={users} placeholder={t('Kommentar schreiben …') + ' (@ erwähnt Kollegen)'} style={{ minHeight: 50 }} onSubmit={send} />
        <button type="button" className="btn primary" disabled={!text.trim()} onClick={send}>Senden</button>
      </div>
      <div style={{ marginTop: 6 }}>
        {showNotify
          ? <UserPicker users={users} value={notifyIds} onChange={setNotifyIds} preferred={preferred} placeholder="Wer soll diesen Kommentar sicher bekommen?" />
          : <button type="button" className="btn ghost sm" onClick={() => setShowNotify(true)}><Icon name="bell" /> Personen benachrichtigen</button>}
      </div>
    </div>
  );
}

export function TaskPanel({ taskId, onClose, allTasks }: { taskId: string; onClose: () => void; allTasks?: Task[] }) {
  const t = useT();
  const { users, teams } = useSession();
  const act = useAction();
  const { data: task, setData } = useApi<Task>(`/tasks/${taskId}`);
  const { data: clock } = useApi<{ running: { taskId: string | null } | null }>('/time/current');
  const { data: project } = useApi<{ members: { userId: string }[] }>(task ? `/projects/${task.projectId}` : null);
  const memberIds = project?.members.map((m) => m.userId) ?? [];
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [estimateInput, setEstimateInput] = useState('');
  const { data: history } = useApi<any[]>(task ? `/audit?projectId=${task.projectId}&entityType=task&entityId=${taskId}&limit=20` : null);

  useEffect(() => {
    if (task) {
      setDraftTitle(task.title);
      setEstimateInput(task.estimateHours == null ? '' : String(task.estimateHours));
    }
  }, [task?.id, task?.title, task?.estimateHours]);

  if (!task) return <SlideOver title="…" onClose={onClose}><div className="muted">{t('Wird geladen …')}</div></SlideOver>;

  const save = async (changes: Partial<Task>) => {
    const r = await act(() => patch<Task>(`/tasks/${task.id}`, changes));
    if (r) { setData({ ...task, ...r }); invalidate(`/projects/${task.projectId}/tasks`); invalidate('/tasks/mine'); }
  };

  return (
    <SlideOver onClose={onClose}
      title={<div className="row"><span className="mono muted">P{task.number}</span><span className="pill">{task.projectNumber}</span></div>}
      actions={<>
        {clock?.running?.taskId === task.id
          ? <button type="button" className="btn sm" title="Stempeluhr läuft auf dieser Aufgabe" onClick={() => act(() => post('/time/clock-out').then(() => invalidate('/time')), 'Ausgestempelt')}><Icon name="square" /> {t('Ausstempeln')}</button>
          : <button type="button" className="btn sm" title="Zeit auf diese Aufgabe stempeln" onClick={() => act(() => post('/time/clock-in', { projectId: task.projectId, taskId: task.id }).then(() => invalidate('/time')), 'Stempeluhr läuft auf dieser Aufgabe')}><Icon name="timer" /> {clock?.running ? 'Auf diese Aufgabe wechseln' : t('Einstempeln')}</button>}
        <button type="button" className="btn sm danger" onClick={() => setConfirmDelete(true)}>{t('Löschen')}</button>
      </>}>
      <input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} onBlur={() => draftTitle.trim() && draftTitle !== task.title && save({ title: draftTitle.trim() })}
        aria-label={t('Titel')} style={{ fontSize: 20, fontWeight: 650, border: 'none', padding: '4px 0', boxShadow: 'none' }} />
      <div className="grid2" style={{ marginTop: 12 }}>
        <Field label={t('Status')}>
          <select value={task.status} onChange={(e) => save({ status: e.target.value })}>
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{t(STATUS_META[s]!.label)}</option>)}
          </select>
        </Field>
        <Field label={t('Priorität')}>
          <select value={task.priority} onChange={(e) => save({ priority: e.target.value })}>
            {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{t(PRIORITY_META[p]!.label)}</option>)}
          </select>
        </Field>
        <Field label={t('Bearbeiter')}><UserSelect users={users} value={task.assigneeId} onChange={(v) => save({ assigneeId: v })} /></Field>
        <Field label={t('Abteilung')}>
          <select value={task.teamId ?? ''} onChange={(e) => save({ teamId: e.target.value || null })}>
            <option value="">–</option>{teams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
          </select>
        </Field>
        <Field label={t('Start')}><input type="date" value={task.startDate ?? ''} onChange={(e) => save({ startDate: e.target.value || null })} /></Field>
        <Field label={t('Fällig')}><input type="date" value={task.dueDate ?? ''} onChange={(e) => save({ dueDate: e.target.value || null })} /></Field>
        <Field label="Geschätzter Aufwand (Std.)">
          <input type="number" min={0} step={0.5} value={estimateInput} onChange={(e) => setEstimateInput(e.target.value)}
            onBlur={() => {
              const next = estimateInput.trim() === '' ? null : Number(estimateInput);
              if (next !== task.estimateHours && (next === null || !Number.isNaN(next))) void save({ estimateHours: next });
            }} />
        </Field>
        <Field label="Gebucht"><div style={{ padding: '6px 0' }}><Icon name="timer" /> {fmtHours(task.hoursBooked)}{task.estimateHours ? ` von ${fmtHours(task.estimateHours)}` : ''}</div></Field>
      </div>
      <label className="row small" style={{ marginBottom: 12 }}><input type="checkbox" checked={task.milestone} onChange={(e) => save({ milestone: e.target.checked })} /> Meilenstein</label>
      <div className="field" style={{ marginBottom: 14 }}>
        <span style={{ display: 'block', fontSize: 12, fontWeight: 550, color: 'var(--text-2)', marginBottom: 4 }}>{t('Beschreibung')}</span>
        <Suspense fallback={<textarea rows={4} value={task.description} readOnly />}>
          <TaskRichEditor key={task.id} value={task.description} onSave={(description) => void save({ description })} />
        </Suspense>
      </div>
      <TaskChecklist taskId={task.id} projectId={task.projectId} />
      {allTasks && (
        <div className="field" style={{ marginBottom: 12 }}>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 550, color: 'var(--text-2)', marginBottom: 4 }}>Abhängig von (blockiert durch)</span>
          <DependencyPicker tasks={allTasks} selfId={task.id} value={task.dependsOn} onChange={async (ids) => {
            const r = await act(() => put<Task>(`/tasks/${task.id}/dependencies`, { dependsOn: ids }));
            if (r) { setData({ ...task, ...r }); invalidate(`/projects/${task.projectId}/tasks`); }
          }} />
        </div>
      )}
      <Field label="Benachrichtigen bei Änderungen und Kommentaren" hint="Diese Personen erhalten jede Statusänderung und jeden Kommentar dieser Aufgabe.">
        <UserPicker users={users} value={task.watchers ?? []} preferred={memberIds} onChange={async (ids) => {
          const r = await act(() => put<Task>(`/tasks/${task.id}/watchers`, { userIds: ids }));
          if (r) setData({ ...task, ...r });
        }} />
      </Field>
      <Comments type="task" id={task.id} preferred={memberIds} />
      {history && history.length > 0 && (
        <div>
          <h3 style={{ margin: '18px 0 8px' }}><Icon name="history" /> Verlauf</h3>
          {history.map((h) => <div key={h.id} className="small muted">{fmtDateTime(h.at)} · {h.userName}: {h.summary}</div>)}
        </div>
      )}
      {confirmDelete && <Confirm danger text={`Aufgabe „${task.title}“ wirklich löschen?`} onClose={() => setConfirmDelete(false)}
        onConfirm={async () => { await del(`/tasks/${task.id}`); invalidate(`/projects/${task.projectId}/tasks`); onClose(); }} />}
    </SlideOver>
  );
}

/** Schnell-Dialog zum Anlegen einer Aufgabe */
export async function quickCreateTask(projectId: string, data: Partial<Task>) {
  const r = await post<Task>(`/projects/${projectId}/tasks`, data);
  invalidate(`/projects/${projectId}/tasks`);
  return r;
}

export const loadTask = (id: string) => get<Task>(`/tasks/${id}`);
