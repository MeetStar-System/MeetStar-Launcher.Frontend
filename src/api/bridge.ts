import { invoke, hasHost, IpcError, IpcErrorCode } from './ipc'
import type { LauncherApp } from '../types'

/**
 * 启动器宿主 API 的类型化封装（IPC 方法名与契约一一对应）。
 * 在浏览器中调试时降级为空实现/示例行为，不影响 UI 预览。
 */
export const isDesktop = hasHost

export async function loadApps(): Promise<LauncherApp[]> {
  if (!hasHost()) return []
  return invoke<LauncherApp[]>('apps.load')
}

export async function saveApps(apps: LauncherApp[]): Promise<void> {
  if (!hasHost()) return
  await invoke('apps.save', apps)
}

/** 探测本机已安装的 P 社游戏（Steam 库）；只返回候选，不写入配置 */
export async function detectParadoxGames(): Promise<LauncherApp[]> {
  if (!hasHost()) return []
  return invoke<LauncherApp[]>('apps.detectParadox')
}

export async function launchApp(name: string): Promise<void> {
  if (!hasHost()) {
    console.warn(`[browser] launchApp('${name}') 仅在 WebView2 内可用`)
    return
  }
  await invoke('app.launch', name)
}

/** 读取游戏安装目录声明的版本串；没有 launcher-settings.json 时返回 null */
export async function loadGameVersion(executablePath: string): Promise<string | null> {
  if (!hasHost()) return null
  return invoke<string | null>('app.version', { executablePath })
}

/** 读取本机 Steam 库的横版背景图；没有缓存时返回 null */
export async function loadArtwork(executablePath: string, locale: string): Promise<string | null> {
  if (!hasHost()) return null
  return invoke<string | null>('artwork.get', { executablePath, locale })
}

export async function openConfigFolder(): Promise<void> {
  if (!hasHost()) return
  await invoke('config.openFolder')
}

export async function minimizeWindow(): Promise<void> {
  if (!hasHost()) return
  await invoke('window.minimize')
}

/** 切换最大化/还原，返回切换后的状态 */
export async function toggleMaximizeWindow(): Promise<string> {
  if (!hasHost()) return 'normal'
  return invoke<string>('window.toggleMaximize')
}

export async function closeWindow(): Promise<void> {
  if (!hasHost()) return
  await invoke('window.close')
}

/** 弹出文件选择框（宿主原生对话框）；取消时返回 null */
export async function pickExecutable(): Promise<string | null> {
  if (!hasHost()) return null
  return invoke<string | null>('dialog.pickExecutable')
}

export async function pickFolder(): Promise<string | null> {
  if (!hasHost()) return null
  return invoke<string | null>('dialog.pickFolder')
}

export async function pickImage(): Promise<string | null> {
  if (!hasHost()) return null
  return invoke<string | null>('dialog.pickImage')
}

/** 配置文件完整路径 */
export async function getConfigPath(): Promise<string> {
  return invoke<string>('config.getPath')
}

export { IpcError, IpcErrorCode }
