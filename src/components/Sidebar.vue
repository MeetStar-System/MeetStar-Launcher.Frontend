<script setup lang="ts">
import { nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import Icon from './ui/Icon.vue'
import { fileName, relativeTime } from '../format'
import type { LauncherApp } from '../types'

const props = defineProps<{
  apps: LauncherApp[]
  selected: string | null
  launching: string | null
  /** 应用名 → 最近一次启动时刻，用于行内的时间提示 */
  lastSeen: Record<string, number>
}>()

const emit = defineEmits<{
  select: [name: string]
  settings: []
}>()

/* ── 侧栏状态：默认收缩成图标轨道；记忆用 v2 键，旧状态不再沿用 ── */
const SIDEBAR_KEY = 'meetstar.sidebar.v2'
const WIDTH_MIN = 208
const WIDTH_MAX = 380
const WIDTH_DEFAULT = 264
const WIDTH_COLLAPSED = 64

const fit = (value: number) => Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(value)))

const size = reactive(readSize())

function readSize(): { width: number; collapsed: boolean } {
  try {
    const raw = localStorage.getItem(SIDEBAR_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        typeof (parsed as { width?: unknown }).width === 'number' &&
        typeof (parsed as { collapsed?: unknown }).collapsed === 'boolean'
      ) {
        const value = parsed as { width: number; collapsed: boolean }
        return { width: fit(value.width), collapsed: value.collapsed }
      }
    }
  } catch {
    // 记录损坏就用默认值
  }
  return { width: WIDTH_DEFAULT, collapsed: true }
}

function persistSize() {
  try {
    localStorage.setItem(SIDEBAR_KEY, JSON.stringify(size))
  } catch {
    // 存不下只影响下次启动的记忆
  }
}

function toggleCollapsed() {
  size.collapsed = !size.collapsed
  persistSize()
}

const listEl = ref<HTMLElement | null>(null)

/* ── 拖拽调宽：按住右缘手柄横向拖动；拖拽期间关掉宽度过渡避免「追手」感 ── */
const dragging = ref(false)
const gripEl = ref<HTMLElement | null>(null)
let dragStartX = 0
let dragStartWidth = 0

function onGripDown(event: PointerEvent) {
  dragging.value = true
  dragStartX = event.clientX
  dragStartWidth = size.width
  gripEl.value?.setPointerCapture(event.pointerId)
  event.preventDefault()
}

function onGripMove(event: PointerEvent) {
  if (!dragging.value) return
  size.width = fit(dragStartWidth + event.clientX - dragStartX)
}

function onGripUp(event: PointerEvent) {
  if (!dragging.value) return
  dragging.value = false
  gripEl.value?.releasePointerCapture(event.pointerId)
  persistSize()
}

function onGripReset() {
  size.width = WIDTH_DEFAULT
  persistSize()
}

function meta(app: LauncherApp) {
  const at = props.lastSeen[app.name]
  return at ? relativeTime(at) : fileName(app.executablePath)
}

/** 上下键在列表内移动选中项，焦点跟着走，Tab 仍可离开列表 */
function move(step: number) {
  if (!props.apps.length) return
  const current = props.apps.findIndex((app) => app.name === props.selected)
  const next = Math.min(props.apps.length - 1, Math.max(0, current + step))
  select(props.apps[next].name)
}

function select(name: string) {
  emit('select', name)
  void nextTick(() => {
    listEl.value?.querySelector<HTMLElement>('.game-row[aria-selected="true"]')?.focus()
  })
}

onBeforeUnmount(() => {
  dragging.value = false
})
</script>

<template>
  <aside
    class="sidebar pane"
    :class="{ collapsed: size.collapsed, dragging }"
    :style="{ '--sb-w': size.collapsed ? `${WIDTH_COLLAPSED}px` : `${size.width}px` }"
  >
    <!-- 顶部：伸缩开关，其次是设置 -->
    <div class="sb-top">
      <button
        type="button"
        class="icon-btn sb-toggle"
        :aria-label="size.collapsed ? '展开侧边栏' : '折叠侧边栏'"
        @click="toggleCollapsed"
      >
        <Icon name="chevron" :size="17" class="sb-chevron" />
      </button>

      <button
        type="button"
        class="icon-btn"
        aria-label="设置"
        :title="size.collapsed ? '设置' : undefined"
        @click="emit('settings')"
      >
        <Icon name="sliders" :size="18" />
      </button>
    </div>

    <!-- 游戏锚在底部：展开时是完整行，收缩时是纯图标轨道 -->
    <nav
      ref="listEl"
      class="sb-list"
      role="listbox"
      aria-label="游戏库"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
    >
      <button
        v-for="(app, index) in apps"
        :key="app.name"
        type="button"
        class="game-row rise-in"
        role="option"
        :style="{ '--i': index }"
        :aria-selected="app.name === selected"
        :title="size.collapsed ? `${app.name}（${meta(app)}）` : undefined"
        @click="emit('select', app.name)"
      >
        <span class="row-emblem">
          <img v-if="app.iconPath" :src="app.iconPath" alt="" />
          <template v-else>{{ app.name.trim().charAt(0).toUpperCase() || '?' }}</template>
        </span>

        <span v-if="!size.collapsed" class="row-body">
          <span class="row-name">{{ app.name }}</span>
          <span class="row-meta">{{ meta(app) }}</span>
        </span>

        <span v-if="launching === app.name" class="row-busy" aria-hidden="true" />
      </button>
    </nav>

    <!-- 拖拽调宽手柄：贴在侧栏右缘；双击恢复默认宽度 -->
    <div
      v-if="!size.collapsed"
      ref="gripEl"
      class="sb-grip"
      title="拖动调整宽度，双击恢复默认"
      @pointerdown="onGripDown"
      @pointermove="onGripMove"
      @pointerup="onGripUp"
      @pointercancel="onGripUp"
      @dblclick="onGripReset"
    />
  </aside>
</template>

<style scoped>
.sidebar {
  width: var(--sb-w, 264px);
  flex: none;
  transition: width var(--dur-base) var(--ease-spring);
}

/* 拖拽期间关掉过渡，宽度直接跟手 */
.sidebar.dragging {
  transition: none;
  user-select: none;
}

/* 顶部动作区：纵向堆叠 */
.sb-top {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 0 6px;
}

.sidebar:not(.collapsed) .sb-top {
  align-items: flex-start;
  padding-left: 12px;
}

.sb-chevron {
  transform: rotate(180deg);
  transition: transform var(--dur-fast) var(--ease);
}

.collapsed .sb-chevron {
  transform: none;
}

/* 折叠态：行收缩为居中徽标；轨道里的图标比展开行更大，点选面积也更大 */
.collapsed .game-row {
  padding: 0;
  justify-content: center;
}

.collapsed .row-emblem {
  width: 48px;
  height: 48px;
  font-size: 19px;
  border-radius: 13px;
}

.collapsed .row-busy {
  position: absolute;
  right: 6px;
  bottom: 6px;
}

/* 轨道里的顶部按钮放大到与游戏图标同一个视觉重量 */
.sb-top .icon-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
}

.collapsed .sb-top .icon-btn {
  width: 44px;
  height: 44px;
  border-radius: 10px;
}

/* 右缘调宽手柄：常规时隐形，悬停与拖拽时显出细高亮条 */
.sb-grip {
  position: absolute;
  top: 0;
  right: -3px;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  z-index: 5;
  border-radius: 3px;
  transition: background var(--dur-fast) var(--ease);
}

.sb-grip:hover,
.sidebar.dragging .sb-grip {
  background: color-mix(in srgb, var(--accent) 40%, transparent);
}
</style>
