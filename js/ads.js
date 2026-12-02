// 广告位配置与加载
//
// Social Bar 直接写在 index.html 的 </body> 前面（Adsterra 官方要求的位置），
// 这里只负责 Banner 和可选的 Popunder。

export const AD_CONFIG = {
  enabled: true,

  // Popunder：Adsterra 后台 → Popunder → GET CODE
  // 默认关闭。它会在用户点击页面任意位置时弹新窗口，对工具站跳出率影响很大，
  // 想开启就把下面这行的注释去掉：
  // popunder: 'https://abscloud.org/1/3d01ba6a89fbfa2f9d853d378888b647',
  popunder: '',

  // Banner：Adsterra 后台 → + AD UNIT → Banner → 复制 key（32 位字符串）
  banners: {
    top: { key: '190e4301aeb85b049a8420dd547e559f', width: 728, height: 90 },
    bottom: { key: 'cd757205393027052801282aee0d919d', width: 300, height: 250 },
  },
};

function injectScript(src) {
  if (!src) return;
  if (document.querySelector('script[data-ad-src="' + src + '"]')) return;
  const s = document.createElement('script');
  s.type = 'text/javascript';
  s.src = src;
  s.async = true;
  // 必须加，否则 Cloudflare Rocket Loader 会改写脚本导致广告不加载
  s.setAttribute('data-cfasync', 'false');
  s.dataset.adSrc = src;
  document.body.appendChild(s);
}

// 每个 banner 用独立 iframe 承载，避免多个广告单元互相覆盖 atOptions 全局变量
function renderBanner(slot, cfg) {
  const isNarrow = window.innerWidth < 768;
  const width = isNarrow ? Math.min(cfg.width, 300) : cfg.width;
  const height = isNarrow && cfg.width > 300 ? 250 : cfg.height;

  const iframe = document.createElement('iframe');
  iframe.width = String(width);
  iframe.height = String(height);
  iframe.style.width = width + 'px';
  iframe.style.height = height + 'px';
  iframe.style.maxWidth = '100%';
  iframe.style.border = '0';
  iframe.setAttribute('scrolling', 'no');
  iframe.setAttribute('title', 'advertisement');
  slot.appendChild(iframe);

  const doc = iframe.contentWindow.document;
  const options = JSON.stringify({
    key: cfg.key,
    format: 'iframe',
    height: height,
    width: width,
    params: {},
  });

  doc.open();
  doc.write(
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style>' +
      '</head><body>' +
      '<script type="text/javascript">atOptions = ' + options + ';<\/script>' +
      '<script type="text/javascript" src="//www.highperformanceformat.com/' + cfg.key + '/invoke.js"><\/script>' +
      '</body></html>'
  );
  doc.close();
}

let mounted = false;

export function mountAds() {
  if (!AD_CONFIG.enabled || mounted) return;
  mounted = true;

  injectScript(AD_CONFIG.popunder);

  document.querySelectorAll('[data-ad]').forEach((slot) => {
    const cfg = AD_CONFIG.banners[slot.dataset.ad];
    if (!cfg || !cfg.key) {
      slot.classList.add('is-empty');
      return;
    }
    renderBanner(slot, cfg);
  });
}
