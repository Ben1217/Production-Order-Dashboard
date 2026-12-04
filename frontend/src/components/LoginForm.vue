<script setup>
import { nextTick, onMounted, reactive, ref, watch } from 'vue';

const props = defineProps({
  submitting: { type: Boolean, default: false },
  /** Why the last sign-in attempt failed. */
  error: { type: String, default: null },
  /** Why the user is here (signed out, session expired). Hidden while `error` is shown. */
  notice: { type: String, default: null },
});

const emit = defineEmits(['submit']);

const FIELD_MESSAGES = {
  username: 'Enter your username.',
  password: 'Enter your password.',
};

const username = ref('');
const password = ref('');
const showPassword = ref(false);
const fieldErrors = reactive({ username: null, password: null });
const usernameRef = ref(null);
const passwordRef = ref(null);

function errorId(name) {
  return `login-${name}-error`;
}

function validate() {
  fieldErrors.username = username.value.trim() ? null : FIELD_MESSAGES.username;
  fieldErrors.password = password.value ? null : FIELD_MESSAGES.password;
  return !fieldErrors.username && !fieldErrors.password;
}

function handleSubmit() {
  if (props.submitting) return;
  if (!validate()) {
    (fieldErrors.username ? usernameRef : passwordRef).value?.focus();
    return;
  }
  emit('submit', { username: username.value.trim(), password: password.value });
}

// A field's error goes away as soon as the user fills it in.
watch(username, (value) => {
  if (fieldErrors.username && value.trim()) fieldErrors.username = null;
});
watch(password, (value) => {
  if (fieldErrors.password && value) fieldErrors.password = null;
});

// After a failed attempt, select the password so it can be retyped straight away.
watch(
  () => props.error,
  async (error) => {
    if (!error) return;
    await nextTick();
    passwordRef.value?.focus();
    passwordRef.value?.select();
  },
);

onMounted(() => {
  usernameRef.value?.focus();
});
</script>

<template>
  <main class="login-page">
    <form class="login-card" novalidate aria-labelledby="login-title" @submit.prevent="handleSubmit">
      <p class="login-brand">Production Order Dashboard</p>
      <h1 id="login-title">Sign in</h1>
      <p class="login-intro">Sign in to view and update production orders.</p>

      <div v-if="error" class="login-alert" role="alert">{{ error }}</div>
      <p v-else-if="notice" class="login-notice" role="status">{{ notice }}</p>

      <div class="field">
        <label for="login-username" class="field-label">Username</label>
        <input
          id="login-username"
          class="input"
          ref="usernameRef"
          v-model="username"
          name="username"
          type="text"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          maxlength="64"
          required
          :aria-invalid="fieldErrors.username ? 'true' : undefined"
          :aria-describedby="fieldErrors.username ? errorId('username') : undefined"
        />
        <p v-if="fieldErrors.username" :id="errorId('username')" class="field-error">
          {{ fieldErrors.username }}
        </p>
      </div>

      <div class="field">
        <label for="login-password" class="field-label">Password</label>
        <input
          id="login-password"
          class="input"
          ref="passwordRef"
          v-model="password"
          name="password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="current-password"
          maxlength="256"
          required
          :aria-invalid="fieldErrors.password ? 'true' : undefined"
          :aria-describedby="fieldErrors.password ? errorId('password') : undefined"
        />
        <p v-if="fieldErrors.password" :id="errorId('password')" class="field-error">
          {{ fieldErrors.password }}
        </p>
        <label class="checkbox">
          <input v-model="showPassword" type="checkbox" />
          Show password
        </label>
      </div>

      <button type="submit" class="btn btn--primary login-submit" :disabled="submitting">
        {{ submitting ? 'Signing in...' : 'Sign in' }}
      </button>
    </form>
  </main>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6) var(--space-4);
}

.login-card {
  width: 100%;
  max-width: 25rem;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-8) var(--space-6);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}

.login-brand {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.login-card h1 {
  margin: calc(var(--space-2) * -1) 0 0;
  font-size: var(--text-xl);
  line-height: var(--leading-tight);
}

.login-intro {
  margin: calc(var(--space-2) * -1) 0 0;
  color: var(--color-text-secondary);
}

.login-alert,
.login-notice {
  margin: 0;
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
}

.login-alert {
  background-color: var(--color-danger-soft);
  color: var(--color-danger);
  border: 1px solid var(--color-danger-border);
}

.login-notice {
  background-color: var(--color-action-soft);
  color: var(--color-action-hover);
  border: 1px solid var(--color-action-border);
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.field-error {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-danger);
}

.checkbox {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  align-self: flex-start;
  min-height: var(--control-height-sm);
  font-size: var(--text-sm);
  color: var(--color-text);
  cursor: pointer;
}

.checkbox input {
  width: 1rem;
  height: 1rem;
  margin: 0;
  accent-color: var(--color-action);
}

.login-submit {
  width: 100%;
  font-size: var(--text-md);
}
</style>
