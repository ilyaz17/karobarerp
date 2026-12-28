import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const emptyLead = { title:"", contactName:"", company:"", email:"", phone:"", source:"", value:"0", stage:"new", followUpAt:"", notes:"" };
const stages = ["new","qualified","proposal","won","lost"];
const money = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});

export default function CRM() {
  const [leads,setLeads]=useState([]);
  const [summary,setSummary]=useState(null);
  const [form,setForm]=useState(emptyLead);
  const [editing,setEditing]=useState(null);
  const [filter,setFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [showForm,setShowForm]=useState(false);

  const refresh=useCallback(async()=>{
    const [leadData,summaryData]=await Promise.all([apiRequest("/api/crm/leads"),apiRequest("/api/crm/summary")]);
    setLeads(leadData.leads); setSummary(summaryData.summary);
  },[]);
  useEffect(()=>{refresh().catch(e=>setError(e.message));},[refresh]);

  const visible=useMemo(()=>leads.filter(l=>(filter==="all"||l.stage===filter)&&
    [l.title,l.contactName,l.company,l.email].some(v=>(v||"").toLowerCase().includes(search.toLowerCase()))),[leads,filter,search]);

  function startEdit(lead){setEditing(lead.id);setForm({...emptyLead,...lead,followUpAt:lead.followUpAt?new Date(lead.followUpAt).toISOString().slice(0,16):"",value:String(lead.value??0)});setShowForm(true);setError("");}
  function startNew(){setEditing(null);setForm(emptyLead);setShowForm(true);setError("");}
  async function save(e){
    e.preventDefault();setBusy(true);setError("");
    try{
      const payload={...form,value:Number(form.value),followUpAt:form.followUpAt?new Date(form.followUpAt).toISOString():null};
      await apiRequest(editing?`/api/crm/leads/${editing}`:"/api/crm/leads",{method:editing?"PATCH":"POST",body:payload});
      setShowForm(false);setEditing(null);setForm(emptyLead);await refresh();
    }catch(err){setError(err.message);}finally{setBusy(false);}
  }
  async function convert(id){
    if(!window.confirm("Convert this lead into a customer?")) return;
    try{await apiRequest(`/api/crm/leads/${id}/convert`,{method:"POST",body:{}});await refresh();}
    catch(err){setError(err.message);}
  }
  async function remove(id){
    if(!window.confirm("Delete this lead? This cannot be undone.")) return;
    try{await apiRequest(`/api/crm/leads/${id}`,{method:"DELETE"});await refresh();}
    catch(err){setError(err.message);}
  }

  return <div className="mx-auto max-w-6xl space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">CRM & Leads</h1><p className="text-sm text-muted-foreground">Manage prospects, pipeline stages and follow-ups.</p></div>
      <Button onClick={startNew}>+ Add lead</Button>
    </div>
    {error&&<p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[["Total leads",summary?.total??"—"],["Qualified",summary?.qualified??"—"],["Proposal",summary?.proposal??"—"],["Open pipeline",summary?money.format(summary.pipeline_value):"—"]].map(([label,value])=><Card key={label}><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-2xl">{value}</CardTitle></CardHeader></Card>)}
    </div>
    {showForm&&<Card><CardHeader><CardTitle>{editing?"Edit lead":"Create lead"}</CardTitle><CardDescription>Capture a prospect and set the next follow-up.</CardDescription></CardHeader><CardContent><form onSubmit={save} className="grid gap-3 md:grid-cols-2">
      {[["title","Lead title",true],["contactName","Contact name",true],["company","Company"],["email","Email"],["phone","Phone"],["source","Lead source"],["value","Estimated value (INR)"],["followUpAt","Follow-up date"]].map(([key,label,required])=><label key={key} className="grid gap-1 text-sm">{label}<Input required={!!required} type={key==="followUpAt"?"datetime-local":key==="value"?"number":"text"} min={key==="value"?"0":undefined} step={key==="value"?"0.01":undefined} value={form[key]??""} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></label>)}
      <label className="grid gap-1 text-sm">Pipeline stage<select className="h-10 rounded-md border bg-background px-3" value={form.stage} onChange={e=>setForm(f=>({...f,stage:e.target.value}))}>{stages.map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></label>
      <label className="grid gap-1 text-sm md:col-span-2">Notes<textarea className="min-h-20 rounded-md border bg-background p-3" maxLength={5000} value={form.notes??""} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></label>
      <div className="flex gap-2 md:col-span-2"><Button type="submit" disabled={busy}>{busy?"Saving…":"Save lead"}</Button><Button type="button" variant="outline" onClick={()=>setShowForm(false)}>Cancel</Button></div>
    </form></CardContent></Card>}
    <Card><CardHeader><CardTitle>Lead pipeline</CardTitle><CardDescription>Search and update your organization's prospects.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="flex flex-wrap gap-2"><Input className="max-w-xs" placeholder="Search leads…" value={search} onChange={e=>setSearch(e.target.value)}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All stages</option>{stages.map(s=><option key={s} value={s}>{s}</option>)}</select></div>
      {visible.length===0?<p className="py-8 text-center text-sm text-muted-foreground">No leads found. Add your first lead to get started.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-3">Lead / Company</th><th className="p-3">Contact</th><th className="p-3">Value</th><th className="p-3">Stage</th><th className="p-3">Follow-up</th><th className="p-3">Actions</th></tr></thead><tbody>{visible.map(l=><tr key={l.id} className="border-b last:border-0"><td className="p-3"><div className="font-medium">{l.title}</div><div className="text-xs text-muted-foreground">{l.company||"—"}</div></td><td className="p-3"><div>{l.contactName}</div><div className="text-xs text-muted-foreground">{l.email||l.phone||"—"}</div></td><td className="p-3">{money.format(l.value)}</td><td className="p-3"><span className="rounded-full bg-muted px-2 py-1 text-xs capitalize">{l.stage}</span></td><td className="p-3">{l.followUpAt?new Date(l.followUpAt).toLocaleString():"—"}</td><td className="p-3"><div className="flex gap-2"><Button size="sm" variant="outline" onClick={()=>startEdit(l)}>Edit</Button>{!l.convertedAt&&<Button size="sm" onClick={()=>convert(l.id)}>Convert</Button>}{!l.convertedAt&&<Button size="sm" variant="ghost" onClick={()=>remove(l.id)}>Delete</Button>}</div></td></tr>)}</tbody></table></div>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Upcoming follow-ups</CardTitle><CardDescription>Next scheduled lead callbacks.</CardDescription></CardHeader><CardContent>{leads.filter(l=>l.followUpAt&&!["won","lost"].includes(l.stage)).sort((a,b)=>new Date(a.followUpAt)-new Date(b.followUpAt)).slice(0,5).map(l=><div key={l.id} className="flex justify-between border-b py-2 text-sm last:border-0"><span>{l.contactName} · {l.title}</span><span className="text-muted-foreground">{new Date(l.followUpAt).toLocaleString()}</span></div>)}{!leads.some(l=>l.followUpAt&&!["won","lost"].includes(l.stage))&&<p className="text-sm text-muted-foreground">No follow-ups scheduled.</p>}</CardContent></Card>
  </div>;
}
