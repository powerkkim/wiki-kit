import http from '@/api/http'
import request from '@/api/http'
import { API } from '@/api/paths'

const BASE = '/api/claims'

export const claimApi = {
  list: (params: object) => http.get(`${BASE}`, { params }),
  detail(id: string) {
    return http.get(BASE + '/' + id)
  },
  save: async (data: object) => {
    return request({ url: `${BASE}/save`, method: 'post', data })
  },
}

export function approveClaim(id: string) {
  return http.put(API.CLAIM_APPROVE, { id })
}
