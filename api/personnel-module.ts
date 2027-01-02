import { rpc, tokenHash, trustedClient, type Request, type Response } from '../server/personnel/runtime.js';

const modules = new Set(['compras', 'finanzas', 'personal']);
// Only server-to-server requests carrying a specific, short-lived module grant.
// No CORS, no cookies, no client-supplied identity or privileged credentials.
export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (req.method !== 'POST') { res.status(405).json({ error: 'METHOD_NOT_ALLOWED' }); return; }
    if (req.headers.origin || JSON.stringify(req.body || {}).length > 512) throw new Error('DENIED');
    const body = req.body || {};
    if (Object.keys(body).some(key => !['grant','module'].includes(key)) ||
        typeof body.grant !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.grant) ||
        typeof body.module !== 'string' || !modules.has(body.module)) throw new Error('DENIED');
    const result = await rpc(trustedClient(), 'personnel_module_session', {
      p_action: 'verify', p_token_hash: tokenHash(body.grant), p_device_hash: '', p_ip_key: '',
      p_body: { module: body.module }
    });
    if (!result || result.error || result.ok !== true) throw new Error('DENIED');
    res.status(200).json(result);
  } catch { res.status(403).json({ error: 'DENIED' }); }
}
