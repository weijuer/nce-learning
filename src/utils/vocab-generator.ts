import type { ExerciseItem, LRCLine, VocabEntry } from '@/types'

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had',
  'her', 'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his',
  'how', 'its', 'may', 'new', 'now', 'old', 'see', 'two', 'who', 'boy',
  'did', 'she', 'use', 'way', 'that', 'this', 'with', 'have', 'from',
  'they', 'will', 'would', 'there', 'their', 'what', 'about', 'which',
  'when', 'make', 'like', 'time', 'just', 'know', 'take', 'into', 'your',
  'good', 'some', 'could', 'them', 'other', 'than', 'then', 'look', 'only',
  'come', 'over', 'think', 'also', 'back', 'after', 'here', 'well', 'very',
  'yes', 'lesson', 'listen', 'tape', 'answer', 'question', 'please', 'sir',
  'madam', 'mr', 'mrs', 'miss', 'number', 'thank', 'thanks'
])

export interface TextToken {
  text: string
  isWord: boolean
  cleanWord: string
}

/**
 * 将英文句子切分为词与标点/空白 token，保留原排版格式供点词查词使用
 */
export function tokenizeEnglishLine(text: string): TextToken[] {
  const tokens: TextToken[] = []
  const pattern = /([A-Za-z]+(?:'[A-Za-z]+)?)|([^A-Za-z]+)/g
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match[1]) {
      tokens.push({
        text: match[1],
        isWord: true,
        cleanWord: match[1].toLowerCase().replace(/'s$/, '')
      })
    } else if (match[2]) {
      tokens.push({
        text: match[2],
        isWord: false,
        cleanWord: ''
      })
    }
  }

  return tokens
}

function normalizeWord(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z'-]/g, '').replace(/'s$/, '')
}

function isUsefulWord(word: string): boolean {
  return word.length >= 3 && !STOP_WORDS.has(word) && /^[a-z]+$/.test(word)
}

/**
 * 从当前课 LRC 字幕中自动提取候选词汇（零数据兜底）
 */
export function extractVocabFromLRC(lines: LRCLine[], maxWords = 12): VocabEntry[] {
  const stats = new Map<string, { count: number; example: string; original: string }>()

  for (const line of lines) {
    const rawWords = line.textEn.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []
    for (const raw of rawWords) {
      const normalized = normalizeWord(raw)
      if (!isUsefulWord(normalized)) continue

      const existing = stats.get(normalized)
      if (existing) {
        existing.count += 1
      } else {
        stats.set(normalized, {
          count: 1,
          example: line.textEn,
          original: normalized
        })
      }
    }
  }

  return Array.from(stats.values())
    .sort((a, b) => b.count - a.count || b.original.length - a.original.length)
    .slice(0, maxWords)
    .map(item => ({
      word: item.original,
      meaning: '点击查词获取释义',
      example: item.example,
      source: 'lrc' as const
    }))
}

function pickDistractors(target: string, pool: string[], count = 3): string[] {
  const uniquePool = pool.filter(w => w !== target)
  const shuffled = [...uniquePool].sort(() => Math.random() - 0.5)
  const distractors = shuffled.slice(0, count)

  const fallbacks = ['apple', 'window', 'morning', 'school', 'book', 'table']
  for (const fb of fallbacks) {
    if (distractors.length >= count) break
    if (fb !== target && !distractors.includes(fb)) {
      distractors.push(fb)
    }
  }
  return distractors
}

/**
 * 从当前课 LRC 字幕自动生成选词挖空练习题
 */
export function generateExercisesFromLRC(lines: LRCLine[], maxItems = 6): ExerciseItem[] {
  const vocabPool = extractVocabFromLRC(lines, 24).map(item => item.word)
  if (!vocabPool.length) return []

  const exercises: ExerciseItem[] = []
  const usedTargets = new Set<string>()

  lines.forEach((line, lineIndex) => {
    if (exercises.length >= maxItems) return
    if (/^lesson\s+\d+/i.test(line.textEn.trim())) return
    if (/listen to the tape/i.test(line.textEn)) return

    const words = line.textEn.match(/[A-Za-z]+/g) || []
    const candidate = words.find(raw => {
      const normalized = raw.toLowerCase()
      return isUsefulWord(normalized) && !usedTargets.has(normalized)
    })

    if (!candidate) return
    const target = candidate.toLowerCase()
    usedTargets.add(target)

    const blankPattern = new RegExp(`\\b${candidate}\\b`)
    const promptEn = line.textEn.replace(blankPattern, '_____')
    const prompt = line.textZh ? `${promptEn}\n（${line.textZh}）` : promptEn
    const distractors = pickDistractors(target, vocabPool, 3)
    const options = [target, ...distractors].sort(() => Math.random() - 0.5)

    exercises.push({
      id: `lrc-${lineIndex}-${target}`,
      type: 'choice',
      prompt,
      options,
      answer: target,
      explanation: `原句：${line.textEn}`,
      lineIndex,
      source: 'lrc'
    })
  })

  return exercises
}
