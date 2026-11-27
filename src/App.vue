<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import TitleBar from './components/TitleBar.vue'
import AppRail from './components/AppRail.vue'
import AppCard from './components/AppCard.vue'
import StatusBar from './components/StatusBar.vue'
import AppEditDialog from './components/AppEditDialog.vue'
import AccountPanel from './components/AccountPanel.vue'
import Btn from './components/ui/Btn.vue'
import Icon from './components/ui/Icon.vue'
import Menu from './components/ui/Menu.vue'
import ModalDialog from './components/ui/ModalDialog.vue'
import ToastHost from './components/ui/ToastHost.vue'
import Tooltip from './components/ui/Tooltip.vue'
import { notify } from './components/ui/toast'
import type { MenuItem } from './components/ui/menu'
import { loadApps, saveApps, launchApp, openConfigFolder, isDesktop, IpcError } from './api/bridge'
import {
  getAccountProfile,
  getAccountState,
  isAccountUnavailable,
  restoreAccount,
  type AccountState,
} from './api/account'
import { isModuleAvailable, MODULE_ACCOUNTS } from './api/modules'
import type { LauncherApp } from './types'

const apps = ref<LauncherApp[]>([])
const desktop = isDesktop()
const dialogVisible = ref(false)
const editing = ref<LauncherApp | null>(null)
const pendingDelete = ref<LauncherApp | null>(null)

const accountOpen = ref(false)
const account = ref<AccountState | null>(null)
const accountLabel = ref('登录账户')
const accountAvailable = ref(true)

const query = ref('')
const searchEl = ref<HTMLInputElement | null>(null)
const menu = ref<{ x: number; y: number; app: LauncherApp } | null>(null)

/** 正在启动的应用名：卡片据此显示转圈并忽略重复点击 */
const launching = ref<string | null>(null)

/** 上次启动记录：宿主没有"运行状态"通道，前端自己记一份，仅用于 hero */
const LAST_LAUNCH_KEY = 'meetstar.last'
const lastLaunch = ref<{ name: string; at: number } | null>(readLastLaunch())

const THEME_KEY = 'meetstar.theme'
const theme = ref<'light' | 'dark'>(
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
)

const takenNames = computed(() => apps.value.map((item) => item.name))
/** 未登录时不显示 "登录账户" 的首字，改用中性的用户图标 */
const accountInitial = computed(() =>
  account.value?.signedIn ? accountLabel.value.trim().charAt(0).toUpperCase() : '',
)
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return apps.value
  return apps.value.filter((item) => item.name.toLowerCase().includes(keyword))
})
const showSearch = computed(() => apps.value.length > 8)

const heroApp = computed(() => {
  if (!lastLaunch.value || query.value.trim() !== '') return null
  return apps.value.find((item) => item.name === lastLaunch.value?.name) ?? null
})
const heroInitial = computed(() => heroApp.value?.name.trim().charAt(0).toUpperCase() || '')
const heroRelative = computed(() => relativeTime(lastLaunch.value?.at ?? 0))

const menuItems: MenuItem[] = [
  { id: 'launch', label: '启动', icon: 'play' },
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

  await initializeAccount()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey)
})

/** Ctrl+K 聚焦搜索；Esc 清空关键字。都是启动器里最常用的两个键 */
function onGlobalKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && query.value) {
    query.value = ''
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    focusSearch()
  }
}

function focusSearch() {
  searchEl.value?.focus()
  searchEl.value?.select()
}

/**
 * 启动时先确认账户模块是否随包分发，再尝试静默续期（记住登录）。
 * 账户模块缺席或网络失败都不应影响主界面加载。
 */
async function initializeAccount() {
  if (!(await isModuleAvailable(MODULE_ACCOUNTS))) {
    accountAvailable.value = false
    accountLabel.value = '账户不可用'
    return
  }

  try {
    account.value = (await restoreAccount()) ?? (await getAccountState())
  } catch (error) {
    if (isAccountUnavailable(error)) {
      accountAvailable.value = false
      accountLabel.value = '账户不可用'
      return
    }
    console.warn('恢复登录状态失败', error)
  }
  await refreshAccountLabel()
}

async function refreshAccountLabel() {
  if (!account.value?.signedIn) {
    accountLabel.value = '登录账户'
    return
  }

  try {
    const profile = await getAccountProfile()
    accountLabel.value = profile.displayName || profile.email || '已登录'
  } catch {
    accountLabel.value = '已登录'
  }
}

function onAccountChanged(state: AccountState | null) {
  account.value = state
  void refreshAccountLabel()
}

function openAdd() {
  editing.value = null
  dialogVisible.value = true
}

function openEdit(app: LauncherApp) {
  editing.value = app
  dialogVisible.value = true
}

async function onSave(app: LauncherApp) {
  const editTarget = editing.value
  const index = editTarget ? apps.value.findIndex((item) => item.name === editTarget.name) : -1
  if (index >= 0) {
    apps.value[index] = app
  } else {
    apps.value.push(app)
  }

  try {
    await saveApps(apps.value)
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
  try {
    await saveApps(apps.value)
    dialogVisible.value = false
    notify('已移除')
  } catch (error) {
    notify(errorMessage(error), { dismissible: true })
  }
}

/** 启动再快也让转圈留够时间，否则用户看不到任何反馈 */
const MIN_LAUNCH_FEEDBACK = 420

async function onLaunch(app: LauncherApp) {
  if (launching.value) return

  launching.value = app.name
  const startedAt = Date.now()
  try {
    await launchApp(app.name)
    lastLaunch.value = { name: app.name, at: Date.now() }
    writeLastLaunch(lastLaunch.value)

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

function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme.value
  try {
    localStorage.setItem(THEME_KEY, theme.value)
  } catch {
    // 存不下就只影响下次启动的默认值，不影响当前切换
  }
}

function readLastLaunch(): { name: string; at: number } | null {
  try {
    const raw = localStorage.getItem(LAST_LAUNCH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { name?: unknown; at?: unknown }
    if (typeof parsed.name === 'string' && typeof parsed.at === 'number') {
      return { name: parsed.name, at: parsed.at }
    }
  } catch {
    // 记录损坏就当作没有，hero 自然不显示
  }
  return null
}

function writeLastLaunch(value: { name: string; at: number }) {
  try {
    localStorage.setItem(LAST_LAUNCH_KEY, JSON.stringify(value))
  } catch {
    // 同上，只影响 hero
  }
}

function relativeTime(at: number) {
  const minutes = Math.round((Date.now() - at) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.round(hours / 24)
  if (days === 1) return '昨天'
  if (days < 30) return `${days} 天前`
  return new Date(at).toLocaleDateString('zh-CN')
}

function errorMessage(error: unknown): string {
  if (error instanceof IpcError) {
    return error.code === 'EXECUTABLE_NOT_FOUND'
      ? '可执行文件不存在，请检查应用配置'
      : error.message
  }
  return '操作失败'
}
</script>

<template>
  <div class="window">
    <div class="backdrop" />

    <TitleBar
      :account-label="accountLabel"
      :account-available="accountAvailable"
      :account-initial="accountInitial"
      :account-active="accountOpen"
      @account="accountOpen = true"
    />

    <div class="body">
      <AppRail
        :account-active="accountOpen"
        :config-disabled="!desktop"
        @apps="accountOpen = false"
        @account="accountOpen = true"
        @config="openConfigFolder()"
      />

      <main class="content">
        <div class="page-head">
          <h1>我的应用</h1>
          <span v-if="apps.length" class="count">{{ apps.length }} 个</span>

          <div class="page-tools">
            <label v-if="showSearch" class="search">
              <Icon name="search" :size="14" />
              <input
                ref="searchEl"
                v-model="query"
                type="search"
                placeholder="搜索应用"
                aria-label="搜索应用"
              />
              <button
                v-if="query"
                type="button"
                class="icon-btn search-clear"
                aria-label="清空搜索"
                @click.prevent="query = ''"
              >
                <Icon name="close" :size="11" />
              </button>
              <span v-else class="kbd">Ctrl K</span>
            </label>

            <!-- 列表非空时「添加」不是主操作：页面只留 hero 的启动一个强焦点 -->
            <Btn v-if="apps.length" @click="openAdd">
              <Icon name="plus" :size="13" />
              添加应用
            </Btn>
          </div>
        </div>

        <section
          v-if="heroApp"
          class="hero glass rise"
          @contextmenu.prevent="openMenu(heroApp, $event.clientX, $event.clientY)"
        >
          <span class="hero-icon">
            <img v-if="heroApp.iconPath" :src="heroApp.iconPath" alt="" />
            <template v-else>{{ heroInitial }}</template>
          </span>

          <div class="hero-body">
            <div class="hero-kicker">
              <Icon name="play" :size="10" />
              继续游戏
            </div>
            <div class="hero-title">{{ heroApp.name }}</div>
            <div class="hero-meta">
              <span>上次启动</span>
              <span class="dot" />
              <span>{{ heroRelative }}</span>
            </div>
          </div>

          <div class="hero-actions">
            <Btn
              variant="primary"
              size="lg"
              :disabled="launching !== null"
              @click="onLaunch(heroApp)"
            >
              <Icon name="play" :size="11" />
              启动
            </Btn>
            <Tooltip content="编辑" side="bottom">
              <button type="button" class="icon-btn" aria-label="编辑" @click="openEdit(heroApp)">
                <Icon name="edit" :size="15" />
              </button>
            </Tooltip>
          </div>
        </section>

        <div v-if="filtered.length" class="grid stagger">
          <AppCard
            v-for="app in filtered"
            :key="app.name"
            :app="app"
            :busy="launching === app.name"
            @launch="onLaunch(app)"
            @edit="openEdit(app)"
            @menu="(x, y) => openMenu(app, x, y)"
          />

          <button v-if="!query" type="button" class="add-tile" @click="openAdd">
            <span class="add-tile-icon"><Icon name="plus" :size="16" /></span>
            <span class="add-tile-text">添加应用</span>
          </button>
        </div>

        <div v-else-if="query" class="no-result">没有匹配「{{ query }}」的应用</div>

        <div v-else class="empty glass">
          <Icon class="empty-icon" name="inbox" :size="36" />
          <h2>还没有添加应用</h2>
          <p>选择一个 exe 加入启动器，图标和启动参数都可以自己指定。</p>

          <div class="empty-actions">
            <Btn variant="primary" size="lg" @click="openAdd">
              <Icon name="plus" :size="13" />
              添加应用
            </Btn>
            <Btn size="lg" :disabled="!desktop" @click="openConfigFolder">
              <Icon name="folder" :size="14" />
              打开配置目录
            </Btn>
          </div>

          <div class="empty-steps">
            <span class="step"><b>1</b>选择 exe</span>
            <span class="step"><b>2</b>确认名称与图标</span>
            <span class="step"><b>3</b>点击卡片启动</span>
          </div>
        </div>
      </main>
    </div>

    <StatusBar :count="apps.length" :theme="theme" @toggle-theme="toggleTheme" />

    <AccountPanel v-model:visible="accountOpen" @changed="onAccountChanged" />

    <AppEditDialog
      v-model:visible="dialogVisible"
      :app="editing"
      :taken-names="takenNames"
      @save="onSave"
      @delete="requestDelete"
    />

    <ModalDialog
      :open="pendingDelete !== null"
      title="移除应用"
      :width="380"
      @close="pendingDelete = null"
    >
      <p style="font-size: var(--fs-sm); color: var(--ink-2); line-height: 1.7">
        将从启动器移除「{{ pendingDelete?.name }}」，不会删除磁盘上的文件。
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
</template>
