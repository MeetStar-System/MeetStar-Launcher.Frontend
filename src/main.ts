import { createApp } from 'vue'
import './styles/main.css'
import App from './App.vue'

// 主题在 index.html 里先写到 <html data-theme>：默认白天，
// 用户切换过深色时按 localStorage 恢复，避免首帧闪一下亮色。
createApp(App).mount('#app')
