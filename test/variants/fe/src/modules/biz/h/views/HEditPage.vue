<template><b/></template>
<script setup lang="ts">
import { useH } from "../composables/useH";
// 손잡이로 받아 저장만 부른다
const h = useH();
h.save();
</script>
