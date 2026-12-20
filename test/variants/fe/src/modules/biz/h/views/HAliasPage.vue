<template><b/></template>
<script setup lang="ts">
import { useHAlias } from "../composables/useH";
const { remove } = useHAlias();
remove([1]);
</script>
