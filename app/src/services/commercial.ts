import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { type CommercialData, type MaterialUsage, emptyCommercial } from '../domain/commercial';
import type { Membership } from '../domain/tickets';
import { getFirebase } from './firebase';
import { useEffect, useRef, useState } from 'react';
import { useSession } from './session';
import { friendlyError } from './firebase';

export function useCommercial(enabled=true){
  const {user,membership}=useSession();
  const scope=enabled&&membership&&user?membership.tenantId+'|'+membership.role+'|'+user.uid:'';
  const [state,setState]=useState<{scope:string;data:CommercialData;error:string}>({scope:'',data:emptyCommercial(),error:''});
  useEffect(()=>{
    if(!membership||!user||!scope)return;
    let live=true;
    const data=emptyCommercial(),db=getFirebase().db;
    setState({scope,data:emptyCommercial(),error:''});
    const paths=membership.role==='admin'?['products','productCosts','quotes','stockMovements','expenses','stockSupplies']:
      membership.role==='client'?['quotes']:['products'];
    const stops=paths.map(path=>{
      const base=collection(db,'tenants',membership.tenantId,path);
      const source=path==='quotes'&&membership.role==='client'?query(base,where('clientUid','==',user.uid),where('visibleToClient','==',true)):query(base);
      return onSnapshot(source,snap=>{
        if(!live)return;
        const rows=snap.docs.map(d=>({...d.data(),id:d.id}));
        const key=path==='productCosts'?'costs':path==='stockMovements'?'movements':path==='stockSupplies'?'supplies':path;
        Object.assign(data,{[key]:rows});
        setState({scope,data:{...data},error:''});
      },e=>{if(live)setState({scope,data:emptyCommercial(),error:friendlyError(e)});});
    });
    return()=>{live=false;stops.forEach(stop=>stop());};
  },[scope]);
  return state.scope===scope?state:{scope,data:emptyCommercial(),error:''};
}
export function useTicketMaterials(ticketId:string,enabled=true){
  const {membership,user}=useSession();
  const scope=enabled&&membership&&user&&ticketId?membership.tenantId+'|'+ticketId+'|'+user.uid:'';
  const [state,setState]=useState<{scope:string;items:MaterialUsage[];error:string}>({scope:'',items:[],error:''});
  useEffect(()=>{
    if(!scope||!membership)return;
    return onSnapshot(collection(getFirebase().db,'tenants',membership.tenantId,'tickets',ticketId,'materials'),s=>{
      setState({scope,items:s.docs.map(d=>({...d.data(),id:d.id} as MaterialUsage)).sort((a,b)=>(b.createdAt?.toDate().getTime()??0)-(a.createdAt?.toDate().getTime()??0)),error:''});
    },e=>setState({scope,items:[],error:friendlyError(e)}));
  },[scope]);
  return state.scope===scope?state:{scope,items:[],error:''};
}
export function useCommercialCommand(){
  const {membership}=useSession();
  const pending=useRef<{key:string;operationId:string}|null>(null);
  return async (action:string,payload:Record<string,unknown>)=>{
    if(!membership)throw new Error('Selecciona una empresa.');
    const {db,functions}=getFirebase();
    const key=JSON.stringify({tenantId:membership.tenantId,action,payload});
    if(pending.current?.key!==key)pending.current={key,operationId:doc(collection(db,'tenants',membership.tenantId,'commercialOperations')).id};
    const operationId=pending.current.operationId;
    const call=httpsCallable<{tenantId:string;operationId:string;action:string;payload:Record<string,unknown>},{id:string;status?:string;totalCents?:number;stockMilli?:number}>(functions,'commercialCommand');
    const result=await call({tenantId:membership.tenantId,operationId,action,payload});
    if(pending.current?.operationId===operationId)pending.current=null;
    return result.data;
  };
}
export function commercialError(e:unknown){
  const error=e as {code?:string;message?:string};
  if(error?.code?.startsWith('functions/')&&error.message&&error.code!=='functions/internal')return error.message;
  return friendlyError(e);
}
export const canWriteMaterials=(member:Membership|undefined|null)=>member?.role==='admin'||member?.role==='technician';

export function useTicketCommercialLock(ticketId:string,enabled:boolean){
  const {membership}=useSession();
  const scope=enabled&&membership?.role==='admin'&&ticketId?membership.tenantId+'|'+ticketId:'';
  const [state,setState]=useState({scope:'',locked:false});
  useEffect(()=>{
    if(!scope||!membership)return;
    return onSnapshot(doc(getFirebase().db,'tenants',membership.tenantId,'commercialTicketLocks',ticketId),snap=>setState({scope,locked:snap.exists()}),()=>setState({scope,locked:true}));
  },[scope]);
  return Boolean(scope && state.scope===scope && state.locked);
}
