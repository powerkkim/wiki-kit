<template>
  <div class="popup">
    <input v-model="form.qty" type="number" />
    <button @click="save">저장</button>
  </div>
</template>

<script setup>
import { reactive } from 'vue'
import { saveOrder } from '../../api/order'

const props = defineProps({ order: Object })
const emit = defineEmits(['saved'])
const form = reactive({ ...props.order })

const save = async () => { await saveOrder(form); emit('saved') }
</script>
