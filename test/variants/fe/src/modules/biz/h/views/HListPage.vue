<template><b/></template>
<script setup lang="ts">
import { getCodes, getNames } from "../../common/api/commonApi";
import { useH } from "../composables/useH";
// 삭제 하나만 꺼내 쓴다
const { remove } = useH();
remove([1]);
getCodes("H"); getNames();
</script>
