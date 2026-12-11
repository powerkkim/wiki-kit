import { createRouter } from "vue-router";
import bizRoutes from "@/modules/biz/routes";
const routes = [{ path: "/", component: () => import("@/layouts/L.vue"), children: [...bizRoutes] }];
export default createRouter({ routes });
