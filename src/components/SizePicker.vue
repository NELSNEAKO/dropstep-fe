<script setup>
import { useShopStore } from '../stores/shop.js';

// Size buttons. The chosen size is shared per product, so a card and the product
// view stay in sync.
const props = defineProps({
  product: { type: Object, required: true },
  need: { type: Boolean, default: false }
});
const emit = defineEmits(['picked']);
const shop = useShopStore();

function pick(size) {
  shop.picks[props.product.id] = size;
  emit('picked', size);
}
</script>

<template>
  <div class="sizes" :class="{ need }" role="group" aria-label="Select US size">
    <button
      v-for="s in product.sizes"
      :key="s.size"
      type="button"
      :aria-pressed="shop.picks[product.id] === s.size"
      :disabled="!s.inStock"
      :aria-label="`US size ${s.size}${s.inStock ? '' : ', sold out'}`"
      @click="pick(s.size)"
    >
      {{ s.size }}
    </button>
  </div>
</template>
