<template>
  <div>
    <input v-model="cond.custNm" placeholder="고객명" />
    <button @click="search">조회</button>
    <button v-if="auth.canWrite('M110')" @click="openEdit(null)">등록</button>
    <table>
      <tr v-for="o in orders" :key="o.orderId" @dblclick="openEdit(o)">
        <td>{{ o.orderId }}</td><td>{{ o.custNm }}</td><td>{{ o.qty }}</td>
        <td><button v-if="auth.canDelete('M110')" @click="remove(o)">삭제</button></td>
      </tr>
    </table>
    <OrderEditPopup v-if="editing" :order="editing" @saved="onSaved" />
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { fetchOrders, removeOrder } from '../../api/order'
import { useAuthStore } from '../../stores/auth'
import OrderEditPopup from './OrderEditPopup.vue'

const auth = useAuthStore()
const cond = reactive({ custNm: '', statusCd: null })
const orders = ref([])
const editing = ref(null)

const search = async () => { orders.value = (await fetchOrders(cond)).data }
const openEdit = (o) => { editing.value = o ?? {} }
const remove = async (o) => { await removeOrder(o.orderId); await search() }
const onSaved = async () => { editing.value = null; await search() }
</script>
