import { defineStore } from "pinia";
import axios from "axios";
const BASE = "/api/biz/b";
export const useBStore = defineStore("b", {
  actions: {
    async load() { return (await axios.get(`${BASE}/list`)).data; },
    async dup() { return axios.post(BASE + "/dup/save", {}); },
  },
});
