<script setup>
import { ref } from 'vue';
import { EMAIL_RE } from '../lib/util.js';

const email = ref('');
const invalid = ref(false);
const note = ref('');

function submit() {
  const ok = EMAIL_RE.test(email.value.trim());
  invalid.value = !ok;
  note.value = ok
    ? 'Thanks. This demo form does not send anywhere yet; connect an email service to collect signups.'
    : 'Please enter a valid email address.';
}
</script>

<template>
  <form class="nl" novalidate @submit.prevent="submit">
    <label for="em" style="position: absolute; left: -999px">Email address</label>
    <input
      id="em"
      v-model="email"
      type="email"
      placeholder="you@example.com"
      autocomplete="email"
      aria-describedby="nerr"
      :aria-invalid="invalid"
    />
    <button class="btn" type="submit">Subscribe</button>
    <div id="nerr" role="status">{{ note }}</div>
  </form>
</template>
