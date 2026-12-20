<template><CodeSelect grp="DOC_STATUS"/></template>
<script setup>
import CodeSelect from '@/components/common/CodeSelect.vue'
import { getDocList } from '@/api/doc'
onMounted(() => getDocList({}))
</script>
