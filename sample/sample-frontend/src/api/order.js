import http from './http'

export const fetchOrders = (params) => http.get('/api/orders', { params })
export const saveOrder = (order) => http.post('/api/orders', order)
export const removeOrder = (orderId) => http.delete(`/api/orders/${orderId}`)
