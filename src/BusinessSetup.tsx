import { useEffect, useMemo, useState } from "react";

type Props = { company:any; supabase:any };
export default function BusinessSetup({company,supabase}:Props){
 const [profile,setProfile]=useState<any>({}),[types,setTypes]=useState<any[]>([]),[selected,setSelected]=useState<string[]>([]),[modules,setModules]=useState<any[]>([]),[enabled,setEnabled]=useState<string[]>([]),[deps,setDeps]=useState<any[]>([]),[history,setHistory]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[tab,setTab]=useState<"types"|"modules"|"history">("types");
 async function load(){
  if(!company?.id||!supabase)return;setBusy(true);setError("");
  const [p,t,b,m,c,d,h]=await Promise.all([
   supabase.from("companies").select("name,legal_name,city,state,address_line1,address_line2,pincode,gstin,phone,email").eq("id",company.id).single(),
   supabase.from("business_types").select("*").eq("is_active",true).order("sort_order"),
   supabase.from("company_business_types").select("business_type_id").eq("company_id",company.id),
   supabase.from("modules").select("id,code,name,category,description,is_addon,sort_order").eq("is_available",true).order("sort_order"),
   supabase.from("company_modules").select("module_id,is_enabled").eq("company_id",company.id),
   supabase.from("module_dependencies").select("module_id,depends_on_module_id"),
   supabase.from("module_activation_history").select("id,action,changed_at,note,module_id,modules(name,code)").eq("company_id",company.id).order("changed_at",{ascending:false}).limit(50)
  ]);
  const first=[p,t,b,m,c,d,h].find(x=>x.error);if(first){setError(first.error.message);setBusy(false);return}
  setProfile(p.data||{});setTypes(t.data||[]);setSelected((b.data||[]).map((x:any)=>x.business_type_id));setModules(m.data||[]);setEnabled((c.data||[]).filter((x:any)=>x.is_enabled).map((x:any)=>x.module_id));setDeps(d.data||[]);setHistory(h.data||[]);setBusy(false);
 }
 useEffect(()=>{load()},[company?.id]);
 async function saveProfile(){setBusy(true);setError("");const {error}=await supabase.from("companies").update({legal_name:profile.legal_name||null,city:profile.city||null,state:profile.state||null,address_line1:profile.address_line1||null,address_line2:profile.address_line2||null,pincode:profile.pincode||null,gstin:profile.gstin||null,phone:profile.phone||null,email:profile.email||null}).eq("id",company.id);if(error)setError(error.message);else setNotice("Company profile saved. Purchase Order addresses will use this company address.");setBusy(false);}
 const groups=useMemo(()=>["core","finance","hr","industry","advanced"].map(category=>({category,items:modules.filter(m=>m.category===category)})),[modules]);
 async function saveTypes(){
  setBusy(true);setError("");const old=await supabase.from("company_business_types").delete().eq("company_id",company.id);
  if(old.error){setError(old.error.message);setBusy(false);return}
  if(selected.length){const ins=await supabase.from("company_business_types").insert(selected.map((id,i)=>({company_id:company.id,business_type_id:id,is_primary:i===0})));if(ins.error){setError(ins.error.message);setBusy(false);return}}
  const rec=await supabase.from("business_module_mapping").select("module_id,business_type_id").in("business_type_id",selected);
  if(rec.error){setError(rec.error.message);setBusy(false);return}
  const ids=[...new Set<string>((rec.data||[]).map((x:any)=>String(x.module_id)))];
  if(ids.length){const up=await supabase.from("company_modules").upsert(ids.map(id=>({company_id:company.id,module_id:id,is_enabled:true,enabled_at:new Date().toISOString()})),{onConflict:"company_id,module_id"});if(up.error){setError(up.error.message);setBusy(false);return}}
  await supabase.from("module_activation_history").insert(ids.filter(id=>!enabled.includes(id)).map((id)=>({company_id:company.id,module_id:id,action:"enabled",note:"Enabled from business type recommendations"})));
  setNotice("Business types saved. Recommended modules have been enabled; existing data is preserved.");await load();
 }
 async function toggleModule(id:string,next:boolean){
  setBusy(true);setError("");const module=modules.find(x=>x.id===id);
  if(!next){const blockers=deps.filter(d=>d.depends_on_module_id===id&&enabled.includes(d.module_id));if(blockers.length){setError("Cannot deactivate: "+blockers.map(d=>modules.find(m=>m.id===d.module_id)?.name||"another module").join(", ")+" depends on this module.");setBusy(false);return}}
  const {error}=await supabase.from("company_modules").upsert({company_id:company.id,module_id:id,is_enabled:next,enabled_at:next?new Date().toISOString():null,disabled_at:next?null:new Date().toISOString(),updated_at:new Date().toISOString()},{onConflict:"company_id,module_id"});
  if(error){setError(error.message);setBusy(false);return}
  const hist=await supabase.from("module_activation_history").insert({company_id:company.id,module_id:id,action:next?"enabled":"disabled",note:"Changed in Company Module Configuration"});
  if(hist.error){setError(hist.error.message);setBusy(false);return}
  setNotice(module.name+(next?" activated":" deactivated")+". Data has not been deleted.");await load();
 }
 const label=(v:string)=>({core:"Core Business",finance:"Finance & Accounting",hr:"HR & Administration",industry:"Industry Packs",advanced:"Advanced & Add-ons"} as any)[v]||v;
 return <div className="generic-module">
  <div className="page-heading"><div><div className="eyebrow">ADMINISTRATION / WORKSPACE CONFIGURATION</div><h1>Business Type & Module Setup</h1><p>{company?.name} · Configure multiple business types and activate modules without deleting historical data.</p></div><button className="btn secondary" onClick={load}>Refresh</button></div>
  {error&&<div className="alert">{error}<button onClick={()=>setError("")}>×</button></div>}{notice&&<div className="notice">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
  <section className="panel table-panel"><div className="table-head"><div><h3>Company Profile & Registered Address</h3><p>Used automatically as Billing Address and Supply Address on Purchase Orders.</p></div></div><div className="form-grid">{["legal_name","address_line1","address_line2","city","state","pincode","gstin","phone","email"].map(f=><label key={f}>{f.replaceAll("_"," ").replace(/\\b\\w/g,x=>x.toUpperCase())}<input value={profile[f]||""} onChange={e=>setProfile((old:any)=>({...old,[f]:e.target.value}))} /></label>)}</div><div className="modal-footer"><button className="btn primary" disabled={busy} onClick={saveProfile}>{busy?"Saving…":"Save Company Profile"}</button></div></section><div className="crm-tabs"><button className={tab==="types"?"tab active":"tab"} onClick={()=>setTab("types")}>Business Types</button><button className={tab==="modules"?"tab active":"tab"} onClick={()=>setTab("modules")}>Module Activation</button><button className={tab==="history"?"tab active":"tab"} onClick={()=>setTab("history")}>Activation History</button></div>
  {tab==="types"&&<><section className="panel table-panel"><div className="table-head"><div><h3>Select business operations</h3><p>Multiple selections are supported. Saving enables the combined recommended module set.</p></div></div><div className="module-grid">{types.map(t=><label className="module-card" key={t.id} style={{cursor:"pointer",border:selected.includes(t.id)?"2px solid #4f46e5":undefined}}><input type="checkbox" checked={selected.includes(t.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,t.id]:old.filter(x=>x!==t.id))}/><b>{t.name}</b><small>{t.description}</small></label>)}</div><div className="modal-footer"><button className="btn primary" disabled={busy||!selected.length} onClick={saveTypes}>{busy?"Saving…":"Save Business Types & Enable Recommendations"}</button></div></section></>}
  {tab==="modules"&&<>{groups.map(g=><section className="panel table-panel" key={g.category} style={{marginBottom:16}}><div className="table-head"><div><h3>{label(g.category)}</h3><p>Turning a module off hides/deactivates access; it does not delete records.</p></div></div><div className="module-grid">{g.items.map(m=><label className="module-card" key={m.id} style={{display:"flex",gap:12,alignItems:"flex-start"}}><input type="checkbox" checked={enabled.includes(m.id)} disabled={busy} onChange={e=>toggleModule(m.id,e.target.checked)}/><span><b>{m.name}</b><small>{m.description||m.code}</small></span></label>)}</div></section>)}</>}
  {tab==="history"&&<section className="panel table-panel"><div className="table-head"><div><h3>Module activation history</h3><p>Recent changes for this company workspace</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Module</th><th>Action</th><th>Date & Time</th><th>Note</th></tr></thead><tbody>{history.map(h=><tr key={h.id}><td>{h.modules?.name||h.module_id}</td><td>{h.action}</td><td>{new Date(h.changed_at).toLocaleString("en-IN")}</td><td>{h.note||"—"}</td></tr>)}</tbody></table>{!history.length&&<div className="empty-state">No activation changes recorded.</div>}</div></section>}
 </div>;
}
