<template><b/></template>
<script setup lang="ts">
import { LIB, useRequest } from "ext-lib";
const api = useRequest();
const URLS = reactive({ list: `${LIB.API.BIZ}/c/list` });
const load = () => api.get(URLS.list + "?a=1");
</script>
