import { $, $$ } from './utils.js';
import { openVaultDialog } from './vault.js';

import * as home from './tools/home.js';
import * as compress from './tools/compress.js';
import * as convert from './tools/convert.js';
import * as crop from './tools/crop.js';
import * as watermark from './tools/watermark.js';
import * as background from './tools/background.js';
import * as audio from './tools/audio.js';
import * as about from './tools/about.js';

const ROUTES = {
  '': home,
  home,
  compress,
  convert,
  crop,
  watermark,
  background,
  audio,
  about,
};

const app = $('#app');

function currentRoute() {
  const hash = location.hash.replace(/^#\/?/, '').split('?')[0];
  return hash || '';
}

function setActiveNav(route) {
  $$('#nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.route === route);
  });
}

function renderRoute() {
  const route = currentRoute();
  const mod = ROUTES[route] || home;
  app.innerHTML = '';
  try {
    mod.render(app);
  } catch (err) {
    console.error(err);
    app.innerHTML = '<div class="card"><h2>页面加载出错</h2><p class="muted">请刷新页面重试。</p></div>';
  }
  setActiveNav(route);
  document.title = route && route !== 'home'
    ? `${mod.meta?.title || 'JI Tool'} · JI Tool`
    : 'JI Tool — 在线图片与音频工具箱';
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', renderRoute);

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

const versionLink = document.getElementById('version-link');
if (versionLink) {
  versionLink.addEventListener('click', (e) => {
    e.preventDefault();
    openVaultDialog();
  });
}

renderRoute();
