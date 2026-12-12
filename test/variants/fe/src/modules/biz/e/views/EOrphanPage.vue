<template><b/></template>
<script setup lang="ts">
// 라우트 파일에 없는 화면: 메뉴와 화면의 연결이 DB에 있는 프로젝트의 형태
import { LIB, useRequest } from "ext-lib";
const api = useRequest();
const load = () => api.get(`${LIB.API.BIZ}/c/list`);
</script>
