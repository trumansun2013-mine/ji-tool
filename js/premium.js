// 站点采用广告模式：所有功能免费，不再区分套餐。
// 这里保留 limits / isPro / requirePro 等接口，方便以后想恢复付费时改回来。

import { toast } from './utils.js';

export const LIMITS = {
  free: { maxFileMB: 200, batch: 50, label: '免费' },
};

export function limits() {
  return LIMITS.free;
}

/** 广告模式下所有功能都可用 */
export function isPro() {
  return true;
}

/** 保留接口：永远放行 */
export function requirePro() {
  return true;
}

export function checkFiles(files) {
  const lim = limits();
  const maxBytes = lim.maxFileMB * 1024 * 1024;
  const tooBig = [];
  const accepted = [];
  for (const f of files) {
    if (f.size > maxBytes) tooBig.push(f);
    else accepted.push(f);
  }
  const overCount = accepted.length > lim.batch;
  return {
    accepted: overCount ? accepted.slice(0, lim.batch) : accepted,
    tooBig,
    overCount,
    limit: lim,
  };
}

export function applyFileLimits(files) {
  const res = checkFiles(files);
  if (res.tooBig.length) {
    toast(res.tooBig.length + ' 个文件超过 ' + res.limit.maxFileMB + ' MB 上限，已跳过', 'err');
  }
  if (res.overCount) {
    toast('一次最多处理 ' + res.limit.batch + ' 个文件，已截取前 ' + res.limit.batch + ' 个', 'err');
  }
  return res.accepted;
}

export function syncPlanBadge() {
  // 广告模式没有套餐标识
}
