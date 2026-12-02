import { el, loadImage, canvasToBlob, baseName, extFor, toast, supportsType } from '../utils.js';
import { applyFileLimits, limits } from '../premium.js';
import { enableDrop, processBatch, renderResults, drawToCanvas } from '../imagebatch.js';

export const meta = {
  title: '格式互转',
  desc: 'PNG、JPEG、WebP、AVIF 之间互相转换，透明背景可自动填充指定颜色。',
};

export function render(root) {
  const lim = limits();
  let busy = false;

  const formats = [
    { value: 'image/jpeg', label: 'JPEG（体积小，不支持透明）' },
    { value: 'image/png', label: 'PNG（无损，支持透明）' },
    { value: 'image/webp', label: 'WebP（体积更小，支持透明）' },
    { value: 'image/avif', label: 'AVIF（压缩率最高，较新浏览器）' },
  ];

  const format = el('select', {});
  for (const f of formats) {
    const supported = supportsType(f.value);
    format.appendChild(
      el('option', { value: f.value, disabled: supported ? null : '' }, f.label + (supported ? '' : ' — 当前浏览器不支持'))
    );
  }

  const quality = el('input', { type: 'range', min: '40', max: '100', value: '90' });
  const qualityVal = el('span', { class: 'small muted', text: '90%' });
  quality.addEventListener('input', () => { qualityVal.textContent = quality.value + '%'; });

  const bg = el('input', { type: 'color', value: '#ffffff' });

  const results = el('div', {});
  const zone = el(
    'div',
    { class: 'dropzone' },
    el('strong', { text: '点击选择图片，或把图片拖到这里' }),
    el('small', { text: `单文件上限 ${lim.maxFileMB} MB · 一次最多 ${lim.batch} 张` })
  );

  async function handleFiles(files) {
    if (busy) return;
    const accepted = applyFileLimits(files);
    if (!accepted.length) return;

    busy = true;
    zone.classList.add('hidden');
    results.innerHTML = '<div class="summary"><span>正在转换…</span></div>';

    const type = format.value;
    const q = Number(quality.value) / 100;
    const background = type === 'image/jpeg' ? bg.value : null;

    const out = await processBatch(accepted, async (file) => {
      const img = await loadImage(file);
      const canvas = drawToCanvas(img, { background });
      const blob = await canvasToBlob(canvas, type, q);
      return { name: `${baseName(file.name)}.${extFor(type)}`, blob };
    });

    busy = false;
    zone.classList.remove('hidden');
    renderResults(results, out);
    if (out.length) toast(`转换完成，共 ${out.length} 张`, 'ok');
  }

  enableDrop(zone, handleFiles);

  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: meta.title }), el('p', { text: meta.desc })),
    el('div', { class: 'card' }, zone),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '转换设置'),
      el(
        'div',
        { class: 'row' },
        el('div', { class: 'field grow' }, el('label', { text: '目标格式' }), format),
        el('div', { class: 'field grow' }, el('label', {}, '质量 ', qualityVal), quality),
        el('div', { class: 'field' }, el('label', { text: 'JPEG 背景色' }), bg)
      ),
      el('div', { class: 'hint', text: '转成 JPEG 时透明区域会被填充为上面的背景色；转成 PNG / WebP 则保留透明。' })
    ),
    results
  );
}
