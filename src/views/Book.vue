<script name="book" setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { WTabs, WTab, WDrawer } from '@/components/layouts'
import { Player } from 'Widgets'

import { NCE_JSON } from '@/utils/nce-data'
import { useStreamingPlayer } from 'Composables/useStreamingPlayer'
import { usePlayerSheet } from 'Composables/usePlayerSheet'
import { useLearningProgress } from '@/composables/useLearningProgress'
import { buildLessonGroups, getLessonTitle } from '@/utils/lesson-library'

const route = useRoute()
const books = ref(NCE_JSON || {})
const { isSheetOpen, openSheet, closeSheet, showMiniBar } = usePlayerSheet()

const state = reactive({
  title: '',
  description: '',
  name: '',
  version: ''
})

const {
  isPlaying,
  currentTime,
  currentLesson,
  loadLesson
} = useStreamingPlayer()

const searchText = ref('')

const levelMeta = {
  NCE1: { label: '入门', description: '基础句型与日常表达' },
  NCE2: { label: '进阶', description: '核心语法与短篇叙事' },
  NCE3: { label: '强化', description: '复杂表达与精读能力' },
  NCE4: { label: '高级', description: '学术阅读与思想表达' }
} as const

const themeRules = [
  { id: 'daily', label: '日常沟通', pattern: /shirt|coffee|holiday|weekend|doctor|kitchen|weather|supper|shopping|passport|teacher|breakfast/i },
  { id: 'story', label: '故事叙事', pattern: /story|dream|ghost|alibi|escape|mine|murder|puma|titanic|island|gangster/i },
  { id: 'culture', label: '文化社会', pattern: /education|industry|banks|culture|government|sporting|old|youth|city|press/i },
  { id: 'science', label: '科学自然', pattern: /volcanoes|hubble|sound|space|noise|river|bats|fossil|snake|earth|electric|bridge/i },
  { id: 'general', label: '综合能力', pattern: /./ }
]

const {
  allProgress,
  averagePronunciationScore,
  completedLessonCount,
  getProgress,
  settings,
  todayStudySeconds,
  touchLesson
} = useLearningProgress()

const getThemeLabel = (themeId: string) => {
  return themeRules.find(rule => rule.id === themeId)?.label || '综合'
}

const lessonLibrary = computed(() => buildLessonGroups(books.value, {
    searchText: searchText.value,
    levelMeta,
    themeRules,
    getProgress
  }))

const flattenedLessons = computed(() => lessonLibrary.value.lessons)

const groupedLessons = computed(() => lessonLibrary.value.groups)

const bookVersions = computed(() => Object.keys(groupedLessons.value))

const initialBookVersion = currentLesson.value?.version || allProgress.value[0]?.version || 'NCE1'
const initialTabIndex = Math.max(0, Object.keys(books.value).indexOf(initialBookVersion))
const activeTabIndex = ref(initialTabIndex)

const activeBookVersion = computed(() => bookVersions.value[activeTabIndex.value] || bookVersions.value[0] || 'NCE1')

const hasSearchResults = computed(() => lessonLibrary.value.hasResults)

const hasSearchText = computed(() => searchText.value.trim().length > 0)

const dailyGoalMinutes = computed(() => settings?.value?.dailyGoalMinutes || 20)

const dailyGoalPercent = computed(() => {
  const goalSeconds = dailyGoalMinutes.value * 60
  return Math.min(100, Math.round((todayStudySeconds.value / goalSeconds) * 100))
})

const resumeLesson = computed(() => {
  const targetVersion = activeBookVersion.value
  const versionLessons = groupedLessons.value[targetVersion] || []

  if (currentLesson.value?.version === targetVersion && currentLesson.value?.name) {
    const active = versionLessons.find(lesson => lesson.fileName === currentLesson.value?.name)
    if (active) return active
  }

  const latestInBook = allProgress.value.find(item => item.version === targetVersion)
  if (latestInBook) {
    const matched = versionLessons.find(lesson => lesson.fileName === latestInBook.name)
    if (matched) return matched
  }

  return versionLessons[0] || flattenedLessons.value[0]
})

const handleLocateBook = (version: string) => {
  const idx = bookVersions.value.indexOf(version)
  if (idx >= 0) {
    activeTabIndex.value = idx
  }
}

watch(
  () => route.query.book,
  book => {
    if (typeof book === 'string') {
      handleLocateBook(book)
    }
  },
  { immediate: true }
)

const isCurrentCourse = (version: string, fileName: string) => {
  return currentLesson.value?.version === version && currentLesson.value?.name === fileName
}

const goLesson = (name: string, version: string | number) => {
  openSheet()
  state.title = getLessonTitle(name)
  state.description = name
  state.name = name
  state.version = version as string
  touchLesson(version as string, name, state.description)

  loadLesson(name, version as string)
}

const handleLessonChange = (payload: { name: string; version: string; title: string }) => {
  state.name = payload.name
  state.version = payload.version
  state.title = getLessonTitle(payload.name)
  state.description = payload.name
}

const handleDrawerClose = () => {
  closeSheet()
  if (currentLesson.value?.name || currentTime.value > 0 || isPlaying.value) {
    showMiniBar()
  }
}

watch(
  () => isSheetOpen.value,
  open => {
    if (open && !state.name && currentLesson.value?.name) {
      state.name = currentLesson.value.name
      state.version = currentLesson.value.version
      state.title = getLessonTitle(currentLesson.value.name)
      state.description = currentLesson.value.name
    }
  }
)


const booksContainerRef = ref<HTMLElement | null>(null)
const revealedKeys = reactive<Record<string, boolean>>({})
let revealObserver: IntersectionObserver | null = null

const getCardKey = (version: string, fileName: string) => `${version}/${fileName}`
const isCardRevealed = (version: string, fileName: string) => Boolean(revealedKeys[getCardKey(version, fileName)])

const markCardRevealed = (el: HTMLElement) => {
  const key = el.dataset.cardKey
  if (key) {
    revealedKeys[key] = true
  }
}

const setupRevealObserver = async () => {
  await nextTick()
  revealObserver?.disconnect()

  const root = booksContainerRef.value
  if (!root) return

  const cards = root.querySelectorAll<HTMLElement>('.lesson')
  if (!cards.length) return

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (prefersReduced || typeof IntersectionObserver === 'undefined') {
    cards.forEach(card => markCardRevealed(card))
    return
  }

  let batchIndex = 0
  let batchResetTimer: ReturnType<typeof setTimeout> | null = null

  revealObserver = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const el = entry.target as HTMLElement
        const delayIdx = Math.min(batchIndex++, 5)
        el.style.setProperty('--reveal-delay', String(delayIdx))
        markCardRevealed(el)
        revealObserver?.unobserve(el)
      }

      if (batchResetTimer) clearTimeout(batchResetTimer)
      batchResetTimer = setTimeout(() => {
        batchIndex = 0
      }, 120)
    },
    {
      rootMargin: '120px 0px 120px 0px',
      threshold: 0
    }
  )

  const viewportBottom = window.innerHeight + 80
  cards.forEach(card => {
    const key = card.dataset.cardKey
    if (key && revealedKeys[key]) return

    const rect = card.getBoundingClientRect()
    if (rect.top < viewportBottom) {
      markCardRevealed(card)
    } else {
      revealObserver?.observe(card)
    }
  })
}

watch([activeTabIndex, searchText], () => {
  setupRevealObserver()
})

onMounted(() => {
  setupRevealObserver()
})

onUnmounted(() => {
  revealObserver?.disconnect()
  revealObserver = null
})
</script>

<template>
  <div ref="booksContainerRef" class="book">
    <header class="learning-hero">
      <div class="learning-guide">
        <h1 class="title">新概念英语课程库</h1>
        <p class="description">选择课程开始听读、跟读评分与听写训练，所有进度自动保存在本地。</p>
      </div>
      <button
        v-if="resumeLesson"
        type="button"
        class="resume-btn"
        @click="goLesson(resumeLesson.fileName, resumeLesson.version)"
      >
        继续 {{ resumeLesson.version }} · {{ resumeLesson.title }}
      </button>
    </header>

    <section class="learning-dashboard" aria-label="学习概览">
      <div class="metric">
        <span class="metric-label">今日目标</span>
        <strong>{{ Math.round(todayStudySeconds / 60) }}<em>/{{ dailyGoalMinutes }} min</em></strong>
        <div class="metric-bar"><span :style="{ width: dailyGoalPercent + '%' }"></span></div>
      </div>
      <div class="metric">
        <span class="metric-label">已完成课程</span>
        <strong>{{ completedLessonCount }}</strong>
        <small>本地学习记录</small>
      </div>
      <div class="metric">
        <span class="metric-label">跟读均分</span>
        <strong>{{ averagePronunciationScore || '--' }}</strong>
        <small>{{ averagePronunciationScore ? '基于最近录音' : '暂无评分记录' }}</small>
      </div>
    </section>

    <section class="library-toolbar" aria-label="内容筛选">
      <div class="search-field">
        <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input v-model="searchText" type="search" placeholder="搜索课程标题或课号..." aria-label="搜索课程标题或课号" />
      </div>
    </section>

    <w-tabs v-model="activeTabIndex" variant="pills">
      <w-tab
        v-for="(_, folderName) in groupedLessons"
        :key="folderName"
        :title="folderName"
        :name="folderName"
      >
        <div v-if="levelMeta[folderName as keyof typeof levelMeta]" class="book-level-header">
          <span class="book-level-badge">{{ levelMeta[folderName as keyof typeof levelMeta].label }}</span>
          <span class="book-level-desc">{{ levelMeta[folderName as keyof typeof levelMeta].description }}</span>
          <span class="book-level-count">{{ groupedLessons[folderName]?.length || 0 }} 课</span>
        </div>

        <!-- 无搜索结果提示 -->
        <div v-if="hasSearchText && !hasSearchResults" class="no-results">
          <div class="no-results-icon">
            <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </div>
          <p class="no-results-text">未找到匹配的课程</p>
          <p class="no-results-hint">尝试其他关键词或清空搜索</p>
        </div>

        <!-- 无内容提示 -->
        <div v-else-if="!groupedLessons[folderName]?.length" class="no-results">
          <div class="no-results-icon">
            <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
          </div>
          <p class="no-results-text">此版本暂无课程</p>
        </div>

        <!-- 课程列表 -->
        <div v-else class="lesssons">
          <button
            v-for="course in groupedLessons[folderName]"
            :key="course.fileName"
            type="button"
            :data-card-key="getCardKey(course.version, course.fileName)"
            @click="goLesson(course.fileName, course.version)"
            class="lesson"
            :class="{
              'is-current': isCurrentCourse(course.version, course.fileName),
              'is-revealed': isCardRevealed(course.version, course.fileName)
            }"
          >
            <div class="lesson-content">
              <div class="lesson-topline">
                <span class="lesson-title">{{ course.title }}</span>
                <span
                  class="lesson-chip"
                  :class="{
                    playing: isCurrentCourse(course.version, course.fileName),
                    cached: !isCurrentCourse(course.version, course.fileName) && course.progress?.cached
                  }"
                >
                  {{ isCurrentCourse(course.version, course.fileName) ? (isPlaying ? '播放中' : '当前') : (course.progress?.cached ? '已缓存' : getThemeLabel(course.theme)) }}
                </span>
              </div>
              <div class="lesson-name">{{ course.name }}</div>
            </div>
            <div class="lesson-footer">
              <div class="lesson-meta">
                <span v-if="course.score" class="score-badge">评分 {{ course.score }}</span>
                <span v-else-if="course.completion > 0">{{ course.completion }}%</span>
                <span v-else>未开始</span>
              </div>
              <div class="lesson-progress" aria-hidden="true">
                <span :style="{ width: course.completion + '%' }"></span>
              </div>
            </div>
          </button>
        </div>
      </w-tab>
    </w-tabs>

    <w-drawer
      v-model="isSheetOpen"
      position="bottom"
      width="100%"
      height="80dvh"
      :show-header="false"
      :body-scroll="false"
      getContainer="body"
      close-on-click-overlay
      @update:model-value="(val) => !val && handleDrawerClose()"
    >
      <Player
        :name="state.name"
        :version="state.version"
        embedded
        @lesson-change="handleLessonChange"
        @close="handleDrawerClose"
      />
    </w-drawer>
  </div>
</template>

<style>
.book {
  padding: clamp(0.75rem, 2.5vw, 1.5rem) 0;
  padding-bottom: calc(2rem + 76px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: clamp(0.9rem, 2vw, 1.25rem);

  .learning-hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;

    h1.title {
      margin-block-end: 0.35rem;
      font-size: clamp(1.5rem, 4vw, 2.25rem);
      font-weight: 700;
      line-height: 1.15;
      color: var(--color-text);
    }

    p.description {
      max-width: 560px;
      font-size: clamp(0.86rem, 1.8vw, 0.95rem);
      color: var(--color-text-dim);
      line-height: 1.5;
    }
  }

  .resume-btn {
    min-height: 42px;
    border: none;
    border-radius: 999px;
    padding: 0 1.25rem;
    color: #fff;
    background: var(--color-primary);
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background 0.18s, transform 0.12s;

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background: var(--color-secondary);
      }
    }
  }

  .learning-dashboard {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1px;
    background: var(--glass-border-subtle);
    border: 1px solid var(--glass-border);
    border-radius: 16px;
    overflow: hidden;
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
  }

  .metric {
    padding: clamp(0.75rem, 2vw, 1rem);
    background: var(--glass-bg);
    display: grid;
    gap: 0.35rem;

    strong {
      font-size: clamp(1.15rem, 3vw, 1.45rem);
      font-weight: 700;
      line-height: 1.1;
      color: var(--color-text);
      font-variant-numeric: tabular-nums;

      em {
        font-style: normal;
        font-size: 0.78rem;
        font-weight: 500;
        color: var(--color-text-dim);
      }
    }

    small,
    .metric-label {
      font-size: 0.76rem;
      color: var(--color-text-dim);
    }
  }

  .metric-bar,
  .lesson-progress {
    height: 4px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-border) 85%, transparent);
    overflow: hidden;

    span {
      display: block;
      height: 100%;
      background: var(--color-primary);
      border-radius: 999px;
      transition: width 0.25s ease;
    }
  }

  .library-toolbar {
    display: flex;
    align-items: center;
  }

  .search-field {
    position: relative;
    width: 100%;

    .search-icon {
      position: absolute;
      left: 0.9rem;
      top: 50%;
      transform: translateY(-50%);
      color: var(--color-text-dim);
      pointer-events: none;
    }

    input {
      width: 100%;
      min-height: 44px;
      font-size: 16px;
      border: 1px solid var(--glass-border);
      border-radius: 14px;
      padding: 0 0.9rem 0 2.5rem;
      color: var(--color-text);
      background: var(--glass-bg);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      box-shadow: var(--glass-highlight);
      transition: border-color 0.18s, background 0.18s;

      &:focus {
        border-color: var(--color-primary);
        background: var(--glass-bg-strong);
        outline: none;
      }
    }
  }

  .book-level-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
    padding: 8px 12px;
    border-radius: 12px;
    background: var(--glass-bg-subtle);
    border: 1px solid var(--glass-border);
    box-shadow: var(--glass-highlight);
    font-size: 0.84rem;
  }

  .book-level-badge {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  }

  .book-level-desc {
    color: var(--color-text-dim);
    flex: 1;
    min-width: 140px;
  }

  .book-level-count {
    font-family: var(--font-mono);
    font-size: 0.76rem;
    color: var(--color-text-dim);
  }

  .lesssons {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
    gap: clamp(0.6rem, 1.8vw, 0.85rem);

    .lesson {
      width: 100%;
      min-height: 112px;
      padding: 0.95rem 1rem;
      text-align: left;
      position: relative;
      display: flex;
      justify-content: space-between;
      flex-direction: column;
      gap: 0.75rem;
      background-color: var(--glass-bg);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border-radius: 16px;
      border: 1px solid var(--glass-border);
      box-shadow: var(--glass-highlight), var(--glass-shadow);
      transition:
        transform 0.18s ease,
        border-color 0.18s ease,
        background-color 0.18s ease,
        box-shadow 0.18s ease;
      overflow: hidden;
      cursor: pointer;
      opacity: 0;
      transform: translateY(18px) scale(0.97);

      &.is-revealed {
        animation: lesson-reveal 0.44s cubic-bezier(0.22, 1, 0.36, 1) calc(var(--reveal-delay, 0) * 45ms) both;
      }

      @media (prefers-reduced-motion: reduce) {
        opacity: 1;
        transform: none;
        animation: none !important;
      }

      @media (hover: hover) and (pointer: fine) {
        &:hover {
          transform: translateY(-2px);
          box-shadow: var(--w-shadow-md);
          border-color: color-mix(in srgb, var(--color-primary) 50%, var(--color-border));
        }
      }

      &:active {
        transform: scale(0.985);
      }

      &.is-current {
        border-color: color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
        background: color-mix(in srgb, var(--color-primary) 8%, var(--color-surface));
        box-shadow: 0 6px 20px color-mix(in srgb, var(--color-primary) 12%, transparent);
      }

      .lesson-content {
        display: grid;
        gap: 0.35rem;
      }

      .lesson-topline,
      .lesson-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
      }

      .lesson-footer {
        flex-direction: column;
        align-items: stretch;
        gap: 0.35rem;
      }

      .lesson-title {
        font-family: var(--font-mono);
        font-size: 0.76rem;
        font-weight: 600;
        color: var(--color-primary);
      }

      .lesson-chip {
        border-radius: 999px;
        padding: 2px 7px;
        background: color-mix(in srgb, var(--color-border) 65%, transparent);
        color: var(--color-text-dim);
        font-size: 0.7rem;

        &.cached {
          color: var(--w-color-success);
          background: color-mix(in srgb, var(--w-color-success) 14%, transparent);
        }

        &.playing {
          color: #fff;
          background: var(--color-primary);
        }
      }

      .lesson-name {
        font-size: 0.96rem;
        font-weight: 600;
        line-height: 1.35;
        color: var(--color-text);
      }

      .lesson-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 0.74rem;
        color: var(--color-text-dim);
      }

      .score-badge {
        color: var(--color-primary);
        font-weight: 600;
      }
    }
  }

  .no-results {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem 1rem;
    text-align: center;

    .no-results-icon {
      color: var(--color-text-dim);
      opacity: 0.5;
      margin-bottom: 0.75rem;
    }

    .no-results-text {
      margin: 0;
      font-size: 1rem;
      font-weight: 500;
      color: var(--color-text);
    }

    .no-results-hint {
      margin: 0.4rem 0 0;
      font-size: 0.85rem;
      color: var(--color-text-dim);
    }
  }
}

@keyframes lesson-reveal {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (max-width: 640px) {
  .book {
    .learning-hero {
      align-items: stretch;
      flex-direction: column;
    }

    .resume-btn {
      width: 100%;
    }

    .metric {
      padding: 0.7rem 0.65rem;
    }
  }
}
</style>
