<script setup>
import { onMounted, ref } from 'vue';
import { adminApi } from '../api.js';
import { formatDate } from '../../lib/format.js';
import { useSession } from '../session.js';
import StatusPill from '../components/StatusPill.vue';
import LoadFailed from '../components/LoadFailed.vue';

const session = useSession();
const data = ref(null);
const error = ref('');

async function load() {
  error.value = '';
  try {
    data.value = (await adminApi('/dashboard')).data;
    session.pendingOrders = data.value.orders.pending;
  } catch (err) {
    if (err.status !== 401) error.value = err.message;
  }
}
onMounted(load);
</script>

<template>
  <div class="top">
    <h1>Dashboard</h1>
    <RouterLink class="btn p" to="/products/new">+ New product</RouterLink>
  </div>
  <LoadFailed v-if="error" :message="error" @retry="load" />
  <div v-else-if="!data" class="panel"><p class="sub">Loading…</p></div>
  <template v-else>
    <div class="stats">
      <RouterLink class="stat" :class="{ hot: data.orders.pending }" :to="{ path: '/orders', query: { status: 'pending' } }">
        <b>{{ data.orders.pending }}</b><span>Pending orders</span>
      </RouterLink>
      <RouterLink class="stat" :to="{ path: '/orders', query: { status: 'confirmed' } }">
        <b>{{ data.orders.toShip }}</b><span>Confirmed, to ship</span>
      </RouterLink>
      <div class="stat">
        <b>{{ session.money(data.orders.revenue30) }}</b><span>Sales, last 30 days ({{ data.orders.orders30 }} orders)</span>
      </div>
      <RouterLink class="stat" :to="{ path: '/products', query: { status: 'published' } }">
        <b>{{ data.counts.published }}</b><span>Published products</span>
      </RouterLink>
      <RouterLink class="stat" :to="{ path: '/products', query: { status: 'draft' } }">
        <b>{{ data.counts.draft }}</b><span>Drafts</span>
      </RouterLink>
      <RouterLink class="stat" :to="{ path: '/products', query: { stock: 'out' } }">
        <b>{{ data.counts.outOfStock }}</b><span>Out of stock</span>
      </RouterLink>
    </div>
    <div class="two">
      <div class="panel">
        <h2>Recent orders</h2>
        <table v-if="data.recentOrders.length">
          <tbody>
            <tr v-for="r in data.recentOrders" :key="r.id">
              <td>
                <RouterLink class="name" :to="`/orders/${r.id}`">{{ r.orderNumber }}</RouterLink>
                <div class="sub">{{ r.customer }} · {{ formatDate(r.createdAt) }}</div>
              </td>
              <td><StatusPill :value="r.status" /></td>
              <td class="num">{{ session.money(r.total) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="empty">No orders yet. They will show up here once customers check out.</p>
      </div>
      <div class="panel">
        <h2>Recently edited products</h2>
        <table v-if="data.recent.length">
          <tbody>
            <tr v-for="r in data.recent" :key="r.id">
              <td>
                <RouterLink class="name" :to="`/products/${r.id}`">{{ r.name }}</RouterLink>
                <div class="sub">{{ r.brand }} · {{ formatDate(r.updatedAt) }}</div>
              </td>
              <td><StatusPill :value="r.status" /></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="empty">No products yet. <RouterLink to="/products/new">Add your first one</RouterLink>.</p>
        <template v-if="data.lowStock.length">
          <h2 style="margin: 18px 0 8px">Low stock</h2>
          <table>
            <tbody>
              <tr v-for="r in data.lowStock" :key="r.id">
                <td><RouterLink class="name" :to="`/products/${r.id}`">{{ r.name }}</RouterLink></td>
                <td class="num"><span class="pill draft">{{ r.totalStock }} left</span></td>
              </tr>
            </tbody>
          </table>
        </template>
      </div>
    </div>
  </template>
</template>
