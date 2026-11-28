<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import Icon from './ui/Icon.vue'
import { fileName, relativeTime } from '../format'
import type { LauncherApp } from '../types'

const props = defineProps<{
  apps: LauncherApp[]
  selected: string | null
  launching: string | null
  /** 应用名 → 最近一次启动时刻，用于行内的时间提示 */
  lastSeen: Record<string, number>
  /** 首页处于激活态：没有选中任何游戏且停在资料库视图 */
  homeActive: boolean
  /** 设置视图处于激活态：侧栏里的设置行也会吃到滑动胶囊 */
  settingsActive: boolean
}>()

const emit = defineEmits<{
  home: []
  select: [name: string]
  settings: []
}>()

/* ── 侧栏状态：默认收缩成图标轨道；记忆用 v2 键 ── */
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
const pillEl = ref<HTMLElement | null>(null)
const indicatorEl = ref<HTMLElement | null>(null)

/* ── 滑动选中胶囊：一块圆角背景 + 左缘细条，随选中项整体滑过去 ── */
let pillReady = false

function updatePill() {
  const nav = listEl.value
  const pill = pillEl.value
  const bar = indicatorEl.value
  if (!nav || !pill || !bar) return

  const target = nav.querySelector<HTMLElement>('.game-row[aria-selected="true"]')
  if (!target) {
    pill.style.opacity = '0'
    bar.style.opacity = '0'
    pillReady = false
    return
  }

  const rowH = target.offsetHeight
  pill.style.top = `${target.offsetTop}px`
  pill.style.height = `${rowH}px`
  bar.style.top = `${target.offsetTop + Math.round((rowH - 20) / 2)}px`
  bar.style.height = '20px'

  // 首次出现不播滑行动画，直接落位
  if (!pillReady) {
    pill.style.transition = 'none'
    bar.style.transition = 'none'
    void pill.offsetHeight
    pill.style.transition = ''
    bar.style.transition = ''
    pillReady = true
  }
  pill.style.opacity = '1'
  bar.style.opacity = '1'
}

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
  const nav = listEl.value
  if (!nav || typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(() => updatePill())
  resizeObserver.observe(nav)
  for (const child of Array.from(nav.children)) resizeObserver.observe(child as Element)
})

watch(
  () => [props.selected, props.apps, props.settingsActive, size.collapsed, size.width] as const,
  () => {
    pillReady = false
    void nextTick(updatePill)
  },
  { flush: 'post' },
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  dragging.value = false
})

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
</script>

<template>
  <aside
    class="sidebar pane"
    :class="{ collapsed: size.collapsed, dragging }"
    :style="{ '--sb-w': size.collapsed ? `${WIDTH_COLLAPSED}px` : `${size.width}px` }"
  >
    <!-- 列表：展开开关 / 首页 / 游戏… / 设置，全部同一套行样式，展开与收缩只差文字 -->
    <nav
      ref="listEl"
      class="sb-nav"
      role="listbox"
      aria-label="游戏库"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
    >
      <div ref="pillEl" class="sb-pill" aria-hidden="true" />
      <div ref="indicatorEl" class="sb-pill-bar" aria-hidden="true" />

      <!-- 展开开关：与列表行同构（同一行高、同一徽标），两种形态观感一致 -->
      <button
        type="button"
        class="game-row sb-toggle-row"
        :aria-label="size.collapsed ? '展开侧边栏' : '收起侧边栏'"
        :title="size.collapsed ? '展开侧边栏' : '收起侧边栏'"
        @click="toggleCollapsed"
      >
        <span class="row-emblem">
          <Icon name="layout-sidebar" :size="16" />
        </span>
        <span v-if="!size.collapsed" class="row-body">
          <span class="row-name">收起侧边栏</span>
        </span>
      </button>

      <!-- 首页：回到空白主页 -->
      <button
        type="button"
        class="game-row sb-home"
        role="option"
        :aria-selected="homeActive"
        :title="size.collapsed ? '首页' : undefined"
        @click="emit('home')"
      >
        <span class="row-emblem">
          <Icon name="home" :size="16" />
        </span>
        <span v-if="!size.collapsed" class="row-body">
          <span class="row-name">首页</span>
        </span>
      </button>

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

      <!-- 设置：与游戏同一列表的最后一行（ECL 同构），滑动胶囊同样覆盖 -->
      <button
        type="button"
        class="game-row sb-settings"
        role="option"
        :aria-selected="settingsActive"
        :title="size.collapsed ? '设置' : undefined"
        @click="emit('settings')"
      >
        <span class="row-emblem">
          <Icon name="settings" :size="16" />
        </span>
        <span v-if="!size.collapsed" class="row-body">
          <span class="row-name">设置</span>
        </span>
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
  min-width: var(--sb-w, 264px);
  flex: none;
  transition:
    width var(--dur-base) var(--ease-spring),
    min-width var(--dur-base) var(--ease-spring);
}

/* 拖拽期间关掉过渡，宽度直接跟手 */
.sidebar.dragging {
  transition: none;
  user-select: none;
}

/* 展开开关与首页：复用 .game-row 的行样式，只补分组间距 */
.sb-toggle-row {
  margin-bottom: 2px;
}

.sb-home {
  margin-bottom: 6px;
}

/* 导航：自上而下铺开，选中胶囊绝对定位在这层 */
.sb-nav {
  flex: 1;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 8px 8px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* 滑动选中胶囊：背景块 + 左缘细条，随选中项滑过去 */
.sb-pill {
  position: absolute;
  left: 8px;
  right: 8px;
  border-radius: var(--r-control);
  background: var(--face-active);
  box-shadow: inset 0 1px 0 var(--line-top);
  opacity: 0;
  pointer-events: none;
  transition:
    top var(--dur-base) var(--ease-spring),
    height var(--dur-base) var(--ease-spring),
    opacity var(--dur-fast) var(--ease);
}

.sb-pill-bar {
  position: absolute;
  left: 8px;
  width: 3px;
  z-index: 2;
  border-radius: 0 3px 3px 0;
  background: var(--accent);
  opacity: 0;
  pointer-events: none;
  transition:
    top var(--dur-base) var(--ease-spring),
    height var(--dur-base) var(--ease-spring),
    opacity var(--dur-fast) var(--ease);
}

.game-row {
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 44px;
  padding: 0 7px;
  border-radius: var(--r-control);
  border: none;
  background: transparent;
  color: var(--ink-2);
  text-align: left;
  transition:
    background var(--dur-fast) var(--ease),
    color var(--dur-fast) var(--ease);
}

.game-row:hover {
  background: var(--face);
  color: var(--ink);
}

.game-row:active {
  transform: scale(0.98);
}

/* 选中态只换文字色：背景交给滑动的胶囊 */
.game-row[aria-selected='true'] {
  background: transparent;
  color: var(--ink);
}

.game-row[aria-selected='true'] .row-name {
  color: var(--accent-text);
}

.sb-settings[aria-selected='true'] .row-emblem {
  color: var(--accent-text);
}

.row-emblem {
  position: relative;
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--face-sunken);
  color: var(--ink-2);
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.3px;
}

.row-emblem img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.row-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row-name {
  font-size: var(--fs-body);
  font-weight: 600;
  letter-spacing: -0.1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-meta {
  font-size: var(--fs-meta);
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-busy {
  width: 12px;
  height: 12px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--accent) 28%, transparent);
  border-top-color: var(--accent);
  animation: sb-spin 700ms linear infinite;
}

@keyframes sb-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 折叠态：整行变成居中的大徽标，点选面积即徽标本体 */
.collapsed .game-row {
  height: 48px;
  padding: 0;
  justify-content: center;
}

.collapsed .row-emblem {
  width: 44px;
  height: 44px;
  font-size: 18px;
  border-radius: 12px;
}

.collapsed .row-busy {
  position: absolute;
  right: 6px;
  bottom: 6px;
}

/* 设置行：紧跟游戏列表之后，与游戏行之间留一点呼吸空隙 */
.sb-settings {
  margin-top: 6px;
}

.sb-settings .row-emblem {
  color: var(--ink-2);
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
