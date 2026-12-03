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
        <label for="login-username">Username</label>
        <input
          id="login-username"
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
        <label for="login-password">Password</label>
        <input
          id="login-password"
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

      <button type="submit" class="btn-primary" :disabled="submitting">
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
  padding: 1.5rem 1rem;
}

.login-card {
  width: 100%;
  max-width: 400px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 1.75rem 1.5rem;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.login-brand {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #64748b;
}

.login-card h1 {
  margin: -0.5rem 0 0;
  font-size: 1.5rem;
  letter-spacing: -0.02em;
}

.login-intro {
  margin: -0.5rem 0 0;
  font-size: 0.9rem;
  color: #475569;
}

.login-alert,
.login-notice {
  margin: 0;
  border-radius: 8px;
  padding: 0.6rem 0.75rem;
  font-size: 0.88rem;
}

.login-alert {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}

.login-notice {
  background: #f0f9ff;
  color: #075985;
  border: 1px solid #bae6fd;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.field > label {
  font-size: 0.82rem;
  font-weight: 600;
  color: #334155;
}

/* 16px text stops mobile browsers zooming in when a field is focused. */
.field input:not([type='checkbox']) {
  padding: 0.6rem 0.7rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 1rem;
  font-family: inherit;
  color: #0f172a;
  background-color: #ffffff;
}

.field input:not([type='checkbox']):focus {
  outline: 2px solid #0369a1;
  outline-offset: -1px;
  border-color: #0369a1;
}

.field [aria-invalid='true'] {
  border-color: #dc2626;
}

.field-error {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: #b91c1c;
}

.checkbox {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  align-self: flex-start;
  font-size: 0.85rem;
  color: #334155;
  cursor: pointer;
}

.checkbox input {
  width: 1rem;
  height: 1rem;
  margin: 0;
}

.btn-primary {
  padding: 0.65rem 1rem;
  border-radius: 8px;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid #0f172a;
  background-color: #0f172a;
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  background-color: #1e293b;
}

.btn-primary:focus-visible {
  outline: 2px solid #0369a1;
  outline-offset: 2px;
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
