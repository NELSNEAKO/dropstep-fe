<script setup>
import { computed } from 'vue';
import { primaryImage } from '../lib/util.js';

// Product photo, or the colored shoe illustration when there is no photo yet.
const props = defineProps({
  product: { type: Object, required: true },
  thumb: { type: Boolean, default: true },
  src: { type: Object, default: null } // a specific image to show instead of the primary one
});
const img = computed(() => props.src || primaryImage(props.product));
</script>

<template>
  <img
    v-if="img"
    :src="thumb ? img.thumbUrl : img.url"
    :alt="img.alt || `${product.brand} ${product.name}`"
    loading="lazy"
    decoding="async"
  />
  <svg v-else viewBox="0 0 300 140" role="img" :aria-label="`${product.name} illustration`" :style="{ '--c': product.colorHex }">
    <use href="#shoe" />
  </svg>
</template>
