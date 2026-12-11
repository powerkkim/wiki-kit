<template><form><input v-model="keyword" /><button @click.prevent="$emit('search', keyword)">조회</button></form></template>
<script setup lang="ts">
import { ref } from "vue";
const keyword = ref("");
</script>
