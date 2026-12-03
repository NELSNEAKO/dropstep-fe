<script setup>
import { useRoute } from 'vue-router';
import AdminShell from './components/AdminShell.vue';
import AdminToast from './components/AdminToast.vue';

const route = useRoute();
</script>

<template>
  <RouterView v-if="route.meta.public" />
  <AdminShell v-else-if="route.matched.length">
    <!-- key: reload the view when its id changes (e.g. after creating a product) -->
    <RouterView :key="route.path" />
  </AdminShell>
  <AdminToast />
</template>
