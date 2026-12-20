<template><select><option v-for="c in codes" :key="c">{{ c }}</option></select></template>
<script setup>
import { useCode } from '@/composables/useCode'
const props = defineProps({ grp: String })
const codes = useCode(props.grp)
</script>
