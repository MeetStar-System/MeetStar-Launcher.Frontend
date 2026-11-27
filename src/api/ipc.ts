/**
 * WebView2 消息协议通道（Electron invoke/handle 风格）。
 * 协议契约见主仓 contracts/README.md：
 *   请求  postMessage({ id, method, params })
 *   响应  { id, ok: true, result } | { id, ok: false, error: { code, message } }
 */

/**
 * 稳定错误码 —— 前端按 code 分支，不依赖 message 文本。
 * 除 NOT_IN_WEBVIEW 外均来自宿主：内核码见后端 IpcErrorCodes，
 * account.* 的码由账户模块（私有子模块）定义。
 */
export const IpcErrorCode = {
  INVALID_REQUEST: 'INVALID_REQUEST',
  INVALID_PARAMS: 'INVALID_PARAMS',
  METHOD_NOT_FOUND: 'METHOD_NOT_FOUND',
  APP_NOT_FOUND: 'APP_NOT_FOUND',
  EXECUTABLE_NOT_FOUND: 'EXECUTABLE_NOT_FOUND',
  CONFIG_IO: 'CONFIG_IO',
  INTERNAL: 'INTERNAL',
  NOT_IN_WEBVIEW: 'NOT_IN_WEBVIEW',

  // 账户（account.*）
  ACCOUNT_UNAVAILABLE: 'ACCOUNT_UNAVAILABLE',
  ACCOUNT_INVALID_CREDENTIALS: 'ACCOUNT_INVALID_CREDENTIALS',
  ACCOUNT_SESSION_EXPIRED: 'ACCOUNT_SESSION_EXPIRED',
  ACCOUNT_NETWORK: 'ACCOUNT_NETWORK',
  ACCOUNT_SERVER: 'ACCOUNT_SERVER',
  ACCOUNT_STORAGE: 'ACCOUNT_STORAGE',
  ACCOUNT_UNSUPPORTED: 'ACCOUNT_UNSUPPORTED',
  ACCOUNT_VERIFICATION_REQUIRED: 'ACCOUNT_VERIFICATION_REQUIRED',
} as const

export class IpcError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'IpcError'
  }
}

type IpcResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: { code: string; message: string } }

interface WebView2Host {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (ev: MessageEvent) => void): void
}

function getWebview(): WebView2Host | null {
  const w = window as unknown as { chrome?: { webview?: WebView2Host } }
  return w.chrome?.webview ?? null
}

/** 是否运行在 WebView2 宿主内 */
export function hasHost(): boolean {
  return getWebview() !== null
}

let seq = 0
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: IpcError) => void }>()

let listenerAttached = false
function ensureResponseListener(): void {
  if (listenerAttached) return
  const webview = getWebview()
  if (!webview) return

  webview.addEventListener('message', (ev: MessageEvent) => {
    const msg = ev.data as IpcResponse | null
    if (!msg || typeof msg.id !== 'number') return
    const entry = pending.get(msg.id)
    if (!entry) return
    pending.delete(msg.id)
    if (msg.ok) {
      entry.resolve(msg.result)
    } else {
      entry.reject(new IpcError(msg.error.code, msg.error.message))
    }
  })
  listenerAttached = true
}

/** 调用一个 IPC 方法；方法与 params 结构见 contracts/README.md */
export function invoke<T>(method: string, params?: unknown): Promise<T> {
  const webview = getWebview()
  if (!webview) {
    return Promise.reject(new IpcError(IpcErrorCode.NOT_IN_WEBVIEW, '不在 WebView2 宿主中运行'))
  }
  ensureResponseListener()
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject: reject as (e: IpcError) => void,
    })
    webview.postMessage({ id, method, params })
  })
}
