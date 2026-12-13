<template><b/></template>
<script setup>
import request from "@/utils/request";
const fmt = (v) => (v == null ? "" : v);
// 주소 끝에 함수로 감싼 값을 붙이는 경우, 요청 객체 안에 다른 객체가 들어 있는 경우
const getOne = (id) => request({ url: "/api/biz/c/" + fmt(id), method: "get" });
const up = (data) => request({ url: "/api/biz/c/avatar", method: "post", headers: { "Content-Type": "application/x-www-form-urlencoded" }, data: data });
const BASE = "/api/biz";
const lst = () => request({ headers: { a: `${BASE}` }, url: `${BASE}/c/list`, method: "get" });
// 타입 인자가 겹친 호출 (TypeScript)
const save = (d) => request<Res<Page<Row[]>>>({ url: "/api/biz/a/save", method: "post", data: d });
const rm = () => request.delete<Res<Map<string, Row>>>("/api/biz/a/remove");
import { editC2 } from "../api/dApi";
const ed = () => editC2({});
const st = (id) => request.post("/api/biz/b/update/status/" + id);
getOne(1); up({}); lst(); save({}); rm(); st(1);
</script>
