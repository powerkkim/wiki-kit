<template><button @click="save">저장</button></template>
<script setup>
import * as docApi from '@/api/doc'
const save = () => docApi.createDoc(form)
</script>
