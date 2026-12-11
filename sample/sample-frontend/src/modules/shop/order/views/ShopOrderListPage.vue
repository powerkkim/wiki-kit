<template>
  <OrderSearchForm @search="search" />
  <button v-if="hasAuth('SHOP_ORDER_DEL')" @click="remove">삭제</button>
</template>
<script setup lang="ts">
import OrderSearchForm from "../components/OrderSearchForm.vue";
import OrderStatusRenderer from "../components/OrderStatusRenderer.vue";
import { useShopOrderListApi } from "../api/shopOrderApi";

const { getSearchPageList, removeOrder } = useShopOrderListApi();
const columnDefs = [
  { field: "orderNo" },
  { field: "status", cellRenderer: OrderStatusRenderer },
];
const search = (keyword: string) => getSearchPageList({ keyword }, { page: 1 });
const remove = () => removeOrder("1");
</script>
