/** 展示层的格式化：路径拆分与相对时间，供侧栏、详情页共用 */

export function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.round((now - at) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.round(hours / 24)
  if (days === 1) return '昨天'
  if (days < 30) return `${days} 天前`
  return new Date(at).toLocaleDateString('zh-CN')
}

/** 「2026/11/28 14:32」这种完整时刻，用于启动记录 */
export function absoluteTime(at: number): string {
  return new Date(at).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** 可执行文件名：完整路径必然被截断，列表里只放文件名 */
export function fileName(path: string): string {
  const segments = path.split(/[\\/]/).filter(Boolean)
  return segments.at(-1) ?? path
}

/** 可执行文件所在目录，用于「工作目录默认为此」的展示 */
export function parentDir(path: string): string {
  const segments = path.split(/[\\/]/).filter(Boolean)
  if (segments.length < 2) return ''
  const root = /^[A-Za-z]:/.test(path) ? `${segments[0]}\\` : '/'
  return root + segments.slice(1, -1).join('\\')
}
