<template><b/></template>
<script lang="ts">
import { defineComponent } from "vue";
import { useAEditApi, useAListApi } from "../api/aApi";
export default defineComponent({
  setup() {
    const editApi = useAEditApi();
    const listApi = useAListApi();
    const load = (id: string) => listApi.fetchDetail(id);
    const onSave = () => editApi.save({});
    return { load, onSave };                      // remove 는 안 쓴다
  },
});
</script>
