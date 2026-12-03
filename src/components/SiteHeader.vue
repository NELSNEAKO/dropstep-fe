<script setup>
import { nextTick, ref, watch } from 'vue';
import { useShopStore } from '../stores/shop.js';
import { useCartStore } from '../stores/cart.js';

const shop = useShopStore();
const cart = useCartStore();
const menuOpen = ref(false);
const searchOpen = ref(false);
const searchInput = ref(null);
const query = ref(shop.filter.q);
const cartBtn = ref(null);

const links = [
  { label: 'Home', href: '#top' },
  { label: 'Shop All', cat: '' },
  { label: 'Men', cat: 'men' },
  { label: 'Women', cat: 'women' },
  { label: 'New Arrivals', href: '#new' },
  { label: 'Best Sellers', href: '#best' },
  { label: 'Sale', cat: 'sale' }
];

function goCategory(cat) {
  query.value = '';
  shop.setFilter({ cat, q: '' });
  menuOpen.value = false;
}

async function toggleSearch() {
  searchOpen.value = !searchOpen.value;
  if (searchOpen.value) {
    await nextTick();
    searchInput.value?.focus();
  }
}

let timer;
watch(query, (value) => {
  clearTimeout(timer);
  timer = setTimeout(() => shop.setFilter({ q: value.trim() }, !!value.trim()), 300);
});
// Keep the box in sync when filters are cleared elsewhere.
watch(
  () => shop.filter.q,
  (q) => {
    if (q !== query.value.trim()) query.value = q;
  }
);

// Give focus back to the cart button when the drawer closes.
watch(
  () => cart.drawerOpen,
  (open) => {
    if (!open && !cart.checkoutOpen) cartBtn.value?.focus();
  }
);
</script>

<template>
  <div class="ann"><b>Free shipping offers</b> · Exclusive sneaker releases · Limited-time discounts</div>
  <header id="top">
    <div class="wrap bar">
      <a class="logo" href="#top" aria-label="Drop Step home"><i>DS</i>Drop Step</a>
      <nav id="nav" :class="{ open: menuOpen }" aria-label="Main">
        <ul>
          <li v-for="l in links" :key="l.label">
            <a v-if="l.href" :href="l.href" @click="menuOpen = false">{{ l.label }}</a>
            <a v-else href="#shop" @click.prevent="goCategory(l.cat)">{{ l.label }}</a>
          </li>
        </ul>
      </nav>
      <button class="ico" aria-label="Search" :aria-expanded="searchOpen" @click="toggleSearch">
        <svg><use href="#i-s" /></svg>
      </button>
      <button class="ico" aria-label="Account" @click="shop.toast('Accounts arrive in the next build step')">
        <svg><use href="#i-u" /></svg>
      </button>
      <button
        ref="cartBtn"
        class="ico"
        :aria-label="`Cart, ${cart.count} item${cart.count === 1 ? '' : 's'}`"
        @click="cart.openDrawer()"
      >
        <svg><use href="#i-b" /></svg><span v-if="cart.count" class="badge">{{ cart.count }}</span>
      </button>
      <button
        class="ico menu"
        aria-label="Menu"
        :aria-expanded="menuOpen"
        aria-controls="nav"
        @click="menuOpen = !menuOpen"
      >
        <svg><use href="#i-m" /></svg>
      </button>
    </div>
    <div id="sbar" :class="{ open: searchOpen }">
      <div class="wrap">
        <input
          ref="searchInput"
          v-model="query"
          type="search"
          placeholder="Search by name or brand"
          aria-label="Search products"
        />
      </div>
    </div>
  </header>
</template>
