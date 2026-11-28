import { createApp } from 'vue'
import { addCollection } from '@iconify/vue'
import tablerSubset from './assets/icons-tabler.json'
import './styles/tailwind.css'
import './styles/main.css'
import App from './App.vue'

// Tabler 图标子集离线注册：运行时不请求 Iconify API，桌面端断网也能显示
addCollection(tablerSubset)

// 主题在 index.html 里先写到 <html data-theme>：默认白天，
// 用户切换过深色时按 localStorage 恢复，避免首帧闪一下亮色。
createApp(App).mount('#app')
