import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const jsonHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const maxBodyBytes = 16_384;
const adminSessionSeconds = 8 * 60 * 60;
const textEncoder = new TextEncoder();

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function adminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const secretKeysJson = Deno.env.get('SUPABASE_SECRET_KEYS');
  const secretKey = secretKeysJson
    ? JSON.parse(secretKeysJson).default
    : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!url || !secretKey) throw new Error('server_configuration_error');
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'X-Client-Info': 'sunbet-scratch-api/1.0' } },
  });
}

function publicError(error: { message?: string } | null) {
  const code = error?.message?.split('\n')[0] || 'request_failed';
  const messages: Record<string, [number, string]> = {
    invalid_entry_request: [400, 'This entry could not be verified. Please restart and try again.'],
    entry_request_conflict: [409, 'This entry was already submitted with different details.'],
    campaign_not_ready: [503, 'The campaign is not open yet. Please ask the promoter for assistance.'],
    campaign_not_started: [403, 'This campaign has not started yet.'],
    campaign_closed: [403, 'This campaign is closed.'],
    campaign_not_found: [404, 'This campaign could not be found.'],
    store_not_participating: [400, 'Select a participating Sunbet venue.'],
    minimum_purchase_not_met: [400, 'This purchase does not meet the campaign minimum.'],
    prize_pool_exhausted: [409, 'The campaign prize allocation has been exhausted.'],
    weekend_prize_pool_exhausted: [409, 'This weekend\'s prize allocation has been fully claimed.'],
    card_already_selected: [409, 'A card has already been selected for this entry.'],
    card_not_selected: [409, 'Choose a card before revealing the result.'],
    invalid_card_choice: [400, 'Choose one of the three cards.'],
    play_not_found: [404, 'This scratch-card play could not be found.'],
    consent_required: [400, 'Consent is required to enter the promotion.'],
    invalid_name: [400, 'Enter a valid first and last name.'],
    invalid_mobile: [400, 'Enter a valid mobile number.'],
    invalid_email: [400, 'Enter a valid email address.'],
    invalid_purchase_amount: [400, 'Enter a valid purchase amount.'],
  };
  return messages[code] ?? [500, 'The campaign service could not complete this request.'];
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hmac(value: string) {
  const secret = Deno.env.get('SUNBET_ADMIN_SESSION_SECRET');
  if (!secret) throw new Error('admin_configuration_error');
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(value));
  return bytesToBase64Url(new Uint8Array(signature));
}

async function createAdminSession() {
  const payload = bytesToBase64Url(textEncoder.encode(JSON.stringify({
    exp: Math.floor(Date.now() / 1000) + adminSessionSeconds,
    nonce: crypto.randomUUID(),
  })));
  return `${payload}.${await hmac(payload)}`;
}

async function verifyAdminSession(token: string) {
  try {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra || !constantTimeEqual(signature, await hmac(payload))) return false;
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload))) as { exp?: number };
    return typeof parsed.exp === 'number' && parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405);

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > maxBodyBytes) return response({ error: 'Request is too large.' }, 413);

  try {
    const payload = await request.json() as Record<string, unknown>;
    const action = String(payload.action || '');
    const supabase = adminClient();

    if (action === 'admin-login') {
      const password = String(payload.password || '');
      const expectedHash = Deno.env.get('SUNBET_ADMIN_PASSWORD_HASH') || '';
      const suppliedHash = await sha256Hex(password);
      if (!expectedHash || password.length < 12 || !constantTimeEqual(suppliedHash, expectedHash)) {
        await new Promise((resolve) => setTimeout(resolve, 650));
        return response({ error: 'Incorrect admin password.' }, 401);
      }
      return response({
        session: await createAdminSession(),
        expiresIn: adminSessionSeconds,
      });
    }

    if (action === 'admin-dashboard' || action === 'admin-export') {
      if (!await verifyAdminSession(String(payload.session || ''))) {
        return response({ error: 'Your admin session has expired.' }, 401);
      }
      const [reportResult, trafficResult] = await Promise.all([
        supabase.rpc('sunbet_scratch_admin_report', {
          p_entry_limit: action === 'admin-export' ? 5000 : 100,
        }),
        supabase.rpc('sunbet_scratch_admin_foot_traffic'),
      ]);
      if (reportResult.error || trafficResult.error) {
        console.error(
          'sunbet-scratch-admin-report',
          reportResult.error?.message || trafficResult.error?.message,
        );
        return response({ error: 'The dashboard data could not be loaded.' }, 500);
      }
      return response({
        dashboard: {
          ...reportResult.data,
          footTraffic: trafficResult.data || [],
        },
      });
    }

    if (action === 'config') {
      const { data, error } = await supabase.rpc('sunbet_scratch_config');
      if (error) return response({ error: 'Campaign settings are unavailable.' }, 503);
      return response(data);
    }

    if (action === 'entry') {
      const amount = payload.purchaseAmount;
      if ((typeof amount !== 'number' && typeof amount !== 'string') ||
        !/^\d{1,10}(\.\d{1,2})?$/.test(String(amount).trim())) {
        return response({ error: 'Enter R0 for a recorded visit, or R50 or more to play.' }, 400);
      }
      const requestId = String(payload.requestId || '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
        return response({ error: 'Restart this entry and try again.' }, 400);
      }
      const { data, error } = await supabase.rpc('sunbet_scratch_create_entry', {
        p_first_name: String(payload.firstName || ''),
        p_last_name: String(payload.lastName || ''),
        p_mobile: String(payload.mobile || ''),
        p_email: String(payload.email || ''),
        p_request_id: requestId,
        p_store: String(payload.store || ''),
        p_purchase_amount: Number(amount),
        p_consent: payload.consent === true,
      });
      if (error) {
        const [status, message] = publicError(error);
        return response({ error: message }, status);
      }
      return response({ playId: data }, 201);
    }

    if (action === 'select') {
      const { error } = await supabase.rpc('sunbet_scratch_select_card', {
        p_play_id: String(payload.playId || ''),
        p_card_choice: Number(payload.cardChoice),
      });
      if (error) {
        const [status, message] = publicError(error);
        return response({ error: message }, status);
      }
      return response({ ok: true });
    }

    if (action === 'reveal') {
      const { data, error } = await supabase.rpc('sunbet_scratch_reveal', {
        p_play_id: String(payload.playId || ''),
      });
      if (error) {
        const [status, message] = publicError(error);
        return response({ error: message }, status);
      }
      const result = Array.isArray(data) ? data[0] : data;
      if (!result) return response({ error: 'This result could not be found.' }, 404);
      return response({
        prize: {
          tier: result.tier,
          name: result.name,
          description: result.description,
          isWinner: result.is_winner,
          claimCode: result.claim_code,
        },
      });
    }

    return response({ error: 'Unknown campaign action.' }, 400);
  } catch (error) {
    console.error('sunbet-scratch-api', error instanceof Error ? error.message : error);
    return response({ error: 'The campaign service is temporarily unavailable.' }, 500);
  }
});
