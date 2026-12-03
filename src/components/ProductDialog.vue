<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../lib/api.js';
import { MAX_QTY } from '../lib/util.js';
import { useModal } from '../lib/useModal.js';
import { useShopStore } from '../stores/shop.js';
import { useCartStore } from '../stores/cart.js';
import ShoeArt from './ShoeArt.vue';
import PriceTag from './PriceTag.vue';
import SizePicker from './SizePicker.vue';

// Product view, opened by the /p/:slug route so links can be shared.
const route = useRoute();
const router = useRouter();
const shop = useShopStore();
const cart = useCartStore();

const dialog = ref(null);
const product = ref(null);
const loading = ref(false);
const error = ref(null);
const qty = ref(1);
const shown = ref(0); // gallery index
const need = ref(false);

const slug = computed(() => (route.name === 'product' ? route.params.slug : null));
const { onNativeClose, onBackdrop } = useModal(dialog, () => !!slug.value, close);

function close() {
  // Go back if we came from the store, otherwise just drop the product from the URL.
  if (window.history.state?.back) router.back();
  else router.replace({ name: 'home' });
}

const chosen = computed(() => (product.value ? shop.picks[product.value.id] : null));
const sizeRow = computed(() => product.value?.sizes.find((s) => s.size === chosen.value));
const maxQty = computed(() => Math.min(MAX_QTY, sizeRow.value ? sizeRow.value.stock : MAX_QTY));
const stockLine = computed(() => {
  const row = sizeRow.value;
  if (!row) return '';
  if (row.stock <= 0) return 'Sold out in this size';
  if (row.stock <= 3) return `Only ${row.stock} left in US ${row.size}`;
  return 'In stock';
});
const images = computed(() => product.value?.images || []);
const mainImage = computed(() => images.value[shown.value] || null);

watch(maxQty, (max) => {
  if (qty.value > max) qty.value = Math.max(1, max);
});

async function load(s) {
  product.value = null;
  error.value = null;
  qty.value = 1;
  shown.value = 0;
  need.value = false;
  loading.value = true;
  try {
    const { data } = await api(`/products/${encodeURIComponent(s)}`);
    shop.remember([data]);
    product.value = data;
    document.title = `${data.brand} ${data.name} | Drop Step`;
  } catch (e) {
    error.value = e;
  } finally {
    loading.value = false;
  }
}

watch(
  slug,
  (s) => {
    if (s) load(s);
    else document.title = 'Drop Step | Authentic Original Sneakers';
  },
  { immediate: true }
);

function step(delta) {
  qty.value = Math.min(maxQty.value, Math.max(1, qty.value + delta));
}

function addToCart() {
  if (!chosen.value) {
    need.value = true;
    return shop.toast('Please select a size first');
  }
  cart.add(product.value, chosen.value, qty.value);
}
</script>

<template>
  <dialog id="pd" ref="dialog" aria-labelledby="pd-title" @close="onNativeClose" @click="onBackdrop">
    <button class="ico x" aria-label="Close" @click="close">✕</button>
    <div id="pd-body">
      <p v-if="loading" class="loading">Loading…</p>
      <div v-else-if="error" class="pd-error">
        <h2 id="pd-title">{{ error.status === 404 ? 'This product is no longer available' : 'Could not load this product' }}</h2>
        <p>{{ error.status === 404 ? 'It may have sold out or been removed.' : error.message }}</p>
        <button class="btn p" @click="close">Keep shopping</button>
      </div>
      <div v-else-if="product" class="pd">
        <div class="gallery">
          <div class="main"><ShoeArt :product="product" :thumb="false" :src="mainImage" /></div>
          <div v-if="images.length > 1" class="thumbs">
            <button
              v-for="(img, i) in images"
              :key="img.url"
              type="button"
              :aria-label="`Photo ${i + 1}`"
              :aria-pressed="i === shown"
              @click="shown = i"
            >
              <img :src="img.thumbUrl" alt="" />
            </button>
          </div>
        </div>
        <div class="info">
          <div class="brand">{{ product.brand }}</div>
          <h2 id="pd-title">{{ product.name }}</h2>
          <div class="price big"><PriceTag :product="product" /></div>
          <p v-if="!product.inStock" class="soldout">This pair is sold out in every size.</p>
          <div class="label">Select US size</div>
          <SizePicker :product="product" :need="need" @picked="need = false" />
          <p class="stockline" aria-live="polite">{{ stockLine }}</p>
          <div class="row">
            <div class="q" aria-label="Quantity">
              <button type="button" aria-label="Decrease quantity" @click="step(-1)">−</button>
              <span>{{ qty }}</span>
              <button type="button" aria-label="Increase quantity" @click="step(1)">+</button>
            </div>
            <button class="btn p grow" :disabled="!product.inStock" @click="addToCart">Add to Cart</button>
          </div>
          <button class="btn ghostbtn" :aria-pressed="cart.wish.includes(product.id)" @click="cart.toggleWish(product.id)">
            ♡ Save to wishlist
          </button>
          <div v-if="product.description" class="desc" style="white-space: pre-line">{{ product.description }}</div>
          <ul class="perks">
            <li>100% authentic, original pair</li>
            <li>
              {{
                shop.config.freeShippingOver > 0
                  ? `Free shipping on orders over ${shop.money(shop.config.freeShippingOver)}`
                  : 'Tracked shipping'
              }}
            </li>
            <li>Pay cash on delivery</li>
          </ul>
        </div>
      </div>
    </div>
  </dialog>
</template>
