import codeApi from '@/api/code'
export function useCode(g) { return codeApi.list(g) }
