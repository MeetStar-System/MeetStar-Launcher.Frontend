<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { MiuixDialog, MiuixInput, MiuixButton } from 'miuix-vue'
import { pickExecutable, pickFolder, pickImage } from '../api/bridge'
import type { LauncherApp } from '../types'

const props = defineProps<{ visible: boolean; app: LauncherApp | null; takenNames: string[] }>()
const emit = defineEmits<{
  'update:visible': [value: boolean]
  save: [app: LauncherApp]
  delete: [name: string]
}>()

const emptyForm = (): LauncherApp => ({
  name: '',
  executablePath: '',
  arguments: '',
  workingDirectory: '',
  iconPath: '',
})

// 表单内部全部使用 string（可选字段的 null 只在保存时产生，MiuixInput 不接受 null）
const form = reactive({
  name: '',
  executablePath: '',
  arguments: '',
  workingDirectory: '',
  iconPath: '',
})
const isNew = computed(() => props.app === null)

const nameError = computed(() => {
  if (isNew.value && form.name.trim() !== '' && props.takenNames.includes(form.name.trim())) {
    return '名称已存在'
  }
  return ''
})

const canSave = computed(
  () => form.name.trim() !== '' && form.executablePath.trim() !== '' && nameError.value === '',
)

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      const source = props.app ?? emptyForm()
      Object.assign(form, {
        name: source.name,
        executablePath: source.executablePath,
        arguments: source.arguments ?? '',
        workingDirectory: source.workingDirectory ?? '',
        iconPath: source.iconPath ?? '',
      })
    }
  },
)

function save() {
  emit('save', {
    ...form,
    name: form.name.trim(),
    executablePath: form.executablePath.trim(),
    arguments: form.arguments?.trim() || null,
    workingDirectory: form.workingDirectory?.trim() || null,
    iconPath: form.iconPath?.trim() || null,
  })
}

async function browseExecutable() {
  const path = await pickExecutable()
  if (path) form.executablePath = path
}

async function browseFolder() {
  const path = await pickFolder()
  if (path) form.workingDirectory = path
}

async function browseImage() {
  const path = await pickImage()
  if (path) form.iconPath = path
}
</script>

<template>
  <MiuixDialog
    :model-value="visible"
    :title="isNew ? '添加应用' : '编辑应用'"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="form">
      <div class="field">
        <span class="label">名称</span>
        <MiuixInput v-model="form.name" placeholder="应用显示名称" />
        <span v-if="nameError" class="error">{{ nameError }}</span>
      </div>

      <div class="field">
        <span class="label">可执行文件</span>
        <div class="row">
          <MiuixInput v-model="form.executablePath" placeholder="exe 路径" class="grow" />
          <MiuixButton class="pick" @click="browseExecutable">浏览</MiuixButton>
        </div>
      </div>

      <div class="field">
        <span class="label">启动参数</span>
        <MiuixInput v-model="form.arguments" placeholder="可选" />
      </div>

      <div class="field">
        <span class="label">工作目录</span>
        <div class="row">
          <MiuixInput
            v-model="form.workingDirectory"
            placeholder="可选，默认 exe 所在目录"
            class="grow"
          />
          <MiuixButton class="pick" @click="browseFolder">浏览</MiuixButton>
        </div>
      </div>

      <div class="field">
        <span class="label">图标</span>
        <div class="row">
          <MiuixInput v-model="form.iconPath" placeholder="可选，png/ico 图片路径" class="grow" />
          <MiuixButton class="pick" @click="browseImage">浏览</MiuixButton>
        </div>
      </div>

      <div class="actions">
        <MiuixButton v-if="!isNew" @click="emit('delete', form.name)">删除</MiuixButton>
        <span class="spacer" />
        <MiuixButton @click="emit('update:visible', false)">取消</MiuixButton>
        <MiuixButton type="primary" :disabled="!canSave" @click="save">保存</MiuixButton>
      </div>
    </div>
  </MiuixDialog>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 2px;
  min-width: 380px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label {
  font-size: 12px;
  opacity: 0.7;
}

.row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.grow {
  flex: 1;
}

.pick {
  flex: none;
}

.error {
  font-size: 12px;
  color: #e24b4a;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.spacer {
  flex: 1;
}
</style>
