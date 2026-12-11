<template><a-grid /></template>
<script setup lang="ts">
import AGrid from "../components/AGrid.vue";
import { useAListApi } from "../api/aApi";
const { fetchList: loadList } = useAListApi();   // 이름을 바꿔 꺼낸다. fetchDetail 은 안 쓴다
const search = () => loadList({});
</script>
