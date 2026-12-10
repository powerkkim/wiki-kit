import http from './http'

export const fetchCodes = (group: string) => http.get('/api/common/codes', { params: { group } })
