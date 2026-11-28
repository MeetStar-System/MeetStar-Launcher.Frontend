<script setup lang="ts">
import Btn from './ui/Btn.vue'
import Icon from './ui/Icon.vue'
import Segmented from './ui/Segmented.vue'

defineProps<{
  theme: 'light' | 'dark'
  material: 'acrylic' | 'frosted' | 'solid'
  configPath: string
  desktop: boolean
  /** 正在扫描本机已装的 P 社游戏 */
  scanning: boolean
}>()

const emit = defineEmits<{
  'update:theme': [value: 'light' | 'dark']
  'update:material': [value: 'acrylic' | 'frosted' | 'solid']
  'open-folder': []
  scan: []
}>()

const themeOptions = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

const materialOptions = [
  { value: 'acrylic', label: '亚克力' },
  { value: 'frosted', label: '磨砂' },
  { value: 'solid', label: '实体' },
]
</script>

<template>
  <section class="settings rise">
    <h1 class="page-title">设置</h1>

    <div class="set-row">
      <div class="set-copy">
        <h3>主题</h3>
        <p>默认浅色，切换后下次启动沿用。</p>
      </div>
      <div class="set-control">
        <Segmented
          label="主题"
          :model-value="theme"
          :options="themeOptions"
          @update:model-value="emit('update:theme', $event as 'light' | 'dark')"
        />
      </div>
    </div>

    <div class="set-row">
      <div class="set-copy">
        <h3>材质</h3>
        <p>亚克力模糊最浅，磨砂更厚，实体关闭背景模糊。</p>
      </div>
      <div class="set-control">
        <Segmented
          label="材质"
          :model-value="material"
          :options="materialOptions"
          @update:model-value="emit('update:material', $event as 'acrylic' | 'frosted' | 'solid')"
        />
      </div>
    </div>

    <div class="set-row">
      <div class="set-copy">
        <h3>游戏库</h3>
        <p>自动探测 Steam 库中已安装的 Paradox 游戏；装了新游戏可随时重新扫描。</p>
      </div>
      <div class="set-control">
        <Btn :disabled="scanning || !desktop" @click="emit('scan')">
          <Icon
            :name="scanning ? 'radar-2' : 'refresh'"
            :size="13"
            :class="{ 'icon-spin': scanning }"
          />
          {{ scanning ? '扫描中…' : '扫描本机游戏' }}
        </Btn>
      </div>
    </div>

    <div class="set-row">
      <div class="set-copy">
        <h3>配置文件</h3>
        <p>游戏列表以 JSON 保存在本机，可直接编辑。</p>
      </div>
      <div class="set-path">
        <span class="mono" :title="configPath">{{ configPath || '读取中…' }}</span>
        <Btn :disabled="!desktop" @click="emit('open-folder')">
          <Icon name="folder" :size="13" />
          打开目录
        </Btn>
      </div>
    </div>

    <div class="set-about">
      <span>MeetStar Launcher</span>
      <span class="dot" />
      <span>启动的 exe 与参数由你自己填写，启动器不修改游戏文件</span>
    </div>

    <div class="set-keys">
      <span><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd> 切换游戏</span>
      <span><kbd class="kbd">Enter</kbd> 启动</span>
      <span><kbd class="kbd">F2</kbd> 编辑</span>
    </div>
  </section>
</template>

<style scoped>
.set-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin-top: 14px;
  font-size: var(--fs-meta);
  color: var(--ink-3);
}

.set-keys span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
</style>
