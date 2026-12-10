import { defineStore } from 'pinia'
import { claimApi } from '@claim/api'

export const useClaimStore = defineStore('claim', {
  state: () => ({ current: null as object | null }),
  actions: {
    async open(id: string) { this.current = (await claimApi.detail(id)).data },
  },
})
