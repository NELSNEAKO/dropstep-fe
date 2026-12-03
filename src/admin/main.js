import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './admin.css';
import App from './App.vue';
import { router } from './router.js';
import { setUnauthorizedHandler } from './api.js';
import { useSession } from './session.js';

const app = createApp(App).use(createPinia()).use(router);

setUnauthorizedHandler(() => {
  const session = useSession();
  session.user = null;
  session.dirty = false;
  router.push({ name: 'login' });
});

app.mount('#app');
