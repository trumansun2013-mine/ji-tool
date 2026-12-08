import { el, canvasToBlob, downloadBlob, toast, rgbToHex } from '../utils.js';
import { isPro, requirePro } from '../premium.js';

export const meta = {
  title: '纯色背景生成',
  desc: '生成任意尺寸的纯色或渐变背景图，适合做壁纸、封面、占位图、PPT 背景。',
};

const SIZES = [
  ['1920 × 1080', 1920, 1080, '桌面壁纸'],
  ['1080 × 1080', 1080, 1080, '方形封面'],
  ['1080 × 1920', 1080, 1920, '手机壁纸'],
  ['2560 × 1440', 2560, 1440, '2K 壁纸'],
  ['3840 × 2160', 3840, 2160, '4K 壁纸'],
  ['1200 × 630', 1200, 630, '社交分享图'],
  ['800 × 600', 800, 600, '通用占位'],
];

const SWATCHES = [
  '#f6821f', '#e8453c', '#f5c451', '#35c48a', '#2f7cf6', '#7b5cf0',
  '#111318', '#2a303c', '#8b94a6', '#ffffff', '#f4f1ea', '#0b1f3a',
];

export function render(root) {
  let gradient = false;

  const color = el('input', { type: 'color', value: '#2f7cf6' });
  const hex = el('input', { type: 'text', value: '#2f7cf6', maxlength: '7' });
  const color2 = el('input', { type: 'color', value: '#7b5cf0' });
  const angle = el('input', { type: 'range', min: '0', max: '360', value: '135' });
  const angleVal = el('span', { class: 'small muted', text: '135°' });
  angle.addEventListener('input', () => { angleVal.textContent = angle.value + '°'; });

  const width = el('input', { type: 'number', min: '16', max: '8192', value: '1920' });
  const height = el('input', { type: 'number', min: '16', max: '8192', value: '1080' });

  const format = el(
    'select',
    {},
    el('option', { value: 'image/png' }, 'PNG'),
    el('option', { value: 'image/jpeg' }, 'JPEG')
  );

  const preview = el('canvas');
  const previewWrap = el('div', { class: 'canvas-wrap' }, preview);
  const sizeLabel = el('div', { class: 'small muted', text: '' });

  const swatchBar = el('div', { class: 'row', style: { marginTop: '12px' } });
  SWATCHES.forEach((c) =>
    swatchBar.appendChild(
      el('button', {
        class: 'btn btn-sm',
        style: { background: c, width: '34px', height: '28px', padding: '0', borderColor: 'rgba(255,255,255,0.15)' },
        title: c,
        onclick: () => { color.value = c; hex.value = c; draw(); },
      })
    )
  );

  const sizeBar = el('div', { class: 'row', style: { marginBottom: '14px' } });
  SIZES.forEach(([label, w, h, note]) =>
    sizeBar.appendChild(
      el('button', {
        class: 'btn btn-sm',
        title: note,
        onclick: () => { width.value = w; height.value = h; draw(); },
      }, label)
    )
  );

  const gradToggle = el('input', { type: 'checkbox' });
  gradToggle.addEventListener('change', () => {
    if (gradToggle.checked && !isPro()) {
      gradToggle.checked = false;
      requirePro('渐变背景');
      return;
    }
    gradient = gradToggle.checked;
    draw();
  });

  function paint(ctx, w, h) {
    if (gradient) {
      const rad = (Number(angle.value) * Math.PI) / 180;
      const cx = w / 2;
      const cy = h / 2;
      const len = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const g = ctx.createLinearGradient(
        cx - (Math.cos(rad) * len) / 2,
        cy - (Math.sin(rad) * len) / 2,
        cx + (Math.cos(rad) * len) / 2,
        cy + (Math.sin(rad) * len) / 2
      );
      g.addColorStop(0, color.value);
      g.addColorStop(1, color2.value);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = color.value;
    }
    ctx.fillRect(0, 0, w, h);
  }

  function draw() {
    const w = Math.max(16, Math.min(8192, Number(width.value) || 1920));
    const h = Math.max(16, Math.min(8192, Number(height.value) || 1080));
    const scale = Math.min(1, 640 / w, 380 / h);
    preview.width = Math.round(w * scale);
    preview.height = Math.round(h * scale);
    paint(preview.getContext('2d'), preview.width, preview.height);
    sizeLabel.textContent = `输出尺寸：${w} × ${h} px`;
  }

  color.addEventListener('input', () => { hex.value = color.value; draw(); });
  hex.addEventListener('input', () => {
    if (/^#[0-9a-fA-F]{6}$/.test(hex.value)) { color.value = hex.value; draw(); }
  });
  color2.addEventListener('input', draw);
  width.addEventListener('input', draw);
  height.addEventListener('input', draw);

  async function download() {
    const w = Math.max(16, Math.min(8192, Number(width.value) || 1920));
    const h = Math.max(16, Math.min(8192, Number(height.value) || 1080));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext('2d'), w, h);
    const blob = await canvasToBlob(canvas, format.value, 0.95);
    downloadBlob(blob, `background-${w}x${h}-${color.value.replace('#', '')}.${format.value === 'image/png' ? 'png' : 'jpg'}`);
    toast('背景图已生成', 'ok');
  }

  function randomColor() {
    const c = rgbToHex(Math.random() * 255, Math.random() * 255, Math.random() * 255);
    color.value = c;
    hex.value = c;
    draw();
  }

  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: meta.title }), el('p', { text: meta.desc })),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '常用尺寸'),
      sizeBar,
      el(
        'div',
        { class: 'row' },
        el('div', { class: 'field' }, el('label', { text: '宽度 (px)' }), width),
        el('div', { class: 'field' }, el('label', { text: '高度 (px)' }), height),
        el('div', { class: 'field' }, el('label', { text: '颜色' }), color),
        el('div', { class: 'field' }, el('label', { text: '色值' }), hex),
        el('button', { class: 'btn', onclick: randomColor }, '随机颜色')
      ),
      swatchBar,
      el(
        'div',
        { class: 'row', style: { marginTop: '16px' } },
        el('label', { class: 'small muted', style: { display: 'flex', alignItems: 'center', gap: '7px' } },
          gradToggle, '渐变背景'),
        el('div', { class: 'field' }, el('label', { text: '第二颜色' }), color2),
        el('div', { class: 'field grow' }, el('label', {}, '渐变角度 ', angleVal), angle)
      )
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '预览'),
      el('div', { class: 'preview-center' }, previewWrap),
      el('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'center' } }, sizeLabel),
      el(
        'div',
        { class: 'row', style: { marginTop: '14px', justifyContent: 'center' } },
        el('div', { class: 'field' }, el('label', { text: '格式' }), format),
        el('button', { class: 'btn btn-primary', onclick: download }, '下载背景图')
      )
    )
  );

  draw();
}
