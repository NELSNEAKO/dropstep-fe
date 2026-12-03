<script setup>
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminApi } from '../api.js';
import { useSession } from '../session.js';

const session = useSession();
const route = useRoute();
const router = useRouter();
const menuOpen = ref(false);

const nav = [
  ['/', 'Dashboard'],
  ['/orders', 'Orders'],
  ['/products', 'Products'],
  ['/brands', 'Brands'],
  ['/categories', 'Categories']
];

watch(() => route.path, () => (menuOpen.value = false));

async function logout() {
  try {
    await adminApi('/auth/logout', { method: 'POST' });
  } catch {
    /* ignore */
  }
  session.user = null;
  session.dirty = false;
  router.push({ name: 'login' });
}
</script>

<template>
  <div class="mobilebar">
    <button class="btn sm side-btn" :aria-expanded="menuOpen" aria-controls="side" @click="menuOpen = !menuOpen">Menu</button>
    <b>Drop Step</b>
  </div>
  <div class="shell">
    <aside id="side" class="side" :class="{ open: menuOpen }">
      <RouterLink class="logo" to="/"><i>DS</i>Drop Step</RouterLink>
      <nav aria-label="Admin">
        <RouterLink v-for="[to, label] in nav" :key="to" :to="to" :aria-current="route.meta.nav === to ? 'page' : undefined">
          {{ label }}
          <span v-if="to === '/orders' && session.pendingOrders" class="count" title="Pending orders">{{ session.pendingOrders }}</span>
        </RouterLink>
        <a href="/" target="_blank" rel="noopener">View store ↗</a>
      </nav>
      <div class="who">
        Signed in as<br /><b>{{ session.user?.email }}</b><br />
        <button class="btn sm" @click="logout">Sign out</button>
      </div>
    </aside>
    <main id="main">
      <slot />
    </main>
  </div>
</template>
