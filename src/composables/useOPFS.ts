import { ref } from 'vue'
import type { CachedFileInfo } from '../utils/cache-stats'
import FileWorker from '../workers/file-worker.ts?worker'

export type { CachedFileInfo }

type PendingRequest = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

type WorkerPayload = Record<string, unknown>

export function useOPFS() {
  const worker = ref<Worker | null>(null)
  const pending = new Map<string, PendingRequest>()
  let requestId = 0

  function generateId(): string {
    return `req_${++requestId}_${Date.now()}`
  }

  function rejectAllPending(error: Error) {
    for (const entry of pending.values()) {
      entry.reject(error)
    }
    pending.clear()
  }

  function getWorker(): Worker {
    if (!worker.value) {
      worker.value = new FileWorker()

      worker.value.onmessage = (e: MessageEvent) => {
        const { type, payload } = e.data
        const reqId = payload?.requestId as string | undefined
        if (!reqId) return

        const resolveRequest = (value: unknown) => {
          const entry = pending.get(reqId)
          if (entry) {
            pending.delete(reqId)
            entry.resolve(value)
          }
        }

        if (type === 'cache_complete' || type === 'delete_complete') {
          resolveRequest(true)
        } else if (type === 'file_data') {
          const buffer = payload.buffer
          if (buffer instanceof ArrayBuffer) {
            resolveRequest(buffer)
          } else if (buffer instanceof Uint8Array) {
            const ab = new ArrayBuffer(buffer.length)
            const view = new Uint8Array(ab)
            view.set(buffer)
            resolveRequest(ab)
          } else {
            console.error('[useOPFS] Unexpected buffer type:', buffer)
            resolveRequest(buffer)
          }
        } else if (type === 'exists_result') {
          resolveRequest(payload.exists)
        } else if (type === 'list_files_result') {
          resolveRequest(payload.files)
        } else if (type === 'clear_cache_complete') {
          resolveRequest(payload.deletedFiles)
        } else if (type === 'error') {
          console.error('[useOPFS] Worker error:', payload.message)
          const entry = pending.get(reqId)
          if (entry) {
            pending.delete(reqId)
            entry.reject(new Error(String(payload.message ?? 'OPFS worker error')))
          }
        }
      }

      worker.value.onerror = (err) => {
        console.error('[useOPFS] Worker error:', err)
        rejectAllPending(new Error(err.message || 'OPFS worker error'))
      }
    }
    return worker.value
  }

  function sendRequest<T>(type: string, payload: WorkerPayload): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const w = getWorker()
      const id = generateId()
      pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject
      })
      const requestPayload: WorkerPayload = { ...payload, requestId: id }

      if (type === 'cache_file' && requestPayload.data instanceof ArrayBuffer) {
        w.postMessage({ type, payload: requestPayload }, [requestPayload.data])
      } else {
        w.postMessage({ type, payload: requestPayload })
      }
    })
  }

  async function cacheFile(path: string, data: ArrayBuffer): Promise<void> {
    await sendRequest<boolean>('cache_file', { path, data })
  }

  async function readFile(path: string): Promise<ArrayBuffer> {
    return sendRequest<ArrayBuffer>('read_file', { path })
  }

  async function fileExists(path: string): Promise<boolean> {
    return sendRequest<boolean>('check_exists', { path })
  }

  async function deleteFile(path: string): Promise<void> {
    await sendRequest<boolean>('delete_file', { path })
  }

  async function listFiles(): Promise<CachedFileInfo[]> {
    return sendRequest<CachedFileInfo[]>('list_files', {})
  }

  async function clearCache(): Promise<string[]> {
    return sendRequest<string[]>('clear_cache', {})
  }

  function terminate(): void {
    worker.value?.terminate()
    worker.value = null
    rejectAllPending(new Error('OPFS worker terminated'))
  }

  return { cacheFile, readFile, fileExists, deleteFile, listFiles, clearCache, terminate }
}
