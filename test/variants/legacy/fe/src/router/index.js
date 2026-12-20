import { createRouter, createWebHistory } from 'vue-router'
import DocList from '@/views/doc/DocList.vue'
const routes = [
  { path: '/doc', name: 'docList', component: DocList, meta: { title: '문서 목록' } },
  { path: '/doc/new', component: () => import('@/views/doc/DocForm.vue'), meta: { title: '문서 작성', activeMenu: 'docList' } },
  { path: '/doc/:docNo', component: () => import('../views/doc/DocDetail.vue'), meta: { title: '문서 상세' } },
]
export default createRouter({ history: createWebHistory(), routes })
