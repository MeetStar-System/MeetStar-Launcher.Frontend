<script setup lang="ts">
import { nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import Icon from './ui/Icon.vue'
import { fileName, relativeTime } from '../format'
import type { LauncherApp } from '../types'

const props = defineProps<{
  apps: LauncherApp[]
  total: number
  selected: string | null
  query: string
  launching: string | null
  /** 应用名 → 最近一次启动时刻，用于行内的时间提示 */
  lastSeen: Record<string, number>
  /** 正在扫描本机已装的 P 社游戏 */
  scanning: boolean
}>()

const emit = defineEmits<{
  'update:query': [value: string]
  select: [name: string]
  scan: []
  settings: []
}>()

/* ── 可伸缩状态：宽度可拖拽，亦可折叠成图标轨道；两者都记在本地 ── */
const SIDEBAR_KEY = 'meetstar.sidebar.v1'
const WIDTH_MIN = 208
const WIDTH_MAX = 380
const WIDTH_DEFAULT = 264
const WIDTH_COLLAPSED = 56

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
  return { width: WIDTH_DEFAULT, collapsed: false }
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

const searchEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)

/** Ctrl+K 由外层转进来：折叠着就先展开，再聚焦输入框 */
function focusSearch() {
  if (size.collapsed) {
    size.collapsed = false
    persistSize()
  }
  void nextTick(() => {
    searchEl.value?.focus()
    searchEl.value?.select()
  })
}

defineExpose({ focusSearch })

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

function initial(app: LauncherApp) {
  return app.name.trim().charAt(0).toUpperCase() || '?'
}

function meta(app: LauncherApp) {
  const at = props.lastSeen[app.name]
  return at ? relativeTime(at) : fileName(app.executablePath)
}

function onInput(event: Event) {
  emit('update:query', (event.target as HTMLInputElement).value)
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
    <!-- 头部：折叠开关 + 标题 + 数量 -->
    <div class="sb-head">
      <button
        type="button"
        class="icon-btn sb-toggle"
        :aria-label="size.collapsed ? '展开侧边栏' : '折叠侧边栏'"
        @click="toggleCollapsed"
      >
        <Icon name="chevron" :size="14" class="sb-chevron" />
      </button>
      <template v-if="!size.collapsed">
        <h2 class="sb-title">游戏库</h2>
        <span class="sb-count">{{ total }}</span>
      </template>
    </div>

    <!-- 搜索 -->
    <label v-if="!size.collapsed && total" class="sb-search">
      <Icon name="search" :size="13" />
      <input
        ref="searchEl"
        :value="query"
        type="search"
        placeholder="搜索游戏"
        aria-label="搜索游戏"
        @input="onInput"
      />
    </label>

    <!-- 列表：行级 stagger 入场 -->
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
          <template v-else>{{ initial(app) }}</template>
        </span>

        <span v-if="!size.collapsed" class="row-body">
          <span class="row-name">{{ app.name }}</span>
          <span class="row-meta">{{ meta(app) }}</span>
        </span>

        <span v-if="launching === app.name" class="row-busy" aria-hidden="true" />
      </button>

      <template v-if="!size.collapsed">
        <p v-if="!apps.length && scanning" class="sb-empty">正在扫描本机已装的 P 社游戏…</p>
        <p v-else-if="!apps.length && query" class="sb-empty">没有匹配「{{ query }}」的游戏</p>
        <p v-else-if="!apps.length" class="sb-empty">
          没有检测到已安装的 P 社游戏。装好游戏后点下面的「扫描」，或确认 Steam 库里已有它。
        </p>
      </template>
    </nav>

    <!-- 底部：扫描 + 设置 -->
    <div class="sb-foot">
      <button
        type="button"
        class="sb-add"
        :class="{ 'sb-add-icon': size.collapsed }"
        aria-label="扫描已安装的 P 社游戏"
        :disabled="scanning"
        @click="emit('scan')"
      >
        <Icon
          :name="scanning ? 'radar-2' : 'refresh'"
          :size="14"
          :class="{ 'icon-spin': scanning }"
        />
        <span v-if="!size.collapsed">{{ scanning ? '扫描中…' : '扫描本机游戏' }}</span>
      </button>

      <button type="button" class="icon-btn" aria-label="设置" @click="emit('settings')">
        <Icon name="sliders" :size="15" />
      </button>
    </div>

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

.sb-chevron {
  transform: rotate(180deg);
  transition: transform var(--dur-fast) var(--ease);
}

.collapsed .sb-chevron {
  transform: none;
}

/* 折叠态：行收缩为居中徽标 */
.collapsed .game-row {
  padding: 0;
  justify-content: center;
}

.collapsed .row-busy {
  position: absolute;
  right: 6px;
  bottom: 6px;
}

/* 扫描中的雷达图标 */
.icon-spin {
  animation: sb-spin 900ms linear infinite;
}

@keyframes sb-spin {
  to {
    transform: rotate(360deg);
  }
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
