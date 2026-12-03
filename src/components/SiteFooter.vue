<script setup>
import { useShopStore } from '../stores/shop.js';
const shop = useShopStore();

const groups = [
  { title: 'Company', links: [['About Us', 'About page is next'], ['Contact Us', 'Contact page is next'], ['FAQs', 'FAQ page is next']] },
  { title: 'Help', links: [['Shipping and Delivery', 'Shipping page is next'], ['Returns and Refunds', 'Returns page is next']] },
  { title: 'Legal', links: [['Privacy Policy', 'Privacy page is next'], ['Terms and Conditions', 'Terms page is next']] },
  { title: 'Follow', links: [['Instagram', 'Add your Instagram URL'], ['TikTok', 'Add your TikTok URL'], ['Facebook', 'Add your Facebook URL']] }
];
</script>

<template>
  <footer>
    <div class="wrap">
      <div class="fg">
        <div v-for="g in groups" :key="g.title">
          <h4>{{ g.title }}</h4>
          <ul>
            <li v-for="[label, soon] in g.links" :key="label">
              <a href="#" @click.prevent="shop.toast(soon)">{{ label }}</a>
            </li>
          </ul>
        </div>
      </div>
      <p class="fine">Payment method icons appear here once a payment gateway is connected. © Drop Step.</p>
    </div>
  </footer>
</template>
