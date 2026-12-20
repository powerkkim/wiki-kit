<template><button @click="ok">승인</button></template>
<script setup>
import { getDoc, approve as doApprove, rejectDoc } from '@/api/doc'
const load = () => getDoc(route.params.docNo)
const ok = () => doApprove(id)
</script>
