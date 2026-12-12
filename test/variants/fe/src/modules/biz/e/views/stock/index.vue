<template><b/></template>
<script setup lang="ts">
import { LIB, useRequest } from "ext-lib";
const api = useRequest();
const load = () => api.get(`${LIB.API.BIZ}/b/list`);
</script>
