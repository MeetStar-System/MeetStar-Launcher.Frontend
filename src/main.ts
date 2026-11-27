import { createApp } from 'vue'
import { setThemeMode } from 'miuix-vue'
import 'miuix-vue/style.css'
import './styles/main.css'
import App from './App.vue'

// 启动器使用暗色主题
setThemeMode('dark')

createApp(App).mount('#app')
