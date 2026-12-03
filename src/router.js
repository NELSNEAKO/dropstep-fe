import { createRouter, createWebHistory } from 'vue-router';
import StoreView from './views/StoreView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: StoreView,
      // The product view is a dialog over the store (ProductDialog watches this route), so the
      // store page stays mounted and keeps its scroll position.
      children: [{ path: 'p/:slug([a-z0-9-]+)', name: 'product', component: { render: () => null } }]
    },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ],
  scrollBehavior(to, from, saved) {
    if (saved) return saved;
    if (to.hash && to.hash.length > 1 && !to.hash.startsWith('#p/')) return { el: to.hash, behavior: 'smooth' };
    return false; // opening/closing the product dialog keeps the scroll position
  }
});

// Old share links looked like /#p/<slug>. Send them to /p/<slug>.
router.beforeEach((to) => {
  const m = to.hash.match(/^#p\/([a-z0-9-]+)$/);
  if (m) return { name: 'product', params: { slug: m[1] }, hash: '' };
});
