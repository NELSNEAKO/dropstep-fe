<script setup>
defineProps({ value: { type: String, required: true } });
</script>

<template>
  <span class="pill" :class="value">{{ value }}</span>
</template>
