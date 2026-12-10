<template>
  <div>
    <button @click="search">조회</button>
    <claim-grid :rows="rows" />
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { fetchCodes } from '@/api/common'
import { useClaim } from '../composables/useClaim'
import ClaimGrid from '../components/ClaimGrid.vue'

const { rows, load, remove } = useClaim()
const codes = ref([])
const search = () => load({})
onMounted(async () => { codes.value = (await fetchCodes('CLAIM_TYPE')).data })
</script>
