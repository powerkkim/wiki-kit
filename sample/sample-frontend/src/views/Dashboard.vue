<template><div>{{ summary }}</div></template>
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import http from '@/api/http'

const summary = ref({})
onMounted(async () => { summary.value = (await http.get('/api/claims/summary')).data })
</script>
