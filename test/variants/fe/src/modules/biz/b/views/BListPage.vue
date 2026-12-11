<template><b/></template>
<script setup lang="ts">
import { useBStore } from "../store/bStore";
const store = useBStore();
store.load();
</script>
