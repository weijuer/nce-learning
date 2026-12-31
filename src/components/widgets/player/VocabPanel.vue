<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { ExerciseItem, LRCLine, VocabEntry } from '@/types'
import { useVocab } from '@/composables/useVocab'
import { generateExercisesFromLRC } from '@/utils/vocab-generator'

defineOptions({ name: 'VocabPanel' })

interface Props {
  version: string
  lessonName: string
  lrcLines: LRCLine[]
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'lookup-word', word: string, localWords: VocabEntry[]): void
}>()

type SubTab = 'words' | 'quiz' | 'review'

const subTab = ref<SubTab>('words')
const lessonWords = ref<VocabEntry[]>([])
const exercises = ref<ExerciseItem[]>([])
const hasLocalData = ref(false)
const isLoading = ref(false)
const selectedAnswers = ref<Record<string, string>>({})

const {
  savedWords,
  mistakes,
  loadLessonVocab,
  playWordAudio,
  isWordSaved,
  toggleSaveWord,
  removeSavedWord,
  recordMistake,
  removeMistake,
  clearMistakes
} = useVocab()

const quizCorrectCount = computed(() => {
  return exercises.value.filter(item => selectedAnswers.value[item.id] === item.answer).length
})

const quizAnsweredCount = computed(() => {
  return exercises.value.filter(item => Boolean(selectedAnswers.value[item.id])).length
})

const loadData = async () => {
  if (!props.lessonName) return
  isLoading.value = true
  selectedAnswers.value = {}
  try {
    const result = await loadLessonVocab(props.version, props.lessonName, props.lrcLines)
    lessonWords.value = result.words
    exercises.value = result.exercises
    hasLocalData.value = result.hasLocalData
  } finally {
    isLoading.value = false
  }
}

watch(
  () => [props.version, props.lessonName, props.lrcLines.length],
  () => {
    loadData()
  },
  { immediate: true }
)

const handleSelectOption = (item: ExerciseItem, option: string) => {
  if (selectedAnswers.value[item.id]) return
  selectedAnswers.value[item.id] = option
  if (option !== item.answer) {
    recordMistake(item, option, props.version, props.lessonName)
  }
}

const handleRegenerateQuiz = () => {
  selectedAnswers.value = {}
  if (!hasLocalData.value) {
    exercises.value = generateExercisesFromLRC(props.lrcLines)
  }
}
</script>

<template>
  <section class="vocab-panel" aria-label="单词与语法练习">
    <div class="vocab-subtabs" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="subTab === 'words'"
        class="vocab-subtab"
        :class="{ active: subTab === 'words' }"
        @click="subTab = 'words'"
      >
        本课单词 ({{ lessonWords.length }})
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="subTab === 'quiz'"
        class="vocab-subtab"
        :class="{ active: subTab === 'quiz' }"
        @click="subTab = 'quiz'"
      >
        练习 ({{ exercises.length }})
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="subTab === 'review'"
        class="vocab-subtab"
        :class="{ active: subTab === 'review' }"
        @click="subTab = 'review'"
      >
        生词/错题 ({{ savedWords.length + mistakes.length }})
      </button>
    </div>

    <div v-if="isLoading" class="vocab-empty">正在加载词汇与练习...</div>

    <!-- 本课单词 -->
    <div v-else-if="subTab === 'words'" class="vocab-section">
      <div class="vocab-meta-bar">
        <span class="vocab-source-badge" :class="{ local: hasLocalData }">
          {{ hasLocalData ? '已加载本地精校词库' : '已从 LRC 字幕自动提取（点击词条可在线查词）' }}
        </span>
      </div>

      <div v-if="!lessonWords.length" class="vocab-empty">当前课程暂无可提取单词</div>

      <div v-else class="vocab-grid">
        <article v-for="item in lessonWords" :key="item.word" class="vocab-card">
          <div class="vocab-card__top">
            <button type="button" class="vocab-word-btn" @click="emit('lookup-word', item.word, lessonWords)">
              <strong>{{ item.word }}</strong>
              <span v-if="item.phonetic" class="vocab-phonetic">{{ item.phonetic }}</span>
            </button>
            <div class="vocab-card__actions">
              <button
                type="button"
                class="vocab-mini-btn"
                aria-label="发音"
                title="发音"
                @click="playWordAudio(item.word, item.audioUrl)"
              >
                🔊
              </button>
              <button
                type="button"
                class="vocab-mini-btn"
                :class="{ saved: isWordSaved(item.word) }"
                :aria-label="isWordSaved(item.word) ? '取消收藏' : '加入生词本'"
                @click="toggleSaveWord(item, version, lessonName)"
              >
                {{ isWordSaved(item.word) ? '★' : '☆' }}
              </button>
            </div>
          </div>
          <p class="vocab-meaning" @click="emit('lookup-word', item.word, lessonWords)">
            {{ item.meaning }}
          </p>
          <p v-if="item.example" class="vocab-example">{{ item.example }}</p>
        </article>
      </div>
    </div>

    <!-- 练习题 -->
    <div v-else-if="subTab === 'quiz'" class="vocab-section">
      <div class="vocab-meta-bar">
        <span class="vocab-source-badge" :class="{ local: hasLocalData }">
          {{ hasLocalData ? '本地语法/词汇题' : '字幕挖空练习' }}
        </span>
        <span class="vocab-score">
          正确 {{ quizCorrectCount }} / {{ quizAnsweredCount }}
        </span>
        <button type="button" class="vocab-refresh-btn" @click="handleRegenerateQuiz">
          重做
        </button>
      </div>

      <div v-if="!exercises.length" class="vocab-empty">当前课程暂无可生成练习</div>

      <div v-else class="exercise-list">
        <article v-for="(item, idx) in exercises" :key="item.id" class="exercise-card">
          <div class="exercise-prompt">
            <span class="exercise-index">{{ idx + 1 }}</span>
            <p>{{ item.prompt }}</p>
          </div>

          <div class="exercise-options">
            <button
              v-for="option in item.options || []"
              :key="option"
              type="button"
              class="exercise-option"
              :class="{
                correct: selectedAnswers[item.id] && option === item.answer,
                wrong: selectedAnswers[item.id] === option && option !== item.answer
              }"
              :disabled="Boolean(selectedAnswers[item.id])"
              @click="handleSelectOption(item, option)"
            >
              {{ option }}
            </button>
          </div>

          <p v-if="selectedAnswers[item.id]" class="exercise-feedback" :class="{ correct: selectedAnswers[item.id] === item.answer }">
            {{ selectedAnswers[item.id] === item.answer ? '回答正确！' : `正确答案：${item.answer}（已加入错题本）` }}
            <span v-if="item.explanation"> · {{ item.explanation }}</span>
          </p>
        </article>
      </div>
    </div>

    <!-- 生词本与错题本 -->
    <div v-else class="vocab-section">
      <div class="review-group">
        <h4 class="review-title">生词本 ({{ savedWords.length }})</h4>
        <div v-if="!savedWords.length" class="vocab-empty compact">还没有收藏生词，点击单词右侧 ☆ 即可收藏</div>
        <div v-else class="review-list">
          <div v-for="item in savedWords" :key="item.word" class="review-item">
            <div class="review-item__body">
              <strong>{{ item.word }}</strong>
              <span v-if="item.phonetic" class="vocab-phonetic">{{ item.phonetic }}</span>
              <p>{{ item.meaning }}</p>
            </div>
            <div class="vocab-card__actions">
              <button type="button" class="vocab-mini-btn" aria-label="发音" @click="playWordAudio(item.word)">🔊</button>
              <button type="button" class="vocab-mini-btn" aria-label="移除生词" @click="removeSavedWord(item.word)">×</button>
            </div>
          </div>
        </div>
      </div>

      <div class="review-group">
        <div class="review-title-row">
          <h4 class="review-title">错题记录 ({{ mistakes.length }})</h4>
          <button v-if="mistakes.length" type="button" class="vocab-refresh-btn" @click="clearMistakes">清空</button>
        </div>
        <div v-if="!mistakes.length" class="vocab-empty compact">暂无错题，继续保持</div>
        <div v-else class="review-list">
          <div v-for="item in mistakes" :key="item.id" class="review-item">
            <div class="review-item__body">
              <p class="mistake-prompt">{{ item.prompt }}</p>
              <small class="mistake-meta">你的答案：{{ item.userAnswer }} · 正确：<b>{{ item.correctAnswer }}</b></small>
            </div>
            <button type="button" class="vocab-mini-btn" aria-label="移除错题" @click="removeMistake(item.id)">×</button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.vocab-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-height: 0;
}

.vocab-subtabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: var(--glass-bg-subtle);
  border: 1px solid var(--glass-border);
  flex-shrink: 0;
}

.vocab-subtab {
  min-height: 34px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-dim);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background 0.16s, color 0.16s;

  &.active {
    background: var(--glass-bg-strong);
    color: var(--color-primary);
    box-shadow: var(--glass-highlight);
  }
}

.vocab-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 12px;
}

.vocab-meta-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.76rem;
}

.vocab-source-badge {
  padding: 3px 9px;
  border-radius: 999px;
  color: var(--color-text-dim);
  background: var(--glass-bg-subtle);
  border: 1px solid var(--glass-border);

  &.local {
    color: var(--w-color-success);
    border-color: color-mix(in srgb, var(--w-color-success) 35%, transparent);
  }
}

.vocab-score {
  color: var(--color-primary);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.vocab-refresh-btn {
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  color: var(--color-text-dim);
  font-size: 0.74rem;
  cursor: pointer;
}

.vocab-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 0.85rem;
  color: var(--color-text-dim);

  &.compact {
    padding: 12px;
  }
}

.vocab-grid,
.exercise-list,
.review-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vocab-card,
.exercise-card,
.review-item {
  padding: 11px 13px;
  border-radius: 14px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight);
}

.vocab-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.vocab-word-btn {
  border: none;
  background: transparent;
  padding: 0;
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  cursor: pointer;
  color: var(--color-text);

  strong {
    font-size: 0.96rem;
    font-weight: 700;
  }
}

.vocab-phonetic {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--color-primary);
}

.vocab-card__actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.vocab-mini-btn {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg-subtle);
  color: var(--color-text-dim);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.85rem;
  cursor: pointer;

  &.saved {
    color: #d97706;
    border-color: color-mix(in srgb, #d97706 40%, transparent);
  }
}

.vocab-meaning {
  margin: 4px 0 0;
  font-size: 0.84rem;
  color: var(--color-text);
  cursor: pointer;
}

.vocab-example {
  margin: 3px 0 0;
  font-size: 0.76rem;
  color: var(--color-text-dim);
  line-height: 1.4;
}

.exercise-prompt {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 10px;

  p {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--color-text);
    white-space: pre-line;
  }
}

.exercise-index {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-primary) 14%, transparent);
  color: var(--color-primary);
  font-size: 0.74rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.exercise-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.exercise-option {
  min-height: 36px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg-subtle);
  color: var(--color-text);
  font-size: 0.82rem;
  cursor: pointer;
  transition: border-color 0.16s, background 0.16s;

  &.correct {
    border-color: var(--w-color-success);
    background: color-mix(in srgb, var(--w-color-success) 16%, transparent);
    color: var(--w-color-success);
    font-weight: 600;
  }

  &.wrong {
    border-color: var(--w-color-danger);
    background: color-mix(in srgb, var(--w-color-danger) 14%, transparent);
    color: var(--w-color-danger);
  }
}

.exercise-feedback {
  margin: 8px 0 0;
  font-size: 0.78rem;
  color: var(--w-color-danger);
  line-height: 1.45;

  &.correct {
    color: var(--w-color-success);
  }
}

.review-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.review-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.review-title {
  margin: 4px 0 0;
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--color-text);
}

.review-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.review-item__body {
  min-width: 0;

  strong {
    font-size: 0.92rem;
    margin-right: 6px;
    color: var(--color-text);
  }

  p {
    margin: 2px 0 0;
    font-size: 0.8rem;
    color: var(--color-text-dim);
  }
}

.mistake-prompt {
  white-space: pre-line;
  color: var(--color-text) !important;
}

.mistake-meta {
  font-size: 0.74rem;
  color: var(--color-text-dim);

  b {
    color: var(--w-color-success);
  }
}
</style>
