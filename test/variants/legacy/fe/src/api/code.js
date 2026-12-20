import http from './http'
export default { list: (g) => http.get(`/code/${g}`) }
