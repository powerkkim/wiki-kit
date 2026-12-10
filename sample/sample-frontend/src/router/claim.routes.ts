import type { RouteRecordRaw } from 'vue-router'
import MainLayout from '@/layouts/MainLayout.vue'

// 클레임 모듈 라우트. 틀(MainLayout) 아래에 하위 화면을 둔다.
export const claimRoutes: RouteRecordRaw[] = [
  {
    path: '/claim',
    component: MainLayout,
    children: [
      {
        path: 'list',
        name: 'ClaimList',
        component: () => import(/* webpackChunkName: "claim" */ '@/modules/claim/views/ClaimList.vue'),
        meta: { menuId: 'M210', title: '클레임 목록' },
      },
      {
        path: 'detail/:id',
        name: 'ClaimDetail',
        component: () => import('@claim/views/ClaimDetail.vue'),
        meta: { menuId: 'M211', title: '클레임 상세' },
      },
    ],
  },
  { path: '/dashboard', component: () => import('@/views/Dashboard.vue'), meta: { menuId: 'M001', title: '대시보드' } },
]
