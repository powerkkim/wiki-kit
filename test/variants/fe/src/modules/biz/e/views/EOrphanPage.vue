<template><b/></template>
<script setup lang="ts">
// 라우트 파일에 없는 화면: 메뉴와 화면의 연결이 DB에 있는 프로젝트의 형태
import { LIB, useRequest } from "ext-lib";
const api = useRequest();
const load = () => api.get(`${LIB.API.BIZ}/c/list`);
import { oddList, oddSave, oddOne, oddDel, notApi, oddNone, oddCat, oddFar, oddTwo } from "../api/odd";
const run = () => { oddList({}); oddSave({}); oddOne(1); oddDel(1); notApi(); weird("/api/biz/c/avatar"); oddNone(); oddCat(); oddFar(); oddTwo(); };
// 화면 이동 주소는 API 주소가 아니다
const go = () => router.push({ path: "/api/biz/b/dup/save" });
const go2 = () => router.replace("/api/biz/b/dup/save");
function close() {
  const obj = { path: "/api/biz/b/dup/save" }
  proxy.$tab.closeOpenPage(obj)
}
</script>
