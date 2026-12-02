import { el } from '../utils.js';

export const meta = {
  title: '关于',
  desc: 'JI Tool 是什么，以及它怎么赚钱。',
};

export function render(root) {
  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: '关于 JI Tool' }), el('p', { text: meta.desc })),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '所有功能免费'),
      el(
        'p',
        { class: 'muted', style: { margin: 0 } },
        '图片压缩、格式互转、裁剪、批量加水印、纯色背景生成、音频播放 —— 全部免费，不限次数，不限文件数量（单文件上限 200 MB）。'
      )
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '文件不上传'),
      el(
        'p',
        { class: 'muted', style: { margin: 0 } },
        '所有处理都在你的浏览器里完成，图片和音频不会发送到任何服务器。关掉网络也能继续用已经打开的页面处理文件。'
      )
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '关于广告'),
      el(
        'p',
        { class: 'muted', style: { margin: 0 } },
        '站点通过页面上的广告维持运营，这是我们唯一的收入来源，所以功能才能一直免费。如果广告影响了使用体验，欢迎反馈。'
      )
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, '技术栈'),
      el(
        'ul',
        { class: 'small muted', style: { margin: 0, paddingLeft: '18px' } },
        el('li', { text: '纯前端：原生 ES Module + Canvas，无框架、无构建步骤' }),
        el('li', { text: '托管：Cloudflare Workers 静态资源' }),
        el('li', { text: 'ZIP 打包：自己实现的零依赖 ZIP 写入' })
      )
    )
  );
}
