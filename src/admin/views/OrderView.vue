<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { adminApi } from '../api.js';
import { capitalize, formatDate } from '../../lib/format.js';
import { useSession } from '../session.js';
import { useFormErrors } from '../useFormErrors.js';
import StatusPill from '../components/StatusPill.vue';
import LoadFailed from '../components/LoadFailed.vue';

const STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const PAYMENTS = ['unpaid', 'paid', 'refunded'];
const session = useSession();
const route = useRoute();

const order = ref(null);
const loadError = ref('');
const saving = ref(false);
const edit = ref({ status: '', paymentStatus: '', note: '' });
const { alert, alertEl, clear, apply } = useFormErrors();

const cancelled = computed(() => order.value?.status === 'cancelled');
const history = computed(() => [...(order.value?.history || [])].reverse());

function show(o) {
  order.value = o;
  edit.value = { status: o.status, paymentStatus: o.paymentStatus, note: '' };
}

async function load() {
  loadError.value = '';
  try {
    show((await adminApi(`/orders/${route.params.id}`)).data);
  } catch (err) {
    if (err.status !== 401) loadError.value = err.message;
  }
}
onMounted(load);

async function save() {
  clear();
  const o = order.value;
  const body = { note: edit.value.note };
  if (!cancelled.value && edit.value.status !== o.status) body.status = edit.value.status;
  if (edit.value.paymentStatus !== o.paymentStatus) body.paymentStatus = edit.value.paymentStatus;
  if (body.status === 'cancelled' && !window.confirm('Cancel this order and return its items to stock?')) return;
  if (!body.status && !body.paymentStatus && !body.note.trim()) return session.toast('Nothing changed');
  saving.value = true;
  try {
    show((await adminApi(`/orders/${o.id}`, { method: 'PATCH', body })).data);
    session.toast('Order updated');
  } catch (err) {
    apply(err, () => false);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <LoadFailed v-if="loadError" :message="loadError" @retry="load" />
  <template v-else-if="!order">
    <div class="top"><h1>Order</h1></div>
    <div class="panel"><p class="sub">Loading…</p></div>
  </template>
  <template v-else>
    <div class="top">
      <div>
        <div class="crumbs"><RouterLink to="/orders">Orders</RouterLink> /</div>
        <h1>{{ order.orderNumber }}</h1>
        <div class="sub">Placed {{ formatDate(order.createdAt) }}</div>
      </div>
      <div class="row"><StatusPill :value="order.status" /><StatusPill :value="order.paymentStatus" /></div>
    </div>
    <div class="form-grid">
      <div>
        <div class="panel">
          <h2>Items</h2>
          <div class="lines">
            <div v-for="i in order.items" :key="`${i.productId}:${i.size}`" class="line">
              <img v-if="i.image" class="thumb" :src="i.image" alt="" />
              <span v-else class="swatch" :style="{ background: i.colorHex }"></span>
              <div>
                <b>{{ i.name }}</b>
                <div class="sub">{{ i.brand }} · US {{ i.size }} · {{ i.qty }} × {{ session.money(i.unitPrice) }}</div>
              </div>
              <b>{{ session.money(i.lineTotal) }}</b>
            </div>
          </div>
          <div class="totals" style="margin-top: 10px">
            <div><span>Subtotal</span><span>{{ session.money(order.subtotal) }}</span></div>
            <div><span>Shipping</span><span>{{ order.shippingFee ? session.money(order.shippingFee) : 'Free' }}</span></div>
            <div class="grand"><span>Total</span><span>{{ session.money(order.total) }}</span></div>
          </div>
        </div>
        <div class="panel">
          <h2>History</h2>
          <ul class="timeline">
            <li v-for="(h, i) in history" :key="i">
              <b style="text-transform: capitalize">{{ h.status }}</b><template v-if="h.note"> — {{ h.note }}</template>
              <div class="sub">{{ formatDate(h.at) }} · {{ h.by }}</div>
            </li>
          </ul>
        </div>
      </div>
      <div>
        <form class="panel" novalidate @submit.prevent="save">
          <h2>Update order</h2>
          <div ref="alertEl" class="alert" role="alert">{{ alert }}</div>
          <p v-if="cancelled" class="sub">This order was cancelled and its stock returned. Cancelled orders cannot be reopened.</p>
          <div v-else class="field">
            <label for="o-status">Order status</label>
            <select id="o-status" v-model="edit.status" name="status">
              <option v-for="s in STATUSES" :key="s" :value="s">{{ capitalize(s) }}</option>
            </select>
            <div class="hint">Cancelling returns the items to stock.</div>
          </div>
          <div class="field">
            <label for="o-pay">Payment</label>
            <select id="o-pay" v-model="edit.paymentStatus" name="paymentStatus">
              <option v-for="s in PAYMENTS" :key="s" :value="s">{{ capitalize(s) }}</option>
            </select>
            <div class="hint">{{ order.paymentMethod === 'cod' ? 'Cash on delivery: mark paid once the courier collects.' : '' }}</div>
          </div>
          <div class="field">
            <label for="o-note">Note <span class="sub">(internal, e.g. tracking number)</span></label>
            <textarea id="o-note" v-model="edit.note" name="note" maxlength="500" style="min-height: 70px"></textarea>
          </div>
          <button class="btn p" type="submit" style="width: 100%" :disabled="saving">Save</button>
        </form>
        <div class="panel">
          <h2>Customer</h2>
          <dl class="kv">
            <dt>Name</dt>
            <dd>{{ order.customer.name }}</dd>
            <dt>Email</dt>
            <dd><a :href="`mailto:${order.customer.email}`">{{ order.customer.email }}</a></dd>
            <dt>Phone</dt>
            <dd><a :href="`tel:${order.customer.phone}`">{{ order.customer.phone }}</a></dd>
          </dl>
        </div>
        <div class="panel">
          <h2>Ship to</h2>
          <p style="margin: 0">
            {{ order.shipping.line1 }}<template v-if="order.shipping.line2"><br />{{ order.shipping.line2 }}</template><br />
            {{ order.shipping.city }}<template v-if="order.shipping.region">, {{ order.shipping.region }}</template>
            {{ order.shipping.postalCode }}<br />{{ order.shipping.country }}
          </p>
          <p v-if="order.shipping.notes" class="sub" style="margin: 10px 0 0"><b>Customer note:</b> {{ order.shipping.notes }}</p>
        </div>
      </div>
    </div>
  </template>
</template>
