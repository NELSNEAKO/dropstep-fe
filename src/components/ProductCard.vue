<script setup>
import { computed, ref } from 'vue';
import { useShopStore } from '../stores/shop.js';
import { useCartStore } from '../stores/cart.js';
import ShoeArt from './ShoeArt.vue';
import PriceTag from './PriceTag.vue';
import SizePicker from './SizePicker.vue';

const props = defineProps({ product: { type: Object, required: true } });
const shop = useShopStore();
const cart = useCartStore();
const need = ref(false);

const p = computed(() => props.product);
const link = computed(() => ({ name: 'product', params: { slug: p.value.slug } }));
const tag = computed(() => {
  if (!p.value.inStock) return { text: 'SOLD OUT', out: true };
  if (p.value.salePrice != null) return { text: 'SALE' };
  if (p.value.isNewArrival) return { text: 'NEW' };
  return null;
});

function addToCart() {
  const size = shop.picks[p.value.id];
  if (!size) {
    need.value = true;
    return shop.toast('Please select a size first');
  }
  cart.add(p.value, size, 1);
}
</script>

<template>
  <article class="card">
    <div class="art">
      <span v-if="tag" class="tag" :class="{ out: tag.out }">{{ tag.text }}</span>
      <button
        class="ico wish"
        :aria-pressed="cart.wish.includes(p.id)"
        :aria-label="`Save ${p.name} to wishlist`"
        @click="cart.toggleWish(p.id)"
      >
        <svg><use href="#i-h" /></svg>
      </button>
      <RouterLink :to="link" :aria-label="`View ${p.name}`"><ShoeArt :product="p" /></RouterLink>
    </div>
    <div class="meta">
      <div class="brand">{{ p.brand }}</div>
      <h3><RouterLink :to="link">{{ p.name }}</RouterLink></h3>
      <div class="price"><PriceTag :product="p" /></div>
      <SizePicker :product="p" :need="need" @picked="need = false" />
    </div>
    <button class="btn p" :disabled="!p.inStock" @click="addToCart">{{ p.inStock ? 'Add to Cart' : 'Sold out' }}</button>
  </article>
</template>
