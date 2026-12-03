<script setup>
defineProps({ message: { type: String, required: true } });
defineEmits(['retry']);
</script>

<template>
  <div class="panel">
    <div class="alert">{{ message }}</div>
    <button class="btn" @click="$emit('retry')">Try again</button>
  </div>
</template>
