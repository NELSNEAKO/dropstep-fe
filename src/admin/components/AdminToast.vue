<script setup>
import { useSession } from '../session.js';
const session = useSession();
</script>

<template>
  <div id="toast" :class="{ on: session.toastOn, bad: session.toastBad }" role="status" aria-live="polite">{{ session.toastText }}</div>
</template>
