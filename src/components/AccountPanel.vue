<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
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
import { isModuleAvailable, MODULE_ACCOUNTS } from '../api/modules'
import Btn from './ui/Btn.vue'
import Icon from './ui/Icon.vue'
import Input from './ui/Input.vue'
import ModalDialog from './ui/ModalDialog.vue'
import Switch from './ui/Switch.vue'
import { notify } from './ui/toast'

const props = defineProps<{ visible: boolean }>()
const emit = defineEmits<{
  'update:visible': [value: boolean]
  changed: [state: AccountState | null]
}>()

const loading = ref(false)
const busy = ref(false)
const unavailable = ref(false)
const state = ref<AccountState | null>(null)
const profile = ref<AccountProfile | null>(null)
const bindings = ref<PlatformBinding[]>([])
const platformStatuses = ref<Record<string, PlatformStatus>>({})
const newsletter = ref(false)
const tab = ref<'signIn' | 'register'>('signIn')
const eula = ref<EulaInfo | null>(null)
const eulaVisible = ref(false)

/** 本机 Steam 库里识别到的游戏；多于一款时让用户选 */
const steamGames = ref<SteamGame[]>([])
const selectedSteamAppId = ref<number | null>(null)

/** Epic 设备码授权弹窗 */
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

const signedIn = computed(() => state.value?.signedIn === true)

function statusOf(platform: AccountPlatform): PlatformStatus | undefined {
  return platformStatuses.value[platform]
}

function bindBlocked(platform: AccountPlatform): boolean {
  return statusOf(platform)?.ready !== true
}

const displayName = computed(
  () =>
    profile.value?.displayName ||
    profile.value?.email ||
    state.value?.rememberedEmail ||
    'Paradox 账户',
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
  () => props.visible,
  async (visible) => {
    if (visible) {
      window.addEventListener('keydown', onKeydown)
      await load()
      return
    }

    window.removeEventListener('keydown', onKeydown)
    // 面板关掉时别留着 Epic 的轮询：否则会在后台突然完成一次绑定
    await closeEpicDialog()
  },
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (epicDialogVisible.value || eulaVisible.value) return
  close()
}

function close() {
  emit('update:visible', false)
}

async function load() {
  loading.value = true
  unavailable.value = false
  try {
    // 账户逻辑由私有子模块提供并在宿主启动时自注册；子模块缺席时 account.* 根本不存在，
    // 因此先查模块表，而不是靠捕获 METHOD_NOT_FOUND 猜测
    if (!(await isModuleAvailable(MODULE_ACCOUNTS))) {
      unavailable.value = true
      return
    }

    state.value = await getAccountState()
    loginForm.email = state.value.rememberedEmail ?? loginForm.email
    if (state.value.signedIn) {
      await loadAccountData()
    }
  } catch (error) {
    if (isAccountUnavailable(error)) {
      unavailable.value = true
    } else {
      toastError(error)
    }
  } finally {
    loading.value = false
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
    if (selectedSteamAppId.value === null && games.length > 0) {
      selectedSteamAppId.value = games[0].appId
    }
  } catch (error) {
    // 会话失效要从登录态退回表单，其他错误只提示
    if (error instanceof IpcError && error.code === 'ACCOUNT_SESSION_EXPIRED') {
      await dropSession()
      notify('登录已过期，请重新登录')
      return
    }
    toastError(error)
  }
}

async function dropSession() {
  state.value = null
  profile.value = null
  bindings.value = []
  platformStatuses.value = {}
  newsletter.value = false
  emit('changed', null)
}

async function doSignIn() {
  if (busy.value) return
  busy.value = true
  try {
    const result = await signIn(loginForm.email.trim(), loginForm.password, loginForm.remember)
    state.value = result
    emit('changed', result)
    loginForm.password = ''
    notify('已登录')
    await loadAccountData()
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
    await dropSession()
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

async function toggleNewsletter() {
  if (busy.value) return
  const next = !newsletter.value
  // 先切界面再发请求：开关是本地状态，网络失败再退回去
  newsletter.value = next
  busy.value = true
  try {
    await setNewsletterStatus(next)
    notify(next ? '已订阅产品邮件' : '已取消订阅')
  } catch (error) {
    newsletter.value = !next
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
  <div v-if="visible" class="drawer-scrim" @mousedown="close" />
  <aside v-if="visible" class="drawer" role="dialog" aria-label="账户">
    <header class="drawer-head">
      <h2>账户</h2>
      <button type="button" class="icon-btn" aria-label="关闭" @click="close">
        <Icon name="close" :size="15" />
      </button>
    </header>

    <div class="drawer-body">
      <p v-if="unavailable" class="notice">
        当前构建未包含账户模块，登录与账户管理不可用。启动器的其他功能不受影响。
      </p>

      <p v-else-if="loading" class="notice">加载中…</p>

      <!-- 已登录 -->
      <template v-else-if="signedIn">
        <div class="profile">
          <span class="avatar-lg">{{ avatarLetter }}</span>
          <div class="profile-text">
            <span class="profile-name">{{ displayName }}</span>
            <span class="profile-mail">{{ profile?.email || state?.rememberedEmail || '—' }}</span>
          </div>
        </div>

        <section>
          <h3 class="section-label">第三方绑定</h3>
          <div class="rows">
            <div v-for="item in bindings" :key="item.platform" class="row-wrap">
              <div class="row">
                <span class="brand-glyph">{{ PLATFORM_GLYPHS[item.platform] }}</span>
                <div class="row-body">
                  <div class="row-title">{{ PLATFORM_LABELS[item.platform] }}</div>
                  <div class="row-sub">
                    {{
                      item.linked
                        ? `已绑定 ${item.platformUserId ?? ''}`
                        : (statusOf(item.platform)?.reason ?? '未绑定')
                    }}
                  </div>
                </div>
                <Btn v-if="item.linked" size="sm" :disabled="busy" @click="doUnbind(item.platform)">
                  解绑
                </Btn>
                <Btn
                  v-else
                  size="sm"
                  :disabled="busy || bindBlocked(item.platform)"
                  :title="statusOf(item.platform)?.reason ?? '使用本机平台会话完成绑定'"
                  @click="doBind(item.platform)"
                >
                  绑定
                </Btn>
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

        <section>
          <h3 class="section-label">邮件订阅</h3>
          <div class="rows">
            <div class="row">
              <div class="row-body">
                <div class="row-title">Paradox 产品邮件</div>
                <div class="row-sub">{{ newsletter ? '已订阅' : '未订阅' }}</div>
              </div>
              <Switch
                :model-value="newsletter"
                label="订阅产品邮件"
                :disabled="busy"
                @update:model-value="toggleNewsletter"
              />
            </div>
          </div>
        </section>

        <section>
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
      </template>

      <!-- 未登录 -->
      <template v-else>
        <div class="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="tab"
            :class="{ active: tab === 'signIn' }"
            :aria-selected="tab === 'signIn'"
            @click="tab = 'signIn'"
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            class="tab"
            :class="{ active: tab === 'register' }"
            :aria-selected="tab === 'register'"
            @click="tab = 'register'"
          >
            注册
          </button>
        </div>

        <form v-if="tab === 'signIn'" class="form" @submit.prevent="doSignIn">
          <div class="field">
            <label class="field-label" for="login-email">邮箱</label>
            <Input
              id="login-email"
              v-model="loginForm.email"
              type="email"
              placeholder="you@example.com"
              autocomplete="username"
            />
          </div>
          <div class="field">
            <label class="field-label" for="login-password">密码</label>
            <Input
              id="login-password"
              v-model="loginForm.password"
              type="password"
              placeholder="Paradox 账户密码"
              autocomplete="current-password"
            />
          </div>
          <label class="check">
            <input v-model="loginForm.remember" type="checkbox" />
            <span>记住登录状态</span>
          </label>
          <Btn
            type="submit"
            variant="primary"
            :disabled="busy || loginForm.email.trim() === '' || loginForm.password === ''"
          >
            {{ busy ? '登录中…' : '登录' }}
          </Btn>
          <p class="note">
            登录后可查看账户资料与绑定状态。不登录也能启动游戏，仅游戏内账号功能不可用。
          </p>
        </form>

        <form v-else class="form" @submit.prevent="doRegister">
          <div class="field">
            <label class="field-label" for="reg-email">邮箱</label>
            <Input
              id="reg-email"
              v-model="registerForm.email"
              type="email"
              placeholder="you@example.com"
              autocomplete="email"
            />
          </div>
          <div class="field">
            <label class="field-label" for="reg-password">密码</label>
            <Input
              id="reg-password"
              v-model="registerForm.password"
              type="password"
              placeholder="至少 8 位"
              autocomplete="new-password"
            />
          </div>
          <div class="field">
            <label class="field-label" for="reg-confirm">确认密码</label>
            <Input
              id="reg-confirm"
              v-model="registerForm.confirm"
              type="password"
              placeholder="再次输入"
              autocomplete="new-password"
              :invalid="registerError !== ''"
            />
          </div>
          <div class="field-pair">
            <div class="field">
              <label class="field-label" for="reg-country">国家/地区</label>
              <Input id="reg-country" v-model="registerForm.country" placeholder="CN" />
            </div>
            <div class="field">
              <label class="field-label" for="reg-birth">出生日期</label>
              <input id="reg-birth" v-model="registerForm.dateOfBirth" class="input" type="date" />
            </div>
          </div>
          <label class="check">
            <input v-model="registerForm.marketing" type="checkbox" />
            <span>接收产品与活动邮件</span>
          </label>
          <span v-if="registerError" class="field-error">{{ registerError }}</span>
          <Btn type="submit" variant="primary" :disabled="busy || !canRegister">
            {{ busy ? '提交中…' : '创建账户' }}
          </Btn>
          <p class="note">注册后可能需要到 Paradox 官网完成邮箱验证，验证通过即可登录。</p>
        </form>
      </template>
    </div>

    <ModalDialog
      :open="eulaVisible"
      :title="eula?.title || '用户协议'"
      :width="560"
      @close="eulaVisible = false"
    >
      <p v-if="eula?.version" class="note">版本 {{ eula.version }}</p>
      <pre v-if="eula?.body" class="eula-body">{{ eula.body }}</pre>
      <p v-else class="note">未获取到协议正文。</p>
    </ModalDialog>

    <ModalDialog :open="epicDialogVisible" title="绑定 Epic Games" @close="closeEpicDialog">
      <p class="note">在浏览器中打开下面的页面，输入短码并登录 Epic 账号。完成后会自动绑定。</p>
      <p class="epic-code mono">{{ epicCode?.userCode }}</p>
      <p class="epic-uri mono">{{ epicCode?.verificationUriComplete }}</p>
      <p v-if="epicMessage" class="field-error">{{ epicMessage }}</p>
      <p v-else class="note">等待授权中…（{{ epicCode?.expiresIn ?? 0 }} 秒内有效）</p>
      <template #footer>
        <Btn @click="openEpicVerificationPage">重新打开页面</Btn>
        <span class="spacer" />
        <Btn @click="closeEpicDialog">取消</Btn>
      </template>
    </ModalDialog>
  </aside>
</template>

<style scoped>
/* 抽屉只覆盖内容区，标题栏、图标栏、状态栏保持可见 */
.drawer-scrim {
  position: absolute;
  inset: var(--h-titlebar) 0 var(--h-statusbar) 0;
  z-index: 15;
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
  color: var(--danger);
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
  margin-top: var(--sp-2);
}

.tabs {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--r-control);
  border: 1px solid var(--line);
  background: var(--face);
  width: fit-content;
}

.tab {
  padding: 6px 18px;
  border-radius: 6px;
  font-size: var(--fs-sm);
  color: var(--ink-2);
  transition:
    background var(--dur-fast) var(--ease),
    color var(--dur-fast) var(--ease);
}

.tab:hover {
  color: var(--ink);
}

.tab.active {
  background: var(--face-active);
  color: var(--ink);
  font-weight: 600;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 表单主按钮不要拉满整行：桌面端按钮宽度跟随文案 */
.form > .btn {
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
}

.epic-code {
  font-size: 26px;
  letter-spacing: 5px;
  font-weight: 600;
  color: var(--ink);
  text-align: center;
  padding: 6px 0;
}

.epic-uri {
  font-size: var(--fs-sm);
  color: var(--accent-text);
  overflow-wrap: anywhere;
  text-align: center;
}
</style>
