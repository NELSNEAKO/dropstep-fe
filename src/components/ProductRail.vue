<script setup>
import { onMounted, ref, watch } from 'vue';
import { api } from '../lib/api.js';
import { useShopStore } from '../stores/shop.js';
import ProductCard from './ProductCard.vue';
import SkeletonCards from './SkeletonCards.vue';

// A short product row (best sellers, new arrivals).
const props = defineProps({ query: { type: String, required: true } });
const shop = useShopStore();
const items = ref([]);
const loading = ref(true);
const error = ref('');

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api(`/products?${props.query}&per_page=8`);
    items.value = shop.remember(res.data);
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => shop.catalogVersion, load);
</script>

<template>
  <div class="grid" :aria-busy="loading">
    <SkeletonCards v-if="loading && !items.length" />
    <div v-else-if="error" class="empty">{{ error }}</div>
    <div v-else-if="!items.length" class="empty">New pairs are on the way. Check back soon.</div>
    <ProductCard v-for="p in items" v-else :key="p.id" :product="p" />
  </div>
</template>
