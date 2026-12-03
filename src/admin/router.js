import { createRouter, createWebHashHistory } from 'vue-router';
import { useSession } from './session.js';

// Hash URLs (/admin/#/products) so the admin needs no server rewrite.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { title: 'Sign in', public: true } },
    { path: '/', name: 'dashboard', component: () => import('./views/DashboardView.vue'), meta: { title: 'Dashboard', nav: '/' } },
    { path: '/orders', name: 'orders', component: () => import('./views/OrdersView.vue'), meta: { title: 'Orders', nav: '/orders' } },
    { path: '/orders/:id', name: 'order', component: () => import('./views/OrderView.vue'), meta: { title: 'Order', nav: '/orders' } },
    { path: '/products', name: 'products', component: () => import('./views/ProductsView.vue'), meta: { title: 'Products', nav: '/products' } },
    { path: '/products/:id', name: 'product', component: () => import('./views/ProductEditView.vue'), meta: { title: 'Product', nav: '/products' } },
    { path: '/brands', name: 'brands', component: () => import('./views/TaxonomyView.vue'), props: { kind: 'brands' }, meta: { title: 'Brands', nav: '/brands' } },
    { path: '/categories', name: 'categories', component: () => import('./views/TaxonomyView.vue'), props: { kind: 'categories' }, meta: { title: 'Categories', nav: '/categories' } },
    { path: '/:pathMatch(.*)*', name: 'notfound', component: () => import('./views/NotFoundView.vue'), meta: { title: 'Not found' } }
  ]
});

router.beforeEach(async (to, from) => {
  const session = useSession();
  // Unsaved changes: ask before leaving the page (filter changes on the same page are fine).
  if (session.dirty && to.path !== from.path) {
    if (!window.confirm('You have unsaved changes. Leave without saving?')) return false;
    session.dirty = false;
  }
  if (!session.user) {
    try {
      await session.loadUser();
    } catch {
      if (!to.meta.public) return { name: 'login' };
    }
  }
  if (to.name === 'login' && session.user) return { name: 'dashboard' };
  if (!to.meta.public) await session.loadConfig();
});

router.afterEach((to) => {
  document.title = `${to.meta.title || 'Admin'} · Drop Step Admin`;
});

window.addEventListener('beforeunload', (e) => {
  if (useSession().dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});
