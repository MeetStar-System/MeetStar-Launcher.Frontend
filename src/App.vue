<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { MiuixButton, MiuixSnackbarHost, showSnackbar } from 'miuix-vue'
import TitleBar from './components/TitleBar.vue'
import AppCard from './components/AppCard.vue'
import AppEditDialog from './components/AppEditDialog.vue'
import AccountPanel from './components/AccountPanel.vue'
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

const accountOpen = ref(false)
const account = ref<AccountState | null>(null)
const accountLabel = ref('登录账户')

const takenNames = computed(() => apps.value.map((a) => a.name))

onMounted(async () => {
  try {
    apps.value = await loadApps()
  } catch (error) {
    // 宿主不可用或配置损坏时保持空列表，错误经 snackbar 提示
    showSnackbar({ message: errorMessage(error), withDismissAction: true, duration: 'long' })
  }

  await initializeAccount()
})

/**
 * 启动时先确认账户模块是否随包分发，再尝试静默续期（记住登录）。
 * 账户模块缺席或网络失败都不应影响主界面加载。
 */
async function initializeAccount() {
  if (!(await isModuleAvailable(MODULE_ACCOUNTS))) {
    accountLabel.value = '账户不可用'
    return
  }

  try {
    account.value = (await restoreAccount()) ?? (await getAccountState())
  } catch (error) {
    if (isAccountUnavailable(error)) {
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
  const index = editTarget ? apps.value.findIndex((a) => a.name === editTarget.name) : -1
  if (index >= 0) {
    apps.value[index] = app
  } else {
    apps.value.push(app)
  }

  try {
    await saveApps(apps.value)
    dialogVisible.value = false
    showSnackbar({ message: '已保存' })
  } catch (error) {
    showSnackbar({ message: errorMessage(error), withDismissAction: true, duration: 'long' })
  }
}

async function onDelete(name: string) {
  apps.value = apps.value.filter((a) => a.name !== name)
  try {
    await saveApps(apps.value)
    dialogVisible.value = false
    showSnackbar({ message: '已删除' })
  } catch (error) {
    showSnackbar({ message: errorMessage(error), withDismissAction: true, duration: 'long' })
  }
}

async function onLaunch(app: LauncherApp) {
  try {
    await launchApp(app.name)
  } catch (error) {
    showSnackbar({ message: errorMessage(error), withDismissAction: true, duration: 'long' })
  }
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
  <TitleBar />
  <main class="launcher">
    <header class="toolbar">
      <h1>我的应用</h1>
      <div class="actions">
        <MiuixButton @click="accountOpen = true">{{ accountLabel }}</MiuixButton>
        <MiuixButton :disabled="!desktop" @click="openConfigFolder">配置目录</MiuixButton>
        <MiuixButton type="primary" @click="openAdd">添加应用</MiuixButton>
      </div>
    </header>

    <ul v-if="apps.length > 0" class="app-grid">
      <li v-for="app in apps" :key="app.name">
        <AppCard :app="app" @launch="onLaunch(app)" @edit="openEdit(app)" />
      </li>
    </ul>

    <div v-else class="empty">
      <p>暂无应用</p>
      <p class="empty-hint">点击「添加应用」，选择一个 exe 即可加入启动器</p>
      <MiuixButton type="primary" @click="openAdd">添加应用</MiuixButton>
    </div>
  </main>

  <AppEditDialog
    v-model:visible="dialogVisible"
    :app="editing"
    :taken-names="takenNames"
    @save="onSave"
    @delete="onDelete"
  />
  <AccountPanel v-model:visible="accountOpen" @changed="onAccountChanged" />
  <MiuixSnackbarHost />
</template>

<style scoped>
.launcher {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 20px 32px;
  overflow-y: auto;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.toolbar h1 {
  font-size: 18px;
  font-weight: 500;
}

.actions {
  display: flex;
  gap: 8px;
}

.app-grid {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}

.empty {
  margin-top: 15vh;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
}

.empty-hint {
  font-size: 13px;
  opacity: 0.5;
  margin-bottom: 12px;
}
</style>
