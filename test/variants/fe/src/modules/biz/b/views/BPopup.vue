<template><b/></template>
<script setup lang="ts">
import { useRequest, LIB } from "ext-lib";
const http = useRequest();
const save = () => http.post(`${LIB.API.BIZ}/dup/save`, {});   // 뒤쪽 경로가 같은 컨트롤러가 둘
const other = () => http.post(`${LIB.API.OTHER}/nowhere/call`, {}); // 맞는 컨트롤러가 없다
const dyn = (u: string) => http.post(u, {});                   // 주소가 변수
</script>
