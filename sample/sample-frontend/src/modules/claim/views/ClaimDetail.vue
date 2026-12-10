<template>
  <div>
    <button @click="save">저장</button>
    <button @click="approve">승인</button>
    <MemoPopup v-if="showMemo" />
  </div>
</template>
<script setup lang="ts">
import { ref, defineAsyncComponent } from 'vue'
import { claimApi, approveClaim } from '@claim/api'
import { useClaimStore } from '@claim/stores/claimStore'

const MemoPopup = defineAsyncComponent(() => import('../components/ClaimMemoPopup.vue'))
const store = useClaimStore()
const showMemo = ref(false)
const save = async () => { await claimApi.save(store.current ?? {}) }
const approve = async () => { await approveClaim('1') }
</script>
