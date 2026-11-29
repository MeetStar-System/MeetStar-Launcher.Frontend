import type { LauncherApp } from '../types'

/**
 * 前端 mock 宿主：`?mock=1` 时替换掉 WebView2 的消息通道，让 UI 在普通浏览器里
 * 走完整的 invoke 链路（而不是各 api 模块里的 `if (!hasHost()) return []` 空实现）。
 *
 * 用途：
 *   - 纯前端改动不必每次开 WinForms 宿主
 *   - 账户这类依赖真实网络的流程，可以用固定的假数据把界面调完
 *   - 组件测试可以复用同一份假数据（见 mock.test.ts）
 *
 * 数据只存在内存里，刷新页面即重置。假数据的形状必须与 contracts/README.md 一致，
 * 否则界面上的「能用」是假的。
 */

const DEMO_APPS: LauncherApp[] = [
  {
    name: 'Stellaris',
    executablePath: 'C:\\Games\\Stellaris\\stellaris.exe',
    arguments: null,
    workingDirectory: 'C:\\Games\\Stellaris',
    iconPath: null,
  },
  {
    name: 'Hearts of Iron IV',
    executablePath: 'C:\\Games\\Hearts of Iron IV\\hoi4.exe',
    arguments: null,
    workingDirectory: 'C:\\Games\\Hearts of Iron IV',
    iconPath: null,
  },
  {
    name: 'Crusader Kings III',
    executablePath: 'C:\\Games\\Crusader Kings III\\binaries\\ck3.exe',
    arguments: null,
    workingDirectory: 'C:\\Games\\Crusader Kings III\\binaries',
    iconPath: null,
  },
]

const DEMO_EULA = `# Paradox Interactive - User Agreement

This is a mock document served by the frontend mock host.

## Summary

1. You accept this agreement by using the launcher.
2. This document exists to exercise the Markdown renderer.

## Long Version

### 1. License

The Services are licensed, not sold.
`

interface MockState {
  apps: LauncherApp[]
  signedIn: boolean
  email: string
  remember: boolean
  newsletter: boolean
  bindings: { steam: boolean; epic: boolean }
}

const state: MockState = {
  apps: DEMO_APPS.map((app) => ({ ...app })),
  signedIn: true,
  email: 'tester@example.com',
  remember: true,
  newsletter: false,
  bindings: { steam: true, epic: false },
}

type Handler = (params: Record<string, unknown> | undefined) => unknown

function accountState() {
  return {
    signedIn: state.signedIn,
    userId: state.signedIn ? 'mock-user' : null,
    trustLevel: state.signedIn ? 'trusted' : null,
    expiresAt: state.signedIn ? new Date(Date.now() + 3600_000).toISOString() : null,
    provider: state.signedIn ? 'paradox' : null,
    remembered: state.remember,
    rememberedEmail: state.email,
  }
}

function profile() {
  return {
    userId: 'mock-user',
    email: state.email,
    displayName: 'Mock Tester',
    country: 'CN',
    language: 'zh-CN',
    createdAt: '2026-01-01T00:00:00Z',
  }
}

const handlers: Record<string, Handler> = {
  'apps.load': () => state.apps,
  'apps.save': (params) => {
    state.apps = (params as unknown as LauncherApp[]) ?? []
    return null
  },
  'apps.detectParadox': () => [DEMO_APPS[0]],
  'app.launch': (params) => {
    // 浏览器里没法真的启动进程，留个日志方便确认链路走通
    console.warn('[mock] app.launch', params)
    return null
  },
  'config.getPath': () => 'C:\\Users\\tester\\AppData\\Roaming\\MeetStar-Launcher\\apps.json',
  'config.openFolder': () => null,
  'window.minimize': () => null,
  'window.toggleMaximize': () => 'normal',
  'window.close': () => null,
  'dialog.pickExecutable': () => 'C:\\Games\\Stellaris\\stellaris.exe',
  'dialog.pickFolder': () => 'C:\\Games',
  'dialog.pickImage': () => null,
  'modules.list': () => ['accounts'],

  'account.state': () => accountState(),
  'account.restore': () => (state.remember ? accountState() : null),
  'account.signIn': (params) => {
    const password = String(params?.password ?? '')
    if (password.length < 8) {
      throw { code: 'ACCOUNT_INVALID_CREDENTIALS', message: '邮箱或密码不正确' }
    }
    state.signedIn = true
    state.email = String(params?.email ?? state.email)
    state.remember = Boolean(params?.remember)
    return accountState()
  },
  'account.signOut': () => {
    state.signedIn = false
    return null
  },
  'account.profile': () => profile(),
  'account.bindings': () => [
    {
      platform: 'steam',
      platformUserId: state.bindings.steam ? '76561198000000000' : null,
      linked: state.bindings.steam,
    },
    {
      platform: 'epic',
      platformUserId: state.bindings.epic ? 'mock-epic' : null,
      linked: state.bindings.epic,
    },
  ],
  'account.platforms': () => [
    { platform: 'steam', ready: true, reason: null },
    { platform: 'epic', ready: true, reason: null },
  ],
  'account.steam.games': () => [
    { appId: 281990, name: 'Stellaris', installDir: 'C:\\Games\\Stellaris' },
  ],
  'account.epic.begin': () => ({
    userCode: 'MOCK-1234',
    verificationUri: 'https://www.epicgames.com/activate',
    verificationUriComplete: 'https://www.epicgames.com/activate?code=MOCK-1234',
    expiresIn: 600,
  }),
  'account.epic.status': () => ({ state: 'idle', message: null }),
  'account.epic.cancel': () => null,
  'account.epic.open': () => null,
  'account.bind': (params) => {
    const platform = String(params?.platform ?? '')
    if (platform === 'steam' || platform === 'epic') state.bindings[platform] = true
    return null
  },
  'account.unbind': (params) => {
    const platform = String(params?.platform ?? '')
    if (platform === 'steam' || platform === 'epic') state.bindings[platform] = false
    return null
  },
  'account.register': () => null,
  'account.newsletter.get': () => state.newsletter,
  'account.newsletter.set': (params) => {
    state.newsletter = Boolean(params?.subscribed)
    return null
  },
  'account.eula': () => ({
    title: null,
    version: null,
    body: DEMO_EULA,
    url: 'https://legal.paradoxplaza.com/eula',
  }),
}

export interface MockRequest {
  id: number
  method: string
  params?: unknown
}

/** 处理一条请求，返回宿主格式的响应；未知方法按 METHOD_NOT_FOUND 报错 */
export function handleMockRequest(request: MockRequest) {
  const handler = handlers[request.method]
  if (!handler) {
    return {
      id: request.id,
      ok: false as const,
      error: { code: 'METHOD_NOT_FOUND', message: `未知方法 ${request.method}` },
    }
  }

  try {
    const result = handler(request.params as Record<string, unknown> | undefined)
    return { id: request.id, ok: true as const, result: result ?? null }
  } catch (error) {
    const shaped = error as { code?: string; message?: string }
    return {
      id: request.id,
      ok: false as const,
      error: {
        code: shaped.code ?? 'INTERNAL',
        message: shaped.message ?? 'mock 宿主内部错误',
      },
    }
  }
}

/** mock 宿主支持的请求方法名，供调试与测试断言用 */
export function mockMethods(): string[] {
  return Object.keys(handlers)
}

/**
 * 把 mock 作为 `window.chrome.webview` 装上，必须在 createApp 之前调用：
 * 各 api 模块的 hasHost() 读取的是这个对象，晚装会全部走「浏览器降级」分支。
 */
export function installMockHost(): void {
  type Listener = (event: MessageEvent) => void
  const listeners = new Set<Listener>()

  const webview = {
    postMessage(message: unknown) {
      const request = message as MockRequest
      // 宿主是异步回包，这里也异步派发，免得同步回调绕过 await 掩盖时序问题
      queueMicrotask(() => {
        const response = handleMockRequest(request)
        const event = { data: response } as MessageEvent
        for (const listener of listeners) listener(event)
      })
    },
    addEventListener(type: string, listener: Listener) {
      if (type === 'message') listeners.add(listener)
    },
    removeEventListener(type: string, listener: Listener) {
      if (type === 'message') listeners.delete(listener)
    },
  }

  ;(window as unknown as { chrome?: { webview?: unknown } }).chrome = { webview }
}
