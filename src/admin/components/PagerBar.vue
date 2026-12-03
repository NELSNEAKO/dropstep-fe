<script setup>
defineProps({ page: Number, pages: Number, total: Number });
defineEmits(['go']);
</script>

<template>
  <div class="pager">
    <span>{{ total }} total</span>
    <div class="row">
      <button class="btn sm" :disabled="page <= 1" @click="$emit('go', page - 1)">← Prev</button>
      <span>Page {{ page }} of {{ pages }}</span>
      <button class="btn sm" :disabled="page >= pages" @click="$emit('go', page + 1)">Next →</button>
    </div>
  </div>
</template>
