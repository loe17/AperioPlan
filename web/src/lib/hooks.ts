import { useCallback, useEffect, useRef, useState } from 'react';
import { api, get, invalidate, onInvalidate, put } from './api';

interface CacheEntry { data: unknown; ts: number }
interface InFlightEntry { promise: Promise<unknown>; controller: AbortController; refs: number }

const CACHE_TTL_MS = 8_000;
const responseCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, InFlightEntry>();

function getCached<T>(url: string | null): T | undefined {
  if (!url) return undefined;
  const hit = responseCache.get(url);
  if (!hit) return undefined;
  if (Date.now() - hit.ts > CACHE_TTL_MS) { responseCache.delete(url); return undefined; }
  return hit.data as T;
}

/** Leert den kurzlebigen GET-Cache (z. B. bei Abmeldung oder Benutzerwechsel). */
export function clearApiCache(prefix = '/') {
  for (const k of responseCache.keys()) {
    if (k.startsWith(prefix)) responseCache.delete(k);
  }
}

onInvalidate((prefix) => clearApiCache(prefix));

function fetchDeduplicated<T>(url: string, forceFresh: boolean): { promise: Promise<T>; release: () => void } {
  if (forceFresh) responseCache.delete(url);
  let entry = !forceFresh ? inFlight.get(url) : undefined;
  if (!entry) {
    const controller = new AbortController();
    const promise = api<T>(url, { signal: controller.signal }).then((d) => {
      responseCache.set(url, { data: d, ts: Date.now() });
      return d;
    }).finally(() => {
      if (inFlight.get(url)?.controller === controller) inFlight.delete(url);
    });
    entry = { promise, controller, refs: 0 };
    inFlight.set(url, entry);
  }
  entry.refs += 1;
  let released = false;
  const current = entry;
  return {
    promise: current.promise as Promise<T>,
    release: () => {
      if (released) return;
      released = true;
      current.refs -= 1;
      if (current.refs <= 0) {
        current.controller.abort();
        if (inFlight.get(url) === current) inFlight.delete(url);
      }
    },
  };
}

/** Lädt Daten von der API mit Request-Deduplizierung, kurzem Cache, AbortController und automatischem Nachladen bei invalidate(prefix). */
export function useApi<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>(() => getCached<T>(url));
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(Boolean(url) && getCached<T>(url) === undefined);
  const urlRef = useRef(url);
  const lastUrlRef = useRef(url);
  const releaseRef = useRef<(() => void) | null>(null);
  const seqRef = useRef(0);
  urlRef.current = url;

  const load = useCallback(async (forceFresh = false) => {
    const u = urlRef.current;
    releaseRef.current?.();
    releaseRef.current = null;
    if (!u) { setLoading(false); return; }
    const seq = ++seqRef.current;
    const cached = forceFresh ? undefined : getCached<T>(u);
    if (cached !== undefined) {
      setData(cached);
      setError(null);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const req = fetchDeduplicated<T>(u, forceFresh);
    releaseRef.current = req.release;
    try {
      const d = await req.promise;
      if (seqRef.current === seq && urlRef.current === u) { setData(d); setError(null); }
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      if (seqRef.current === seq && urlRef.current === u) setError(e as Error);
    } finally {
      if (seqRef.current === seq && urlRef.current === u) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const urlChanged = lastUrlRef.current !== url;
    lastUrlRef.current = url;
    if (!url) {
      releaseRef.current?.();
      releaseRef.current = null;
      setData(undefined);
      setError(null);
      setLoading(false);
      return;
    }
    if (urlChanged) {
      setData(getCached<T>(url));
      setError(null);
    }
    void load(false);
    return () => {
      releaseRef.current?.();
      releaseRef.current = null;
    };
  }, [url, load, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onInvalidate((prefix) => { if (urlRef.current?.startsWith(prefix)) void load(true); }), [load]);

  const reload = useCallback(() => load(true), [load]);
  return { data, error, loading, reload, setData };
}

/** Lädt und speichert einen einzelnen Schlüssel aus den Admin-Einstellungen (ohne Import des Settings-Seitenbaums). */
export function useAdminSettings<K extends string>(key: K) {
  const [value, setValue] = useState<any>(null);
  const load = useCallback(() => get<Record<string, any>>('/settings').then((s) => setValue(s[key])), [key]);
  useEffect(() => { void load(); }, [load]);
  const save = useCallback((v: any) => put(`/settings/${key}`, v).then(() => { invalidate('/settings'); return load(); }), [key, load]);
  return { value, setValue, reload: load, save };
}

export function useDebouncedValue<T>(value: T, ms = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms === null) return;
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  const set = useCallback((nv: T) => {
    setV(nv);
    try { localStorage.setItem(key, JSON.stringify(nv)); } catch { /* privat */ }
  }, [key]);
  return [v, set];
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function useHotkey(combo: string, fn: (e: KeyboardEvent) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const [mod, key] = combo.includes('+') ? combo.split('+') : ['', combo];
    const targetKey = key!.toLowerCase();
    const h = (e: KeyboardEvent) => {
      const modOk = mod === 'mod' ? e.ctrlKey || e.metaKey : !mod || mod === '';
      if (!modOk) return;
      if (!mod && targetKey !== 'escape' && isEditableTarget(e.target)) return;
      if (e.key.toLowerCase() === targetKey) { e.preventDefault(); ref.current(e); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [combo]);
}

/**
 * Reiter-Auswahl, die sich merkt, wo man zuletzt war: steht in der Adresszeile (?tab=…)
 * und zusätzlich im Browser, damit man beim Zurückkehren wieder am selben Reiter landet.
 */
export function useTabState<T extends string>(key: string, fallback: T, param = 'tab'): [T, (v: T) => void] {
  const read = useCallback((): T => {
    const fromUrl = new URLSearchParams(location.search).get(param);
    if (fromUrl) return fromUrl as T;
    try { return (localStorage.getItem(`aperio-tab:${key}`) as T) || fallback; } catch { return fallback; }
  }, [key, fallback, param]);
  const [v, setV] = useState<T>(read);
  useEffect(() => {
    setV(read());
    const onPop = () => setV(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [read]);
  const set = useCallback((nv: T) => {
    setV(nv);
    try { localStorage.setItem(`aperio-tab:${key}`, nv); } catch { /* privat */ }
    const u = new URL(location.href);
    u.searchParams.set(param, nv);
    history.replaceState(history.state, '', u.toString());
  }, [key, param]);
  return [v, set];
}

/** Zuletzt gewählter Wert eines Schlüssels (z. B. letzter Projekt-Reiter), ohne Zustand */
export const rememberedTab = (key: string): string | null => { try { return localStorage.getItem(`aperio-tab:${key}`); } catch { return null; } };
export const rememberTab = (key: string, v: string) => { try { localStorage.setItem(`aperio-tab:${key}`, v); } catch { /* privat */ } };
