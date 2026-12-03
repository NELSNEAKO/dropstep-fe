<script setup>
import { onMounted } from 'vue';
import { useShopStore } from '../stores/shop.js';
import { useCartStore } from '../stores/cart.js';
import '../assets/storefront.css';
import SiteHeader from '../components/SiteHeader.vue';
import ProductRail from '../components/ProductRail.vue';
import ShopSection from '../components/ShopSection.vue';
import NewsletterForm from '../components/NewsletterForm.vue';
import SiteFooter from '../components/SiteFooter.vue';
import CartDrawer from '../components/CartDrawer.vue';
import ProductDialog from '../components/ProductDialog.vue';
import CheckoutDialog from '../components/CheckoutDialog.vue';
import AppToast from '../components/AppToast.vue';

const shop = useShopStore();
const cart = useCartStore();

const promises = [
  ['100% authentic', 'Original branded pairs only. No replicas.'],
  ['Quality guaranteed', 'Every pair is checked before it ships.'],
  ['Secure payments', 'Pay through a trusted, encrypted gateway.'],
  ['Fast, reliable shipping', 'Tracked delivery from checkout to your door.'],
  ['Hassle-free returns', 'A simple return process. Details on the Returns page.']
];
const reviews = [5, 5, 4];

onMounted(async () => {
  await shop.load();
  cart.sync().catch(() => {});
});
</script>

<template>
  <a class="skip" href="#main">Skip to content</a>
  <SiteHeader />

  <main id="main">
    <div class="wrap hero">
      <div>
        <h1>STEP INTO AUTHENTICITY.</h1>
        <p>Discover original sneakers. Experience authentic style. Walk with confidence.</p>
        <div class="cta">
          <a class="btn p" href="#shop" @click.prevent="shop.setFilter({ cat: '', q: '' })">Shop Now</a
          ><a class="btn" href="#new">Explore New Arrivals</a>
        </div>
      </div>
      <div>
        <div class="stage">
          <svg viewBox="0 0 300 140" role="img" aria-label="Sneaker illustration"><use href="#shoe" /></svg>
        </div>
        <p class="note">Illustration placeholder. Swap in product photography.</p>
      </div>
    </div>

    <section class="sec" aria-labelledby="h-cat">
      <div class="wrap">
        <h2 id="h-cat">Shop by category</h2>
        <div class="cats">
          <a
            v-for="c in shop.categories"
            :key="c.slug"
            class="cat"
            href="#shop"
            @click.prevent="shop.setFilter({ cat: c.slug, q: '' })"
            >{{ c.name }}</a
          >
          <div v-if="!shop.categories.length" class="empty">Categories are coming soon.</div>
        </div>
      </div>
    </section>

    <section id="best" class="sec">
      <div class="wrap">
        <div class="head">
          <h2>Best sellers</h2>
          <a class="more" href="#shop" @click.prevent="shop.setFilter({ cat: '', q: '', sort: 'newest' })">Shop all →</a>
        </div>
        <ProductRail query="best=1" />
      </div>
    </section>

    <section id="new" class="sec">
      <div class="wrap">
        <h2>New arrivals</h2>
        <ProductRail query="new=1" />
      </div>
    </section>

    <ShopSection />

    <section class="sec">
      <div class="wrap">
        <h2 class="t">Why shop with us</h2>
        <div class="why">
          <div v-for="[title, text] in promises" :key="title">
            <i></i>
            <h3>{{ title }}</h3>
            <p>{{ text }}</p>
          </div>
        </div>
        <p class="note">Confirm each promise matches your actual policies before launch.</p>
      </div>
    </section>

    <section>
      <div class="wrap">
        <div class="promo">
          <h2>Exclusive deals on selected pairs.</h2>
          <p>Limited-time prices on sneakers marked Sale. When they’re gone, they’re gone.</p>
          <a class="btn" href="#shop" @click.prevent="shop.setFilter({ cat: 'sale', q: '' })">Shop the sale</a>
        </div>
      </div>
    </section>

    <section class="sec">
      <div class="wrap">
        <h2 class="t">What customers say</h2>
        <div class="rev">
          <blockquote v-for="(stars, i) in reviews" :key="i">
            <div class="st" :aria-label="`${stars} stars`">{{ '★'.repeat(stars) + '☆'.repeat(5 - stars) }}</div>
            <p>Sample review. Replace with a real customer quote.</p>
            <cite>Customer name</cite>
          </blockquote>
        </div>
      </div>
    </section>

    <section>
      <div class="wrap">
        <div class="nlbox">
          <h2>STAY AHEAD OF THE GAME.</h2>
          <p>New releases, exclusive deals and sneaker updates, straight to your inbox.</p>
          <NewsletterForm />
        </div>
      </div>
    </section>
  </main>

  <SiteFooter />
  <CartDrawer />
  <ProductDialog />
  <CheckoutDialog />
  <AppToast />
</template>
