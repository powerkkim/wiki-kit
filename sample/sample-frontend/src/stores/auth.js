import { defineStore } from 'pinia'
import http from '../api/http'

export const useAuthStore = defineStore('auth', {
  state: () => ({ menus: [] }),
  actions: {
    async loadMenus() { this.menus = (await http.get('/api/menus/my')).data },
    canWrite(menuId) { return this.menus.some((m) => m.menuId === menuId && m.canWrite === 'Y') },
    canDelete(menuId) { return this.menus.some((m) => m.menuId === menuId && m.canDelete === 'Y') },
  },
})
