<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { MiuixButton, MiuixDialog, MiuixInput, showSnackbar } from 'miuix-vue'
import { IpcError } from '../api/ipc'
import {
  bindPlatform,
  getAccountBindings,
  getAccountProfile,
  getAccountState,
  getEula,
  getNewsletterStatus,
  getPlatformStatuses,
  isAccountUnavailable,
  registerAccount,
  setNewsletterStatus,
  signIn,
  signOut,
  unbindPlatform,
  type AccountPlatform,
  type AccountProfile,
  type AccountState,
  type EulaInfo,
  type PlatformBinding,
  type PlatformStatus,
} from '../api/account'
import { isModuleAvailable, MODULE_ACCOUNTS } from '../api/modules'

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
  xbox: 'Xbox',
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
      await load()
    }
  },
)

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
    const [accountProfile, accountBindings, subscribed, statuses] = await Promise.all([
      getAccountProfile(),
      getAccountBindings(),
      getNewsletterStatus(),
      getPlatformStatuses(),
    ])
    profile.value = accountProfile
    bindings.value = accountBindings
    newsletter.value = subscribed
    platformStatuses.value = Object.fromEntries(statuses.map((item) => [item.platform, item]))
  } catch (error) {
    // 会话失效要从登录态退回表单，其他错误只提示
    if (error instanceof IpcError && error.code === 'ACCOUNT_SESSION_EXPIRED') {
      await dropSession()
      showSnackbar({ message: '登录已过期，请重新登录' })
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
    showSnackbar({ message: '已登录' })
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
    showSnackbar({ message: '注册成功，请用该邮箱登录' })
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
    showSnackbar({ message: '已登出' })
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
    showSnackbar({ message: `已解绑 ${PLATFORM_LABELS[platform]}` })
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function doBind(platform: AccountPlatform) {
  // 票据尽量由模块在本机平台上下文取（Steam 已接入）；不可用时按钮本就禁用，
  // 这里再挡一次，避免程序化调用绕过界面。
  const status = statusOf(platform)
  if (!status?.ready) {
    showSnackbar({
      message: status?.reason ?? `${PLATFORM_LABELS[platform]} 当前不可用`,
      withDismissAction: true,
    })
    return
  }
  if (busy.value) return
  busy.value = true
  try {
    await bindPlatform(platform)
    bindings.value = await getAccountBindings()
    showSnackbar({ message: `已绑定 ${PLATFORM_LABELS[platform]}` })
  } catch (error) {
    toastError(error)
  } finally {
    busy.value = false
  }
}

async function toggleNewsletter() {
  if (busy.value) return
  busy.value = true
  try {
    const next = !newsletter.value
    await setNewsletterStatus(next)
    newsletter.value = next
    showSnackbar({ message: next ? '已订阅产品邮件' : '已取消订阅' })
  } catch (error) {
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
  showSnackbar({ message: accountErrorMessage(error), withDismissAction: true, duration: 'long' })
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
  <section v-if="visible" class="panel">
    <header class="panel-head">
      <h2>账户</h2>
      <button class="icon-btn" title="关闭" @click="emit('update:visible', false)">✕</button>
    </header>

    <div class="panel-body">
      <p v-if="unavailable" class="notice">
        当前构建未包含账户模块，登录与账户管理不可用。启动器的其他功能不受影响。
      </p>

      <p v-else-if="loading" class="notice">加载中…</p>

      <!-- 已登录 -->
      <template v-else-if="signedIn">
        <div class="profile">
          <div class="avatar">{{ avatarLetter }}</div>
          <div class="profile-text">
            <strong>{{ displayName }}</strong>
            <span class="muted">{{ profile?.email || state?.rememberedEmail || '—' }}</span>
            <span v-if="profile?.userId" class="muted mono">{{ profile.userId }}</span>
          </div>
        </div>

        <section class="block">
          <h3>第三方绑定</h3>
          <ul class="binding-list">
            <li v-for="item in bindings" :key="item.platform" class="binding">
              <div class="binding-info">
                <span class="binding-name">{{ PLATFORM_LABELS[item.platform] }}</span>
                <span class="muted">
                  {{ item.linked ? `已绑定 ${item.platformUserId ?? ''}` : '未绑定' }}
                </span>
                <span v-if="!item.linked && statusOf(item.platform)?.reason" class="binding-reason">
                  {{ statusOf(item.platform)?.reason }}
                </span>
              </div>
              <MiuixButton v-if="item.linked" :disabled="busy" @click="doUnbind(item.platform)">
                解绑
              </MiuixButton>
              <MiuixButton
                v-else
                :disabled="busy || bindBlocked(item.platform)"
                :title="statusOf(item.platform)?.reason ?? '使用本机平台会话完成绑定'"
                @click="doBind(item.platform)"
              >
                绑定
              </MiuixButton>
            </li>
          </ul>
          <p class="hint">
            绑定使用本机平台会话：Steam 需要 Steam 客户端运行且能解析出可用的 AppId；
            其余平台的授权流程尚未接入时会直接标明原因。
          </p>
        </section>

        <section class="block">
          <h3>邮件订阅</h3>
          <div class="row">
            <span class="muted">{{ newsletter ? '已订阅 Paradox 产品邮件' : '未订阅' }}</span>
            <MiuixButton :disabled="busy" @click="toggleNewsletter">
              {{ newsletter ? '取消订阅' : '订阅' }}
            </MiuixButton>
          </div>
        </section>

        <section class="block">
          <h3>协议与账户</h3>
          <div class="row">
            <MiuixButton @click="openEula">用户协议</MiuixButton>
            <MiuixButton :disabled="busy" @click="doSignOut">退出登录</MiuixButton>
          </div>
        </section>
      </template>

      <!-- 未登录 -->
      <template v-else>
        <div class="tabs">
          <button :class="['tab', { active: tab === 'signIn' }]" @click="tab = 'signIn'">
            登录
          </button>
          <button :class="['tab', { active: tab === 'register' }]" @click="tab = 'register'">
            注册
          </button>
        </div>

        <form v-if="tab === 'signIn'" class="form" @submit.prevent="doSignIn">
          <div class="field">
            <span class="label">邮箱</span>
            <MiuixInput v-model="loginForm.email" placeholder="you@example.com" />
          </div>
          <div class="field">
            <span class="label">密码</span>
            <MiuixInput
              v-model="loginForm.password"
              type="password"
              placeholder="Paradox 账户密码"
            />
          </div>
          <label class="check">
            <input v-model="loginForm.remember" type="checkbox" />
            <span>记住登录状态</span>
          </label>
          <div class="actions">
            <MiuixButton
              type="primary"
              :disabled="busy || loginForm.email.trim() === '' || loginForm.password === ''"
              @click="doSignIn"
            >
              {{ busy ? '登录中…' : '登录' }}
            </MiuixButton>
          </div>
          <p class="hint">
            登录后可查看账户资料与绑定状态。不登录也能启动游戏，仅游戏内账号功能不可用。
          </p>
        </form>

        <form v-else class="form" @submit.prevent="doRegister">
          <div class="field">
            <span class="label">邮箱</span>
            <MiuixInput v-model="registerForm.email" placeholder="you@example.com" />
          </div>
          <div class="field">
            <span class="label">密码</span>
            <MiuixInput v-model="registerForm.password" type="password" placeholder="至少 8 位" />
          </div>
          <div class="field">
            <span class="label">确认密码</span>
            <MiuixInput v-model="registerForm.confirm" type="password" placeholder="再次输入" />
          </div>
          <div class="field-row">
            <div class="field">
              <span class="label">国家/地区</span>
              <MiuixInput v-model="registerForm.country" placeholder="CN" />
            </div>
            <div class="field">
              <span class="label">出生日期</span>
              <input v-model="registerForm.dateOfBirth" class="native-input" type="date" />
            </div>
          </div>
          <label class="check">
            <input v-model="registerForm.marketing" type="checkbox" />
            <span>接收产品与活动邮件</span>
          </label>
          <span v-if="registerError" class="error">{{ registerError }}</span>
          <div class="actions">
            <MiuixButton type="primary" :disabled="busy || !canRegister" @click="doRegister">
              {{ busy ? '提交中…' : '创建账户' }}
            </MiuixButton>
          </div>
          <p class="hint">注册后可能需要到 Paradox 官网完成邮箱验证，验证通过即可登录。</p>
        </form>
      </template>
    </div>

    <MiuixDialog
      :model-value="eulaVisible"
      :title="eula?.title || '用户协议'"
      @update:model-value="eulaVisible = $event"
    >
      <div class="eula">
        <p v-if="eula?.version" class="muted">版本 {{ eula.version }}</p>
        <pre v-if="eula?.body" class="eula-body">{{ eula.body }}</pre>
        <p v-else class="muted">未获取到协议正文。</p>
      </div>
    </MiuixDialog>
  </section>
</template>

<style scoped>
.panel {
  position: fixed;
  inset: 40px 0 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  background: #12141a;
}

.panel-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 28px;
  border-bottom: 1px solid #2b2f3a;
}

.panel-head h2 {
  font-size: 16px;
  font-weight: 500;
}

.icon-btn {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #a8b0bd;
  cursor: pointer;
  font-size: 13px;
}

.icon-btn:hover {
  background: #262b36;
  color: #e6e8ee;
}

.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  padding: 20px 28px 32px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.notice {
  padding: 14px 16px;
  border: 1px solid #2b2f3a;
  border-radius: 10px;
  background: #171a21;
  font-size: 13px;
  line-height: 1.6;
  color: #c7ccd6;
}

.profile {
  display: flex;
  gap: 14px;
  align-items: center;
  padding: 16px;
  border: 1px solid #2b2f3a;
  border-radius: 12px;
  background: #171a21;
}

.avatar {
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 50%;
  background: #2a3040;
  color: #cfd6e4;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 600;
}

.profile-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.profile-text strong {
  font-size: 15px;
  font-weight: 500;
}

.muted {
  font-size: 12px;
  color: #8b93a1;
  overflow-wrap: anywhere;
}

.mono {
  font-family: Consolas, 'Cascadia Mono', monospace;
}

.block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.block h3 {
  font-size: 13px;
  font-weight: 500;
  color: #b6bdc9;
}

.binding-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.binding {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid #2b2f3a;
  border-radius: 10px;
  background: #171a21;
}

.binding-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.binding-name {
  font-size: 13px;
}

.binding-reason {
  font-size: 12px;
  color: #d8a657;
  line-height: 1.4;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.tabs {
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 10px;
  background: #171a21;
  border: 1px solid #2b2f3a;
  width: fit-content;
}

.tab {
  padding: 7px 18px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #a8b0bd;
  font-size: 13px;
  cursor: pointer;
}

.tab.active {
  background: #2a3040;
  color: #e6e8ee;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 460px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field-row {
  display: flex;
  gap: 12px;
}

.field-row .field {
  flex: 1;
}

.label {
  font-size: 12px;
  color: #8b93a1;
}

.native-input {
  height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid #3a4050;
  background: #1b1f28;
  color: #e6e8ee;
  font-size: 13px;
  color-scheme: dark;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #b6bdc9;
  cursor: pointer;
}

.actions {
  display: flex;
  gap: 8px;
}

.hint {
  font-size: 12px;
  line-height: 1.6;
  color: #6f7684;
}

.error {
  font-size: 12px;
  color: #e24b4a;
}

.eula {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 560px;
}

.eula-body {
  max-height: 50vh;
  overflow-y: auto;
  white-space: pre-wrap;
  font-size: 12px;
  line-height: 1.7;
  color: #c7ccd6;
  font-family: inherit;
}
</style>
