// 批量图片工具的共用逻辑：选文件、拖拽、结果列表、打包下载
import { el, formatBytes, downloadBlob, toast } from './utils.js';
import { isPro, requirePro } from './premium.js';
import { createZip } from './zip.js';

export function pickImages({ multiple = true, accept = 'image/*' } = {}) {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept, multiple: multiple ? '' : null });
    input.addEventListener('change', () => resolve(Array.from(input.files || [])));
    input.click();
  });
}

export function enableDrop(zone, handler) {
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  ['dragenter', 'dragover'].forEach((ev) =>
    zone.addEventListener(ev, (e) => { stop(e); zone.classList.add('drag'); })
  );
  ['dragleave', 'drop'].forEach((ev) =>
    zone.addEventListener(ev, (e) => { stop(e); zone.classList.remove('drag'); })
  );
  zone.addEventListener('drop', (e) => {
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) handler(files);
  });
  zone.addEventListener('click', async () => {
    const files = await pickImages({ multiple: true });
    if (files.length) handler(files);
  });
}

/** 逐张处理，返回结果数组；单张失败不会中断整批 */
export async function processBatch(files, fn, onProgress) {
  const results = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i, files.length, file);
    try {
      const out = await fn(file, i);
      results.push({ name: out.name, blob: out.blob, before: file.size, after: out.blob.size });
    } catch (err) {
      console.error(err);
      toast(`${file.name} 处理失败：${err.message}`, 'err');
    }
  }
  onProgress?.(files.length, files.length, null);
  return results;
}

export function renderResults(container, results) {
  container.innerHTML = '';
  if (!results.length) return;

  const totalBefore = results.reduce((n, r) => n + r.before, 0);
  const totalAfter = results.reduce((n, r) => n + r.after, 0);
  const saved = totalBefore - totalAfter;
  const pct = totalBefore ? Math.round((saved / totalBefore) * 100) : 0;

  const summary = el(
    'div',
    { class: 'summary' },
    el('span', {}, '文件数 ', el('b', { text: String(results.length) })),
    el('span', {}, '原始 ', el('b', { text: formatBytes(totalBefore) })),
    el('span', {}, '输出 ', el('b', { text: formatBytes(totalAfter) })),
    el('span', {}, saved >= 0 ? '节省 ' : '增加 ', el('b', { text: formatBytes(Math.abs(saved)) + ` (${Math.abs(pct)}%)` }))
  );

  const list = el('div', { class: 'results' });
  for (const r of results) {
    const url = URL.createObjectURL(r.blob);
    const diff = r.before - r.after;
    const ratio = r.before ? Math.round((diff / r.before) * 100) : 0;
    list.appendChild(
      el(
        'div',
        { class: 'result' },
        el('img', { src: url, alt: '', loading: 'lazy' }),
        el(
          'div',
          { class: 'meta' },
          el('div', { class: 'name', title: r.name, text: r.name }),
          el(
            'div',
            { class: 'stat' },
            `${formatBytes(r.before)} → ${formatBytes(r.after)} `,
            el('span', { class: diff >= 0 ? 'good' : 'bad', text: `(${diff >= 0 ? '-' : '+'}${Math.abs(ratio)}%)` })
          )
        ),
        el('button', { class: 'btn btn-sm', onclick: () => downloadBlob(r.blob, r.name) }, '下载')
      )
    );
  }

  container.appendChild(summary);
  container.appendChild(
    el(
      'div',
      { class: 'row', style: { marginBottom: '14px' } },
      el('button', { class: 'btn btn-primary', onclick: () => downloadAll(results) }, '下载全部'),
      el('button', { class: 'btn btn-ghost', onclick: () => { container.innerHTML = ''; } }, '清空结果')
    )
  );
  container.appendChild(list);
}

export async function downloadAll(results) {
  if (!results.length) return;
  if (results.length === 1) {
    downloadBlob(results[0].blob, results[0].name);
    return;
  }
  if (!isPro()) {
    requirePro('批量打包下载 ZIP');
    return;
  }
  const entries = [];
  for (const r of results) {
    const buf = new Uint8Array(await r.blob.arrayBuffer());
    entries.push({ name: r.name, data: buf });
  }
  const zip = createZip(entries);
  downloadBlob(zip, `jitool-${Date.now()}.zip`);
  toast(`已打包 ${results.length} 个文件`, 'ok');
}

/** 缩放绘制到 canvas */
export function drawToCanvas(img, { maxWidth = 0, maxHeight = 0, background = null } = {}) {
  let w = img.naturalWidth;
  let h = img.naturalHeight;
  if (maxWidth > 0 && w > maxWidth) { h = Math.round((h * maxWidth) / w); w = maxWidth; }
  if (maxHeight > 0 && h > maxHeight) { w = Math.round((w * maxHeight) / h); h = maxHeight; }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}
