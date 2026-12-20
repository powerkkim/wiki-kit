export const runAll = async (api) => { await api.list({}); await api.audit(0); };
