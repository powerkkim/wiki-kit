import { createRouter, createWebHistory } from 'vue-router'
import CustomerList from '../views/CustomerList.vue'

const routes = [
  { path: '/orders', component: () => import('../views/order/OrderList.vue'), meta: { menuId: 'M110' } },
  { path: '/customers', component: CustomerList,
    meta: { menuId: 'M120', title: '고객 관리' } },
  { path: '/admin/roles', component: () => import('../views/RoleAdmin.vue'), meta: { menuId: 'M900' } },
]

export default createRouter({ history: createWebHistory(), routes })
