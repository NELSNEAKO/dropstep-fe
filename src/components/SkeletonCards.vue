<script setup>
defineProps({ count: { type: Number, default: 4 } });
</script>

<template>
  <div v-for="n in count" :key="n" class="card sk" aria-hidden="true">
    <div class="art"></div>
    <div class="meta"><i></i><i></i></div>
  </div>
</template>
