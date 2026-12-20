<template><b/></template>
<script setup>
import { getCodes, writeUseLog } from "../../common/api/commonApi";
import request from "@/utils/request";
// 기본 주소(/api)를 요청 도구가 붙이는 프로젝트: 화면에는 뒷부분만 적는다. 여러 곳에서 같은 앞부분이 빠지면 확실한 연결이다
const a = () => request.get("/biz/g/pay");
const b = () => request.get("/biz/g/one");
const c = () => request.get("/biz/g/over");
const d = () => request.get("/biz/g/same");
// 한 곳에서만 앞부분이 다르다: 추정
const e = () => request.get("/gw2/api/biz/g/odd");
a(); b(); c(); d(); e();
getCodes("G"); writeUseLog();
</script>
