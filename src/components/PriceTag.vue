<script setup>
import { useShopStore } from '../stores/shop.js';

defineProps({ product: { type: Object, required: true } });
const shop = useShopStore();
</script>

<template>
  <template v-if="product.salePrice != null">
    {{ shop.money(product.salePrice) }}<s aria-label="was">{{ shop.money(product.price) }}</s>
  </template>
  <template v-else>{{ shop.money(product.price) }}</template>
</template>
