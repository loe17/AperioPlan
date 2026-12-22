import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { badRequest } from './errors';

/** Erkennt Loopback-, Link-Local-, Cloud-Metadata-, Multicast- und private RFC1918/ULA-IPs */
export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) return isPrivateIp(ip.slice(7));
  if (isIP(ip) === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-Local / Cloud Metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }
  if (isIP(ip) === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique Local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // Link-Local
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }
  return true;
}

/** Prüft, ob ein Ziel-Hostname auf verbotene interne/Loopback-Adressen auflöst (SSRF-Schutz). */
export async function assertSafeHost(host: string, opts: { allowPrivate?: boolean; allowLoopback?: boolean } = {}): Promise<void> {
  const h = host.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!h) throw badRequest('Zieladresse fehlt');
  if (opts.allowPrivate && opts.allowLoopback) return;
  if (!opts.allowLoopback && (h === 'localhost' || h.endsWith('.localhost'))) {
    throw badRequest('Verbindungen zu localhost sind nicht erlaubt');
  }
  const checkIp = (ip: string) => {
    const isLoop = ip === '127.0.0.1' || ip.startsWith('127.') || ip === '::1' || ip === '::ffff:127.0.0.1';
    const isMeta = ip.startsWith('169.254.') || ip === '::ffff:169.254.169.254';
    if (isMeta) throw badRequest('Verbindungen zu Link-Local-/Metadaten-Adressen sind nicht erlaubt');
    if (isLoop && !opts.allowLoopback) throw badRequest('Verbindungen zu Loopback-Adressen sind nicht erlaubt');
    if (!opts.allowPrivate && isPrivateIp(ip)) throw badRequest(`Zieladresse „${host}“ liegt im internen Netzwerk und ist gesperrt`);
  };
  if (isIP(h)) {
    checkIp(h);
    return;
  }
  let records: { address: string }[];
  try {
    records = await lookup(h, { all: true });
  } catch {
    return; // DNS-Fehler überlässt dem eigentlichen Client eine verständliche Meldung
  }
  for (const r of records) checkIp(r.address);
}

/** Prüft eine ausgehende HTTP(S)-URL gegen SSRF (Schema + aufgelöste IP-Adressen). */
export async function assertSafeUrl(rawUrl: string, opts: { allowPrivate?: boolean; allowLoopback?: boolean; allowHttp?: boolean } = {}): Promise<URL> {
  let u: URL;
  try { u = new URL(rawUrl); } catch { throw badRequest('Ungültige URL'); }
  const allowedProtocols = opts.allowHttp !== false ? ['http:', 'https:'] : ['https:'];
  if (!allowedProtocols.includes(u.protocol)) throw badRequest('Nur HTTP(S)-Adressen sind erlaubt');
  await assertSafeHost(u.hostname, opts);
  return u;
}
