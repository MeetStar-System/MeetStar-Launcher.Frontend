<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { NButton, NInput, NModal, NSpin, NSwitch, NTabPane, NTabs, NTag } from 'naive-ui'
import { IpcError } from '../api/ipc'
import {
  beginEpicSignIn,
  bindPlatform,
  cancelEpicSignIn,
  getAccountBindings,
  getAccountProfile,
  getAccountState,
  getEpicAuthStatus,
  getEula,
  getNewsletterStatus,
  getPlatformStatuses,
  getSteamGames,
  isAccountUnavailable,
  openEpicVerificationPage,
  registerAccount,
  setNewsletterStatus,
  signIn,
  signOut,
  unbindPlatform,
  type AccountPlatform,
  type AccountProfile,
  type AccountState,
  type EpicDeviceCode,
  type EulaInfo,
  type PlatformBinding,
  type PlatformStatus,
  type SteamGame,
} from '../api/account'
import {
  clearAccountCache,
  isAccountCacheStale,
  readAccountCache,
  writeAccountCache,
  type AccountCache,
} from '../api/accountCache'
import { isModuleAvailable, MODULE_ACCOUNTS } from '../api/modules'
import { relativeTime } from '../format'
import Icon from './ui/Icon.vue'
import { notify } from './ui/toast'

const props = defineProps<{ open: boolean }>()

const panelEl = ref<HTMLElement | null>(null)

const emit = defineEmits<{
  'update:open': [value: boolean]
  changed: [state: AccountState | null]
}>()

function requestClose() {
  emit('update:open', false)
}

const ready = ref(false)
const unavailable = ref(false)
const busy = ref(false)
const signedIn = ref(false)
const profile = ref<AccountProfile | null>(null)
const bindings = ref<PlatformBinding[]>([])
const platformStatuses = ref<Record<string, PlatformStatus>>({})
const newsletter = ref(false)
const steamGames = ref<SteamGame[]>([])
const selectedSteamAppId = ref<number | null>(null)
const rememberedEmail = ref<string | null>(null)

/** 缓存时刻：有的话页面头部显示「数据缓存于 x 前」，回源后刷新 */
const cachedAt = ref<number | null>(null)

const tab = ref<'signIn' | 'register'>('signIn')
const eula = ref<EulaInfo | null>(null)
const eulaVisible = ref(false)

/** 本机 Steam 库里识别到的游戏；多于一款时让用户选 */
const epicCode = ref<EpicDeviceCode | null>(null)
const epicDialogVisible = ref(false)
const epicMessage = ref<string | null>(null)
let epicTimer: ReturnType<typeof setInterval> | null = null

const loginForm = reactive({ email: '', password: '', remember: true })
const registerForm = reactive({
  email: '',
  password: '',
  confirm: '',
  country: 'CN',
  dateOfBirth: '',
  marketing: false,
})

const PLATFORM_LABELS: Record<AccountPlatform, string> = {
  steam: 'Steam',
  epic: 'Epic Games',
}

const PLATFORM_GLYPHS: Record<AccountPlatform, string> = {
  steam: 'S',
  epic: 'E',
}

const displayName = computed(
  () =>
    profile.value?.displayName || profile.value?.email || rememberedEmail.value || 'Paradox 账户',
)
const avatarLetter = computed(() => displayName.value.trim().charAt(0).toUpperCase() || 'P')

const registerError = computed(() => {
  if (registerForm.confirm !== '' && registerForm.password !== registerForm.confirm) {
    return '两次输入的密码不一致'
  }
  if (registerForm.password !== '' && registerForm.password.length < 8) {
    return '密码至少 8 位'
  }
  return ''
})

const canRegister = computed(
  () =>
    registerForm.email.trim() !== '' &&
    registerForm.password !== '' &&
    registerForm.country.trim() !== '' &&
    registerForm.dateOfBirth !== '' &&
    registerError.value === '',
)

watch(
  () => props.open,
  (open) => {
    if (open) {
      window.addEventListener('keydown', onKeydown, true)
      void initialize()
      void nextTick(() => panelEl.value?.focus())
      return
    }
    window.removeEventListener('keydown', onKeydown, true)
    // 关闭时收掉 Epic 轮询，避免后台突然完成一次绑定
    void closeEpicDialog()
  },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  stopEpicPolling()
})

/**
 * Esc 分层：内层弹窗（EULA / Epic 设备码）开着时先关内层，
 * 并挡住外层对话框与 naive 组件的 Esc 监听（本监听注册在前、capture 相位先跑）。
 */
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (eulaVisible.value) {
    event.stopPropagation()
    eulaVisible.value = false
  } else if (epicDialogVisible.value) {
    event.stopPropagation()
    void closeEpicDialog()
  } else {
    event.stopPropagation()
    requestClose()
  }
}

/**
 * 开页流程：有缓存先渲染缓存（零网络请求），过期或没有缓存才回源。
 * 缓存新鲜时也不打断用户——一切数据照旧，等用户手动点刷新或做完动作再更新。
 */
async function initialize() {
  const cache = readAccountCache()
  if (cache) {
    hydrate(cache)
    ready.value = true
    if (!isAccountCacheStale(cache)) return
    await refresh({ silent: true })
    return
  }

  ready.value = false
  await refresh({ silent: false })
}

function hydrate(cache: AccountCache) {
  signedIn.value = cache.signedIn
  rememberedEmail.value = cache.rememberedEmail
  profile.value = cache.signedIn ? cache.profile : null
  bindings.value = cache.bindings
  newsletter.value = cache.newsletter === true
  platformStatuses.value = Object.fromEntries(cache.platformStatuses.map((s) => [s.platform, s]))
  steamGames.value = cache.steamGames
  if (selectedSteamAppId.value === null && cache.steamGames.length > 0) {
    selectedSteamAppId.value = cache.steamGames[0].appId
  }
  cachedAt.value = cache.savedAt
  emitState()
}

/** 回源：模块可用性 → 登录态 → 已登录则拉全套账户数据，成功后写回缓存 */
async function refresh(options: { silent: boolean }) {
  if (!options.silent) {
    ready.value = false
    unavailable.value = false
  }

  try {
    // 账户逻辑由私有子模块提供并在宿主启动时自注册；子模块缺席时 account.* 根本不存在
    if (!(await isModuleAvailable(MODULE_ACCOUNTS))) {
      unavailable.value = true
      ready.value = true
      return
    }

    const state = await getAccountState()
    rememberedEmail.value = state.rememberedEmail ?? rememberedEmail.value
    loginForm.email ||= state.rememberedEmail ?? ''

    if (!state.signedIn) {
      signedIn.value = false
      dropAccountData()
      ready.value = true
      persist()
      return
    }

    signedIn.value = true
    await loadAccountData()
    ready.value = true
    persist()
  } catch (error) {
    ready.value = true
    if (isAccountUnavailable(error)) {
      unavailable.value = true
      return
    }
    if (options.silent) {
      // 后台回源失败不打扰用户：缓存里的数据还能看
      return
    }
    toastError(error)
  }
}

async function loadAccountData() {
  try {
    const [accountProfile, accountBindings, subscribed, statuses, games] = await Promise.all([
      getAccountProfile(),
      getAccountBindings(),
      getNewsletterStatus(),
      getPlatformStatuses(),
      getSteamGames(),
    ])
    profile.value = accountProfile
    bindings.value = accountBindings
    newsletter.value = subscribed
    platformStatuses.value = Object.fromEntries(statuses.map((item) => [item.platform, item]))
    steamGames.value = games
    cachedAt.value = Date.now()
    emitState()
  } catch (error) {
    // 会话失效要从登录态退回表单，其他错误只提示
    if (error instanceof IpcError && error.code === 'ACCOUNT_SESSION_EXPIRED') {
      signedIn.value = false
      dropAccountData()
      clearAccountCache()
      notify('登录已过期，请重新登录')
      return
    }
    throw error
  }
}

function dropAccountData() {
  profile.value = null
  bindings.value = []
  platformStatuses.value = {}
  newsletter.value = false
  steamGames.value = []
  cachedAt.value = null
  emitState()
}

/** 本地拼一份 AccountState 给外层（标题栏头像与文案用），不再单独发请求 */
function emitState() {
  emit('changed', {
    signedIn: signedIn.value,
    userId: profile.value?.userId ?? null,
    trustLevel: null,
    expiresAt: null,
    provider: null,
    remembered: signedIn.value,
    rememberedEmail: rememberedEmail.value,
  })
}

function persist() {
  writeAccountCache({
    signedIn: signedIn.value,
    rememberedEmail: rememberedEmail.value,
    profile: signedIn.value ? profile.value : null,
    bindings: bindings.value,
    newsletter: signedIn.value ? newsletter.value : null,
    platformStatuses: Object.values(platformStatuses.value),
    steamGames: steamGames.value,
  })
}

function statusOf(platform: AccountPlatform): PlatformStatus | undefined {
  return platformStatuses.value[platform]
}

function bindBlocked(platform: AccountPlatform): boolean {
  return statusOf(platform)?.ready !== true
}

async function doSignIn() {
  if (busy.value) return
  busy.value = true
  try {
    await signIn(loginForm.email.trim(), loginForm.password, loginForm.remember)
    signedIn.value = true
    loginForm.password = ''
    notify('已登录')
    await loadAccountData()
    persist()
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function doRegister() {
  if (busy.value || !canRegister.value) return
  busy.value = true
  try {
    await registerAccount({
      email: registerForm.email.trim(),
      password: registerForm.password,
      country: registerForm.country.trim().toUpperCase(),
      dateOfBirth: registerForm.dateOfBirth,
      marketingPermission: registerForm.marketing,
      loyaltyProgram: false,
      partnerAdvertising: false,
    })
    notify('注册成功，请用该邮箱登录')
    loginForm.email = registerForm.email.trim()
    registerForm.password = ''
    registerForm.confirm = ''
    tab.value = 'signIn'
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function doSignOut() {
  if (busy.value) return
  busy.value = true
  try {
    await signOut()
    signedIn.value = false
    dropAccountData()
    clearAccountCache()
    notify('已登出')
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function doUnbind(platform: AccountPlatform) {
  if (busy.value) return
  busy.value = true
  try {
    await unbindPlatform(platform)
    bindings.value = await getAccountBindings()
    persist()
    notify(`已解绑 ${PLATFORM_LABELS[platform]}`)
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function doBind(platform: AccountPlatform) {
  // 票据尽量由模块在本机平台上下文取（Steam / Epic 已接入）；不可用时按钮本就禁用，
  // 这里再挡一次，避免程序化调用绕过界面。
  const status = statusOf(platform)
  if (!status?.ready) {
    notify(status?.reason ?? `${PLATFORM_LABELS[platform]} 当前不可用`, { dismissible: true })
    return
  }
  if (busy.value) return

  // Epic 走设备码授权：先拿短码弹窗，用户完成授权后由后台自动绑定
  if (platform === 'epic') {
    await beginEpic()
    return
  }

  busy.value = true
  try {
    const ticket =
      platform === 'steam' && selectedSteamAppId.value ? { appId: selectedSteamAppId.value } : {}
    await bindPlatform(platform, ticket)
    bindings.value = await getAccountBindings()
    persist()
    notify(`已绑定 ${PLATFORM_LABELS[platform]}`)
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function beginEpic() {
  busy.value = true
  try {
    const code = await beginEpicSignIn()
    epicCode.value = code
    epicMessage.value = null
    epicDialogVisible.value = true
    startEpicPolling()
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

function startEpicPolling() {
  stopEpicPolling()
  epicTimer = setInterval(async () => {
    try {
      const status = await getEpicAuthStatus()
      if (status.state === 'succeeded') {
        stopEpicPolling()
        epicDialogVisible.value = false
        bindings.value = await getAccountBindings()
        persist()
        notify('已绑定 Epic Games')
      } else if (status.state === 'failed') {
        stopEpicPolling()
        epicMessage.value = status.message ?? 'Epic 授权失败'
      }
    } catch {
      // 轮询偶发失败不打断：下一拍再试
    }
  }, 2500)
}

function stopEpicPolling() {
  if (epicTimer !== null) {
    clearInterval(epicTimer)
    epicTimer = null
  }
}

async function closeEpicDialog() {
  if (!epicDialogVisible.value) {
    stopEpicPolling()
    return
  }

  const stillPending = epicMessage.value === null
  stopEpicPolling()
  epicDialogVisible.value = false
  if (stillPending) {
    // 用户主动关窗：撤销后台轮询，避免留下一个还会突然绑定成功的任务
    await cancelEpicSignIn().catch(() => undefined)
  }
}

async function toggleNewsletter(value: boolean) {
  if (busy.value) return
  const previous = newsletter.value
  // 先切界面再发请求：开关是本地状态，网络失败再退回去
  newsletter.value = value
  busy.value = true
  try {
    await setNewsletterStatus(value)
    persist()
    notify(value ? '已订阅产品邮件' : '已取消订阅')
  } catch (error) {
    newsletter.value = previous
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function openEula() {
  try {
    eula.value = await getEula()
    eulaVisible.value = true
  } catch (error) {
    toastError(error)
  }
}

function toastError(error: unknown) {
  notify(accountErrorMessage(error), { dismissible: true })
}

function accountErrorMessage(error: unknown): string {
  if (!(error instanceof IpcError)) return '操作失败'
  switch (error.code) {
    case 'ACCOUNT_UNAVAILABLE':
      return '当前构建未包含账户模块'
    case 'ACCOUNT_INVALID_CREDENTIALS':
      return '邮箱或密码不正确'
    case 'ACCOUNT_SESSION_EXPIRED':
      return '登录已过期，请重新登录'
    case 'ACCOUNT_NETWORK':
      return '网络不可用，请检查连接后重试'
    case 'ACCOUNT_VERIFICATION_REQUIRED':
      return '该账户需要额外验证，请先在 Paradox 官网完成验证'
    case 'ACCOUNT_UNSUPPORTED':
      return error.message || '当前环境不支持该操作'
    case 'ACCOUNT_STORAGE':
      return '本地登录状态读写失败'
    default:
      return error.message || '操作失败'
  }
}
</script>

<template>
  <div class="drawer-root" :class="{ open }" :inert="!open">
    <div class="drawer-scrim" @click="requestClose" />

    <aside ref="panelEl" class="drawer" role="dialog" aria-label="账户" tabindex="-1">
      <header class="drawer-head">
        <h2 class="drawer-title">账户</h2>
        <span class="drawer-tools">
          <NTag v-if="cachedAt" size="small" round>缓存于 {{ relativeTime(cachedAt) }}</NTag>
          <NButton
            v-if="cachedAt"
            quaternary
            size="tiny"
            :disabled="busy"
            @click="refresh({ silent: false })"
          >
            刷新
          </NButton>
          <button type="button" class="icon-btn" aria-label="关闭" @click="requestClose">
            <Icon name="close" :size="15" />
          </button>
        </span>
      </header>

      <div v-if="!ready && !unavailable" class="account-loading">
        <NSpin size="small" />
      </div>

      <p v-else-if="unavailable" class="notice">
        当前构建未包含账户模块，登录与账户管理不可用。启动器的其他功能不受影响。
      </p>

      <!-- 已登录 -->
      <div v-else-if="signedIn" class="page-body">
        <div class="profile surface">
          <span class="avatar-lg">{{ avatarLetter }}</span>
          <div class="profile-text">
            <span class="profile-name">{{ displayName }}</span>
            <span class="profile-mail">{{ profile?.email || rememberedEmail || '—' }}</span>
          </div>
          <NTag v-if="profile?.country" size="small" round>{{ profile.country }}</NTag>
        </div>

        <section class="block">
          <h3 class="section-label">第三方绑定</h3>
          <div class="rows">
            <div v-for="item in bindings" :key="item.platform" class="row-wrap">
              <div class="row">
                <span class="brand-glyph">{{ PLATFORM_GLYPHS[item.platform] }}</span>
                <div class="row-body">
                  <div class="row-title">{{ PLATFORM_LABELS[item.platform] }}</div>
                  <div class="row-sub" :class="{ warn: !item.linked }">
                    {{
                      item.linked
                        ? `已绑定 ${item.platformUserId ?? ''}`
                        : (statusOf(item.platform)?.reason ?? '未绑定')
                    }}
                  </div>
                </div>
                <NButton
                  v-if="item.linked"
                  size="small"
                  :disabled="busy"
                  @click="doUnbind(item.platform)"
                >
                  解绑
                </NButton>
                <NButton
                  v-else
                  size="small"
                  type="primary"
                  secondary
                  :disabled="busy || bindBlocked(item.platform)"
                  @click="doBind(item.platform)"
                >
                  绑定
                </NButton>
              </div>

              <div
                v-if="item.platform === 'steam' && !item.linked && steamGames.length > 0"
                class="row-extra"
              >
                <span class="row-sub">使用：</span>
                <button
                  v-for="game in steamGames"
                  :key="game.appId"
                  type="button"
                  class="chip"
                  :class="{ active: selectedSteamAppId === game.appId }"
                  @click="selectedSteamAppId = game.appId"
                >
                  {{ game.name }}<span class="mono"> {{ game.appId }}</span>
                </button>
              </div>
            </div>
          </div>
          <p class="note">
            Steam 用本机客户端与已安装游戏的 AppId 取票据；Epic 在浏览器完成设备码授权后自动绑定。
          </p>
        </section>

        <section class="block">
          <h3 class="section-label">邮件订阅</h3>
          <div class="rows">
            <div class="row">
              <div class="row-body">
                <div class="row-title">Paradox 产品邮件</div>
                <div class="row-sub">{{ newsletter ? '已订阅' : '未订阅' }}</div>
              </div>
              <NSwitch
                :value="newsletter"
                size="small"
                :disabled="busy"
                @update:value="toggleNewsletter"
              />
            </div>
          </div>
        </section>

        <section class="block">
          <h3 class="section-label">协议与账户</h3>
          <div class="rows">
            <button type="button" class="row row-button" @click="openEula">
              <span class="brand-glyph"><Icon name="shield" :size="14" /></span>
              <span class="row-body"><span class="row-title">用户协议</span></span>
              <Icon name="chevron" :size="13" />
            </button>
            <button type="button" class="row row-button" :disabled="busy" @click="doSignOut">
              <span class="brand-glyph"><Icon name="user" :size="14" /></span>
              <span class="row-body"><span class="row-title">退出登录</span></span>
            </button>
          </div>
        </section>
      </div>

      <!-- 未登录 -->
      <div v-else class="page-body narrow">
        <NTabs v-model:value="tab" type="line" size="small" animated>
          <NTabPane name="signIn" tab="登录">
            <div class="form">
              <div class="field">
                <label class="field-label" for="login-email">邮箱</label>
                <NInput
                  id="login-email"
                  v-model:value="loginForm.email"
                  placeholder="you@example.com"
                  :input-props="{ autocomplete: 'username' }"
                />
              </div>
              <div class="field">
                <label class="field-label" for="login-password">密码</label>
                <NInput
                  id="login-password"
                  v-model:value="loginForm.password"
                  type="password"
                  show-password-on="click"
                  placeholder="Paradox 账户密码"
                  :input-props="{ autocomplete: 'current-password' }"
                  @keyup.enter="doSignIn"
                />
              </div>
              <label class="check">
                <input v-model="loginForm.remember" type="checkbox" />
                <span>记住登录状态</span>
              </label>
              <NButton
                type="primary"
                :loading="busy"
                :disabled="loginForm.email.trim() === '' || loginForm.password === ''"
                @click="doSignIn"
              >
                登录
              </NButton>
              <p class="note">
                登录后可查看账户资料与绑定状态。不登录也能启动游戏，仅游戏内账号功能不可用。
              </p>
            </div>
          </NTabPane>

          <NTabPane name="register" tab="注册">
            <div class="form">
              <div class="field">
                <label class="field-label" for="reg-email">邮箱</label>
                <NInput
                  id="reg-email"
                  v-model:value="registerForm.email"
                  placeholder="you@example.com"
                  :input-props="{ autocomplete: 'email' }"
                />
              </div>
              <div class="field">
                <label class="field-label" for="reg-password">密码</label>
                <NInput
                  id="reg-password"
                  v-model:value="registerForm.password"
                  type="password"
                  show-password-on="click"
                  placeholder="至少 8 位"
                  :input-props="{ autocomplete: 'new-password' }"
                />
              </div>
              <div class="field">
                <label class="field-label" for="reg-confirm">确认密码</label>
                <NInput
                  id="reg-confirm"
                  v-model:value="registerForm.confirm"
                  type="password"
                  show-password-on="click"
                  placeholder="再次输入"
                  :status="registerError !== '' ? 'error' : undefined"
                  :input-props="{ autocomplete: 'new-password' }"
                />
                <span v-if="registerError" class="field-error">{{ registerError }}</span>
              </div>
              <div class="field-pair">
                <div class="field">
                  <label class="field-label" for="reg-country">国家/地区</label>
                  <NInput id="reg-country" v-model:value="registerForm.country" placeholder="CN" />
                </div>
                <div class="field">
                  <label class="field-label" for="reg-birth">出生日期</label>
                  <input
                    id="reg-birth"
                    v-model="registerForm.dateOfBirth"
                    class="input"
                    type="date"
                  />
                </div>
              </div>
              <label class="check">
                <input v-model="registerForm.marketing" type="checkbox" />
                <span>接收产品与活动邮件</span>
              </label>
              <NButton type="primary" :loading="busy" :disabled="!canRegister" @click="doRegister">
                创建账户
              </NButton>
              <p class="note">注册后可能需要到 Paradox 官网完成邮箱验证，验证通过即可登录。</p>
            </div>
          </NTabPane>
        </NTabs>
      </div>

      <NModal
        v-model:show="eulaVisible"
        preset="card"
        :title="eula?.title || '用户协议'"
        class="eula-modal"
      >
        <p v-if="eula?.version" class="note">版本 {{ eula.version }}</p>
        <pre v-if="eula?.body" class="eula-body">{{ eula.body }}</pre>
        <p v-else class="note">未获取到协议正文。</p>
      </NModal>

      <NModal
        v-model:show="epicDialogVisible"
        preset="card"
        title="绑定 Epic Games"
        class="epic-modal"
        @after-leave="closeEpicDialog"
      >
        <p class="note">在浏览器中打开下面的页面，输入短码并登录 Epic 账号。完成后会自动绑定。</p>
        <p class="epic-code mono">{{ epicCode?.userCode }}</p>
        <p class="epic-uri mono">{{ epicCode?.verificationUriComplete }}</p>
        <p v-if="epicMessage" class="field-error">{{ epicMessage }}</p>
        <p v-else class="note">等待授权中…（{{ epicCode?.expiresIn ?? 0 }} 秒内有效）</p>
        <div class="modal-actions">
          <NButton size="small" @click="openEpicVerificationPage">重新打开页面</NButton>
          <span class="spacer" />
          <NButton size="small" @click="closeEpicDialog">取消</NButton>
        </div>
      </NModal>
    </aside>
  </div>
</template>

<style scoped>
.drawer-root {
  /* 覆盖标题栏以下整层；关闭时整体不可交互 */
  position: fixed;
  inset: var(--h-titlebar) 0 0 0;
  z-index: 60;
  pointer-events: none;
}

.drawer-root.open {
  pointer-events: auto;
}

.drawer-scrim {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--ink) 30%, transparent);
  opacity: 0;
  transition: opacity var(--dur-base) var(--ease);
}

.drawer-root.open .drawer-scrim {
  opacity: 1;
}

.drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(50vw, 560px);
  min-width: 400px;
  padding: var(--sp-4) var(--sp-5);
  overflow-y: auto;
  overscroll-behavior: contain;
  outline: none;
  border-left: 1px solid var(--line-strong);
  border-radius: var(--r-modal) 0 0 0;
  background-color: var(--pop-fill);
  backdrop-filter: blur(var(--pane-blur)) saturate(var(--pane-sat));
  -webkit-backdrop-filter: blur(var(--pane-blur)) saturate(var(--pane-sat));
  box-shadow:
    inset 0 1px 0 var(--line-top),
    var(--shadow-edge);
  transform: translateX(calc(100% + 48px));
  transition: transform var(--dur-drawer) var(--ease-overshoot);
  will-change: transform;
}

.drawer-root.open .drawer {
  transform: none;
}

.drawer-head {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  margin-bottom: var(--sp-4);
}

.drawer-title {
  font-family: var(--font-display);
  font-size: var(--fs-title);
  font-weight: 600;
  letter-spacing: -0.15px;
  margin: 0;
}

.drawer-tools {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}

.account-loading {
  display: grid;
  place-items: center;
  padding: 48px 0;
}

.page-body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.page-body.narrow {
  max-width: 420px;
  margin: 0 auto;
}

.notice {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: var(--face-sunken);
  font-size: var(--fs-sm);
  line-height: 1.7;
  color: var(--ink-2);
}

.profile {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: var(--face);
}

.avatar-lg {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 600;
  background: var(--accent-soft);
  color: var(--accent-text);
  border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
}

.profile-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.profile-name {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-mail {
  font-size: var(--fs-meta);
  color: var(--ink-3);
  overflow-wrap: anywhere;
}

.section-label {
  font-size: var(--fs-meta);
  font-weight: 600;
  color: var(--ink-2);
  margin: 0 0 var(--sp-2);
}

.block {
  display: flex;
  flex-direction: column;
}

/* 成组的行：一个外框，内部用分隔线，读起来像系统设置而不是零散卡片 */
.rows {
  border-radius: var(--r-control);
  border: 1px solid var(--line);
  background: var(--face-sunken);
  overflow: hidden;
}

.row-wrap + .row-wrap,
.rows > * + * {
  border-top: 1px solid var(--line);
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 8px 12px;
  width: 100%;
  text-align: left;
}

.row-button {
  transition: background var(--dur-fast) var(--ease);
}

.row-button:hover {
  background: var(--face-hover);
}

.row-button[disabled] {
  opacity: 0.5;
  pointer-events: none;
}

.row-body {
  flex: 1;
  min-width: 0;
}

.row-title {
  font-size: var(--fs-body);
}

.row-sub {
  font-size: var(--fs-meta);
  color: var(--ink-2);
  margin-top: 2px;
  line-height: 1.45;
  /* 未绑定的原因可能较长：最多两行，超出省略，不把行高撑破 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.row-sub.warn {
  color: var(--ink-3);
}

.brand-glyph {
  width: 26px;
  height: 26px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 7px;
  border: 1px solid var(--line);
  background: var(--face);
  color: var(--ink-2);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.row-extra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 0 12px 10px 48px;
}

.chip {
  padding: 3px 9px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: var(--ink-2);
  font-size: var(--fs-meta);
  transition:
    border-color var(--dur-fast) var(--ease),
    color var(--dur-fast) var(--ease),
    background var(--dur-fast) var(--ease);
}

.chip:hover {
  border-color: var(--accent);
  color: var(--ink);
}

.chip.active {
  border-color: color-mix(in srgb, var(--accent) 65%, transparent);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.note {
  font-size: var(--fs-meta);
  line-height: 1.7;
  color: var(--ink-3);
  margin: var(--sp-2) 0 0;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: var(--sp-2);
}

.form > .n-button {
  align-self: flex-start;
  min-width: 104px;
}

.field-pair {
  display: flex;
  gap: var(--sp-3);
}

.field-pair .field {
  flex: 1;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label {
  font-size: var(--fs-meta);
  color: var(--ink-2);
}

.field-error {
  font-size: var(--fs-meta);
  color: var(--danger);
}

.check {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  font-size: var(--fs-sm);
  color: var(--ink-2);
  cursor: pointer;
}

/* 自绘复选框：原生控件的方圆角、尺寸和勾色都跟界面不搭 */
.check input[type='checkbox'] {
  appearance: none;
  -webkit-appearance: none;
  width: 15px;
  height: 15px;
  flex: none;
  display: inline-block;
  border-radius: 4px;
  border: 1px solid var(--line-strong);
  background: var(--face-active);
  cursor: pointer;
  transition:
    background-color var(--dur-fast) var(--ease),
    border-color var(--dur-fast) var(--ease);
}

.check input[type='checkbox']:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}

.check input[type='checkbox']:checked {
  border-color: var(--accent);
  background-color: var(--accent);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.6 6.3l2.1 2.1 4.7-5' fill='none' stroke='%23fff' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-size: 11px 11px;
  background-position: center;
  background-repeat: no-repeat;
}

.eula-body {
  max-height: 50vh;
  overflow-y: auto;
  white-space: pre-wrap;
  font-family: inherit;
  font-size: var(--fs-sm);
  line-height: 1.7;
  color: var(--ink-2);
  margin: 0;
}

.epic-code {
  font-size: 26px;
  letter-spacing: 5px;
  font-weight: 600;
  color: var(--ink);
  text-align: center;
  padding: 6px 0;
  margin: 0;
}

.epic-uri {
  font-size: var(--fs-sm);
  color: var(--accent-text);
  overflow-wrap: anywhere;
  text-align: center;
  margin: 0;
}

.modal-actions {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-top: var(--sp-3);
}

.modal-actions .spacer {
  flex: 1;
}
</style>
