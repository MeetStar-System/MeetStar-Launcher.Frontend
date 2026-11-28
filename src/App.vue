<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { NConfigProvider } from 'naive-ui'
import { createThemeOverrides } from './theme'
import TitleBar from './components/TitleBar.vue'
import Sidebar from './components/Sidebar.vue'
import GameDetail from './components/GameDetail.vue'
import SettingsView from './components/SettingsView.vue'
import AccountView from './components/AccountView.vue'
import StatusBar from './components/StatusBar.vue'
import AppEditDialog from './components/AppEditDialog.vue'
import Btn from './components/ui/Btn.vue'
import Icon from './components/ui/Icon.vue'
import Menu from './components/ui/Menu.vue'
import ModalDialog from './components/ui/ModalDialog.vue'
import ToastHost from './components/ui/ToastHost.vue'
import { notify } from './components/ui/toast'
import type { MenuItem } from './components/ui/menu'
import {
  loadApps,
  saveApps,
  launchApp,
  detectParadoxGames,
  openConfigFolder,
  getConfigPath,
  isDesktop,
  IpcError,
} from './api/bridge'
import {
  restoreAccount,
  getAccountState,
  isAccountUnavailable,
  type AccountState,
} from './api/account'
import { readAccountCache } from './api/accountCache'
import { isModuleAvailable, MODULE_ACCOUNTS } from './api/modules'
import type { LauncherApp } from './types'

type LaunchEvent = { name: string; at: number }
type View = 'library' | 'settings'

const apps = ref<LauncherApp[]>([])
const desktop = isDesktop()
const view = ref<View>('library')
const selectedName = ref<string | null>(null)
const query = ref('')

const dialogVisible = ref(false)
const editing = ref<LauncherApp | null>(null)
const pendingDelete = ref<LauncherApp | null>(null)
const menu = ref<{ x: number; y: number; app: LauncherApp } | null>(null)

/** 账户弹窗的开关（账户内容在 AccountView 内部，这里只管开合） */
const accountOpen = ref(false)
/** 正在扫描本机已装的 P 社游戏 */
const scanning = ref(false)

const account = ref<AccountState | null>(null)
const accountLabel = ref('登录账户')
const accountAvailable = ref(true)

const configPath = ref('')

/** 正在启动的游戏名：侧栏行与详情按钮据此进入忙碌态，并忽略重复点击 */
const launching = ref<string | null>(null)

const sidebar = ref<InstanceType<typeof Sidebar> | null>(null)

/* ── 启动记录：宿主没有运行状态通道，前端自己记一份启动时刻 ── */
const LAUNCH_KEY = 'meetstar.launches'
const LEGACY_KEY = 'meetstar.last'
const MAX_EVENTS = 40

const launches = ref<LaunchEvent[]>(readLaunches())

const THEME_KEY = 'meetstar.theme'
const MATERIAL_KEY = 'meetstar.material'
type Theme = 'light' | 'dark'
type Material = 'acrylic' | 'frosted' | 'solid'

const theme = ref<Theme>(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
const material = ref<Material>(readMaterial())

/** naive-ui 的颜色要在 JS 里解析，所以按明暗各给一份具体色值 */
const nOverrides = computed(() => createThemeOverrides(theme.value))

const takenNames = computed(() => apps.value.map((item) => item.name))
/** 未登录时不显示首字，改用中性的用户图标 */
const accountInitial = computed(() =>
  account.value?.signedIn ? accountLabel.value.trim().charAt(0).toUpperCase() : '',
)

const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return apps.value
  return apps.value.filter((item) => item.name.toLowerCase().includes(keyword))
})

/** 选中项跟随过滤结果：搜索时详情页显示第一条命中，而不是一条都不显示 */
const selected = computed(
  () =>
    filtered.value.find((item) => item.name === selectedName.value) ?? filtered.value[0] ?? null,
)

const lastSeen = computed(() => {
  const map: Record<string, number> = {}
  for (const event of launches.value) {
    if (!(event.name in map)) map[event.name] = event.at
  }
  return map
})

const selectedHistory = computed(() => {
  const name = selected.value?.name
  if (!name) return []
  return launches.value.filter((event) => event.name === name).map((event) => event.at)
})

const recentOthers = computed(() => {
  const seen = new Set<string>()
  const list: { app: LauncherApp; at: number }[] = []
  for (const event of launches.value) {
    if (event.name === selected.value?.name || seen.has(event.name)) continue
    const app = apps.value.find((item) => item.name === event.name)
    if (!app) continue
    seen.add(event.name)
    list.push({ app, at: event.at })
    if (list.length === 4) break
  }
  return list
})

const menuItems: MenuItem[] = [
  { id: 'launch', label: '开始游戏', icon: 'play' },
  { id: 'edit', label: '编辑', icon: 'edit' },
  { id: 'delete', label: '从列表移除', icon: 'trash', danger: true, separatorBefore: true },
]

onMounted(async () => {
  window.addEventListener('keydown', onGlobalKey)

  try {
    apps.value = await loadApps()
  } catch (error) {
    // 宿主不可用或配置损坏时保持空列表，错误经提示条告知
    notify(errorMessage(error), { dismissible: true })
  }

  if (!selectedName.value) {
    const remembered = launches.value.find((event) =>
      apps.value.some((item) => item.name === event.name),
    )
    selectedName.value = remembered?.name ?? apps.value[0]?.name ?? null
  }

  if (desktop) {
    try {
      configPath.value = await getConfigPath()
    } catch {
      // 路径只用于设置页展示，读不到不影响启动
    }
  }

  await initializeAccount()

  // 首次进入静默扫描一次：扫到就自动入库，扫不到不打扰
  if (desktop) void scanGames(false)
})

/**
 * 扫描本机已安装的 P 社游戏并合并入库。
 * 启动时的静默扫描不播报「没有发现」，手动扫描会给出结果反馈。
 */
async function scanGames(notifyWhenNone = true) {
  if (scanning.value || !desktop) return
  scanning.value = true
  try {
    const detected = await detectParadoxGames()
    const known = new Set(apps.value.map((item) => (item.executablePath || '').toLowerCase()))
    const fresh = detected.filter((item) => !known.has((item.executablePath || '').toLowerCase()))

    if (fresh.length) {
      apps.value = [...apps.value, ...fresh]
      try {
        await saveApps(apps.value)
      } catch (error) {
        notify(errorMessage(error), { dismissible: true })
      }
      if (!selectedName.value) selectedName.value = fresh[0].name
      notify(
        fresh.length === 1 ? `已导入「${fresh[0].name}」` : `已导入 ${fresh.length} 款检测到的游戏`,
      )
    } else if (notifyWhenNone) {
      notify('没有发现新的游戏')
    }
  } catch (error) {
    notify(errorMessage(error), { dismissible: true })
  } finally {
    scanning.value = false
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey)
})

/**
 * 全局键：都只在「没有浮层、焦点不在输入框」时生效，
 * 避免和对话框的 Esc、列表的上下键抢同一批按键。
 */
function onGlobalKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (menu.value || dialogVisible.value || pendingDelete.value) return
    if (accountOpen.value) return // 账户弹窗自己处理 Esc
    if (query.value) {
      query.value = ''
      return
    }
    if (view.value !== 'library') view.value = 'library'
    return
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    sidebar.value?.focusSearch()
    return
  }

  if (dialogVisible.value || pendingDelete.value || menu.value) return

  const focusIdle = document.activeElement === null || document.activeElement === document.body
  if (!focusIdle) return

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    stepSelection(event.key === 'ArrowDown' ? 1 : -1)
    return
  }

  if (event.key === 'Enter' && selected.value) {
    event.preventDefault()
    void onLaunch(selected.value)
    return
  }

  if (event.key === 'F2' && selected.value) {
    event.preventDefault()
    openEdit(selected.value)
  }
}

/** 焦点在页面空白处时，上下键直接换游戏 */
function stepSelection(step: number) {
  if (!filtered.value.length) return
  const index = filtered.value.findIndex((item) => item.name === selected.value?.name)
  const next = Math.min(filtered.value.length - 1, Math.max(0, index + step))
  onSelect(filtered.value[next].name)
}

function onSelect(name: string) {
  selectedName.value = name
  view.value = 'library'
}

function launchSelected() {
  const app = selected.value
  if (app) void onLaunch(app)
}

function editSelected() {
  const app = selected.value
  if (app) openEdit(app)
}

function onDetailMenu(x: number, y: number) {
  const app = selected.value
  if (app) openMenu(app, x, y)
}

/**
 * 启动时先确认账户模块是否随包分发，再尝试静默续期（记住登录）。
 * 标题栏文案只吃本地缓存，不为这一行字打网络请求。
 * 账户模块缺席或网络失败都不应影响主界面加载。
 */
async function initializeAccount() {
  const cache = readAccountCache()
  if (cache?.signedIn) {
    account.value = {
      signedIn: true,
      userId: cache.profile?.userId ?? null,
      trustLevel: null,
      expiresAt: null,
      provider: null,
      remembered: true,
      rememberedEmail: cache.rememberedEmail,
    }
    accountLabel.value =
      cache.profile?.displayName || cache.profile?.email || cache.rememberedEmail || '已登录'
  }

  if (!(await isModuleAvailable(MODULE_ACCOUNTS))) {
    if (!cache?.signedIn) {
      accountAvailable.value = false
      accountLabel.value = '账户不可用'
    }
    return
  }

  try {
    account.value = (await restoreAccount()) ?? (await getAccountState())
    // 宿主说没登录就以宿主为准，别让缓存摆出一个假头像
    if (!account.value?.signedIn) accountLabel.value = '登录账户'
  } catch (error) {
    if (isAccountUnavailable(error)) {
      accountAvailable.value = false
      if (!cache?.signedIn) accountLabel.value = '账户不可用'
      return
    }
    console.warn('恢复登录状态失败', error)
  }
}

/** 账户页做过的任何变更都会广播回来，标题栏文案直接吃缓存，不再单独请求 */
function onAccountChanged(state: AccountState | null) {
  account.value = state
  if (!state?.signedIn) {
    accountLabel.value = '登录账户'
    return
  }
  const cache = readAccountCache()
  accountLabel.value =
    cache?.profile?.displayName || cache?.profile?.email || state.rememberedEmail || '已登录'
}

function openEdit(app: LauncherApp) {
  editing.value = app
  dialogVisible.value = true
}

async function onSave(app: LauncherApp) {
  const target = editing.value
  const index = target ? apps.value.findIndex((item) => item.name === target.name) : -1
  if (index >= 0) {
    apps.value[index] = app
  } else {
    apps.value.push(app)
  }

  try {
    await saveApps(apps.value)
    selectedName.value = app.name
    view.value = 'library'
    dialogVisible.value = false
    notify('已保存')
  } catch (error) {
    notify(errorMessage(error), { dismissible: true })
  }
}

function requestDelete(name: string) {
  pendingDelete.value = apps.value.find((item) => item.name === name) ?? null
}

async function confirmDelete() {
  const target = pendingDelete.value
  pendingDelete.value = null
  if (!target) return

  apps.value = apps.value.filter((item) => item.name !== target.name)
  if (selectedName.value === target.name) selectedName.value = null

  try {
    await saveApps(apps.value)
    dialogVisible.value = false
    notify('已移除')
  } catch (error) {
    notify(errorMessage(error), { dismissible: true })
  }
}

/** 启动再快也让忙碌态留够时间，否则用户看不到任何反馈 */
const MIN_LAUNCH_FEEDBACK = 420

async function onLaunch(app: LauncherApp) {
  if (launching.value) return

  launching.value = app.name
  const startedAt = Date.now()
  try {
    await launchApp(app.name)
    recordLaunch(app.name)

    const elapsed = Date.now() - startedAt
    if (elapsed < MIN_LAUNCH_FEEDBACK) {
      await new Promise((resolve) => setTimeout(resolve, MIN_LAUNCH_FEEDBACK - elapsed))
    }
  } catch (error) {
    notify(errorMessage(error), { dismissible: true })
  } finally {
    launching.value = null
  }
}

function openMenu(app: LauncherApp, x: number, y: number) {
  menu.value = { x, y, app }
}

function onMenuSelect(id: string) {
  const target = menu.value?.app
  menu.value = null
  if (!target) return

  if (id === 'launch') void onLaunch(target)
  else if (id === 'edit') openEdit(target)
  else if (id === 'delete') requestDelete(target.name)
}

function setTheme(value: Theme) {
  theme.value = value
  document.documentElement.dataset.theme = value
  try {
    localStorage.setItem(THEME_KEY, value)
  } catch {
    // 存不下只影响下次启动的默认值，不影响当前切换
  }
}

function setMaterial(value: Material) {
  material.value = value
  document.documentElement.dataset.material = value
  try {
    localStorage.setItem(MATERIAL_KEY, value)
  } catch {
    // 同上
  }
}

function readMaterial(): Material {
  const value = document.documentElement.dataset.material
  return value === 'frosted' || value === 'solid' ? value : 'acrylic'
}

function readLaunches(): LaunchEvent[] {
  try {
    const raw = localStorage.getItem(LAUNCH_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter(isLaunchEvent).slice(0, MAX_EVENTS)
      }
    }
    // 旧版本只记一条「上次启动」，升级后并入，避免详情页从零开始
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy)
      if (isLaunchEvent(parsed)) return [parsed]
    }
  } catch {
    // 记录损坏就当作没有，页面自然显示「尚未启动」
  }
  return []
}

function isLaunchEvent(value: unknown): value is LaunchEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as { name?: unknown; at?: unknown }
  return typeof event.name === 'string' && typeof event.at === 'number' && event.at > 0
}

function recordLaunch(name: string) {
  const next: LaunchEvent[] = [{ name, at: Date.now() }, ...launches.value].slice(0, MAX_EVENTS)
  launches.value = next
  try {
    localStorage.setItem(LAUNCH_KEY, JSON.stringify(next))
  } catch {
    // 只影响记录，不影响启动本身
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof IpcError) {
    return error.code === 'EXECUTABLE_NOT_FOUND'
      ? '可执行文件不存在，请检查游戏配置'
      : error.message
  }
  return '操作失败'
}
</script>

<template>
  <NConfigProvider abstract :theme-overrides="nOverrides">
    <div class="window">
      <div class="backdrop" />

      <TitleBar
        :account-label="accountLabel"
        :account-available="accountAvailable"
        :account-initial="accountInitial"
        :account-active="accountOpen"
        @account="accountOpen = !accountOpen"
      />

      <div class="body">
        <Sidebar
          ref="sidebar"
          :apps="filtered"
          :total="apps.length"
          :selected="view === 'library' ? (selected?.name ?? null) : null"
          :query="query"
          :launching="launching"
          :last-seen="lastSeen"
          :scanning="scanning"
          @update:query="query = $event"
          @select="onSelect"
          @scan="scanGames()"
          @settings="view = 'settings'"
        />

        <main class="main">
          <SettingsView
            v-if="view === 'settings'"
            :theme="theme"
            :material="material"
            :config-path="configPath"
            :desktop="desktop"
            @update:theme="setTheme"
            @update:material="setMaterial"
            @open-folder="openConfigFolder()"
          />

          <GameDetail
            v-else-if="selected"
            :key="selected.name"
            :app="selected"
            :launching="launching"
            :history="selectedHistory"
            :recent="recentOthers"
            @launch="launchSelected"
            @edit="editSelected"
            @menu="onDetailMenu"
            @select="onSelect"
          />

          <div v-else-if="query" class="no-result">没有匹配「{{ query }}」的游戏</div>

          <div v-else class="empty pane rise">
            <Icon class="empty-icon" name="gamepad" :size="34" />
            <h2>{{ scanning ? '正在扫描本机已装的 P 社游戏…' : '没有检测到已安装的 P 社游戏' }}</h2>
            <p>
              启动器会自动查找 Steam 库中已安装的 Paradox 游戏；装好新游戏后点「扫描」随时重新查找。
            </p>

            <div class="empty-actions">
              <Btn
                variant="primary"
                size="lg"
                :disabled="scanning || !desktop"
                @click="scanGames()"
              >
                <Icon name="refresh" :size="14" />
                {{ scanning ? '扫描中…' : '扫描本机游戏' }}
              </Btn>
              <Btn size="lg" :disabled="!desktop" @click="openConfigFolder()">
                <Icon name="folder" :size="14" />
                打开配置目录
              </Btn>
            </div>
          </div>
        </main>
      </div>

      <StatusBar
        :count="apps.length"
        :theme="theme"
        @toggle-theme="setTheme(theme === 'light' ? 'dark' : 'light')"
      />

      <AccountView v-model:open="accountOpen" @changed="onAccountChanged" />

      <AppEditDialog
        v-model:visible="dialogVisible"
        :app="editing"
        :taken-names="takenNames"
        @save="onSave"
        @delete="requestDelete"
      />

      <ModalDialog
        :open="pendingDelete !== null"
        title="移除游戏"
        :width="380"
        @close="pendingDelete = null"
      >
        <p style="font-size: var(--fs-sm); color: var(--ink-2); line-height: 1.7">
          将从库中移除「{{ pendingDelete?.name }}」，不会删除磁盘上的游戏文件。
        </p>
        <template #footer>
          <span class="spacer" />
          <Btn @click="pendingDelete = null">取消</Btn>
          <Btn variant="danger" @click="confirmDelete">移除</Btn>
        </template>
      </ModalDialog>

      <Menu
        v-if="menu"
        :x="menu.x"
        :y="menu.y"
        :items="menuItems"
        @select="onMenuSelect"
        @close="menu = null"
      />

      <ToastHost />
    </div>
  </NConfigProvider>
</template>
