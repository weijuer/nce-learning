import { ref } from 'vue'

const isSheetOpen = ref(false)
const isMinimizedToOrb = ref(false)
const isMiniHidden = ref(false)

export function usePlayerSheet() {
  const openSheet = () => {
    isSheetOpen.value = true
    isMiniHidden.value = false
  }

  const closeSheet = () => {
    isSheetOpen.value = false
  }

  const collapseToOrb = () => {
    isMinimizedToOrb.value = true
    isMiniHidden.value = false
  }

  const expandFromOrb = () => {
    isMinimizedToOrb.value = false
    isMiniHidden.value = false
  }

  const showMiniBar = () => {
    isMinimizedToOrb.value = false
    isMiniHidden.value = false
  }

  const hideMini = () => {
    isMiniHidden.value = true
  }

  return {
    isSheetOpen,
    isMinimizedToOrb,
    isMiniHidden,
    openSheet,
    closeSheet,
    collapseToOrb,
    expandFromOrb,
    showMiniBar,
    hideMini
  }
}
