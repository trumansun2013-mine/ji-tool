import { el, loadImage, canvasToBlob, baseName, extFor, downloadBlob, toast, clamp } from '../utils.js';
import { pickImages } from '../imagebatch.js';

export const meta = {
  title: '图片裁剪',
  desc: '拖动鼠标框选区域，或使用预设比例裁剪，支持导出 PNG / JPEG / WebP。',
};

const PRESETS = [
  { label: '自由', ratio: 0 },
  { label: '1:1', ratio: 1 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '3:4', ratio: 3 / 4 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '9:16', ratio: 9 / 16 },
];

export function render(root) {
  let img = null;
  let scale = 1;
  let dw = 0;
  let dh = 0;
  let ratio = 0;
  let crop = null;
  let drag = null;

  const canvas = el('canvas');
  const ctx = canvas.getContext('2d');
  const info = el('div', { class: 'small muted', text: '尚未选择图片' });
  const results = el('div', {});

  const zone = el(
    'div',
    { class: 'dropzone' },
    el('strong', { text: '点击选择一张图片' }),
    el('small', { text: '支持 JPG / PNG / WebP' })
  );

  const presetBar = el('div', { class: 'row', style: { marginBottom: '14px' } });
  PRESETS.forEach((p) => {
    presetBar.appendChild(
      el(
        'button',
        {
          class: 'btn btn-sm' + (p.ratio === 0 ? ' btn-primary' : ''),
          onclick: (e) => {
            ratio = p.ratio;
            Array.from(presetBar.children).forEach((b) => b.classList.remove('btn-primary'));
            e.currentTarget.classList.add('btn-primary');
            if (ratio && crop) {
              crop = fitRatio(crop, ratio);
              draw();
            }
          },
        },
        p.label
      )
    );
  });

  const format = el(
    'select',
    {},
    el('option', { value: 'image/png' }, 'PNG'),
    el('option', { value: 'image/jpeg' }, 'JPEG'),
    el('option', { value: 'image/webp' }, 'WebP')
  );
  const quality = el('input', { type: 'range', min: '50', max: '100', value: '92' });

  const editor = el(
    'div',
    { class: 'card hidden' },
    el('h2', {}, '裁剪区域'),
    presetBar,
    el('div', { class: 'preview-center' }, el('div', { class: 'canvas-wrap' }, canvas)),
    el('div', { class: 'row', style: { marginTop: '14px' } }, info),
    el(
      'div',
      { class: 'row', style: { marginTop: '14px' } },
      el('div', { class: 'field' }, el('label', { text: '输出格式' }), format),
      el('div', { class: 'field grow' }, el('label', { text: '质量（JPEG / WebP）' }), quality),
      el('button', { class: 'btn btn-primary', onclick: doCrop }, '裁剪并下载')
    ),
    el('div', { class: 'hint', text: '在图片上拖动可以框选新区域；拖动框内可移动；拖动四个角可调整大小。' })
  );

  function fitRatio(rect, r) {
    let w = rect.w;
    let h = w / r;
    if (h > dh) { h = dh; w = h * r; }
    if (w > dw) { w = dw; h = w / r; }
    return { x: clamp(rect.x, 0, dw - w), y: clamp(rect.y, 0, dh - h), w, h };
  }

  function draw() {
    if (!img) return;
    ctx.clearRect(0, 0, dw, dh);
    ctx.drawImage(img, 0, 0, dw, dh);
    if (!crop || crop.w < 2 || crop.h < 2) return;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, dw, crop.y);
    ctx.fillRect(0, crop.y + crop.h, dw, dh - crop.y - crop.h);
    ctx.fillRect(0, crop.y, crop.x, crop.h);
    ctx.fillRect(crop.x + crop.w, crop.y, dw - crop.x - crop.w, crop.h);
    ctx.restore();

    ctx.strokeStyle = '#2f7cf6';
    ctx.lineWidth = 2;
    ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);

    // 三分线
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(crop.x + (crop.w * i) / 3, crop.y);
      ctx.lineTo(crop.x + (crop.w * i) / 3, crop.y + crop.h);
      ctx.moveTo(crop.x, crop.y + (crop.h * i) / 3);
      ctx.lineTo(crop.x + crop.w, crop.y + (crop.h * i) / 3);
      ctx.stroke();
    }

    // 四角手柄
    const s = 9;
    ctx.fillStyle = '#2f7cf6';
    for (const [hx, hy] of [
      [crop.x, crop.y],
      [crop.x + crop.w, crop.y],
      [crop.x, crop.y + crop.h],
      [crop.x + crop.w, crop.y + crop.h],
    ]) {
      ctx.fillRect(hx - s / 2, hy - s / 2, s, s);
    }

    const ow = Math.round(crop.w / scale);
    const oh = Math.round(crop.h / scale);
    info.textContent = `选区 ${ow} × ${oh} px（原图 ${img.naturalWidth} × ${img.naturalHeight}）`;
  }

  function pos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * dw,
      y: ((e.clientY - rect.top) / rect.height) * dh,
    };
  }

  function hit(p) {
    if (!crop) return null;
    const t = 14;
    const corners = [
      ['nw', crop.x, crop.y],
      ['ne', crop.x + crop.w, crop.y],
      ['sw', crop.x, crop.y + crop.h],
      ['se', crop.x + crop.w, crop.y + crop.h],
    ];
    for (const [name, x, y] of corners) {
      if (Math.abs(p.x - x) < t && Math.abs(p.y - y) < t) return name;
    }
    if (p.x > crop.x && p.x < crop.x + crop.w && p.y > crop.y && p.y < crop.y + crop.h) return 'move';
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!img) return;
    canvas.setPointerCapture(e.pointerId);
    const p = pos(e);
    const h = hit(p);
    if (h === 'move') {
      drag = { mode: 'move', start: p, orig: { ...crop } };
    } else if (h) {
      drag = { mode: 'corner', corner: h, orig: { ...crop } };
    } else {
      drag = { mode: 'new', start: p };
      crop = { x: p.x, y: p.y, w: 0, h: 0 };
    }
    draw();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!img) return;
    const p = pos(e);
    if (!drag) {
      const h = hit(p);
      canvas.style.cursor = h === 'move' ? 'move' : h ? 'nwse-resize' : 'crosshair';
      return;
    }

    if (drag.mode === 'new') {
      const x = Math.min(drag.start.x, p.x);
      const y = Math.min(drag.start.y, p.y);
      let w = Math.abs(p.x - drag.start.x);
      let h = Math.abs(p.y - drag.start.y);
      if (ratio) {
        if (w / h > ratio) h = w / ratio; else w = h * ratio;
        w = Math.min(w, dw - x);
        h = Math.min(h, dh - y);
        if (w / h > ratio) w = h * ratio; else h = w / ratio;
      }
      crop = { x, y, w, h };
    } else if (drag.mode === 'move') {
      crop = {
        x: clamp(drag.orig.x + (p.x - drag.start.x), 0, dw - drag.orig.w),
        y: clamp(drag.orig.y + (p.y - drag.start.y), 0, dh - drag.orig.h),
        w: drag.orig.w,
        h: drag.orig.h,
      };
    } else if (drag.mode === 'corner') {
      const c = drag.corner;
      const fixedX = c.includes('w') ? drag.orig.x + drag.orig.w : drag.orig.x;
      const fixedY = c.includes('n') ? drag.orig.y + drag.orig.h : drag.orig.y;
      let w = Math.abs(p.x - fixedX);
      let h = Math.abs(p.y - fixedY);
      const maxW = c.includes('w') ? fixedX : dw - fixedX;
      const maxH = c.includes('n') ? fixedY : dh - fixedY;
      if (ratio) {
        w = Math.min(w, maxW, maxH * ratio);
        h = w / ratio;
      } else {
        w = Math.min(w, maxW);
        h = Math.min(h, maxH);
      }
      w = Math.max(10, w);
      h = Math.max(10, h);
      crop = {
        x: c.includes('w') ? fixedX - w : fixedX,
        y: c.includes('n') ? fixedY - h : fixedY,
        w,
        h,
      };
    }
    draw();
  });

  canvas.addEventListener('pointerup', () => {
    if (drag && crop && (crop.w < 8 || crop.h < 8)) {
      crop = { x: 0, y: 0, w: dw, h: dh };
      if (ratio) crop = fitRatio(crop, ratio);
    }
    drag = null;
    draw();
  });

  async function doCrop() {
    if (!img || !crop) return;
    const sx = crop.x / scale;
    const sy = crop.y / scale;
    const sw = crop.w / scale;
    const sh = crop.h / scale;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(sw));
    out.height = Math.max(1, Math.round(sh));
    const octx = out.getContext('2d');
    if (format.value === 'image/jpeg') {
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, out.width, out.height);
    }
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
    const blob = await canvasToBlob(out, format.value, Number(quality.value) / 100);
    downloadBlob(blob, `${baseName(img.dataset.name || 'crop')}-crop.${extFor(format.value)}`);
    toast('裁剪完成', 'ok');
  }

  async function loadFile(file) {
    img = await loadImage(file);
    img.dataset.name = file.name;
    const maxW = 900;
    const maxH = 560;
    scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    dw = Math.round(img.naturalWidth * scale);
    dh = Math.round(img.naturalHeight * scale);
    canvas.width = dw;
    canvas.height = dh;
    crop = { x: 0, y: 0, w: dw, h: dh };
    if (ratio) crop = fitRatio(crop, ratio);
    zone.classList.add('hidden');
    editor.classList.remove('hidden');
    draw();
  }

  zone.addEventListener('click', async () => {
    const files = await pickImages({ multiple: false });
    if (files[0]) loadFile(files[0]);
  });

  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: meta.title }), el('p', { text: meta.desc })),
    el('div', { class: 'card' }, zone),
    editor,
    results
  );
}
