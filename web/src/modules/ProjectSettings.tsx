import { useState } from 'react';
import { PROJECT_TAB_INFO, PROJECT_TABS, isLegacyModule } from '@aperio/shared';
import { patch, post, put, invalidate } from '../lib/api';
import { useApi } from '../lib/hooks';
import { fmtBytes } from '../lib/format';
import { useSession, useModuleOk } from '../session';
import { CustomerPicker } from './CrmShared';
import { Avatar, Confirm, Field, Pill, useAction } from '../components/ui';
import { EntityIcon, Icon, IconPicker } from '../components/Icon';

/** Name und Symbol jedes Projekt-Reiters (Werkzeuge und Apps) */
export const MODULE_LABELS: Record<string, { label: string; icon: string; hint?: string }> = { ...PROJECT_TAB_INFO, invoices: { label: 'Rechnungen', icon: 'euro' } };

export const STATUS_OPTIONS = [
  ['planned', 'Geplant'], ['active', 'Aktiv'], ['paused', 'Pausiert'], ['done', 'Abgeschlossen'], ['archived', 'Archiviert'],
] as const;

export function ProjectSettings({ project }: { project: any }) {
  const moduleOk = useModuleOk();
  const { teams, users } = useSession();
  const act = useAction();
  const [p, setP] = useState({ ...project });
  const [members, setMembers] = useState<{ userId: string; role: string }[]>(project.members.map((m: any) => ({ userId: m.userId, role: m.role })));
  const [addUser, setAddUser] = useState('');
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setP({ ...p, [k]: e.target.value });
  const mods: string[] = p.modules;
  const moveMod = (m: string, dir: -1 | 1) => {
    const i = mods.indexOf(m);
    const j = i + dir;
    if (j < 0 || j >= mods.length) return;
    const n = [...mods];
    [n[i], n[j]] = [n[j]!, n[i]!];
    setP({ ...p, modules: n });
  };

  return (
    <div style={{ maxWidth: 820 }}>
      <h2 style={{ marginBottom: 14 }}>Allgemein</h2>
      <div className="grid2">
        <Field label="Name" required><input value={p.name} onChange={set('name')} /></Field>
        <Field label="Symbol"><IconPicker value={p.icon} onChange={(icon) => setP({ ...p, icon })} /></Field>
        <Field label="Status" hint="Abgeschlossen oder Archiviert: danach nur noch lesbar"><select value={p.status} onChange={set('status')}>{STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Team / Abteilung"><select value={p.teamId ?? ''} onChange={set('teamId')}><option value="">–</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Sichtbarkeit">
          <select value={p.visibility} onChange={set('visibility')}>
            <option value="company">Ganze Firma</option><option value="team">Nur Team</option><option value="members">Nur Projektmitglieder</option>
          </select>
        </Field>
        {p.visibility === 'company' && (
          <Field label="Bearbeitungsrecht (Ganze Firma)" hint="Deaktiviert = Kollegen außerhalb der Mitgliederliste können nur lesen.">
            <label className="row" style={{ paddingTop: 6 }}>
              <input type="checkbox" checked={p.allowCompanyEdit !== false} onChange={(e) => setP({ ...p, allowCompanyEdit: e.target.checked })} />
              Alle Mitarbeiter dürfen bearbeiten
            </label>
          </Field>
        )}
        <Field label="Kunde" hint="aus dem CRM">{p.customerId || !p.customer ? <CustomerPicker value={p.customerId ? { id: p.customerId, name: p.customer, number: p.customerNumber } : null}
          onChange={(c) => setP({ ...p, customerId: c?.id ?? null, customer: c?.name ?? '', customerNumber: c?.number, customerContactId: null })} />
          : <div className="row"><input value={p.customer} onChange={set('customer')} /><span className="small muted">noch nicht im CRM</span></div>}</Field>
        <Field label="Budget Einkauf (€)" hint="für die Übersicht im Einkauf"><input type="number" min={0} value={p.budget ?? ''} onChange={(e) => setP({ ...p, budget: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
        <AiProviderField value={p.aiProviderId ?? ''} onChange={(aiProviderId) => setP({ ...p, aiProviderId })} />
        <Field label="Start"><input type="date" value={p.startDate ?? ''} onChange={set('startDate')} /></Field>
        <Field label="Ende"><input type="date" value={p.dueDate ?? ''} onChange={set('dueDate')} /></Field>
      </div>
      <Field label="Beschreibung"><textarea value={p.description} onChange={set('description')} /></Field>

      <h2 style={{ margin: '20px 0 4px' }}>Reiter in diesem Projekt</h2>
      <p className="hint" style={{ marginTop: 0 }}>Werkzeuge und installierte Apps. Jede App zeigt im Projekt nur ihre Einträge zu diesem Projekt; die Gesamtübersicht über alle Projekte bleibt links unter „Werkzeuge“.</p>
      <ModuleChooser value={mods} onChange={(modules) => setP({ ...p, modules })} onMove={moveMod} moduleOk={moduleOk} />
      <div className="spacer" />
      <button className="btn primary" onClick={async () => {
        await act(() => patch(`/projects/${project.id}`, {
          name: p.name, icon: p.icon, status: p.status, teamId: p.teamId || null, visibility: p.visibility, allowCompanyEdit: p.allowCompanyEdit !== false, ...(p.customerId !== project.customerId ? { customerId: p.customerId ?? null } : p.customerId ? {} : { customer: p.customer }),
          startDate: p.startDate || null, dueDate: p.dueDate || null, description: p.description, modules: p.modules, budget: p.budget ?? null, aiProviderId: p.aiProviderId || null,
        }), 'Projekt gespeichert');
        invalidate('/projects');
      }}>Speichern</button>

      <StorageBox project={project} />

      <h2 style={{ margin: '28px 0 10px' }}>Mitglieder</h2>
      <div className="table-wrap"><table className="table"><tbody>
        {members.map((m) => {
          const u = users.find((x) => x.id === m.userId);
          return (
            <tr key={m.userId}>
              <td><span className="row" style={{ gap: 6 }}><Avatar id={m.userId} name={u?.displayName} />{u?.displayName ?? m.userId}</span></td>
              <td style={{ width: 200 }}>
                <select value={m.role} onChange={(e) => setMembers(members.map((x) => (x.userId === m.userId ? { ...x, role: e.target.value } : x)))}>
                  <option value="owner">Verantwortlich</option><option value="member">Mitarbeit</option><option value="viewer">Nur lesen</option>
                </select>
              </td>
              <td style={{ width: 60 }}><button className="btn ghost sm" onClick={() => setMembers(members.filter((x) => x.userId !== m.userId))}><Icon name="x" /></button></td>
            </tr>
          );
        })}
      </tbody></table></div>
      <div className="row" style={{ marginTop: 10 }}>
        <select value={addUser} onChange={(e) => setAddUser(e.target.value)} style={{ maxWidth: 300 }}>
          <option value="">Mitarbeiter hinzufügen …</option>
          {users.filter((u) => !members.some((m) => m.userId === u.id)).map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
        </select>
        <button className="btn" disabled={!addUser} onClick={() => { setMembers([...members, { userId: addUser, role: 'member' }]); setAddUser(''); }}>Hinzufügen</button>
        <button className="btn primary right" onClick={async () => { await act(() => put(`/projects/${project.id}/members`, { members }), 'Mitglieder gespeichert'); invalidate(`/projects/${project.id}`); }}>Mitglieder speichern</button>
      </div>
      <p className="hint">Externe Partner (Kunden, Lieferanten) erhalten Zugang über Gastlinks im Bereich „Dateien“.</p>
    </div>
  );
}

/** KI-Anbieter für dieses Projekt – z. B. ein eigenes Modell für vertrauliche Kundenprojekte */
function AiProviderField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useApi<{ id: string; name: string; online: boolean; isDefault: boolean }[]>('/ai/providers');
  if (!data?.length) return null;
  const sel = data.find((x) => x.id === value) ?? data.find((x) => x.isDefault);
  return (
    <Field label="KI-Anbieter" hint={sel?.online ? 'Online-Anbieter: Projektdaten verlassen das Haus' : 'Daten bleiben im eigenen Netz'}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Standard ({data.find((x) => x.isDefault)?.name ?? '–'})</option>
        {data.map((x) => <option key={x.id} value={x.id}>{x.name}{x.online ? ' (online)' : ' (eigenes Netz)'}</option>)}
      </select>
    </Field>
  );
}

/** Wo liegen die Dateien? Admins können den Ordner in einen anderen Speicherort (z. B. Archiv) verschieben */
function StorageBox({ project }: { project: any }) {
  const { me } = useSession();
  const act = useAction();
  const { data: locs } = useApi<any[]>('/storage/locations');
  const [target, setTarget] = useState('');
  const [confirm, setConfirm] = useState(false);
  if (!locs || !project.folderPath) return null;
  const cur = locs.find((l) => l.id === (project.storageLocation ?? 'main'));
  const others = locs.filter((l) => l.id !== cur?.id);
  return (
    <>
      <h2 style={{ margin: '28px 0 10px' }}>Speicherort</h2>
      <div className="card flat" style={{ padding: 12 }}>
        <div className="row"><Icon name={cur?.archive ? 'archive' : 'hdd'} /> <b>{cur?.name ?? 'Standardablage'}</b> {cur?.archive && <Pill>Archiv</Pill>}
          {cur?.space?.total ? <span className="small muted">· {fmtBytes(cur.space.free)} frei</span> : null}</div>
        {project.networkPath && <div className="mono small" style={{ marginTop: 4 }}>{project.networkPath}</div>}
        {me?.role === 'admin' && others.length > 0 && (
          <div className="row" style={{ marginTop: 10 }}>
            <select value={target} onChange={(e) => setTarget(e.target.value)} style={{ maxWidth: 280 }}>
              <option value="">Verschieben nach …</option>
              {others.map((l) => <option key={l.id} value={l.id} disabled={!l.reachable}>{l.name}{l.archive ? ' (Archiv)' : ''}</option>)}
            </select>
            <button className="btn" disabled={!target} onClick={() => setConfirm(true)}><Icon name="archive" /> Verschieben</button>
          </div>
        )}
      </div>
      {confirm && <Confirm text={`Projektordner nach „${locs.find((l) => l.id === target)?.name}“ verschieben? Alle Dateien, Versionen und Verweise wandern mit. Bei großen Projekten kann das einige Minuten dauern.`}
        confirmLabel="Verschieben" onClose={() => setConfirm(false)}
        onConfirm={async () => { if (await act(() => post(`/projects/${project.id}/move-storage`, { locationId: target }), 'Projektordner verschoben')) { setTarget(''); invalidate(`/projects/${project.id}`); invalidate('/storage/locations'); } }} />}
    </>
  );
}

/** Reiter auswählen und sortieren – erst die Grundwerkzeuge, dann die Apps */
export function ModuleChooser({ value, onChange, onMove, moduleOk }: { value: string[]; onChange: (v: string[]) => void; onMove?: (m: string, dir: -1 | 1) => void; moduleOk: (m: string) => boolean }) {
  const all = PROJECT_TABS.filter(moduleOk);
  const groups: [string, string[]][] = [['Grundwerkzeuge', all.filter(isLegacyModule)], ['Apps', all.filter((m) => !isLegacyModule(m))]];
  const order = (list: string[]) => [...value.filter((m) => list.includes(m)), ...list.filter((m) => !value.includes(m))];
  return (
    <div className="card flat" style={{ padding: 8 }}>
      {groups.filter(([, list]) => list.length).map(([title, list]) => (
        <div key={title}>
          <div className="small muted" style={{ padding: '6px 6px 2px', fontWeight: 600 }}>{title}</div>
          {order(list).map((m) => {
            const on = value.includes(m);
            const info = MODULE_LABELS[m];
            return (
              <div key={m} className="row" style={{ padding: '4px 6px' }}>
                <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== m) : [...value, m])} />
                <span className="row" style={{ gap: 6 }}><Icon name={info?.icon ?? 'square'} /> {info?.label ?? m}</span>
                {info?.hint && <span className="small muted">{info.hint}</span>}
                {on && onMove && <span className="right row" style={{ gap: 4 }}><button className="btn ghost sm" onClick={() => onMove(m, -1)}>↑</button><button className="btn ghost sm" onClick={() => onMove(m, 1)}>↓</button></span>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
