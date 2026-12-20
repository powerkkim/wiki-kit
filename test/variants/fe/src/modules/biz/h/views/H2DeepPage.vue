<template><b/></template>
<script setup lang="ts">
import { useDeep } from "../composables/useH2";
const { go } = useDeep();
go([1]);
</script>
