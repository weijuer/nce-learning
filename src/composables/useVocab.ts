import { ref } from 'vue'
import type {
  ExerciseItem,
  LessonVocabData,
  LRCLine,
  MistakeRecord,
  SavedWord,
  VocabBookFile,
  VocabEntry
} from '@/types'
import { extractVocabFromLRC, generateExercisesFromLRC } from '@/utils/vocab-generator'

const SAVED_WORDS_KEY = 'nce-vocab-book-v1'
const DICT_CACHE_KEY = 'nce-vocab-dict-cache-v1'
const MISTAKES_KEY = 'nce-vocab-mistakes-v1'

interface DictionaryApiPhonetic {
  text?: string
  audio?: string
}

interface DictionaryApiDefinition {
  definition?: string
  example?: string
}

interface DictionaryApiMeaning {
  partOfSpeech?: string
  definitions?: DictionaryApiDefinition[]
}

interface DictionaryApiResponseItem {
  word?: string
  phonetic?: string
  phonetics?: DictionaryApiPhonetic[]
  meanings?: DictionaryApiMeaning[]
}

const savedWords = ref<SavedWord[]>([])
const mistakes = ref<MistakeRecord[]>([])
const dictCache = new Map<string, VocabEntry>()
const bookVocabCache = new Map<string, VocabBookFile | null>()
let hydrated = false

function safeParseArray<T>(raw: string | null): T[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function hydrate() {
  if (hydrated || typeof localStorage === 'undefined') return
  savedWords.value = safeParseArray<SavedWord>(localStorage.getItem(SAVED_WORDS_KEY))
  mistakes.value = safeParseArray<MistakeRecord>(localStorage.getItem(MISTAKES_KEY))

  try {
    const rawCache = localStorage.getItem(DICT_CACHE_KEY)
    if (rawCache) {
      const parsed = JSON.parse(rawCache) as Record<string, VocabEntry>
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          dictCache.set(key.toLowerCase(), value)
        }
      }
    }
  } catch {
    // 忽略损坏的词典缓存
  }

  hydrated = true
}

function persistSavedWords() {
  try {
    localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(savedWords.value))
  } catch {}
}

function persistMistakes() {
  try {
    localStorage.setItem(MISTAKES_KEY, JSON.stringify(mistakes.value))
  } catch {}
}

function persistDictCache() {
  try {
    const obj: Record<string, VocabEntry> = {}
    for (const [key, value] of dictCache.entries()) {
      obj[key] = value
    }
    localStorage.setItem(DICT_CACHE_KEY, JSON.stringify(obj))
  } catch {}
}

async function fetchBookVocab(version: string): Promise<VocabBookFile | null> {
  if (bookVocabCache.has(version)) {
    return bookVocabCache.get(version) ?? null
  }

  try {
    const url = `${import.meta.env.BASE_URL}data/${version}/vocab.json`
    const response = await fetch(url)
    if (!response.ok) {
      bookVocabCache.set(version, null)
      return null
    }
    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('json')) {
      bookVocabCache.set(version, null)
      return null
    }
    const data = (await response.json()) as VocabBookFile
    bookVocabCache.set(version, data)
    return data
  } catch {
    bookVocabCache.set(version, null)
    return null
  }
}

export function useVocab() {
  hydrate()

  /**
   * 三层加载当前课单词与练习：
   * 1) 优先读取 public/data/<version>/vocab.json
   * 2) 未覆盖时自动由 LRC 字幕生成
   * 3) 单词若已查过词典缓存，自动合并音标与释义
   */
  async function loadLessonVocab(
    version: string,
    lessonName: string,
    lines: LRCLine[]
  ): Promise<{ words: VocabEntry[]; exercises: ExerciseItem[]; hasLocalData: boolean }> {
    const bookFile = await fetchBookVocab(version)
    const localData: LessonVocabData | undefined = bookFile?.[lessonName]

    let words: VocabEntry[]
    let hasLocalData = false

    if (localData?.words?.length) {
      hasLocalData = true
      words = localData.words.map(item => ({
        ...item,
        source: item.source || 'local'
      }))
    } else {
      words = extractVocabFromLRC(lines).map(item => {
        const cached = dictCache.get(item.word.toLowerCase())
        return cached
          ? {
              ...item,
              phonetic: cached.phonetic,
              partOfSpeech: cached.partOfSpeech,
              meaning: cached.meaning,
              audioUrl: cached.audioUrl
            }
          : item
      })
    }

    const exercises: ExerciseItem[] =
      localData?.exercises?.length
        ? localData.exercises.map(item => ({ ...item, source: item.source || 'local' }))
        : generateExercisesFromLRC(lines)

    return { words, exercises, hasLocalData }
  }

  /**
   * 三层查词（双语）：本地词库 → localStorage 词典缓存 → Free Dictionary API（英） + MyMemory（中）
   */
  async function fetchChineseMeaning(word: string): Promise<string | undefined> {
    try {
      const response = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=en|zh-CN`
      )
      if (!response.ok) return undefined
      const data = (await response.json()) as {
        responseData?: { translatedText?: string }
      }
      const text = data.responseData?.translatedText?.trim()
      if (!text || text.toLowerCase() === word.toLowerCase()) return undefined
      return text
    } catch {
      return undefined
    }
  }

  async function lookupWord(rawWord: string, localWords: VocabEntry[] = []): Promise<VocabEntry> {
    const word = rawWord.trim().toLowerCase().replace(/[^a-z'-]/g, '')
    if (!word) {
      return { word: rawWord, meaning: '未识别到有效英文单词', source: 'lrc' }
    }

    const localMatch = localWords.find(item => item.word.toLowerCase() === word && item.source === 'local')
    if (localMatch) {
      return localMatch
    }

    const cached = dictCache.get(word)
    if (cached && cached.meaningZh) {
      return cached
    }

    try {
      const [enResult, zhResult] = await Promise.allSettled([
        fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`).then(async r => {
          if (!r.ok) throw new Error('not found')
          return (await r.json()) as DictionaryApiResponseItem[]
        }),
        fetchChineseMeaning(word)
      ])

      const first = enResult.status === 'fulfilled' ? enResult.value[0] : undefined
      const meaningZh = zhResult.status === 'fulfilled' ? zhResult.value : cached?.meaningZh
      const phonetic = first?.phonetic || first?.phonetics?.find(p => p.text)?.text || cached?.phonetic
      const audioUrl = first?.phonetics?.find(p => p.audio)?.audio || cached?.audioUrl
      const firstMeaning = first?.meanings?.[0]
      const firstDef = firstMeaning?.definitions?.[0]
      const meaningEn = firstDef?.definition || cached?.meaning

      if (!meaningEn && !meaningZh) {
        throw new Error('empty result')
      }

      const entry: VocabEntry = {
        word: first?.word || word,
        phonetic,
        partOfSpeech: firstMeaning?.partOfSpeech || cached?.partOfSpeech,
        meaning: meaningEn || '暂无英文释义',
        meaningZh,
        example: firstDef?.example || cached?.example,
        audioUrl,
        source: 'dictionary'
      }

      dictCache.set(word, entry)
      persistDictCache()
      return entry
    } catch {
      return cached || {
        word,
        meaning: navigator.onLine ? '未查到该词释义，可点击发音跟读' : '当前离线，暂无法在线查词',
        source: 'lrc'
      }
    }
  }

  function playWordAudio(word: string, audioUrl?: string) {
    const clean = word.trim().toLowerCase()
    if (!clean) return

    const candidates: string[] = []
    if (audioUrl) candidates.push(audioUrl)
    if (navigator.onLine) {
      candidates.push(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=2`)
    }

    const tryPlayCandidate = (index: number) => {
      if (index >= candidates.length) {
        speakFallback(clean)
        return
      }
      const audio = new Audio(candidates[index])
      audio.play().catch(() => tryPlayCandidate(index + 1))
    }

    tryPlayCandidate(0)
  }

  function pickNaturalEnglishVoice(): SpeechSynthesisVoice | null {
    const voices = window.speechSynthesis.getVoices()
    if (!voices.length) return null

    const preferredNames = [
      'Samantha',
      'Aaron',
      'Nicky',
      'Daniel',
      'Karen',
      'Moira',
      'Google US English',
      'Google UK English Female',
      'Microsoft Aria',
      'Microsoft Jenny',
      'Microsoft Guy',
      'Alex'
    ]

    const enVoices = voices.filter(v => /^en(-|_)/i.test(v.lang))
    const pool = enVoices.length ? enVoices : voices

    // 优先选择系统标注 Enhanced / Premium / Natural / Neural 的自然人声
    const natural = pool.find(v => /enhanced|premium|natural|neural/i.test(v.name))
    if (natural) return natural

    for (const name of preferredNames) {
      const matched = pool.find(v => v.name.includes(name))
      if (matched) return matched
    }

    return pool.find(v => /en-US/i.test(v.lang)) || pool[0] || null
  }

  function speakFallback(word: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      const synth = window.speechSynthesis
      synth.cancel()

      const doSpeak = () => {
        const utterance = new SpeechSynthesisUtterance(word)
        utterance.lang = 'en-US'
        utterance.rate = 0.92
        utterance.pitch = 1
        const voice = pickNaturalEnglishVoice()
        if (voice) {
          utterance.voice = voice
          utterance.lang = voice.lang
        }
        synth.speak(utterance)
      }

      if (synth.getVoices().length > 0) {
        doSpeak()
      } else {
        synth.addEventListener('voiceschanged', doSpeak, { once: true })
        setTimeout(doSpeak, 200)
      }
    } catch {
      // 忽略语音合成异常
    }
  }

  function isWordSaved(word: string): boolean {
    const target = word.toLowerCase()
    return savedWords.value.some(item => item.word.toLowerCase() === target)
  }

  function toggleSaveWord(entry: VocabEntry, version: string, lessonName: string) {
    const target = entry.word.toLowerCase()
    const index = savedWords.value.findIndex(item => item.word.toLowerCase() === target)
    if (index >= 0) {
      savedWords.value.splice(index, 1)
    } else {
      savedWords.value.unshift({
        word: entry.word,
        phonetic: entry.phonetic,
        meaning: entry.meaning,
        version,
        lessonName,
        addedAt: Date.now()
      })
    }
    persistSavedWords()
  }

  function removeSavedWord(word: string) {
    const target = word.toLowerCase()
    savedWords.value = savedWords.value.filter(item => item.word.toLowerCase() !== target)
    persistSavedWords()
  }

  function recordMistake(item: ExerciseItem, userAnswer: string, version: string, lessonName: string) {
    const id = `${version}/${lessonName}:${item.id}`
    mistakes.value = [
      {
        id,
        prompt: item.prompt,
        userAnswer,
        correctAnswer: item.answer,
        version,
        lessonName,
        recordedAt: Date.now()
      },
      ...mistakes.value.filter(m => m.id !== id)
    ].slice(0, 100)
    persistMistakes()
  }

  function removeMistake(id: string) {
    mistakes.value = mistakes.value.filter(m => m.id !== id)
    persistMistakes()
  }

  function clearMistakes() {
    mistakes.value = []
    persistMistakes()
  }

  return {
    savedWords,
    mistakes,
    loadLessonVocab,
    lookupWord,
    playWordAudio,
    isWordSaved,
    toggleSaveWord,
    removeSavedWord,
    recordMistake,
    removeMistake,
    clearMistakes
  }
}
