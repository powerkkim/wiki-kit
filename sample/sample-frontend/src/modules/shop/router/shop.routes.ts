// 모듈 폴더에 있는 라우트 파일. 화면을 변수에 지연 import 로 받아 쓴다.
import MainLayout from "@/layouts/MainLayout.vue";

export const ORDER_LIST_PAGE = "shopOrderListPage";
export const ORDER_EDIT_PAGE = "shopOrderEditPage";
export const ORDER_VIEW_PAGE = "shopOrderViewPage";
export const DELIVERY_LIST_PAGE = "shopDeliveryListPage";

const shopParentLayout = () => import("@/layouts/MainLayout.vue");
const orderListPage = () => import("@/modules/shop/order/views/ShopOrderListPage.vue");
const orderEditPage = () => import("@/modules/shop/order/views/ShopOrderEditPage.vue");
const deliveryListPage = () => import("@/modules/shop/delivery/views/DeliveryListPage.vue");

const routes = [
  {
    path: "/app",
    component: MainLayout,
    children: [
      {
        path: "shop",
        component: shopParentLayout,
        children: [
          {
            path: "order",
            children: [
              { name: ORDER_LIST_PAGE, path: "", component: orderListPage },
              { name: ORDER_EDIT_PAGE, path: "register", component: orderEditPage,
                meta: { route: ORDER_LIST_PAGE } },
              { name: ORDER_VIEW_PAGE, component: orderEditPage, path: "/app/shop/order/detail/:id",
                meta: { route: ORDER_LIST_PAGE } },
            ],
          },
          { name: DELIVERY_LIST_PAGE, path: "delivery", component: deliveryListPage },
        ],
      },
    ],
  },
];
export default routes;
