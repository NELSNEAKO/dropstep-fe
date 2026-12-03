import { nextTick, onMounted, watch } from 'vue';

/**
 * Drive a native <dialog> from a boolean. Escape, the backdrop and close buttons all end up
 * calling onClose, which should set the boolean back to false.
 */
export function useModal(dialogRef, isOpen, onClose) {
  async function sync(open) {
    await nextTick();
    const el = dialogRef.value;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }
  onMounted(() => sync(isOpen()));
  watch(isOpen, sync);

  return {
    // Bind to the dialog: @close="onNativeClose" @click="onBackdrop"
    onNativeClose() {
      if (isOpen()) onClose();
    },
    onBackdrop(e) {
      if (e.target === dialogRef.value) onClose();
    }
  };
}
