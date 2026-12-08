import { el, loadImage, canvasToBlob, baseName, extFor, toast } from '../utils.js';
import { applyFileLimits, limits, isPro, requirePro } from '../premium.js';
import { enableDrop, processBatch, renderResults } from '../imagebatch.js';

export const meta = {
  title: '批量加水印',
  desc: '一次给多张图片加上文字或图片水印，位置、大小、透明度、角度均可调。',
};

const POSITIONS = [
  ['nw', '左上'], ['n', '上中'], ['ne', '右上'],
  ['w', '左中'], ['c', '居中'], ['e', '右中'],
  ['sw', '左下'], ['s', '下中'], ['se', '右下'],
];

export function render(root) {
  const lim = limits();
  let busy = false;
  let logoImg = null;

  const type = el(
    'select',
    {},
    el('option', { value: 'text' }, '文字水印'),
    el('option', { value: 'image' }, '图片水印（Logo）')
  );

  const text = el('input', { type: 'text', value: '© jitool.stream', placeholder: '水印文字' });
  const size = el('input', { type: 'range', min: '1', max: '20', value: '5' });
  const sizeVal = el('span', { class: 'small muted', text: '5%' });
  size.addEventListener('input', () => { sizeVal.textContent = size.value + '%'; });

  const color = el('input', { type: 'color', value: '#ffffff' });
  const opacity = el('input', { type: 'range', min: '5', max: '100', value: '60' });
  const opacityVal = el('span', { class: 'small muted', text: '60%' });
  opacity.addEventListener('input', () => { opacityVal.textContent = opacity.value + '%'; });

  const rotate = el('input', { type: 'range', min: '-90', max: '90', value: '0' });
  const rotateVal = el('span', { class: 'small muted', text: '0°' });
  rotate.addEventListener('input', () => { rotateVal.textContent = rotate.value + '°'; });

  const position = el('select', {});
  POSITIONS.forEach(([v, l]) => position.appendChild(el('option', { value: v }, l)));

  const tile = el('input', { type: 'checkbox' });
  const logoBtn = el('button', { class: 'btn btn-sm hidden' }, '选择 Logo 图片');
  const logoName = el('span', { class: 'small muted', text: '未选择' });

  const textFields = el('div', { class: 'field grow' }, el('label', { text: '水印文字' }), text);
  const logoField = el('div', { class: 'field grow hidden' }, el('label', { text: 'Logo 图片' }), el('div', { class: 'row' }, logoBtn, logoName));

  type.addEventListener('change', () => {
    const isText = type.value === 'text';
    textFields.classList.toggle('hidden', !isText);
    logoField.classList.toggle('hidden', isText);
  });

  logoBtn.addEventListener('click', () => {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      if (!f) return;
      logoImg = await loadImage(f);
      logoName.textContent = f.name;
    });
    input.click();
  });

  tile.addEventListener('change', () => {
    if (tile.checked && !isPro()) {
      tile.checked = false;
      requirePro('水印平铺');
    }
  });

  const results = el('div', {});
  const zone = el(
    'div',
    { class: 'dropzone' },
    el('strong', { text: '点击选择图片，或把图片拖到这里' }),
    el('small', { text: `单文件上限 ${lim.maxFileMB} MB · 一次最多 ${lim.batch} 张` })
  );

  function drawWatermark(canvas, img) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const alpha = Number(opacity.value) / 100;
    const angle = (Number(rotate.value) * Math.PI) / 180;
    const margin = Math.round(Math.min(W, H) * 0.03);

    ctx.save();
    ctx.globalAlpha = alpha;

    if (type.value === 'text') {
      const fontSize = Math.max(10, Math.round((Math.min(W, H) * Number(size.value)) / 100));
      ctx.font = `600 ${fontSize}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = color.value;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      if (tile.checked) {
        const stepX = ctx.measureText(text.value || ' ').width + fontSize * 2;
        const stepY = fontSize * 3;
        ctx.translate(W / 2, H / 2);
        ctx.rotate(angle);
        ctx.translate(-W / 2, -H / 2);
        for (let y = -H; y < H * 2; y += stepY) {
          for (let x = -W; x < W * 2; x += stepX) {
            ctx.fillText(text.value, x, y);
          }
        }
      } else {
        const tw = ctx.measureText(text.value).width;
        const th = fontSize;
        const { x, y } = anchor(position.value, W, H, tw, th, margin);
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillText(text.value, 0, 0);
      }
    } else if (logoImg) {
      const targetW = Math.round((W * Number(size.value) * 3) / 100);
      const targetH = Math.round((targetW * logoImg.naturalHeight) / logoImg.naturalWidth);
      const { x, y } = anchor(position.value, W, H, targetW, targetH, margin);
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.drawImage(logoImg, -targetW / 2, -targetH / 2, targetW, targetH);
    }
    ctx.restore();
  }

  function anchor(pos, W, H, w, h, m) {
    const left = m + w / 2;
    const right = W - m - w / 2;
    const top = m + h / 2;
    const bottom = H - m - h / 2;
    const cx = W / 2;
    const cy = H / 2;
    const map = {
      nw: [left, top], n: [cx, top], ne: [right, top],
      w: [left, cy], c: [cx, cy], e: [right, cy],
      sw: [left, bottom], s: [cx, bottom], se: [right, bottom],
    };
    const [x, y] = map[pos] || map.se;
    return { x, y };
  }

  async function handleFiles(files) {
    if (busy) return;
    if (type.value === 'image' && !logoImg) {
      toast('请先选择 Logo 图片', 'err');
      return;
    }
    if (type.value === 'text' && !text.value.trim()) {
      toast('请输入水印文字', 'err');
      return;
    }
    const accepted = applyFileLimits(files);
    if (!accepted.length) return;

    busy = true;
    zone.classList.add('hidden');
    results.innerHTML = '<div class="summary"><span>正在添加水印…</span></div>';

    const out = await processBatch(accepted, async (file) => {
      const img = await loadImage(file);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      drawWatermark(canvas, img);
      const ext = file.type === 'image/png' ? 'png' : 'jpg';
      const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, mime, 0.92);
      return { name: `${baseName(file.name)}-wm.${extFor(mime)}`, blob };
    });

    busy = false;
    zone.classList.remove('hidden');
    renderResults(results, out);
    if (out.length) toast(`已处理 ${out.length} 张`, 'ok');
  }

  enableDrop(zone, handleFiles);

  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: meta.title }), el('p', { text: meta.desc })),
    el('div', { class: 'card' }, zone),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '水印设置'),
      el('div', { class: 'row', style: { marginBottom: '14px' } }, el('div', { class: 'field' }, el('label', { text: '水印类型' }), type), textFields, logoField),
      el(
        'div',
        { class: 'row' },
        el('div', { class: 'field grow' }, el('label', {}, '大小 ', sizeVal), size),
        el('div', { class: 'field grow' }, el('label', {}, '不透明度 ', opacityVal), opacity),
        el('div', { class: 'field grow' }, el('label', {}, '旋转 ', rotateVal), rotate),
        el('div', { class: 'field' }, el('label', { text: '位置' }), position),
        el('div', { class: 'field' }, el('label', { text: '颜色' }), color)
      ),
      el(
        'div',
        { class: 'row', style: { marginTop: '14px' } },
        el('label', { class: 'small muted', style: { display: 'flex', alignItems: 'center', gap: '7px' } },
          tile, '平铺整张图片')
      )
    ),
    results
  );
}
