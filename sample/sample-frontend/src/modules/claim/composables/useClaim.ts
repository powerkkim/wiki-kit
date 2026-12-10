import { ref } from 'vue'
import http from '@/api/http'
import { claimApi } from '../api'

export function useClaim() {
  const rows = ref([])
  const load = async (cond: object) => { rows.value = (await claimApi.list(cond)).data }
  const remove = async (id: string) => { await http.delete('/api/claims/' + id) }
  return { rows, load, remove }
}
