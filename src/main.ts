import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './styles/app.css'

// 全局滚动条自动显隐：默认隐藏，滚动时添加 .is-scrolling，停止 850ms 后淡出
const scrollTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>()

window.addEventListener(
  'scroll',
  event => {
    const target = event.target
    const el =
      target === document || target === window
        ? document.documentElement
        : target instanceof Element
          ? target
          : null

    if (!el) return

    el.classList.add('is-scrolling')
    const prevTimer = scrollTimers.get(el)
    if (prevTimer) clearTimeout(prevTimer)

    scrollTimers.set(
      el,
      setTimeout(() => {
        el.classList.remove('is-scrolling')
        scrollTimers.delete(el)
      }, 850)
    )
  },
  { capture: true, passive: true }
)

const app = createApp(App)

app.use(router)

app.mount('#app')
