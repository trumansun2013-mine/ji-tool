// 服务器版加密保险箱
//
// 密码 → PBKDF2(20 万次) → 512 bit
//   ├─ 前 128 bit  → vaultId（保险箱 ID）
//   ├─ 中 128 bit  → authToken（服务器校验用，服务器只存它的 SHA-256）
//   └─ 后 256 bit  → AES-GCM 密钥（只在本机内存里，永不上传）
//
// 文件在本机加密后上传到 R2，服务器拿到的只有密文。

import { el, toast, formatBytes, downloadBlob } from './utils.js';

const API = '/api/vault';
const PBKDF2_ITERATIONS = 200000;
const SALT = 'jitool-vault-v2';
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const TURNSTILE_SITE_KEY = '0x4AAAAAAAGkCUOi02IMF_18V';

let session = null; // { vaultId, authToken, encKey }
let turnstileWidgetId = null;

function mountTurnstile(container, setToken) {
  if (!window.turnstile) return;
  try {
    turnstileWidgetId = window.turnstile.render(container, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: 'dark',
      callback: (t) => setToken(t),
      'expired-callback': () => setToken(''),
      'error-callback': () => setToken(''),
    });
  } catch (err) {
    console.error('turnstile render failed', err);
  }
}

function resetTurnstile() {
  if (window.turnstile && turnstileWidgetId !== null) {
    try { window.turnstile.reset(turnstileWidgetId); } catch (err) { /* ignore */ }
  }
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

async function deriveMaster(password) {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(SALT), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    base,
    512
  );
  const bytes = new Uint8Array(bits);
  const encKey = await crypto.subtle.importKey('raw', bytes.slice(32, 64), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
  return {
    vaultId: toHex(bytes.slice(0, 16)),
    authToken: toHex(bytes.slice(16, 32)),
    encKey,
  };
}

async function encryptBytes(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { ivHex: toHex(iv), data };
}

async function decryptBytes(key, ivHex, data) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(ivHex) }, key, data);
}

function authHeaders(extra) {
  return Object.assign(
    {
      'x-vault-id': session.vaultId,
      'x-vault-token': session.authToken,
    },
    extra || {}
  );
}

// ---------- 对外 API ----------

export function isUnlocked() {
  return !!session;
}

export function lock() {
  session = null;
}

/** 返回 'ok' | 'not_found' | 'bad_password' | 'error' */
export async function unlock(password, turnstileToken) {
  const master = await deriveMaster(password);
  try {
    const res = await fetch(API + '/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        vaultId: master.vaultId,
        authToken: master.authToken,
        turnstileToken: turnstileToken || '',
      }),
    });
    if (res.ok) {
      session = master;
      return 'ok';
    }
    if (res.status === 404) return 'not_found';
    if (res.status === 401) return 'bad_password';
    if (res.status === 403) return 'turnstile';
    return 'error';
  } catch {
    return 'error';
  }
}

export async function createVault(password, turnstileToken) {
  const master = await deriveMaster(password);
  const res = await fetch(API + '/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      vaultId: master.vaultId,
      authToken: master.authToken,
      turnstileToken: turnstileToken || '',
    }),
  });
  if (res.status === 403) throw new Error('人机验证未通过，请重试');
  if (!res.ok) throw new Error('创建失败');
  session = master;
  return true;
}

export async function addFiles(files) {
  if (!session) throw new Error('未解锁');
  let count = 0;
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      toast(file.name + ' 超过 50 MB，已跳过', 'err');
      continue;
    }
    const bytes = await file.arrayBuffer();
    const { ivHex, data } = await encryptBytes(session.encKey, bytes);
    const id = crypto.randomUUID();

    const res = await fetch(API + '/files/' + id, {
      method: 'PUT',
      headers: authHeaders({
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name),
        'x-file-type': file.type || 'application/octet-stream',
        'x-file-iv': ivHex,
        'x-file-size': String(file.size),
      }),
      body: data,
    });
    if (res.status === 413) throw new Error('存储空间不足，已接近 9 GB 上限');
    if (!res.ok) throw new Error('上传失败：' + file.name);
    count++;
  }
  return count;
}

export async function listFiles() {
  if (!session) throw new Error('未解锁');
  const res = await fetch(API + '/files', { headers: authHeaders() });
  if (!res.ok) throw new Error('读取列表失败');
  const data = await res.json();
  return {
    files: data.files || [],
    used: data.used || 0,
    quota: data.quota || 0,
    retentionDays: data.retentionDays || 0,
  };
}

export async function getFileBlob(id, ivHex) {
  if (!session) throw new Error('未解锁');
  const res = await fetch(API + '/files/' + id, { headers: authHeaders() });
  if (!res.ok) throw new Error('下载失败');
  const buf = await res.arrayBuffer();
  const plain = await decryptBytes(session.encKey, ivHex, buf);
  return new Blob([plain]);
}

export async function removeFile(id) {
  if (!session) throw new Error('未解锁');
  const res = await fetch(API + '/files/' + id, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('删除失败');
}

// ---------- 界面 ----------

export function openVaultDialog() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = '';

  const close = () => { root.innerHTML = ''; };
  const body = el('div', {});

  const modal = el(
    'div',
    { class: 'modal vault-modal' },
    el(
      'div',
      { class: 'vault-head' },
      el('h3', { text: '保险箱' }),
      el('button', { class: 'btn btn-sm', onclick: close }, '关闭')
    ),
    body
  );

  const backdrop = el(
    'div',
    { class: 'modal-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } },
    modal
  );
  root.appendChild(backdrop);

  showCommand();

  function showCommand() {
    body.innerHTML = '';
    const input = el('input', { type: 'text', placeholder: '输入指令' });
    const submit = () => {
      if (input.value.trim().toLowerCase() === 'storage') showPassword();
      else toast('未知指令', 'err');
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    body.append(
      el('p', { class: 'muted small', text: '输入指令以继续。' }),
      el(
        'div',
        { class: 'row' },
        el('div', { class: 'field grow' }, input),
        el('button', { class: 'btn btn-primary', onclick: submit }, '确定')
      )
    );
    input.focus();
  }

  function showPassword() {
    body.innerHTML = '';
    const p = el('input', { type: 'password', placeholder: '输入密码' });
    const btn = el('button', { class: 'btn btn-primary' }, '进入');
    const tsBox = el('div', { class: 'turnstile-box' });
    let token = '';

    const submit = async () => {
      if (!p.value) { toast('请输入密码', 'err'); return; }
      btn.disabled = true;
      btn.textContent = '验证中…';
      const result = await unlock(p.value, token);
      btn.disabled = false;
      btn.textContent = '进入';

      if (result === 'ok') showFiles();
      else if (result === 'not_found') showConfirmCreate(p.value, token);
      else if (result === 'bad_password') { toast('密码错误', 'err'); resetTurnstile(); }
      else if (result === 'turnstile') { toast('人机验证未通过，请重试', 'err'); resetTurnstile(); }
      else toast('无法连接服务器，请稍后重试', 'err');
    };

    p.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    btn.addEventListener('click', submit);

    body.append(
      el('p', { class: 'muted small', text: '输入密码进入保险箱。同一个密码在任何设备上都能打开同一个保险箱。' }),
      el('div', { class: 'field' }, p),
      tsBox,
      el('div', { class: 'row', style: { marginTop: '16px' } }, btn)
    );
    mountTurnstile(tsBox, (t) => { token = t; });
    p.focus();
  }

  function showConfirmCreate(password, token) {
    body.innerHTML = '';
    const create = async () => {
      try {
        await createVault(password, token);
        toast('保险箱已创建', 'ok');
        showFiles();
      } catch (err) {
        toast(err.message || '创建失败', 'err');
      }
    };
    body.append(
      el('p', { class: 'muted', text: '这个密码还没有对应的保险箱。要现在创建一个吗？' }),
      el('div', { class: 'hint', text: '密码只用于派生加密密钥，不会上传。忘记密码后文件无法恢复。' }),
      el(
        'div',
        { class: 'row', style: { marginTop: '16px' } },
        el('button', { class: 'btn btn-primary', onclick: create }, '创建保险箱'),
        el('button', { class: 'btn', onclick: showPassword }, '返回')
      )
    );
  }

  async function showFiles() {
    body.innerHTML = '';
    const list = el('div', { class: 'vault-list' });
    const usage = el('div', { class: 'vault-usage small muted' });

    const renderUsage = (data) => {
      const pct = data.quota ? Math.min(100, Math.round((data.used / data.quota) * 100)) : 0;
      usage.innerHTML = '';
      usage.append(
        el('div', { class: 'vault-bar' }, el('div', { class: 'vault-bar-fill', style: { width: pct + '%' } })),
        el('div', {
          text:
            '已用 ' + formatBytes(data.used) +
            ' / ' + (data.quota ? formatBytes(data.quota) : '—') +
            ' · 文件保留 ' + data.retentionDays + ' 天',
        })
      );
    };

    const refresh = async () => {
      list.innerHTML = '<div class="hint">加载中…</div>';
      let data = { files: [], used: 0, quota: 0, retentionDays: 0 };
      try {
        data = await listFiles();
      } catch (err) {
        list.innerHTML = '';
        list.appendChild(el('div', { class: 'hint', text: err.message || '加载失败' }));
        return;
      }
      renderUsage(data);
      const items = data.files;
      list.innerHTML = '';
      if (!items.length) {
        list.appendChild(el('div', { class: 'hint', text: '还没有文件。点「添加文件」保存第一个。' }));
        return;
      }
      items.forEach((item) => {
        list.appendChild(
          el(
            'div',
            { class: 'vault-item' },
            el(
              'div',
              { class: 'vault-meta' },
              el('div', { class: 'name', title: item.name, text: item.name }),
              el('div', { class: 'stat', text: formatBytes(item.size) + ' · ' + new Date(item.createdAt).toLocaleString() })
            ),
            el('button', {
              class: 'btn btn-sm',
              onclick: async () => {
                try {
                  const blob = await getFileBlob(item.id, item.iv);
                  downloadBlob(blob, item.name);
                } catch {
                  toast('下载失败', 'err');
                }
              },
            }, '下载'),
            el('button', {
              class: 'btn btn-sm',
              onclick: async () => {
                try {
                  await removeFile(item.id);
                  refresh();
                } catch {
                  toast('删除失败', 'err');
                }
              },
            }, '删除')
          )
        );
      });
    };

    const picker = el('input', { type: 'file', multiple: '' });
    picker.addEventListener('change', async () => {
      const files = Array.from(picker.files || []);
      if (!files.length) return;
      toast('正在加密上传…');
      try {
        const n = await addFiles(files);
        toast('已保存 ' + n + ' 个文件', 'ok');
      } catch (err) {
        toast(err.message || '上传失败', 'err');
      }
      picker.value = '';
      refresh();
    });

    body.append(
      el(
        'div',
        { class: 'row', style: { marginBottom: '14px' } },
        el('button', { class: 'btn btn-primary', onclick: () => picker.click() }, '添加文件'),
        el('button', { class: 'btn', onclick: () => { lock(); showPassword(); } }, '锁定')
      ),
      usage,
      list
    );

    await refresh();
  }
}
