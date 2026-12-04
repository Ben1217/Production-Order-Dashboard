import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { useAuthStore } from './stores/auth.js';
import './styles/tokens.css';
import './styles/base.css';

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
// Restore this tab's session before the first render, so a reload does not flash the sign-in form.
useAuthStore(pinia).initialize();
app.mount('#app');
