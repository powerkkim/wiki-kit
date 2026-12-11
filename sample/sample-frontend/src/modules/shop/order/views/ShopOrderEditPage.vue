<template><button @click="save">저장</button></template>
<script setup lang="ts">
import { useShopOrderEditApi } from "../api/shopOrderApi";
const api = useShopOrderEditApi();
const load = (id: string) => api.getDetail(id);
const save = () => api.saveOrder({});
</script>
