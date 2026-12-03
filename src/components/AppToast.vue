<script setup>
import { useShopStore } from '../stores/shop.js';
const shop = useShopStore();
</script>

<template>
  <div id="toast" :class="{ on: shop.toastOn }" role="status" aria-live="polite">{{ shop.toastText }}</div>
</template>
