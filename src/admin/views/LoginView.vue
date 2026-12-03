<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { adminApi, ensureCsrf } from '../api.js';
import { useSession } from '../session.js';
import { useFormErrors } from '../useFormErrors.js';

const session = useSession();
const router = useRouter();
const email = ref('');
const password = ref('');
const busy = ref(false);
const emailInput = ref(null);
const { fields, alert, alertEl, clear, apply } = useFormErrors();

onMounted(() => emailInput.value?.focus());

async function submit() {
  clear();
  busy.value = true;
  try {
    await ensureCsrf(true);
    const res = await adminApi('/auth/login', { method: 'POST', body: { email: email.value, password: password.value } });
    session.user = res.data.user;
    router.push({ name: 'dashboard' });
  } catch (err) {
    apply(err, (k) => k === 'email' || k === 'password');
    busy.value = false;
  }
}
</script>

<template>
  <div class="login">
    <form class="panel" novalidate @submit.prevent="submit">
      <a class="btn sm ghost" href="/">← Store</a>
      <h1>Admin sign in</h1>
      <p>Manage products, orders and the catalog.</p>
      <div ref="alertEl" class="alert" role="alert">{{ alert }}</div>
      <div class="field">
        <label for="email">Email</label>
        <input id="email" ref="emailInput" v-model="email" name="email" type="email" autocomplete="username" required :aria-invalid="fields.email ? 'true' : undefined" />
        <div class="err">{{ fields.email }}</div>
      </div>
      <div class="field">
        <label for="password">Password</label>
        <input id="password" v-model="password" name="password" type="password" autocomplete="current-password" required :aria-invalid="fields.password ? 'true' : undefined" />
        <div class="err">{{ fields.password }}</div>
      </div>
      <button class="btn p" type="submit" style="width: 100%" :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
    </form>
  </div>
</template>
