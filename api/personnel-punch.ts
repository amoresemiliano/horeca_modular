import { cookieHeader, deviceCookie, requestKey, rpc, secureRequest, secretToken, tokenHash, trustedClient, Request, Response } from '../server/personnel/runtime.js';
import { pinLookup, UUID, verifyPin } from '../server/personnel/security.js';

const pwaCookieName = '__Host-personnel-pwa';
const pwaCookie = (req: Request) => (typeof req.headers.cookie === 'string' ? req.headers.cookie : '').split(';').map(value => value.trim()).find(value => value.startsWith(pwaCookieName+'='))?.slice(pwaCookieName.length+1) || '';
const pwaCookieHeader = (token: string) => `${pwaCookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${90*86400}`;
const sessionCookieName = '__Host-personnel-pwa-session';
const sessionCookie = (req: Request) => (typeof req.headers.cookie === 'string' ? req.headers.cookie : '').split(';').map(value => value.trim()).find(value => value.startsWith(sessionCookieName+'='))?.slice(sessionCookieName.length+1) || '';
const sessionCookieHeader = (token: string, seconds = 15*60) => `${sessionCookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seconds}`;
const validOpaque = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const moduleKeys = new Set(['compras', 'finanzas', 'personal']);
const dummy = `scrypt:32768:8:1:${'0'.repeat(32)}:${'0'.repeat(64)}`;
export default async function handler(req: Request, res: Response) {
  try {
    const config = secureRequest(req, res), body = req.body || {}, action = body.action;
    const fields: Record<string, string[]> = { activate: ['action', 'token'], session: ['action'], punch: ['action', 'pin', 'requestId'], observe: ['action', 'punchId', 'observation'], identify: ['action', 'pin'], pwaPunch: ['action', 'pin', 'requestId'], 'module.open': ['action', 'module'], 'module.logout': ['action'] };
    if (typeof action !== 'string' || !fields[action] || Object.keys(body).some(key => !fields[action].includes(key))) throw new Error('INVALID_INPUT');
    const client = trustedClient(), ip = requestKey(req);
    if (action === 'module.open' || action === 'module.logout') {
      const session = sessionCookie(req), device = pwaCookie(req);
      if (action === 'module.logout') res.setHeader('Set-Cookie', sessionCookieHeader('', 0));
      if (!validOpaque(session) || !validOpaque(device)) {
        if (action === 'module.logout') { res.status(200).json({ ok: true }); return; }
        throw new Error('DENIED');
      }
      if (action === 'module.open' && (typeof body.module !== 'string' || !moduleKeys.has(body.module))) throw new Error('INVALID_INPUT');
      const grant = secretToken();
      const result = await rpc(client, 'personnel_module_session', {
        p_action: action === 'module.open' ? 'open' : 'logout', p_token_hash: tokenHash(session),
        p_device_hash: tokenHash(device), p_ip_key: ip,
        p_body: action === 'module.open' ? { module: body.module, grantHash: tokenHash(grant) } : {}
      });
      if (result.error) throw new Error('DENIED');
      res.status(200).json(action === 'module.open' ? { grant, expiresAt: result.expiresAt } : { ok: true }); return;
    }
    if (action === 'identify' || action === 'pwaPunch') {
      if (typeof body.pin !== 'string' || !/^\d{4}$/.test(body.pin)) throw new Error('PIN_REJECTED');
      if (action === 'pwaPunch' && !UUID.test(String(body.requestId))) throw new Error('INVALID_INPUT');
      const current = pwaCookie(req);
      const hashed = /^[A-Za-z0-9_-]{43}$/.test(current) ? tokenHash(current) : '';
      const callPwa = (operation: string, payload: Record<string, unknown> = {}) => rpc(client, 'personnel_pwa_command', { p_action: operation, p_token_hash: hashed, p_ip_key: ip, p_body: payload });
      const context = await callPwa('context');
      if (context.error) throw new Error('PWA_NOT_CONFIGURED');
      const lookup = pinLookup(context.org, body.pin, config.pepper);
      // Every PWA punch must pass the installed device/IP PIN budget, including
      // failed guesses. An existing binding is required: a punch can never enroll.
      if (action === 'pwaPunch') {
        if (!hashed) throw new Error('PIN_REJECTED');
        const gate = await callPwa('login.prepare', { lookup });
        if (gate.error) throw new Error(gate.error === 'PWA_NOT_CONFIGURED' ? 'PWA_NOT_CONFIGURED' : 'PIN_REJECTED');
        const gateVerified = await verifyPin(body.pin, gate.hash || dummy, config.pepper);
        const authorization = await callPwa('login.finish', { attemptId: gate.attemptId, verified: gateVerified, newDeviceHash: '' });
        if (authorization.error || authorization.newDevice !== false) throw new Error('PIN_REJECTED');
      }
      const prepared = await callPwa(action === 'identify' ? 'login.prepare' : 'punch.prepare', { lookup, ...(action === 'pwaPunch' ? { requestId: body.requestId } : {}) });
      if (prepared.error) throw new Error(prepared.error === 'PWA_NOT_CONFIGURED' ? 'PWA_NOT_CONFIGURED' : 'PIN_REJECTED');
      const verified = await verifyPin(body.pin, prepared.hash || dummy, config.pepper);
      if (action === 'identify') {
        const generated = secretToken();
        const session = secretToken();
        const result = await rpc(client, 'personnel_module_session', {
          p_action: 'login', p_token_hash: tokenHash(session), p_device_hash: hashed, p_ip_key: ip,
          p_body: { attemptId: prepared.attemptId, verified, newDeviceHash: tokenHash(generated) }
        });
        if (result.error) throw new Error(result.error === 'PWA_NOT_CONFIGURED' ? 'PWA_NOT_CONFIGURED' : 'PIN_REJECTED');
        res.setHeader('Set-Cookie', result.newDevice ? [pwaCookieHeader(generated), sessionCookieHeader(session)] : sessionCookieHeader(session));
        res.status(200).json({ firstName: result.firstName, timeZone: result.timeZone, modules: result.modules, sessionExpiresIn: 15*60 }); return;
      }
      const result = await callPwa('punch.execute', { attemptId: prepared.attemptId, verified });
      if (result.error) throw new Error(['DUPLICATE_PUNCH','PWA_NOT_CONFIGURED'].includes(result.error) ? result.error : 'PIN_REJECTED');
      res.status(200).json({ id: result.id, kind: result.kind, occurredAt: result.occurredAt, firstName: result.firstName, timeZone: result.timeZone, expectedAt: result.expectedAt, varianceMinutes: result.varianceMinutes }); return;
    }
    if (action === 'activate') {
      if (typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) throw new Error('INVALID_DEVICE');
      const token = secretToken();
      const previous = deviceCookie(req);
      // Initial production uses only the approved attendance foundation.
      // Preserve the push adapter for existing installations unless configured.
      const result = process.env.PERSONNEL_ACTIVATION_MODE === 'foundation'
        ? await rpc(client, 'personnel_device_command', { p_action: 'activate', p_token_hash: tokenHash(body.token), p_ip_key: ip, p_body: { deviceHash: tokenHash(token) } })
        : await rpc(client, 'personnel_activate_device', { p_activation_hash: tokenHash(body.token), p_device_hash: tokenHash(token), p_previous_hash: /^[A-Za-z0-9_-]{43}$/.test(previous) ? tokenHash(previous) : null, p_ip_key: ip });
      if (result.error) throw new Error('INVALID_DEVICE');
      res.setHeader('Set-Cookie', cookieHeader(token)); res.status(200).json({ ok: true }); return;
    }
    const token = deviceCookie(req);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('INVALID_DEVICE');
    const call = (operation: string, payload: Record<string, unknown> = {}) => rpc(client, 'personnel_device_command', { p_action: operation, p_token_hash: tokenHash(token), p_ip_key: ip, p_body: payload });
    if (action === 'session') {
      const result = await call('session'); if (result.error) throw new Error('INVALID_DEVICE');
      res.status(200).json(result); return;
    }
    if (action === 'observe') {
      if (!UUID.test(String(body.punchId)) || typeof body.observation !== 'string' || !body.observation.trim() || body.observation.length > 500) throw new Error('INVALID_INPUT');
      const result = await call('observe', { punchId: body.punchId, observation: body.observation.trim() });
      if (result.error) throw new Error('INVALID_DEVICE'); res.status(200).json({ ok: true }); return;
    }
    if (!UUID.test(String(body.requestId)) || typeof body.pin !== 'string' || !/^\d{4}$/.test(body.pin)) throw new Error('PIN_REJECTED');
    const context = await call('org'); if (context.error) throw new Error('INVALID_DEVICE');
    const prepared = await call('prepare', { lookup: pinLookup(context.org, body.pin, config.pepper), requestId: body.requestId });
    if (prepared.error) throw new Error('PIN_REJECTED');
    const verified = await verifyPin(body.pin, prepared.hash || dummy, config.pepper);
    const result = await call('execute', { attemptId: prepared.attemptId, verified });
    if (result.error) throw new Error(result.error === 'DUPLICATE_PUNCH' ? 'DUPLICATE_PUNCH' : 'PIN_REJECTED');
    // The trusted RPC already projects a minimal envelope. Never return prepare/hash.
    res.status(200).json({ id: result.id, kind: result.kind, occurredAt: result.occurredAt, firstName: result.firstName });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    const safe = ['PIN_REJECTED', 'INVALID_DEVICE', 'DUPLICATE_PUNCH', 'SERVER_NOT_CONFIGURED', 'PWA_NOT_CONFIGURED', 'METHOD_NOT_ALLOWED', 'DENIED', 'INVALID_INPUT'];
    if (code === 'INVALID_DEVICE') res.setHeader('Set-Cookie', cookieHeader('', 0));
    res.status(code === 'METHOD_NOT_ALLOWED' ? 405 : ['SERVER_NOT_CONFIGURED','PWA_NOT_CONFIGURED'].includes(code) ? 503 : code === 'DENIED' ? 403 : 400).json({ error: safe.includes(code) ? code : 'OPERATION_UNAVAILABLE' });
  }
}
