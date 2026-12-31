export type VocabSource = 'local' | 'lrc' | 'dictionary'

export interface VocabEntry {
  word: string
  phonetic?: string
  partOfSpeech?: string
  meaning: string
  meaningZh?: string
  example?: string
  audioUrl?: string
  source: VocabSource
}

export interface ExerciseItem {
  id: string
  type: 'choice' | 'cloze'
  prompt: string
  options?: string[]
  answer: string
  explanation?: string
  lineIndex?: number
  source: 'local' | 'lrc'
}

export interface LessonVocabData {
  words: VocabEntry[]
  exercises?: ExerciseItem[]
}

export type VocabBookFile = Record<string, LessonVocabData>

export interface SavedWord {
  word: string
  phonetic?: string
  meaning: string
  version: string
  lessonName: string
  addedAt: number
}

export interface MistakeRecord {
  id: string
  prompt: string
  userAnswer: string
  correctAnswer: string
  version: string
  lessonName: string
  recordedAt: number
}
