<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { api } from '../lib/api.js';
import { EMAIL_RE, cents, storage } from '../lib/util.js';
import { useModal } from '../lib/useModal.js';
import { useShopStore } from '../stores/shop.js';
import { useCartStore } from '../stores/cart.js';

const shop = useShopStore();
const cart = useCartStore();
const dialog = ref(null);

// step: checking | problem | form | done
const step = ref('checking');
const problem = ref({ title: '', text: '' });
const note = ref('');
const placing = ref(false);
const order = ref(null);
const errors = reactive({});
const remember = ref(false);
const paymentMethod = ref('cod');

const FIELDS = ['name', 'email', 'phone', 'line1', 'line2', 'city', 'region', 'postalCode', 'country'];
const form = reactive({ ...Object.fromEntries(FIELDS.map((k) => [k, ''])), notes: '' });

const RULES = {
  name: (v) => !!v || 'Enter your full name',
  email: (v) => EMAIL_RE.test(v) || 'Enter a valid email',
  phone: (v) => /^[0-9+()\-.\s]{6,30}$/.test(v) || 'Enter a valid phone number',
  line1: (v) => !!v || 'Enter your street address',
  city: (v) => !!v || 'Enter your city',
  country: (v) => !!v || 'Enter your country'
};

const contactFields = [
  { name: 'name', label: 'Full name', auto: 'name', max: 100, full: true },
  { name: 'email', label: 'Email', type: 'email', auto: 'email' },
  { name: 'phone', label: 'Phone', type: 'tel', auto: 'tel', max: 30, inputmode: 'tel' }
];
const addressFields = [
  { name: 'line1', label: 'Street address', auto: 'address-line1', full: true },
  { name: 'line2', label: 'Apartment, suite, etc.', auto: 'address-line2', optional: true, full: true },
  { name: 'city', label: 'City', auto: 'address-level2', max: 100 },
  { name: 'region', label: 'State / province', auto: 'address-level1', optional: true, max: 100 },
  { name: 'postalCode', label: 'Postal code', auto: 'postal-code', optional: true, max: 20 },
  { name: 'country', label: 'Country', auto: 'country-name', max: 60 }
];

const { onNativeClose, onBackdrop } = useModal(dialog, () => cart.checkoutOpen, close);

function close() {
  cart.checkoutOpen = false;
}

const lineTotal = (l) => (cents(l.price) * l.qty) / 100;
const total = computed(() => (cents(cart.subtotal) + cents(cart.shipping)) / 100);

function clearError(name) {
  delete errors[name];
}

function clearErrors() {
  for (const k of Object.keys(errors)) delete errors[k];
}

async function focusFirst(name) {
  await nextTick();
  dialog.value?.querySelector(`#ck-${name}`)?.focus();
}

async function start() {
  step.value = 'checking';
  order.value = null;
  note.value = '';
  clearErrors();
  try {
    note.value = await cart.sync();
  } catch (e) {
    problem.value = { title: 'Checkout', text: e.message, button: 'Close' };
    step.value = 'problem';
    return;
  }
  if (!cart.lines.length) {
    problem.value = { title: 'Your cart is empty', text: note.value, button: 'Keep shopping' };
    step.value = 'problem';
    return;
  }
  const saved = storage.get('ds-customer', {});
  for (const k of FIELDS) form[k] = saved[k] || '';
  form.notes = '';
  remember.value = !!saved.name;
  paymentMethod.value = shop.config.paymentMethods[0]?.id || 'cod';
  cart.orderKey();
  step.value = 'form';
  focusFirst('name');
}

watch(
  () => cart.checkoutOpen,
  (open) => {
    if (open) start();
  }
);

async function placeOrder() {
  clearErrors();
  const v = (k) => form[k].trim();
  for (const [name, rule] of Object.entries(RULES)) {
    const ok = rule(v(name));
    if (ok !== true) errors[name] = ok;
  }
  if (Object.keys(errors).length) {
    note.value = 'Please check the highlighted fields.';
    return focusFirst(Object.keys(errors)[0]);
  }
  const details = Object.fromEntries(FIELDS.map((k) => [k, v(k)]));
  if (remember.value) storage.set('ds-customer', details);
  else storage.remove('ds-customer');

  const payload = {
    customer: { name: details.name, email: details.email, phone: details.phone },
    shipping: {
      line1: details.line1,
      line2: details.line2,
      city: details.city,
      region: details.region,
      postalCode: details.postalCode,
      country: details.country,
      notes: form.notes.trim()
    },
    items: cart.lines.map((l) => ({ productId: l.id, size: l.size, qty: l.qty })),
    paymentMethod: paymentMethod.value,
    idempotencyKey: cart.orderKey(),
    expectedTotal: total.value
  };

  placing.value = true;
  note.value = '';
  try {
    const { data } = await api('/checkout', { body: payload });
    order.value = data;
    cart.clear();
    cart.message = '';
    step.value = 'done';
    shop.catalogVersion += 1; // stock changed: refresh product lists
  } catch (err) {
    if (err.status === 409) {
      // Cart or prices changed. Use a fresh key so the corrected order isn't treated as a replay.
      cart.orderKey(true);
      let synced = '';
      try {
        synced = await cart.sync();
      } catch {
        /* keep the original message */
      }
      note.value = `${err.message} ${synced}`.trim();
    } else if (err.status === 400 && err.info.fields) {
      for (const [k, msg] of Object.entries(err.info.fields)) errors[k.split('.').pop()] = msg;
      note.value = 'Please check the highlighted fields.';
      focusFirst(Object.keys(errors)[0]);
    } else {
      note.value = err.message;
    }
  } finally {
    placing.value = false;
  }
}
</script>

<template>
  <dialog id="ck" ref="dialog" aria-labelledby="ck-title" @close="onNativeClose" @click="onBackdrop">
    <button class="ico x" aria-label="Close checkout" @click="close">✕</button>
    <div id="ck-body">
      <p v-if="step === 'checking'" class="loading">Checking your cart…</p>

      <div v-else-if="step === 'problem'" class="pd-error">
        <h2 id="ck-title">{{ problem.title }}</h2>
        <p>{{ problem.text }}</p>
        <button class="btn p" @click="close">{{ problem.button }}</button>
      </div>

      <form v-else-if="step === 'form'" class="ck" novalidate @submit.prevent="placeOrder">
        <h2 id="ck-title">Checkout</h2>
        <p class="formmsg" role="alert">{{ note }}</p>
        <div class="ckgrid">
          <div>
            <fieldset>
              <legend>Contact</legend>
              <div class="fgrid">
                <div v-for="f in contactFields" :key="f.name" class="fld" :class="{ full: f.full }">
                  <label :for="`ck-${f.name}`">{{ f.label }}</label>
                  <input
                    :id="`ck-${f.name}`"
                    v-model="form[f.name]"
                    :name="f.name"
                    :type="f.type || 'text'"
                    :autocomplete="f.auto"
                    :inputmode="f.inputmode"
                    :maxlength="f.max || 200"
                    required
                    :aria-invalid="errors[f.name] ? 'true' : undefined"
                    :aria-describedby="`e-${f.name}`"
                    @input="clearError(f.name)"
                  />
                  <div :id="`e-${f.name}`" class="ferr">{{ errors[f.name] }}</div>
                </div>
              </div>
            </fieldset>
            <fieldset>
              <legend>Shipping address</legend>
              <div class="fgrid">
                <div v-for="f in addressFields" :key="f.name" class="fld" :class="{ full: f.full }">
                  <label :for="`ck-${f.name}`">{{ f.label }} <small v-if="f.optional">(optional)</small></label>
                  <input
                    :id="`ck-${f.name}`"
                    v-model="form[f.name]"
                    :name="f.name"
                    type="text"
                    :autocomplete="f.auto"
                    :maxlength="f.max || 200"
                    :required="!f.optional"
                    :aria-invalid="errors[f.name] ? 'true' : undefined"
                    :aria-describedby="`e-${f.name}`"
                    @input="clearError(f.name)"
                  />
                  <div :id="`e-${f.name}`" class="ferr">{{ errors[f.name] }}</div>
                </div>
                <div class="fld full">
                  <label for="ck-notes">Delivery notes <small>(optional)</small></label>
                  <textarea id="ck-notes" v-model="form.notes" name="notes" maxlength="500" rows="2"></textarea>
                </div>
              </div>
            </fieldset>
            <fieldset>
              <legend>Payment</legend>
              <label v-for="m in shop.config.paymentMethods" :key="m.id" class="pay">
                <input v-model="paymentMethod" type="radio" name="paymentMethod" :value="m.id" />
                <span>
                  <b>{{ m.label }}</b><br />
                  <small>Pay in cash when your order arrives. We will contact you to confirm before shipping.</small>
                </span>
              </label>
            </fieldset>
          </div>
          <aside>
            <h3>Order summary</h3>
            <div class="sum">
              <div v-for="l in cart.lines" :key="`${l.id}:${l.size}`" class="sl">
                <span>{{ l.qty }} × {{ l.name }} <small>US {{ l.size }}</small></span><span>{{ shop.money(lineTotal(l)) }}</span>
              </div>
              <div class="sl"><span>Subtotal</span><span>{{ shop.money(cart.subtotal) }}</span></div>
              <div class="sl"><span>Shipping</span><span>{{ cart.shipping ? shop.money(cart.shipping) : 'Free' }}</span></div>
              <div class="sl tot"><span>Total</span><span>{{ shop.money(total) }}</span></div>
            </div>
            <label class="keep"><input v-model="remember" type="checkbox" name="remember" /> Remember my details on this device</label>
            <button class="btn p" type="submit" :disabled="placing || !cart.lines.length">
              {{ placing ? 'Placing order…' : 'Place order' }}
            </button>
            <p class="fine">By placing your order you agree to our Terms and Conditions.</p>
          </aside>
        </div>
      </form>

      <div v-else-if="step === 'done' && order" class="done">
        <div class="check" aria-hidden="true">✓</div>
        <h2 id="ck-title">Thank you, {{ order.customer.name.split(' ')[0] }}!</h2>
        <p>
          Your order <b>{{ order.orderNumber }}</b> has been placed. We will contact you at <b>{{ order.customer.phone }}</b> or
          <b>{{ order.customer.email }}</b> to confirm before shipping.
        </p>
        <div class="sum">
          <div v-for="i in order.items" :key="`${i.productId}:${i.size}`" class="sl">
            <span>{{ i.qty }} × {{ i.name }} <small>US {{ i.size }}</small></span><span>{{ shop.money(i.lineTotal) }}</span>
          </div>
          <div class="sl"><span>Shipping</span><span>{{ order.shippingFee ? shop.money(order.shippingFee) : 'Free' }}</span></div>
          <div class="sl tot"><span>Total to pay on delivery</span><span>{{ shop.money(order.total) }}</span></div>
        </div>
        <p class="addr">
          <b>Shipping to</b><br />
          {{ order.shipping.line1 }}<template v-if="order.shipping.line2">, {{ order.shipping.line2 }}</template><br />
          {{ order.shipping.city }}<template v-if="order.shipping.region">, {{ order.shipping.region }}</template>
          {{ order.shipping.postalCode }}<br />
          {{ order.shipping.country }}
        </p>
        <p class="fine">Keep your order number for reference.</p>
        <button class="btn p" @click="close">Continue shopping</button>
      </div>
    </div>
  </dialog>
</template>
