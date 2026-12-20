<template><b/></template>
<script setup lang="ts">
import { useInnerPick } from "../composables/useH2";
// 화면에서 다른 이름으로 받아 쓴다
const { verify: chk } = useInnerPick();
chk(1);
</script>
