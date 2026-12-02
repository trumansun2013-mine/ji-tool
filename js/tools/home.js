import { el } from '../utils.js';

export const meta = { title: 'JI Tool', desc: '在线图片与音频工具箱' };

const TOOLS = [
  { route: 'compress', ico: '🗜️', name: '图片压缩', desc: '画质可调，体积最多减少 80%' },
  { route: 'convert', ico: '🔄', name: '格式互转', desc: 'PNG / JPEG / WebP / AVIF 互转' },
  { route: 'crop', ico: '✂️', name: '图片裁剪', desc: '自由框选或按比例裁剪' },
  { route: 'watermark', ico: '💧', name: '批量加水印', desc: '文字或 Logo，一次处理多张' },
  { route: 'background', ico: '🎨', name: '纯色背景生成', desc: '任意尺寸纯色 / 渐变背景图' },
  { route: 'audio', ico: '🎧', name: '音频播放', desc: '本地音频播放列表与倍速' },
];

export function render(root) {
  root.append(
    el(
      'div',
      { class: 'hero' },
      el('h1', {}, '浏览器里的', el('em', { text: '图片与音频' }), '工具箱'),
      el('p', { text: '压缩、转换、裁剪、加水印、生成背景、播放音频 —— 全部在本地完成，文件不会离开你的设备。' })
    ),
    el(
      'div',
      { class: 'tool-grid' },
      ...TOOLS.map((t) =>
        el(
          'a',
          { class: 'tool-card', href: `#/${t.route}` },
          el('div', { class: 'ico', text: t.ico }),
          el('h3', { text: t.name }),
          el('p', { text: t.desc })
        )
      )
    ),
    el(
      'div',
      { class: 'card', style: { marginTop: '22px' } },
      el('h2', {}, '为什么用 JI Tool'),
      el(
        'div',
        { class: 'grid-2 small muted' },
        el('div', {}, el('strong', { style: { color: 'var(--text)' }, text: '🔒 隐私安全' }), el('p', { text: '所有处理都在你的浏览器里完成，图片和音频不会上传到任何服务器。' })),
        el('div', {}, el('strong', { style: { color: 'var(--text)' }, text: '⚡ 无需安装' }), el('p', { text: '打开网页就能用，手机和电脑都支持。' })),
        el('div', {}, el('strong', { style: { color: 'var(--text)' }, text: '♾️ 完全免费' }), el('p', { text: '不限使用次数、不限文件数量，单文件最大 200 MB。' })),
        el('div', {}, el('strong', { style: { color: 'var(--text)' }, text: '📦 批量打包' }), el('p', { text: '一次处理 50 个文件，结果可打包成 ZIP 下载。' }))
      )
    )
  );
}
