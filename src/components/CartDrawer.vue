<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useShopStore } from '../stores/shop.js';
import { useCartStore } from '../stores/cart.js';

const shop = useShopStore();
const cart = useCartStore();
const closeBtn = ref(null);

function close() {
  cart.drawerOpen = false;
}

function checkout() {
  if (!cart.lines.length) return shop.toast('Your cart is empty');
  cart.drawerOpen = false;
  cart.checkoutOpen = true;
}

watch(
  () => cart.drawerOpen,
  async (open) => {
    if (open) {
      await nextTick();
      closeBtn.value?.focus();
    }
  }
);

function onKey(e) {
  if (e.key === 'Escape' && cart.drawerOpen) close();
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div id="ov" :class="{ open: cart.drawerOpen }" @click="close"></div>
  <aside id="drawer" :class="{ open: cart.drawerOpen }" aria-label="Shopping cart" :aria-hidden="!cart.drawerOpen" :inert="!cart.drawerOpen">
    <div class="dh">
      <h2>Your cart</h2>
      <button ref="closeBtn" class="ico" aria-label="Close cart" @click="close">✕</button>
    </div>
    <div id="lines">
      <p v-if="!cart.lines.length" class="empty" style="margin-top: 20px">Your cart is empty.</p>
      <div v-for="(l, i) in cart.lines" :key="`${l.id}:${l.size}`" class="ln">
        <img v-if="l.image" :src="l.image" alt="" />
        <svg v-else viewBox="0 0 300 140" aria-hidden="true" :style="{ '--c': l.colorHex }"><use href="#shoe" /></svg>
        <div>
          <RouterLink :to="{ name: 'product', params: { slug: l.slug } }" @click="close"><b>{{ l.name }}</b></RouterLink><br />
          <small>{{ l.brand }} · US {{ l.size }}</small>
          <div>{{ shop.money(l.price) }}</div>
          <div class="q">
            <button aria-label="Decrease quantity" @click="cart.dec(i)">−</button>
            <span aria-label="Quantity">{{ l.qty }}</span>
            <button aria-label="Increase quantity" :disabled="l.qty >= cart.maxFor(l)" @click="cart.inc(i)">+</button>
            <button class="rm" @click="cart.remove(i)">Remove</button>
          </div>
        </div>
      </div>
    </div>
    <div class="df">
      <p class="cartmsg" role="status">{{ cart.message }}</p>
      <div><span>Subtotal</span><span>{{ shop.money(cart.subtotal) }}</span></div>
      <div>
        <span>Shipping</span><span>{{ cart.count ? (cart.shipping ? shop.money(cart.shipping) : 'Free') : shop.money(0) }}</span>
      </div>
      <p class="freeship">
        <template v-if="cart.count && cart.shipping && shop.config.freeShippingOver > 0">
          Add {{ shop.money(shop.config.freeShippingOver - cart.subtotal) }} more for free shipping.
        </template>
      </p>
      <div class="tot"><span>Total</span><span>{{ shop.money(cart.total) }}</span></div>
      <button class="btn p" :disabled="!cart.count" @click="checkout">Checkout</button>
    </div>
  </aside>
</template>
