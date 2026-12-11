export const ORG_VIEW_STORAGE_KEY = 'operate_dashboard_orgs';

export function readSavedOrgViewRaw(){
  try{
    const raw = localStorage.getItem(ORG_VIEW_STORAGE_KEY);
    if(!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  }catch{
    return [];
  }
}

export function readSavedOrgView(ids: string[]){
  try{
    const allowed = new Set(ids);
    return readSavedOrgViewRaw().filter((id) => allowed.has(id));
  }catch{
    return [];
  }
}

export function writeSavedOrgView(ids: string[]){
  try{ localStorage.setItem(ORG_VIEW_STORAGE_KEY, JSON.stringify(ids)); }catch{ /* ignore */ }
}

export function shortOrgName(name: string){
  const parts = name.split(' — ');
  return (parts[parts.length - 1] || name).trim();
}