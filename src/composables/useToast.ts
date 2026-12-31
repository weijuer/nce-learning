import { ref } from 'vue'

export type ToastType = 'info' | 'warning' | 'error' | 'success'

export interface ToastItem {
  id: number
  title: string
  description?: string
  type: ToastType
  duration: number
}

export interface ShowToastOptions {
  title: string
  description?: string
  type?: ToastType
  duration?: number
}

const toasts = ref<ToastItem[]>([])
let nextToastId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

const removeToast = (id: number) => {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
  toasts.value = toasts.value.filter(item => item.id !== id)
}

const showToast = (options: ShowToastOptions) => {
  const id = nextToastId++
  const duration = options.duration ?? 3000
  const item: ToastItem = {
    id,
    title: options.title,
    description: options.description,
    type: options.type ?? 'info',
    duration
  }

  // 最多同时显示 3 条，避免堆叠遮挡
  toasts.value = [...toasts.value.slice(-2), item]

  if (duration > 0) {
    timers.set(
      id,
      setTimeout(() => {
        removeToast(id)
      }, duration)
    )
  }

  return id
}

export function useToast() {
  return {
    toasts,
    showToast,
    removeToast
  }
}
