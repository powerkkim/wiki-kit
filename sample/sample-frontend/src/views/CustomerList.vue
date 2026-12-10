<template>
  <button @click="search">조회</button>
  <button @click="exportAll">엑셀</button>
</template>
<script setup lang="ts">
import { searchCustomers as findCustomers, exportCustomers } from '@/api/customer'
const search = async () => { await findCustomers({}) }
const exportAll = async () => { await exportCustomers() }
</script>
