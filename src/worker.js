// JI Tool 后端
//
// 保险箱（零知识加密）：
//   POST   /api/vault/create            创建保险箱
//   POST   /api/vault/auth              校验密码
//   GET    /api/vault/files             文件列表（含用量）
//   PUT    /api/vault/files/:id         上传加密文件
//   GET    /api/vault/files/:id         下载加密文件
//   DELETE /api/vault/files/:id         删除文件
//
// 策略：
//   - 总容量上限 9 GB，超过后拒绝上传（留 1 GB 余量给 R2 免费额度）
//   - 文件只保留 5 天，每天定时清理，列表查询也会过滤过期项

const QUOTA_BYTES = 9 * 1024 * 1024 * 1024; // 9 GB
const RETENTION_DAYS = 5;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

async function sha256Hex(str) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Turnstile 人机验证：未配置 TURNSTILE_SECRET 时自动跳过
async function verifyTurnstile(request, env, token) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', String(token));
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) form.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = await res.json();
    return !!data.success;
  } catch {
    return false;
  }
}

function cutoffISO() {
  return new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** 删除超过保留期的文件（R2 + D1） */
async function purgeExpired(env) {
  const cutoff = cutoffISO();
  const rows = await env.DB.prepare('SELECT id, vault_id FROM vault_files WHERE created_at < ?')
    .bind(cutoff)
    .all();
  const list = rows.results || [];
  if (!list.length) return 0;

  const keys = list.map((r) => r.vault_id + '/' + r.id);
  for (let i = 0; i < keys.length; i += 1000) {
    await env.VAULT.delete(keys.slice(i, i + 1000));
  }
  await env.DB.prepare('DELETE FROM vault_files WHERE created_at < ?').bind(cutoff).run();
  return list.length;
}

// ---------- 保险箱 ----------

async function requireVault(request, env) {
  const vaultId = request.headers.get('x-vault-id');
  const token = request.headers.get('x-vault-token');
  if (!vaultId || !token) return { error: json({ error: 'unauthorized' }, 401) };

  const row = await env.DB.prepare('SELECT auth_hash FROM vaults WHERE id = ?').bind(vaultId).first();
  if (!row) return { error: json({ error: 'vault_not_found' }, 404) };

  const hash = await sha256Hex(token);
  if (hash !== row.auth_hash) return { error: json({ error: 'unauthorized' }, 401) };

  return { vaultId };
}

async function usedBytes(env, vaultId) {
  const row = await env.DB.prepare(
    'SELECT COALESCE(SUM(size), 0) AS total FROM vault_files WHERE vault_id = ? AND created_at >= ?'
  ).bind(vaultId, cutoffISO()).first();
  return row ? Number(row.total) || 0 : 0;
}

async function handleVault(request, env, path, method) {
  // 创建
  if (path === '/api/vault/create' && method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body || !body.vaultId || !body.authToken) return json({ error: 'bad_request' }, 400);
    if (!(await verifyTurnstile(request, env, body.turnstileToken))) {
      return json({ error: 'turnstile_failed' }, 403);
    }
    const vaultId = String(body.vaultId).slice(0, 64);
    const authHash = await sha256Hex(String(body.authToken));

    const existing = await env.DB.prepare('SELECT auth_hash FROM vaults WHERE id = ?').bind(vaultId).first();
    if (existing) {
      if (existing.auth_hash !== authHash) return json({ error: 'unauthorized' }, 401);
      return json({ ok: true, created: false });
    }

    await env.DB.prepare('INSERT INTO vaults (id, auth_hash, created_at) VALUES (?, ?, ?)')
      .bind(vaultId, authHash, new Date().toISOString())
      .run();
    return json({ ok: true, created: true });
  }

  // 校验
  if (path === '/api/vault/auth' && method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body || !body.vaultId || !body.authToken) return json({ error: 'bad_request' }, 400);
    if (!(await verifyTurnstile(request, env, body.turnstileToken))) {
      return json({ ok: false, error: 'turnstile_failed' }, 403);
    }
    const row = await env.DB.prepare('SELECT auth_hash FROM vaults WHERE id = ?')
      .bind(String(body.vaultId).slice(0, 64))
      .first();
    if (!row) return json({ ok: false, error: 'vault_not_found' }, 404);
    const hash = await sha256Hex(String(body.authToken));
    if (hash !== row.auth_hash) return json({ ok: false, error: 'unauthorized' }, 401);
    return json({ ok: true });
  }

  // 列表
  if (path === '/api/vault/files' && method === 'GET') {
    const auth = await requireVault(request, env);
    if (auth.error) return auth.error;

    const rows = await env.DB.prepare(
      'SELECT id, name, type, size, iv, created_at FROM vault_files WHERE vault_id = ? AND created_at >= ? ORDER BY created_at DESC'
    ).bind(auth.vaultId, cutoffISO()).all();

    const used = await usedBytes(env, auth.vaultId);

    return json({
      files: (rows.results || []).map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        size: r.size,
        iv: r.iv,
        createdAt: r.created_at,
      })),
      used,
      quota: QUOTA_BYTES,
      retentionDays: RETENTION_DAYS,
    });
  }

  // 单个文件
  const fileMatch = path.match(/^\/api\/vault\/files\/([A-Za-z0-9-]{8,64})$/);
  if (fileMatch) {
    const auth = await requireVault(request, env);
    if (auth.error) return auth.error;
    const fileId = fileMatch[1];
    const r2Key = auth.vaultId + '/' + fileId;

    if (method === 'PUT') {
      const buf = await request.arrayBuffer();
      if (!buf.byteLength) return json({ error: 'empty_body' }, 400);

      const size = Number(request.headers.get('x-file-size') || buf.byteLength);

      // 容量检查：超过 9 GB 直接拒绝
      const used = await usedBytes(env, auth.vaultId);
      if (used + size > QUOTA_BYTES) {
        return json({ error: 'quota_exceeded', used, quota: QUOTA_BYTES }, 413);
      }

      const name = decodeURIComponent(request.headers.get('x-file-name') || 'file');
      const type = request.headers.get('x-file-type') || 'application/octet-stream';
      const iv = request.headers.get('x-file-iv') || '';

      await env.VAULT.put(r2Key, buf);
      await env.DB.prepare(
        'INSERT OR REPLACE INTO vault_files (id, vault_id, name, type, size, iv, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(fileId, auth.vaultId, name, type, size, iv, new Date().toISOString()).run();

      return json({ ok: true, id: fileId });
    }

    if (method === 'GET') {
      const obj = await env.VAULT.get(r2Key);
      if (!obj) return json({ error: 'not_found' }, 404);
      return new Response(obj.body, {
        headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' },
      });
    }

    if (method === 'DELETE') {
      await env.VAULT.delete(r2Key);
      await env.DB.prepare('DELETE FROM vault_files WHERE id = ? AND vault_id = ?')
        .bind(fileId, auth.vaultId)
        .run();
      return json({ ok: true });
    }
  }

  return json({ error: 'not_found' }, 404);
}

// ---------- 路由 ----------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (path === '/api/health') {
        return json({ ok: true, time: new Date().toISOString() });
      }

      if (path.startsWith('/api/vault/')) {
        return await handleVault(request, env, path, method);
      }

      return json({ error: 'not_found' }, 404);
    } catch (err) {
      console.error('api error', err);
      return json({ error: 'server_error', message: String((err && err.message) || err) }, 500);
    }
  },

  // 每天 03:00 UTC 清理过期文件
  async scheduled(event, env, ctx) {
    ctx.waitUntil(purgeExpired(env));
  },
};
