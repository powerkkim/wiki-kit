<template><button @click="load">조회</button></template>
<script setup lang="ts">
// 호출 모음 파일 없이 화면 안에서 직접 부른다
import { LIB, useRequest } from "shared-ui-lib";
const http = useRequest();
const apiUrl = {
  list: `${LIB.API.SHOP_PREFIX}/delivery/getDeliveryList`,
};
const load = async () => (await http.post(apiUrl.list, {})).data;
</script>
