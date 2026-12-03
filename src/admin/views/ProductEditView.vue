<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminApi, qs } from '../api.js';
import { capitalize, formatDate, slugify } from '../../lib/format.js';
import { useSession } from '../session.js';
import { useFormErrors } from '../useFormErrors.js';
import LoadFailed from '../components/LoadFailed.vue';

const SIZES = Array.from({ length: 25 }, (_, i) => String(3 + i * 0.5));
const RUN = ['7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const session = useSession();
const route = useRoute();
const router = useRouter();
const isNew = route.params.id === 'new';

const loaded = ref(false);
const loadError = ref('');
const product = ref(null); // last saved version from the server
const saving = ref(false);
const uploading = ref(false);
const dragOver = ref(false);
const slugTouched = ref(!isNew);
const slugHint = ref('Lowercase letters, numbers and hyphens. Used in the product link.');
const { fields: errors, alert, alertEl, clear: clearErrors, apply: applyErrors } = useFormErrors();

const form = reactive({
  name: '',
  slug: '',
  description: '',
  price: '',
  salePrice: '',
  brandId: '',
  categoryIds: [],
  colorHex: '#111111',
  colorName: '',
  status: 'draft',
  isBestSeller: false,
  isNewArrival: false,
  metaTitle: '',
  metaDescription: '',
  sizes: ['7', '8', '9', '10', '11'].map((size) => ({ size, stock: 0 })),
  images: []
});

const fileInput = ref(null);
const totalStock = computed(() => form.sizes.reduce((n, s) => n + (Number(s.stock) || 0), 0));
const orderedImages = computed(() => [...form.images].sort((a, b) => a.sortOrder - b.sortOrder));
const known = (k) =>
  ['name', 'slug', 'description', 'price', 'salePrice', 'brandId', 'categoryIds', 'colorHex', 'colorName', 'sizes', 'images', 'metaTitle', 'metaDescription'].includes(k) ||
  /^sizes\.\d+\.(size|stock)$/.test(k);

function fill(p) {
  product.value = p;
  Object.assign(form, {
    name: p.name,
    slug: p.slug,
    description: p.description,
    price: p.price,
    salePrice: p.salePrice ?? '',
    brandId: p.brand?.id || '',
    categoryIds: p.categories.map((c) => c.id),
    colorHex: p.colorHex,
    colorName: p.colorName,
    status: p.status,
    isBestSeller: p.isBestSeller,
    isNewArrival: p.isNewArrival,
    metaTitle: p.metaTitle,
    metaDescription: p.metaDescription,
    sizes: p.sizes.map((s) => ({ ...s })),
    images: p.images.map((i) => ({ ...i }))
  });
}

async function load() {
  loadError.value = '';
  try {
    await session.loadLookups();
    if (!isNew) fill((await adminApi(`/products/${route.params.id}`)).data);
  } catch (err) {
    if (err.status !== 401) loadError.value = err.message;
    return;
  }
  loaded.value = true;
  await nextTick();
  session.dirty = false;
}

onMounted(load);
onBeforeUnmount(() => (session.dirty = false));

// Any edit after loading marks the form as unsaved.
watch(
  form,
  () => {
    if (loaded.value) session.dirty = true;
  },
  { deep: true }
);

// Slug: follows the name until edited by hand, and is checked against other products.
let slugTimer;
function checkSlug() {
  clearTimeout(slugTimer);
  slugTimer = setTimeout(async () => {
    const slug = form.slug.trim();
    if (!SLUG_RE.test(slug)) {
      slugHint.value = 'Use lowercase letters, numbers and single hyphens.';
      return;
    }
    try {
      const res = await adminApi(`/products/slug-check${qs({ slug, exclude: isNew ? '' : product.value.id })}`);
      slugHint.value = res.data.available ? `✓ Available: /p/${slug}` : '✕ Another product already uses this slug.';
    } catch {
      /* ignore */
    }
  }, 400);
}
function onName() {
  if (!slugTouched.value) {
    form.slug = slugify(form.name);
    checkSlug();
  }
}
function onSlug() {
  slugTouched.value = true;
  checkSlug();
}

// Color: picker and hex box stay in sync.
const pickerHex = computed({
  get: () => (/^#[0-9a-fA-F]{6}$/.test(form.colorHex) ? form.colorHex.toLowerCase() : '#111111'),
  set: (v) => (form.colorHex = v)
});

// Sizes
const usedSizes = computed(() => new Set(form.sizes.map((s) => s.size)));
function addSize() {
  const last = form.sizes.length ? Number(form.sizes[form.sizes.length - 1].size) : 6.5;
  const next = SIZES.find((v) => Number(v) > last && !usedSizes.value.has(v)) || SIZES.find((v) => !usedSizes.value.has(v));
  if (!next) return session.toast('All sizes are already listed', true);
  form.sizes.push({ size: next, stock: 0 });
}
function fillRun() {
  for (const v of RUN) if (!usedSizes.value.has(v)) form.sizes.push({ size: v, stock: 0 });
  form.sizes.sort((a, b) => Number(a.size) - Number(b.size));
}

// Images
function moveImage(i, delta) {
  const list = orderedImages.value;
  const j = i + delta;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((img, k) => (img.sortOrder = k));
}
function setPrimary(id) {
  form.images.forEach((img) => (img.isPrimary = img.id === id));
}
// Keep local alt-text edits for images that still exist after a server round-trip.
// Uploads and deletes are saved right away, so they don't count as unsaved changes.
async function mergeImages(fromServer) {
  const wasDirty = session.dirty;
  const local = new Map(form.images.map((i) => [i.id, i]));
  form.images = fromServer.map((img) => ({ ...img, alt: local.get(img.id)?.alt ?? img.alt }));
  await nextTick();
  session.dirty = wasDirty;
}

async function upload(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  if (form.images.length + files.length > 8) return session.toast('A product can have up to 8 photos', true);
  const tooBig = files.find((f) => f.size > 5 * 1024 * 1024);
  if (tooBig) return session.toast(`${tooBig.name} is larger than 5 MB`, true);
  const fd = new FormData();
  files.forEach((f) => fd.append('images', f));
  uploading.value = true;
  try {
    const res = await adminApi(`/products/${product.value.id}/images`, { method: 'POST', form: fd });
    mergeImages(res.data.images);
    session.toast(`${files.length} photo(s) uploaded`);
  } catch (err) {
    applyErrors(err, known);
  } finally {
    uploading.value = false;
    if (fileInput.value) fileInput.value.value = '';
  }
}

function onDrop(e) {
  dragOver.value = false;
  upload(e.dataTransfer.files);
}

async function deleteImage(id) {
  if (!window.confirm('Delete this photo? This cannot be undone.')) return;
  try {
    const res = await adminApi(`/products/${product.value.id}/images/${id}`, { method: 'DELETE' });
    mergeImages(res.data.images);
    session.toast('Photo deleted');
  } catch (err) {
    session.toast(err.message, true);
  }
}

async function deleteProduct() {
  if (!window.confirm(`Delete "${product.value.name}" and all its photos permanently? This cannot be undone.`)) return;
  try {
    await adminApi(`/products/${product.value.id}`, { method: 'DELETE' });
    session.dirty = false;
    session.toast('Product deleted');
    router.push('/products');
  } catch (err) {
    session.toast(err.message, true);
  }
}

async function save() {
  clearErrors();
  const body = {
    name: form.name,
    slug: form.slug.trim(),
    brandId: form.brandId,
    categoryIds: form.categoryIds,
    description: form.description,
    price: form.price === '' ? undefined : Number(form.price),
    salePrice: form.salePrice === '' || form.salePrice == null ? null : Number(form.salePrice),
    colorName: form.colorName,
    colorHex: form.colorHex.trim(),
    sizes: form.sizes.map((s) => ({ size: s.size, stock: Number(s.stock) || 0 })),
    status: form.status,
    isBestSeller: form.isBestSeller,
    isNewArrival: form.isNewArrival,
    metaTitle: form.metaTitle,
    metaDescription: form.metaDescription
  };
  if (!isNew) {
    body.images = orderedImages.value.map((img, i) => ({ id: img.id, alt: img.alt, sortOrder: i, isPrimary: !!img.isPrimary }));
    if (body.images.length && !body.images.some((i) => i.isPrimary)) body.images[0].isPrimary = true;
  }
  saving.value = true;
  try {
    const res = isNew
      ? await adminApi('/products', { method: 'POST', body })
      : await adminApi(`/products/${product.value.id}`, { method: 'PATCH', body });
    session.dirty = false;
    session.invalidateLookups();
    if (isNew) {
      session.toast('Product created. You can add photos now.');
      router.replace(`/products/${res.data.id}`);
    } else {
      session.toast('Saved');
      loaded.value = false;
      fill(res.data);
      await nextTick();
      loaded.value = true;
      session.dirty = false;
    }
  } catch (err) {
    applyErrors(err, known);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <LoadFailed v-if="loadError" :message="loadError" @retry="load" />
  <template v-else-if="!loaded">
    <div class="top"><h1>{{ isNew ? 'New product' : 'Edit product' }}</h1></div>
    <div class="panel"><p class="sub">Loading…</p></div>
  </template>
  <template v-else-if="isNew && !session.brands.length">
    <div class="top"><h1>New product</h1></div>
    <div class="panel">
      <p>Add at least one brand before creating products.</p>
      <RouterLink class="btn p" to="/brands">Add a brand</RouterLink>
    </div>
  </template>

  <form v-else novalidate @submit.prevent="save">
    <div class="top">
      <div>
        <div class="crumbs"><RouterLink to="/products">Products</RouterLink> /</div>
        <h1>{{ isNew ? 'New product' : product.name }}</h1>
      </div>
      <div class="row">
        <a v-if="!isNew && product.status === 'published'" class="btn" :href="`/p/${product.slug}`" target="_blank" rel="noopener">View on store ↗</a>
        <button v-if="!isNew" type="button" class="btn danger" @click="deleteProduct">Delete</button>
        <button class="btn p" type="submit" :disabled="saving">{{ isNew ? 'Create product' : 'Save changes' }}</button>
      </div>
    </div>
    <div ref="alertEl" class="alert" role="alert">{{ alert }}</div>

    <div class="form-grid">
      <div>
        <div class="panel">
          <div class="field">
            <label for="f-name">Name</label>
            <input id="f-name" v-model="form.name" name="name" type="text" maxlength="120" required :aria-invalid="errors.name ? 'true' : undefined" @input="onName" />
            <div class="err">{{ errors.name }}</div>
          </div>
          <div class="field">
            <label for="f-slug">URL slug</label>
            <input id="f-slug" v-model="form.slug" name="slug" type="text" maxlength="80" required :aria-invalid="errors.slug ? 'true' : undefined" @input="onSlug" />
            <div class="hint">{{ slugHint }}</div>
            <div class="err">{{ errors.slug }}</div>
          </div>
          <div class="field">
            <label for="f-desc">Description</label>
            <textarea id="f-desc" v-model="form.description" name="description" maxlength="5000"></textarea>
            <div class="err">{{ errors.description }}</div>
          </div>
        </div>

        <div class="panel">
          <h2>Pricing</h2>
          <div class="row">
            <div class="field grow">
              <label for="f-price">Price</label>
              <input id="f-price" v-model="form.price" name="price" type="number" min="0.01" step="0.01" inputmode="decimal" required :aria-invalid="errors.price ? 'true' : undefined" />
              <div class="err">{{ errors.price }}</div>
            </div>
            <div class="field grow">
              <label for="f-sale">Sale price <span class="sub">(optional)</span></label>
              <input id="f-sale" v-model="form.salePrice" name="salePrice" type="number" min="0" step="0.01" inputmode="decimal" :aria-invalid="errors.salePrice ? 'true' : undefined" />
              <div class="hint">Leave empty for no sale. Must be lower than the price.</div>
              <div class="err">{{ errors.salePrice }}</div>
            </div>
          </div>
        </div>

        <div class="panel">
          <h2>Sizes and stock</h2>
          <div class="sizes">
            <template v-if="form.sizes.length">
              <div class="sizerow sub"><span>US size</span><span>Stock</span><span></span></div>
              <template v-for="(s, i) in form.sizes" :key="i">
                <div class="sizerow">
                  <select v-model="s.size" :name="`sizes.${i}.size`" aria-label="Size">
                    <option v-for="v in SIZES" :key="v" :value="v" :disabled="usedSizes.has(v) && v !== s.size">US {{ v }}</option>
                  </select>
                  <input v-model.number="s.stock" type="number" min="0" max="9999" step="1" :name="`sizes.${i}.stock`" :aria-label="`Stock for US ${s.size}`" />
                  <button type="button" class="btn sm ghost" :aria-label="`Remove US ${s.size}`" @click="form.sizes.splice(i, 1)">✕</button>
                </div>
                <div class="err">{{ errors[`sizes.${i}.size`] }}</div>
                <div class="err">{{ errors[`sizes.${i}.stock`] }}</div>
              </template>
            </template>
            <p v-else class="sub">No sizes yet. Add at least one.</p>
          </div>
          <div class="err">{{ errors.sizes }}</div>
          <div class="row" style="margin-top: 10px">
            <button type="button" class="btn sm" @click="addSize">+ Add size</button>
            <button type="button" class="btn sm ghost" @click="fillRun">Fill US 7–12</button>
            <span class="sub">Total stock: {{ totalStock }}</span>
          </div>
        </div>

        <div class="panel">
          <h2>Images</h2>
          <p v-if="isNew" class="sub">Create the product first, then you can upload photos.</p>
          <template v-else>
            <div class="images">
              <div v-for="(img, i) in orderedImages" :key="img.id" class="imgrow">
                <img :src="img.thumbUrl" alt="" />
                <div>
                  <input v-model="img.alt" type="text" maxlength="200" placeholder="Alt text (describe the photo)" :aria-label="`Alt text for image ${i + 1}`" />
                  <label class="check" style="margin-top: 6px">
                    <input type="radio" name="primary" :checked="img.isPrimary" @change="setPrimary(img.id)" /> Main photo
                  </label>
                </div>
                <div class="tools">
                  <button type="button" class="btn sm ghost" :disabled="i === 0" aria-label="Move up" @click="moveImage(i, -1)">↑</button>
                  <button type="button" class="btn sm ghost" :disabled="i === orderedImages.length - 1" aria-label="Move down" @click="moveImage(i, 1)">↓</button>
                  <button type="button" class="btn sm danger" aria-label="Delete image" @click="deleteImage(img.id)">Delete</button>
                </div>
              </div>
              <p v-if="!form.images.length" class="sub">No photos yet. The store shows a colored illustration until you add one.</p>
            </div>
            <div class="err">{{ errors.images }}</div>
            <label
              class="drop"
              :class="{ over: dragOver }"
              style="margin-top: 10px; cursor: pointer"
              @dragenter.prevent="dragOver = true"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDrop"
            >
              <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" multiple class="sr" @change="upload($event.target.files)" />
              <b>{{ uploading ? 'Uploading…' : 'Click to upload' }}</b> or drag photos here<br />
              <span class="hint">JPG, PNG or WebP, up to 5 MB each, max 8 per product. Converted to WebP automatically.</span>
            </label>
          </template>
        </div>

        <div class="panel">
          <h2>Search engine listing</h2>
          <div class="field">
            <label for="f-mt">Meta title <span class="counter">{{ form.metaTitle.length }}/70</span></label>
            <input id="f-mt" v-model="form.metaTitle" name="metaTitle" type="text" maxlength="70" />
            <div class="err">{{ errors.metaTitle }}</div>
          </div>
          <div class="field">
            <label for="f-md">Meta description <span class="counter">{{ form.metaDescription.length }}/320</span></label>
            <textarea id="f-md" v-model="form.metaDescription" name="metaDescription" maxlength="320" style="min-height: 80px"></textarea>
            <div class="err">{{ errors.metaDescription }}</div>
          </div>
        </div>
      </div>

      <div>
        <div class="panel">
          <h2>Status</h2>
          <select v-model="form.status" name="status" aria-label="Status">
            <option v-for="s in ['draft', 'published', 'archived']" :key="s" :value="s">{{ capitalize(s) }}</option>
          </select>
          <div class="hint">Only published products appear in the store.</div>
          <div style="margin-top: 14px; display: grid; gap: 8px">
            <label class="check"><input v-model="form.isBestSeller" type="checkbox" name="isBestSeller" /> Best seller</label>
            <label class="check"><input v-model="form.isNewArrival" type="checkbox" name="isNewArrival" /> New arrival</label>
          </div>
        </div>
        <div class="panel">
          <h2>Organization</h2>
          <div class="field">
            <label for="f-brand">Brand</label>
            <select id="f-brand" v-model="form.brandId" name="brandId" required :aria-invalid="errors.brandId ? 'true' : undefined">
              <option value="">Choose a brand</option>
              <option v-for="b in session.brands" :key="b.id" :value="b.id">{{ b.name }}</option>
            </select>
            <div class="err">{{ errors.brandId }}</div>
          </div>
          <div class="label">Categories</div>
          <div class="checks">
            <label v-for="c in session.categories" :key="c.id" class="check">
              <input v-model="form.categoryIds" type="checkbox" name="cat" :value="c.id" /> {{ c.name }}
            </label>
            <span v-if="!session.categories.length" class="sub">No categories yet. <RouterLink to="/categories">Add some</RouterLink>.</span>
          </div>
          <div class="err">{{ errors.categoryIds }}</div>
        </div>
        <div class="panel">
          <h2>Color</h2>
          <div class="row">
            <input v-model="pickerHex" type="color" aria-label="Pick color" />
            <input v-model="form.colorHex" type="text" name="colorHex" maxlength="7" style="width: 110px" aria-label="Hex color" />
          </div>
          <div class="err">{{ errors.colorHex }}</div>
          <div class="field" style="margin-top: 10px">
            <label for="f-cname">Color name</label>
            <input id="f-cname" v-model="form.colorName" name="colorName" type="text" maxlength="40" placeholder="e.g. Cobalt" />
            <div class="err">{{ errors.colorName }}</div>
          </div>
          <div class="hint">Used for the placeholder illustration when a product has no photo.</div>
        </div>
        <p v-if="!isNew" class="sub">Created {{ formatDate(product.createdAt) }}<br />Updated {{ formatDate(product.updatedAt) }}</p>
      </div>
    </div>
  </form>
</template>
