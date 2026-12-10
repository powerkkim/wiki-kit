import http from './http'

export function searchCustomers(cond: object) {
  return http.post<Customer[]>('/api/customers/search', cond)
}
export const deleteCustomer = (id: string) => http.delete('/api/customers/' + id)
export const exportCustomers = () => http.get('/api/customers/export')
