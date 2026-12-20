import http from './http'
export const getDocList = (params) => http.get('/doc', { params })
export const getDoc = (docNo) => http.get(`/doc/${docNo}`)
export function createDoc(body) { return http.post('/doc', body) }
export const approve = (id) => http.post(`/sign/${id}/approve`)
export const rejectDoc = (id) => http.post(`/sign/${id}/reject`)
