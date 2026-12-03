<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { adminApi } from '../api.js';
import { slugify } from '../../lib/format.js';
import { useSession } from '../session.js';
import { useFormErrors } from '../useFormErrors.js';
import LoadFailed from '../components/LoadFailed.vue';

// Brands and categories share this screen.
const props = defineProps({ kind: { type: String, required: true } });
const session = useSession();
const isCat = computed(() => props.kind === 'categories');
const title = computed(() => (isCat.value ? 'Categories' : 'Brands'));
const noun = computed(() => (isCat.value ? 'category' : 'brand'));

const rows = ref(null);
const loadError = ref('');
const add = reactive({ name: '', slug: '', sortOrder: '' });
const addErrors = useFormErrors();
const rowErrors = reactive({}); // id -> { name, slug }

async function load() {
  loadError.value = '';
  try {
    rows.value = (await adminApi(`/${props.kind}`)).data.map((r) => ({ ...r }));
  } catch (err) {
    if (err.status !== 401) loadError.value = err.message;
  }
}
onMounted(load);

async function create() {
  addErrors.clear();
  const body = { name: add.name };
  if (add.slug.trim()) body.slug = add.slug.trim();
  if (isCat.value && add.sortOrder !== '') body.sortOrder = Number(add.sortOrder);
  try {
    await adminApi(`/${props.kind}`, { method: 'POST', body });
    session.invalidateLookups();
    session.toast(`${isCat.value ? 'Category' : 'Brand'} added`);
    Object.assign(add, { name: '', slug: '', sortOrder: '' });
    load();
  } catch (err) {
    addErrors.apply(err, (k) => k === 'name' || k === 'slug');
  }
}

async function saveRow(r) {
  rowErrors[r.id] = {};
  const body = { name: r.name, slug: r.slug.trim() || undefined };
  if (isCat.value) body.sortOrder = Number(r.sortOrder) || 0;
  try {
    await adminApi(`/${props.kind}/${r.id}`, { method: 'PATCH', body });
    session.invalidateLookups();
    session.toast('Saved');
  } catch (err) {
    rowErrors[r.id] = { ...err.fields };
    if (!Object.keys(err.fields).length) session.toast(err.message, true);
  }
}

async function deleteRow(r) {
  if (!window.confirm(`Delete "${r.name}"?`)) return;
  try {
    await adminApi(`/${props.kind}/${r.id}`, { method: 'DELETE' });
    session.invalidateLookups();
    session.toast('Deleted');
    load();
  } catch (err) {
    session.toast(err.message, true);
  }
}
</script>

<template>
  <div class="top"><h1>{{ title }}</h1></div>
  <div class="panel">
    <h2>Add a {{ noun }}</h2>
    <form class="row" novalidate style="align-items: flex-start" @submit.prevent="create">
      <div class="grow">
        <input v-model="add.name" type="text" name="name" placeholder="Name" maxlength="80" aria-label="Name" required :aria-invalid="addErrors.fields.name ? 'true' : undefined" />
        <div class="err">{{ addErrors.fields.name }}</div>
      </div>
      <div class="grow">
        <input v-model="add.slug" type="text" name="slug" :placeholder="slugify(add.name) || 'Slug (auto from name)'" maxlength="80" aria-label="Slug" :aria-invalid="addErrors.fields.slug ? 'true' : undefined" />
        <div class="err">{{ addErrors.fields.slug }}</div>
      </div>
      <div v-if="isCat" style="width: 110px">
        <input v-model="add.sortOrder" type="number" name="sortOrder" placeholder="Order" min="0" max="9999" aria-label="Sort order" />
      </div>
      <button class="btn p" type="submit">Add</button>
    </form>
    <div v-if="addErrors.alert.value && !Object.keys(addErrors.fields).length" class="alert">{{ addErrors.alert.value }}</div>
    <p v-if="isCat" class="hint">
      Slug is used in store links, e.g. <code>men</code>, <code>women</code>, <code>running</code>. The storefront menu links Men and
      Women to the <code>men</code> and <code>women</code> slugs.
    </p>
  </div>

  <LoadFailed v-if="loadError" :message="loadError" @retry="load" />
  <div v-else class="panel">
    <p v-if="!rows" class="sub">Loading…</p>
    <p v-else-if="!rows.length" class="empty">No {{ kind }} yet.</p>
    <div v-else class="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Slug</th>
            <th v-if="isCat">Order</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td>
              <input v-model="r.name" type="text" maxlength="80" aria-label="Name" />
              <div class="err">{{ rowErrors[r.id]?.name }}</div>
            </td>
            <td>
              <input v-model="r.slug" type="text" maxlength="80" aria-label="Slug" />
              <div class="err">{{ rowErrors[r.id]?.slug }}</div>
            </td>
            <td v-if="isCat" style="width: 110px"><input v-model="r.sortOrder" type="number" min="0" max="9999" aria-label="Sort order" /></td>
            <td class="num" style="white-space: nowrap">
              <button class="btn sm" @click="saveRow(r)">Save</button>
              {{ ' ' }}<button class="btn sm danger" @click="deleteRow(r)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
