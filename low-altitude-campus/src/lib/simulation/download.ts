'use client';
import type { ExportFile } from './export';
/** 仅触发浏览器下载请求，不能承诺用户已在磁盘保存。 */
export async function downloadFile(file: ExportFile): Promise<void> {
  if (typeof window === 'undefined') throw new Error('导出需要浏览器环境');
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mime }));
  const anchor = document.createElement('a');
  try { anchor.href = url; anchor.download = file.filename; document.body.appendChild(anchor); anchor.click(); }
  finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}
