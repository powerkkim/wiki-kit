import type { RouteRecordRaw } from "vue-router";
import BListPage from "@/modules/biz/b/views/BListPage.vue";          // 정적 import
import { ROUTE_NAMES as RN } from "./names";
const AList = () => import("@/modules/biz/a/views/AListPage.vue");
const AEdit = defineAsyncComponent(() => import("@/modules/biz/a/views/AEditPage.vue"));
const CList = () =>
  import(/* webpackChunkName: "c" */ "@/modules/biz/c/views/CListPage.vue");
const bizRoutes: RouteRecordRaw[] = [
  { path: "/biz/a", name: RN.A_LIST, component: AList, meta: { title: "에이 목록" } },
  { meta: { route: RN.A_LIST }, component: AEdit, name: RN.A_EDIT, path: "/biz/a/edit/:id" },
  { path: "/biz/b", name: "bList", component: BListPage },
  { path: "/biz/b/pop", name: "bPop", component: () => import("@/modules/biz/b/views/BPopup.vue"), meta: { parent: "bList" } },
  {
    path: "/biz/c",
    children: [
      { path: "", name: "cList", component: CList },
      { path: "detail", name: "cDetail", component: () => import("@/modules/biz/c/views/CDetailPage.vue"), meta: { activeMenu: "/biz/c" } },
    ],
  },
  { path: "/biz/d", name: "dList", components: { default: () => import("@/modules/biz/d/views/DListPage.vue") } },
];
export default bizRoutes;
