<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminApi, qs } from '../api.js';
import { capitalize, formatDate } from '../../lib/format.js';
import { useSession } from '../session.js';
import StatusPill from '../components/StatusPill.vue';
import PagerBar from '../components/PagerBar.vue';

const STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const session = useSession();
const route = useRoute();
const router = useRouter();

const filters = computed(() => ({
  q: route.query.q || '',
  status: route.query.status || '',
  page: Number(route.query.page) || 1
}));

function setFilter(patch) {
  const next = { ...filters.value, page: 1, ...patch };
  const query = {};
  if (next.q) query.q = next.q;
  if (next.status) query.status = next.status;
  if (next.page > 1) query.page = String(next.page);
  router.replace({ query });
}

const search = ref(filters.value.q);
let timer;
watch(search, (v) => {
  clearTimeout(timer);
  timer = setTimeout(() => setFilter({ q: v.trim() }), 300);
});

const result = ref(null);
const error = ref('');

async function load() {
  error.value = '';
  try {
    result.value = await adminApi(`/orders${qs({ ...filters.value, per_page: 20 })}`);
  } catch (err) {
    if (err.status !== 401) error.value = err.message;
  }
}
onMounted(load);
watch(() => route.query, load);
</script>

<template>
  <div class="top"><h1>Orders</h1></div>
  <div class="panel">
    <div class="filters">
      <input v-model="search" type="search" name="q" placeholder="Search order #, name, email or phone" aria-label="Search orders" />
      <select :value="filters.status" aria-label="Status" @change="setFilter({ status: $event.target.value })">
        <option value="">All statuses</option>
        <option v-for="s in STATUSES" :key="s" :value="s">{{ capitalize(s) }}</option>
      </select>
    </div>
    <div v-if="error" class="alert">{{ error }}</div>
    <p v-else-if="!result" class="sub">Loading…</p>
    <p v-else-if="!result.data.length" class="empty">
      {{ filters.q || filters.status ? 'No orders match these filters.' : 'No orders yet. When a customer checks out on the store, the order appears here.' }}
    </p>
    <template v-else>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Payment</th>
              <th class="num">Items</th>
              <th class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="o in result.data" :key="o.id">
              <td>
                <RouterLink class="name" :to="`/orders/${o.id}`">{{ o.orderNumber }}</RouterLink>
                <div class="sub">{{ formatDate(o.createdAt) }}</div>
              </td>
              <td>{{ o.customer.name }}<div class="sub">{{ o.customer.email }}</div></td>
              <td><StatusPill :value="o.status" /></td>
              <td>
                <StatusPill :value="o.paymentStatus" />
                <div class="sub">{{ o.paymentMethod === 'cod' ? 'Cash on delivery' : o.paymentMethod }}</div>
              </td>
              <td class="num">{{ o.itemCount }}</td>
              <td class="num"><b>{{ session.money(o.total) }}</b></td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="result.page" :pages="result.pages" :total="result.total" @go="(n) => setFilter({ page: n })" />
    </template>
  </div>
</template>
