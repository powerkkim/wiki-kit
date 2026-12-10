<template><table><tr v-for="r in rows" :key="r.id"><td>{{ r.id }}</td></tr></table></template>
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import axios from 'axios'

defineProps<{ rows: any[] }>()
const summary = ref({})
onMounted(async () => { summary.value = (await axios.get('/api/claims/summary')).data })
</script>
