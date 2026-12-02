import { el, loadImage, canvasToBlob, baseName, extFor, toast } from '../utils.js';
import { applyFileLimits, limits } from '../premium.js';
import { enableDrop, processBatch, renderResults, drawToCanvas } from '../imagebatch.js';

export const meta = {
  title: '图片压缩',
  desc: '在浏览器本地压缩 JPG / PNG / WebP，画质可调，文件不会上传到服务器。',
};

export function render(root) {
  const lim = limits();
  let busy = false;

  const quality = el('input', { type: 'range', min: '30', max: '100', value: '80' });
  const qualityVal = el('span', { class: 'small muted', text: '80%' });
  quality.addEventListener('input', () => { qualityVal.textContent = quality.value + '%'; });

  const maxWidth = el('input', { type: 'number', min: '0', step: '10', placeholder: '不限制', value: '' });
  const format = el(
    'select',
    {},
    el('option', { value: 'auto' }, '保持原格式'),
    el('option', { value: 'image/jpeg' }, 'JPEG'),
    el('option', { value: 'image/webp' }, 'WebP'),
    el('option', { value: 'image/png' }, 'PNG')
  );

  const results = el('div', {});
  const zone = el(
    'div',
    { class: 'dropzone' },
    el('strong', { text: '点击选择图片，或把图片拖到这里' }),
    el('small', { text: `支持 JPG / PNG / WebP / GIF 首帧 · 单文件上限 ${lim.maxFileMB} MB · 一次最多 ${lim.batch} 张` })
  );

  async function handleFiles(files) {
    if (busy) return;
    const accepted = applyFileLimits(files);
    if (!accepted.length) return;

    busy = true;
    zone.classList.add('hidden');
    results.innerHTML = '<div class="summary"><span>正在压缩…</span></div>';

    const q = Number(quality.value) / 100;
    const mw = Number(maxWidth.value) || 0;

    const out = await processBatch(accepted, async (file) => {
      const img = await loadImage(file);
      const canvas = drawToCanvas(img, { maxWidth: mw });
      let type = format.value;
      if (type === 'auto') type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, type, q);
      return { name: `${baseName(file.name)}-compressed.${extFor(type)}`, blob };
    });

    busy = false;
    zone.classList.remove('hidden');
    renderResults(results, out);
    if (out.length) toast(`压缩完成，共 ${out.length} 张`, 'ok');
  }

  enableDrop(zone, handleFiles);

  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: meta.title }), el('p', { text: meta.desc })),
    el('div', { class: 'card' }, zone),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '压缩设置'),
      el(
        'div',
        { class: 'row' },
        el('div', { class: 'field grow' }, el('label', {}, '画质 ', qualityVal), quality),
        el('div', { class: 'field' }, el('label', { text: '最大宽度 (px)' }), maxWidth),
        el('div', { class: 'field' }, el('label', { text: '输出格式' }), format)
      ),
      el('div', { class: 'hint', text: '提示：画质 70–85% 通常能在肉眼几乎无差别的情况下把体积减少 60% 以上；PNG 为无损格式，画质滑块对它无效。' })
    ),
    results
  );
}
