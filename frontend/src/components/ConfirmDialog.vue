<script setup>
import { onBeforeUnmount, onMounted, ref, useId } from 'vue';

/**
 * A modal "are you sure?" question for destructive actions. It opens when mounted and
 * answers exactly once: `confirm`, or `cancel` (the safe button, Esc, or the browser
 * closing it). The parent removes it after the answer; focus then returns to whatever
 * had it before (normally the button that asked).
 */
defineProps({
  title: {
    type: String,
    required: true,
  },
  message: {
    type: String,
    default: '',
  },
  /** Names the destructive action, e.g. "Delete order". */
  confirmLabel: {
    type: String,
    required: true,
  },
  /** Names the safe way out, e.g. "Keep order". */
  cancelLabel: {
    type: String,
    required: true,
  },
});

const emit = defineEmits(['confirm', 'cancel']);

const titleId = useId();
const messageId = useId();
const dialogRef = ref(null);
const cancelButtonRef = ref(null);

let returnFocusTo = null;
let answered = false;

function answer(confirmed) {
  if (answered) return;
  answered = true;
  emit(confirmed ? 'confirm' : 'cancel');
}

// Esc fires `cancel`; the parent closes the dialog once it has the answer.
function handleCancelEvent(event) {
  event.preventDefault();
  answer(false);
}

// The browser can still close the dialog itself (e.g. Esc pressed twice in a row).
function handleCloseEvent() {
  answer(false);
}

onMounted(() => {
  returnFocusTo = document.activeElement;
  const dialog = dialogRef.value;
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    // Without <dialog> support it still shows, just not as a modal.
    dialog.setAttribute('open', '');
  }
  // Start on the safe choice, so a stray Enter never destroys anything.
  cancelButtonRef.value?.focus();
});

onBeforeUnmount(() => {
  answered = true;
  const dialog = dialogRef.value;
  if (dialog?.open && typeof dialog.close === 'function') {
    dialog.close();
  }
  if (returnFocusTo instanceof HTMLElement && returnFocusTo.isConnected) {
    returnFocusTo.focus();
  }
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="confirm-dialog"
    role="alertdialog"
    :aria-labelledby="titleId"
    :aria-describedby="message ? messageId : undefined"
    data-testid="confirm-dialog"
    @cancel="handleCancelEvent"
    @close="handleCloseEvent"
  >
    <h2 :id="titleId" class="confirm-dialog__title">{{ title }}</h2>
    <p v-if="message" :id="messageId" class="confirm-dialog__message">{{ message }}</p>
    <div class="confirm-dialog__actions">
      <button
        ref="cancelButtonRef"
        type="button"
        class="btn btn--secondary"
        data-testid="confirm-dialog-cancel"
        @click="answer(false)"
      >
        {{ cancelLabel }}
      </button>
      <button
        type="button"
        class="btn btn--danger"
        data-testid="confirm-dialog-confirm"
        @click="answer(true)"
      >
        {{ confirmLabel }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.confirm-dialog {
  width: min(28rem, calc(100vw - 2rem));
  padding: var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
  box-shadow: var(--shadow-overlay);
  color: var(--color-text);
}

.confirm-dialog::backdrop {
  background-color: rgba(15, 23, 42, 0.45);
}

.confirm-dialog__title {
  margin: 0;
  font-size: var(--text-lg);
  line-height: var(--leading-tight);
}

.confirm-dialog__message {
  margin: var(--space-2) 0 0;
  color: var(--color-text-secondary);
}

.confirm-dialog__actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-6);
}

/* On a phone, full-width buttons with the safe choice nearest the thumb. */
@media (max-width: 480px) {
  .confirm-dialog__actions {
    flex-direction: column-reverse;
  }

  .confirm-dialog__actions .btn {
    width: 100%;
  }
}
</style>
