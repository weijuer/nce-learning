<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BackToTop from '../widgets/BackToTop.vue'
import MiniPlayer from '../widgets/player/MiniPlayer.vue'
import { useStreamingPlayer } from 'Composables/useStreamingPlayer'
import { usePlayerSheet } from 'Composables/usePlayerSheet'

const route = useRoute()
const router = useRouter()
const { currentLesson, isPlaying, currentTime } = useStreamingPlayer()
const {
  isSheetOpen,
  isMinimizedToOrb,
  isMiniHidden,
  openSheet,
  collapseToOrb,
  expandFromOrb,
  hideMini
} = usePlayerSheet()

const hasGlobalPlayback = computed(() =>
  Boolean(currentLesson.value?.name || isPlaying.value || currentTime.value > 0)
)

const shouldShowGlobalMini = computed(() => {
  if (!hasGlobalPlayback.value || isMiniHidden.value) return false
  if (route.name === 'Lesson') return false
  if (route.name === 'Books' && isSheetOpen.value) return false
  // 首页/关于页的气泡球仅在正在播放时显示
  if ((route.name === 'Home' || route.name === 'About') && !isPlaying.value) return false
  return true
})

watch(
  () => route.name,
  routeName => {
    if (routeName === 'Home' || routeName === 'About') {
      collapseToOrb()
    } else if (routeName === 'Books') {
      expandFromOrb()
    }
  },
  { immediate: true }
)

const handleGlobalOpenDrawer = async () => {
  if (route.name !== 'Books') {
    await router.push('/books')
  }
  openSheet()
}

const handleGlobalLocate = async (version: string) => {
  if (route.name !== 'Books') {
    await router.push({ path: '/books', query: { book: version } })
  } else {
    router.replace({ path: '/books', query: { book: version } })
  }
}

type ThemeMode = 'system' | 'light' | 'dark'

const THEME_STORAGE_KEY = 'nce-theme-mode-v1'
const THEME_CYCLE: ThemeMode[] = ['system', 'light', 'dark']

const themeMode = ref<ThemeMode>('system')
const isDark = ref(false)
let isTransitioning = false
let mediaQuery: MediaQueryList | null = null

const themeLabelMap: Record<ThemeMode, string> = {
  system: '跟随系统',
  light: '亮色模式',
  dark: '暗色模式'
}

const nextThemeMode = computed<ThemeMode>(() => {
  const idx = THEME_CYCLE.indexOf(themeMode.value)
  return THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]
})

const themeAriaLabel = computed(
  () => `当前主题：${themeLabelMap[themeMode.value]}，点击切换为${themeLabelMap[nextThemeMode.value]}`
)

const applyTheme = (mode: ThemeMode) => {
  const root = document.documentElement
  const prefersDark = mediaQuery?.matches ?? window.matchMedia('(prefers-color-scheme: dark)').matches

  if (mode === 'system') {
    root.classList.remove('dark', 'light')
    isDark.value = prefersDark
  } else {
    root.classList.toggle('dark', mode === 'dark')
    root.classList.toggle('light', mode === 'light')
    isDark.value = mode === 'dark'
  }
}

const handleSystemThemeChange = () => {
  if (themeMode.value === 'system') {
    applyTheme('system')
  }
}

onMounted(() => {
  mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  mediaQuery.addEventListener('change', handleSystemThemeChange)

  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      themeMode.value = saved
    }
  } catch {
    themeMode.value = 'system'
  }

  applyTheme(themeMode.value)
})

onUnmounted(() => {
  mediaQuery?.removeEventListener('change', handleSystemThemeChange)
})

const toggleTheme = (e: MouseEvent | TouchEvent) => {
  if (isTransitioning) return

  const nextMode = nextThemeMode.value
  const prevDark = isDark.value
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  themeMode.value = nextMode
  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextMode)
  } catch {}

  const willBeDark =
    nextMode === 'system'
      ? (mediaQuery?.matches ?? window.matchMedia('(prefers-color-scheme: dark)').matches)
      : nextMode === 'dark'

  if (prefersReducedMotion || prevDark === willBeDark || !document.startViewTransition) {
    applyTheme(nextMode)
    return
  }

  isTransitioning = true
  const { clientX, clientY } =
    e instanceof MouseEvent ? e : e.touches[0] ?? { clientX: window.innerWidth / 2, clientY: 0 }

  const radius = Math.hypot(
    Math.max(clientX, window.innerWidth - clientX),
    Math.max(clientY, window.innerHeight - clientY)
  )

  const clipPathStart = `circle(0% at ${clientX}px ${clientY}px)`
  const clipPathEnd = `circle(${radius}px at ${clientX}px ${clientY}px)`
  const styleId = 'theme-transition-styles'

  const injectTransitionStyles = () => {
    let styleEl = document.getElementById(styleId)
    if (!styleEl) {
      styleEl = document.createElement('style')
      styleEl.id = styleId
      document.head.appendChild(styleEl)
    }

    styleEl.textContent = `
      ::view-transition-old(root) {
        animation: none;
        z-index: 1;
      }
      ::view-transition-new(root) {
        animation: theme-clip-in 420ms cubic-bezier(0.32, 0.72, 0, 1) forwards;
        z-index: 2;
      }
      @keyframes theme-clip-in {
        from { clip-path: ${clipPathStart}; }
        to { clip-path: ${clipPathEnd}; }
      }
    `
  }

  const cleanupTransitionStyles = () => {
    document.getElementById(styleId)?.remove()
    isTransitioning = false
  }

  injectTransitionStyles()
  document
    .startViewTransition(() => {
      applyTheme(nextMode)
    })
    .finished.then(cleanupTransitionStyles)
    .catch(cleanupTransitionStyles)
}
</script>

<template>
  <div class="holy-grail">
    <header class="app-header">
      <div class="app-header__container container">
        <a href="#/" class="nav-logo">
          <span class="nav-logo-bracket">[</span>
          <span class="nav-logo-text">NCE</span>
          <span class="nav-logo-bracket">]</span>
        </a>

        <nav>
          <ul class="app-nav split-navigation">
            <li class="split-navigation__item">
              <router-link
                to="/books"
                :class="{ 'router-link-exact-active': $route.path.startsWith('/books') }"
              >
                Books
              </router-link>
            </li>
            <li class="split-navigation__item">
              <router-link to="/about">About</router-link>
            </li>
            <li class="split-navigation__item">
              <button
                type="button"
                @click="toggleTheme"
                :class="['theme-toggle', `is-${themeMode}`, { 'is-dark': isDark }]"
                :aria-label="themeAriaLabel"
                :title="themeAriaLabel"
              >
                <transition name="theme-icon-pop" mode="out-in">
                  <!-- 跟随系统 -->
                  <svg
                    v-if="themeMode === 'system'"
                    key="system"
                    class="theme-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="2" y="3" width="20" height="14" rx="2.5"></rect>
                    <line x1="8" y1="21" x2="16" y2="21"></line>
                    <line x1="12" y1="17" x2="12" y2="21"></line>
                  </svg>
                  <!-- 亮色 -->
                  <svg
                    v-else-if="themeMode === 'light'"
                    key="light"
                    class="theme-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="4.2"></circle>
                    <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>
                  </svg>
                  <!-- 暗色 -->
                  <svg
                    v-else
                    key="dark"
                    class="theme-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8Z"></path>
                  </svg>
                </transition>
                <span class="sr-only">{{ themeAriaLabel }}</span>
              </button>
            </li>
          </ul>
        </nav>
      </div>
    </header>
    <main class="holy-grail__main">
      <article class="holy-grail__middle container">
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
        <back-to-top></back-to-top>
      </article>
    </main>
    <MiniPlayer
      v-if="shouldShowGlobalMini"
      :minimized="isMinimizedToOrb"
      @open-drawer="handleGlobalOpenDrawer"
      @close="hideMini"
      @locate="handleGlobalLocate"
      @expand="expandFromOrb"
      @collapse="collapseToOrb"
    />
    <footer class="app-footer">
      <div class="app-footer__container container">
        <div class="copyright">© 2016 — present Weijuer. All rights reserved.</div>
      </div>
    </footer>
  </div>
</template>

<style>
.sidebar-nav {
  li:not(:last-child) {
    a {
      view-transition-name: auto;
    }
  }
}

::view-transition-old(posts-nav) {
  animation: fade 0.2s linear forwards;
  height: 100%;
}

::view-transition-new(posts-nav) {
  animation: fade 0.3s linear reverse;
  height: 100%;
}

@keyframes fade {
  from {
    opacity: 1;
    transform: translateY(0);
  }
  to {
    opacity: 0;
    transform: translateY(-10px);
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

@keyframes fade-out {
  to {
    opacity: 0;
  }
}

@keyframes slide-from-right {
  from {
    transform: translateX(30px);
  }
}

@keyframes slide-to-left {
  to {
    transform: translateX(-30px);
  }
}
</style>

<style>
.holy-grail {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 100vh;
  min-height: 100dvh;

  .holy-grail__main {
    padding-block-start: calc(clamp(4.5rem, 12vw, 7rem) + env(safe-area-inset-top, 0px));
    flex-grow: 1;
    display: flex;
    flex-direction: row;
  }

  .holy-grail__left {
    width: 25%;
  }

  .holy-grail__middle {
    flex-grow: 1;
  }

  .holy-grail__right {
    width: 20%;
  }
}

.container {
  margin: 0 auto;
  padding: 0 clamp(1rem, 2.5vw, 1.5rem);
  width: 100%;
  max-width: 996px;
}

.app-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 200;
  padding-top: env(safe-area-inset-top, 0px);
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border-bottom: 1px solid var(--glass-border-subtle);
  box-shadow: var(--glass-highlight);
  transition:
    opacity 0.6s ease,
    transform 0.6s ease;

  .app-header__container {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: clamp(3.5rem, 10vw, 4rem);
  }
}

.app-main {
  flex: auto;
  min-height: 0;
}

.app-footer {
  color: var(--color-text);
  font-size: clamp(12px, 3vw, 14px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: var(--glass-bg-subtle);
  border-top: 1px solid var(--glass-border-subtle);

  .app-footer__container {
    padding: 14px 2px;
    height: clamp(3.5rem, 10vw, 4rem);
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

.split-navigation {
  margin: 0;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  list-style: none;

  .split-navigation__item {
    a {
      display: inline-flex;
      align-items: center;
      min-height: 40px;
      white-space: nowrap;
      font-family: var(--font-mono);
      font-size: clamp(0.85rem, 2.5vw, 1rem);
      font-weight: 400;
      color: var(--color-text-dim);
      padding: 0.4rem 0.75rem;
      border-radius: 3px;
      transition: all 0.2s ease;
      letter-spacing: 0.02em;

      &.router-link-exact-active,
      &:hover {
        color: var(--color-cyan);
        background: #b44aff0d;
      }
    }

    &:first-child {
      margin-left: auto;
    }

    .icon {
      vertical-align: middle;
      fill: currentColor;
      overflow: hidden;
    }
  }
}

.nav-logo {
  display: flex;
  gap: 0.15rem;
  font-family: var(--font-mono);
  font-size: 1.1rem;
  font-weight: 700;
  transition: text-shadow 0.3s ease;

  &:hover {
    text-shadow: 0 0 12px var(--color-cyan-glow);
    color: #fff;
  }

  .nav-logo-bracket {
    color: var(--color-cyan);
  }

  .nav-logo-text {
    color: var(--color-text);
  }
}

.theme-toggle {
  width: 38px;
  height: 38px;
  min-width: 38px;
  min-height: 38px;
  padding: 0;
  border-radius: 50%;
  background: var(--glass-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight);
  color: var(--color-text-dim);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color 0.18s ease, border-color 0.18s ease, background 0.18s ease, transform 0.14s ease;

  .theme-icon {
    width: 18px;
    height: 18px;
    display: block;
    flex-shrink: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: var(--color-primary);
      border-color: color-mix(in srgb, var(--color-primary) 45%, var(--glass-border));
      background: var(--glass-bg-strong);
    }
  }

  &:active {
    transform: scale(0.92);
  }

  &.is-system {
    color: var(--color-primary);
  }

  &.is-light {
    color: #d97706;
  }

  &.is-dark {
    color: var(--color-cyan);
  }
}

.theme-icon-pop-enter-active,
.theme-icon-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.2s cubic-bezier(0.32, 0.72, 0, 1);
}

.theme-icon-pop-enter-from {
  opacity: 0;
  transform: scale(0.65) rotate(-25deg);
}

.theme-icon-pop-leave-to {
  opacity: 0;
  transform: scale(0.65) rotate(25deg);
}

.page-hero {
  margin-bottom: 2rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;

  h1 {
    font-size: clamp(1.5rem, 5vw, 2.5rem);
    font-weight: 600;
  }

  p {
    color: var(--color-text-dim);
  }
}

.copyright {
  display: flex;
  justify-content: center;
}

/* 屏幕阅读器专用文本 */
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
