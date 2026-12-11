<template><span class="status">{{ params.value }}</span></template>
<script setup lang="ts">
defineProps<{ params: { value: string } }>()
</script>
