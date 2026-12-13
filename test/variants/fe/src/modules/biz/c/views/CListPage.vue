<template><b/></template>
<script setup lang="ts">
import { LIB, useRequest } from "ext-lib";
const api = useRequest();
const URLS = reactive({ list: `${LIB.API.BIZ}/c/list` });
const load = () => api.get(URLS.list + "?a=1");
// 모듈 전체를 이름 하나로 가져와 쓰는 경우
import * as DApi from "../../d/api/dApi";
const go = async () => { await DApi.saveA({}); await DApi.removeA({}); await DApi.one(1); };
const go2 = async () => { await DApi.saveOrUpdate({}, true); await DApi.byRule(1); await DApi.exp({}); await DApi.delWrap({}); await DApi.editC({}); await DApi.wrapB(); };
</script>
